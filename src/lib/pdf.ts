import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  CONTENT_FONT_MAX,
  CONTENT_FONT_MIN,
  DEFAULT_CONTENT_FONT_SIZE,
  type ExportStyle,
} from "@/lib/types";
import { registerPdfFonts } from "./pdfFonts";
import { registerBackClose } from "./backButton";
import type { XlsxSheet } from "./xlsx";
import { resolveExportPageMode, type ExportPageMode } from "./exportPageMode";
import {
  loadAiConfig,
  requestAiPolish,
  buildReportSpec,
  paletteOf,
  type ExportPolish,
} from "./aiExport";
import { MIN_NATURE_COL, fitLeftoverWidths } from "./fitLeftover";

const MODERN = paletteOf("modern");
const GREY: [number, number, number] = [100, 116, 139];

/**
 * Last-used numeric export text size for a given export type (points, 10–96).
 * Each export kind (monthly, tomorrow, diary, pcdo, inspection…) remembers its
 * own size so the next export of that type reuses it. Falls back to the
 * legacy single global value, then to the default.
 */
function contentFontSizeSetting(type: string): number {
  try {
    const v = Number(localStorage.getItem(`snt.contentFontSize.${type}`));
    if (Number.isFinite(v) && v >= CONTENT_FONT_MIN && v <= CONTENT_FONT_MAX) {
      return Math.round(v);
    }
    const legacy = Number(localStorage.getItem("snt.contentFontSize"));
    if (Number.isFinite(legacy) && legacy >= CONTENT_FONT_MIN && legacy <= CONTENT_FONT_MAX) {
      return Math.round(legacy);
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_CONTENT_FONT_SIZE;
}

function persistContentFontSize(type: string, v: number) {
  try {
    localStorage.setItem(`snt.contentFontSize.${type}`, String(v));
  } catch {
    /* ignore */
  }
}

function slug(s: string) {
  return s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "report";
}

/**
 * Collapse whitespace and guarantee a single space around the · and — separators
 * used across the export builders, so markup adjacency never drops a space.
 */
function tidy(s: string) {
  return s
    .replace(/\s+/g, " ")
    .replace(/\s*([·—])\s*/g, " $1 ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Parse the <tr> elements of an export table into the autoTable body format,
 * honouring vertical merges (rowspan) and horizontal merges (colspan): a cell
 * carrying a span becomes a CellDef with that span, and the cells it covers
 * are omitted from the later rows / columns.
 *
 * A full-column class="vtext" note (the TA journal's KMS note) is handled
 * separately: instead of reaching autoTable as one cell spanning every row it
 * is kept out of the table (each covered row gets an empty cell so the column
 * stays aligned) and returned as a note for the renderer to draw over the
 * column afterwards. A table-wide rowspan poisons autoTable's rowspan height
 * bookkeeping, so the day-group rows below it stop growing to fit their
 * content and the nature-of-work text overflows into the next row.
 */
type PdfCellStyle = {
  font?: string;
  fontStyle?: "bold";
  halign?: "left" | "center" | "right";
  valign?: "top" | "middle" | "bottom";
  minCellHeight?: number;
  lineWidth?: { top?: number; bottom?: number; left?: number; right?: number };
  textColor?: [number, number, number];
};

/** "FF0000" / "#FF0000" → the jsPDF RGB triplet. */
function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

type PdfCell = string | { content: string; rowSpan: number; colSpan: number; styles?: PdfCellStyle };

type VtextNote = { colIndex: number; text: string };

// Body-cell border width in jsPDF AutoTable's "grid" theme (see getTheme in
// jspdf-autotable). Kept here so a vtext note column can drop its horizontal
// borders while its vertical frame matches the neighbouring cells.
const GRID_LINE_WIDTH = 0.5;
const NOTE_CELL_LINE_WIDTH = { top: 0, bottom: 0, left: GRID_LINE_WIDTH, right: GRID_LINE_WIDTH } as const;

function parseTableBody(trs: Element[]): { body: PdfCell[][]; notes: VtextNote[] } {
  const active = new Map<number, number>();
  const vtextRows = new Map<number, number>();
  const notes: VtextNote[] = [];
  const body: PdfCell[][] = [];
  for (const tr of trs) {
    const cells = Array.from(tr.querySelectorAll("td"));
    // A row can pin its own minimum height (the muster's attendance-code row,
    // the tall band of the office sample sheet).
    const minH = Number(tr.getAttribute("data-min-height")) || 0;
    const row: PdfCell[] = [];
    let col = 0;
    for (const el of cells) {
      while (active.has(col)) {
        const left = active.get(col)! - 1;
        if (left <= 0) active.delete(col);
        else active.set(col, left);
        col++;
      }
      // Columns covered by a vtext note stay present (empty) in every row so
      // the table's column positions never shift. They draw no horizontal
      // borders so the note column reads as one merged cell.
      while (vtextRows.has(col)) {
        row.push({ content: "", rowSpan: 1, colSpan: 1, styles: { halign: "center", valign: "middle", lineWidth: NOTE_CELL_LINE_WIDTH } });
        const left = vtextRows.get(col)! - 1;
        if (left <= 0) vtextRows.delete(col);
        else vtextRows.set(col, left);
        col++;
      }
      const rowSpan = Math.max(1, parseInt(el.getAttribute("rowspan") || "1", 10) || 1);
      const colSpan = Math.max(1, parseInt(el.getAttribute("colspan") || "1", 10) || 1);
      // Cells marked class="vtext" render vertically, one character per line
      // (the TA journal's KMS note, which already carries per-word blank lines);
      // other cells are tidied normally.
      const cellCls = (el.getAttribute("class") || "").split(/\s+/);
      const isV = cellCls.includes("vtext");
      const isMerge = cellCls.includes("vmerge");
      const text = isV
        ? (el.textContent ?? "").replace(/ +/g, "\n")
        : cellLines(el).join("\n");
      const styles: PdfCellStyle = {};
      const font = el.getAttribute("data-font");
      if (font) styles.font = font;
      const colorHex = el.getAttribute("data-color");
      if (colorHex) styles.textColor = hexToRgb(colorHex);
      if (el.querySelector("strong")) styles.fontStyle = "bold";
      const align = el.getAttribute("data-align");
      if (align === "center") {
        styles.halign = "center";
        styles.valign = "middle";
      } else if (align === "left") {
        styles.halign = "left";
      } else if (align === "right") {
        styles.halign = "right";
      }
      const valign = el.getAttribute("data-valign");
      if (valign === "middle") styles.valign = "middle";
      if (minH && rowSpan === 1) styles.minCellHeight = minH;
      // Only the TA journal's full-column KMS note (many rows) is drawn as an
      // overlay. A 2-row muster merge (REST / NH spanning P/OL + station) is
      // a real autoTable rowspan so the stacked letters sit in one cell.
      const isVSpan = (isV && rowSpan > 2) || (isMerge && rowSpan > 1);
      // A full-column vtext note (the TA journal's KMS note) spans many rows
      // but is emitted as separate empty cells; removing their horizontal
      // borders makes the column render as one merged cell without stray
      // lines crossing the vertical text.
      if (isVSpan) styles.lineWidth = NOTE_CELL_LINE_WIDTH;
      const styled = Object.keys(styles).length > 0 ? { styles } : {};
      if (isVSpan) {
        notes.push({ colIndex: col, text });
        row.push({ content: "", rowSpan: 1, colSpan, ...styled });
        vtextRows.set(col, rowSpan - 1);
        col += colSpan;
      } else {
        const cell: PdfCell =
          rowSpan > 1 || colSpan > 1
            ? { content: text, rowSpan, colSpan, ...styled }
            : Object.keys(styles).length > 0
              ? { content: text, rowSpan: 1, colSpan: 1, ...styled }
              : text;
        if (rowSpan > 1) active.set(col, rowSpan - 1);
        col += colSpan;
        row.push(cell);
      }
    }
    // A row may end before a column still covered by a vtext note (the TA
    // journal's return-leg rows carry no cell after their fifth column). Emit
    // the pending borderless empty cells so autoTable does not synthesize a
    // default-styled cell that draws full borders across the note column.
    // (`active` is deliberately not flushed: real rowspans are tracked by
    // autoTable itself, and adding cells here would shift its raw-row indexing.)
    while (vtextRows.has(col)) {
      row.push({ content: "", rowSpan: 1, colSpan: 1, styles: { halign: "center", valign: "middle", lineWidth: NOTE_CELL_LINE_WIDTH } });
      const left = vtextRows.get(col)! - 1;
      if (left <= 0) vtextRows.delete(col);
      else vtextRows.set(col, left);
      col++;
    }
    body.push(row);
  }
  return { body, notes };
}

/**
 * Draw a vertical note (one line of text per row, e.g. the TA journal's KMS
 * note) down the middle of a table column after the table has been rendered.
 * The note is drawn in full on every page the column appears on, centred
 * within that page's column span, and only when the whole note fits the
 * available space — a page too short to hold it gets no note rather than a
 * clipped fragment, so the note never overflows the column. The column's
 * bottom border is also closed on every page, so the merged column reads as a
 * finished cell at the bottom of each page instead of trailing open.
 */
function drawVtextNotes(
  doc: jsPDF,
  notes: VtextNote[],
  cells: { page: number; col: number; x: number; width: number; top: number; bottom: number }[],
  fontSize: number,
  lineColor: [number, number, number],
  lineWidth: number
) {
  if (!notes.length || !cells.length) return;
  const lineHeight = doc.getLineHeightFactor() * fontSize;
  doc.setFont("helvetica", "normal").setFontSize(fontSize).setTextColor(15, 23, 42);
  for (const note of notes) {
    const colCells = cells.filter((c) => c.col === note.colIndex);
    if (!colCells.length) continue;
    const lines = note.text.split("\n");
    if (!lines.length) continue;
    const noteHeight = (lines.length - 1) * lineHeight;
    const x = colCells[0].x + colCells[0].width / 2;
    // Group the column's cells by page: each page's span runs from the top of
    // its first cell to the bottom of its last, so the note and the closing
    // bottom border are placed per page instead of flowing across pages.
    const byPage = new Map<number, { top: number; bottom: number }>();
    for (const c of colCells) {
      const span = byPage.get(c.page);
      if (span) {
        if (c.top < span.top) span.top = c.top;
        if (c.bottom > span.bottom) span.bottom = c.bottom;
      } else {
        byPage.set(c.page, { top: c.top, bottom: c.bottom });
      }
    }
    for (const page of [...byPage.keys()].sort((a, b) => a - b)) {
      const { top, bottom } = byPage.get(page)!;
      doc.setPage(page);
      // Set the stroke state after switching page: jsPDF writes setDrawColor /
      // setLineWidth into the *current* page's content buffer, so setting them
      // before setPage would bind them to the previous page and leave these
      // lines drawn with a stale/default style on the target page.
      doc.setDrawColor(...lineColor).setLineWidth(lineWidth);
      // The page's span runs from the top of the first body cell to the bottom
      // of the last, so the first body cell's top is the head→body boundary:
      // re-draw the horizontal grid line there for this column, which autotable
      // can drop on a split page (the head has a rowspan cell) and so leave the
      // column's top edge open while every other column stays bordered.
      const first = colCells.find((c) => c.page === page)!;
      doc.line(first.x, first.top, first.x + first.width, first.top);
      // Close the column: the horizontal border at the bottom of every page.
      doc.line(colCells[0].x, bottom, colCells[0].x + colCells[0].width, bottom);
      // The note only when it fits entirely inside this page's column span.
      if (noteHeight <= bottom - top) {
        const start = top + (bottom - top - noteHeight) / 2;
        lines.forEach((line, i) => {
          if (!line) return;
          doc.text(line, x, start + i * lineHeight, { align: "center" });
        });
      }
    }
  }
}

/**
 * Text of a list item with <br/> converted to line breaks, so an item can
 * carry a second line (e.g. "Material/Remarks:"). Other inline elements keep
 * their text on the current line.
 */
function liText(el: HTMLElement): string {
  let out = "";
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? "";
    } else if (node instanceof HTMLElement) {
      out += node.tagName === "BR" ? "\n" : (node.textContent ?? "");
    }
  }
  return out
    .replace(/[ \t]+/g, " ")
    .replace(/\s*([·—])\s*/g, " $1 ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/**
 * Top-level drawable elements for the walker: wrapper divs (cert-head, fp-form,
 * sections…) melt away so their children walk like siblings — only the explicit
 * div.page-break marker survives as an element. Without this, any builder that
 * groups blocks inside a plain <div> renders nothing at all.
 */
function flatKids(parent: Element): Element[] {
  const out: Element[] = [];
  for (const c of Array.from(parent.children)) {
    const tag = c.tagName.toLowerCase();
    const isBreak =
      tag === "div" && (c.className || "").split(/\s+/).includes("page-break");
    if (tag === "div" && !isBreak) out.push(...flatKids(c));
    else out.push(c);
  }
  return out;
}

/**
 * Lines of a cell/paragraph with <br/> honoured as line breaks (nested inline
 * tags contribute their text). Trailing blank lines are dropped; interior
 * blanks survive as intentional spacing.
 */
function cellLines(el: Element): string[] {
  let raw = "";
  const walk = (n: Node): void => {
    if (n.nodeType === Node.TEXT_NODE) raw += n.textContent ?? "";
    else if (n instanceof Element) {
      if (n.tagName === "BR") raw += "\n";
      else Array.from(n.childNodes).forEach(walk);
    }
  };
  Array.from(el.childNodes).forEach(walk);
  const lines = raw.split("\n").map((l) => tidy(l));
  while (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Smallest side margin the PDF will use when a table needs more room than the
 *  default margins allow. */
const MIN_MARGIN = 20;

/**
 * Per-column fit of a table's body cells, measured at the table body font
 * (8·fs): `full` is the widest single-line cell text plus horizontal padding —
 * the column width that lets every cell fit on one line — and `word` is the
 * widest single word plus padding (the narrowest the column can be and still
 * be readable, mirroring autoTable's minReadableWidth).
 */
type ColFit = { full: number; word: number };

/** Walk a table's body rows column-accurately (skipping rowspan/colspan
 *  covered cells) and measure each visible cell's text width. */
function measureBodyColumns(table: Element, doc: jsPDF, fs: number, cellPad: number): Record<number, ColFit> {
  const pad2 = 2 * cellPad;
  const out: Record<number, ColFit> = {};
  const trs = Array.from(table.querySelectorAll("tr"));
  let headCount = 0;
  while (headCount < trs.length && trs[headCount].querySelector("th")) headCount++;
  const active = new Map<number, number>();
  for (const tr of trs.slice(headCount)) {
    const cells = Array.from(tr.querySelectorAll("td"));
    let col = 0;
    for (const el of cells) {
      while (active.has(col)) {
        const left = active.get(col)! - 1;
        if (left <= 0) active.delete(col);
        else active.set(col, left);
        col++;
      }
      const rowSpan = Math.max(1, parseInt(el.getAttribute("rowspan") || "1", 10) || 1);
      const colSpan = Math.max(1, parseInt(el.getAttribute("colspan") || "1", 10) || 1);
      // A colspan cell spans several columns, so its text (e.g. the TA total
      // row) doesn't drive any single column's width — skip measuring it.
      if (colSpan === 1) {
        const cls = (el.getAttribute("class") || "").split(/\s+/);
        const isV = cls.includes("vtext");
        const font = el.getAttribute("data-font") === "rupee" ? "rupee" : "helvetica";
        const bold = el.querySelector("strong") ? "bold" : "normal";
        doc.setFont(font, bold).setFontSize(8 * fs);
        const raw = el.textContent ?? "";
        // vtext cells render one token per line; other cells keep their <br/>
        // line structure (widest line drives the column width).
        const lines = isV
          ? raw.split(/\s+/).filter(Boolean)
          : cellLines(el).filter(Boolean);
        let fullW = 0;
        let wordW = 0;
        for (const line of lines) {
          const w = doc.getTextWidth(line);
          if (w > fullW) fullW = w;
          for (const tok of line.split(/[^\S\u00A0]+/)) {
            const tw = doc.getTextWidth(tok);
            if (tw > wordW) wordW = tw;
          }
        }
        const m = out[col] ?? { full: 0, word: 0 };
        m.full = Math.max(m.full, fullW + pad2);
        m.word = Math.max(m.word, wordW + pad2);
        out[col] = m;
      }
      if (rowSpan > 1) active.set(col, rowSpan - 1);
      col += colSpan;
    }
  }
  return out;
}

/** Extra width added to a measured header word. jsPDF's line-wrapper compares
 *  the sum of the character widths against the column width, which can round
 *  a hair above the same string's getTextWidth() and split the word anyway —
 *  a small buffer keeps e.g. "TRAIN" on one line. */
const HEAD_WORD_BUFFER = 0.5;

/** Walk a table's header rows and measure each header cell's text width in the
 *  bold header font. A fixed column is floored at the header's widest single
 *  word, so a header like "TRAIN NO" never breaks mid-word — it wraps cleanly
 *  to "TRAIN" / "NO" instead of "TRAI" / "N NO". Cells that span several
 *  columns are skipped (their text belongs to no single column). */
function measureHeadColumns(table: Element, doc: jsPDF, fs: number, cellPad: number): Record<number, ColFit> {
  const pad2 = 2 * cellPad;
  const out: Record<number, ColFit> = {};
  const trs = Array.from(table.querySelectorAll("tr"));
  let headCount = 0;
  while (headCount < trs.length && trs[headCount].querySelector("th")) headCount++;
  const active = new Map<number, number>();
  for (const tr of trs.slice(0, headCount)) {
    const cells = Array.from(tr.querySelectorAll("th"));
    let col = 0;
    for (const c of cells) {
      while (active.has(col)) {
        const left = active.get(col)! - 1;
        if (left <= 0) active.delete(col);
        else active.set(col, left);
        col++;
      }
      const rowSpan = Math.max(1, parseInt(c.getAttribute("rowspan") || "1", 10) || 1);
      const colSpan = Math.max(1, parseInt(c.getAttribute("colspan") || "1", 10) || 1);
      if (colSpan === 1) {
        const font = c.getAttribute("data-font") === "rupee" ? "rupee" : "helvetica";
        doc.setFont(font, "bold").setFontSize(8 * fs);
        const lines = cellLines(c).filter(Boolean);
        let fullW = 0;
        let wordW = 0;
        for (const line of lines) {
          const lw = doc.getTextWidth(line);
          if (lw > fullW) fullW = lw;
          for (const tok of line.split(/[^\S\u00A0]+/)) {
            const tw = doc.getTextWidth(tok);
            if (tw > wordW) wordW = tw;
          }
        }
        if (lines.length) {
          fullW += pad2;
          wordW += pad2 + HEAD_WORD_BUFFER;
        }
        const m = out[col] ?? { full: 0, word: 0 };
        m.full = Math.max(m.full, fullW);
        m.word = Math.max(m.word, wordW);
        out[col] = m;
      }
      if (rowSpan > 1) active.set(col, rowSpan - 1);
      col += colSpan;
    }
  }
  return out;
}

/** Per-column reference widths from a table's header: an explicit data-width
 *  or the pinned 72pt for a date column. Columns without either are undefined. */
function headerBaseWidths(trs: Element[], headCount: number): (number | undefined)[] {
  const widths: (number | undefined)[] = [];
  const active = new Map<number, number>();
  for (const r of trs.slice(0, headCount)) {
    const cells = Array.from(r.querySelectorAll("th"));
    let col = 0;
    for (const c of cells) {
      while (active.has(col)) {
        const left = active.get(col)! - 1;
        if (left <= 0) active.delete(col);
        else active.set(col, left);
        col++;
      }
      const rowSpan = Math.max(1, parseInt(c.getAttribute("rowspan") || "1", 10) || 1);
      const colSpan = Math.max(1, parseInt(c.getAttribute("colspan") || "1", 10) || 1);
      if (colSpan === 1) {
        const w = c.getAttribute("data-width");
        const isDate = (c.getAttribute("class") || "").split(/\s+/).includes("date");
        const current = widths[col] ?? 0;
        if (w) widths[col] = Math.max(current, Number(w));
        else if (isDate) widths[col] = Math.max(current, 72);
      }
      if (rowSpan > 1) active.set(col, rowSpan - 1);
      col += colSpan;
    }
  }
  return widths;
}

/**
 * Widest table, in points, at the current font size: a column with a
 * reference width keeps at least that width but grows to hold its body
 * content on one line (`full`); a column without one (the long free-text
 * column, e.g. NATURE OF WORK) reserves its widest word plus MIN_NATURE_COL —
 * the smallest width at which it is still readable. When content-width
 * overrides are provided (fit-on-one-page mode) they replace the reference
 * width so the requirement shrinks with the font. Tables with no fixed-width
 * columns report 0 (autoTable already fits those by wrapping content).
 */
function requiredTableWidth(
  root: Element,
  bodyFit: Map<Element, Record<number, ColFit>>,
  headFit: Map<Element, Record<number, ColFit>>,
  headWidths?: Record<number, number>
): number {
  let widest = 0;
  for (const tbl of Array.from(root.querySelectorAll("table"))) {
    const trs = Array.from(tbl.querySelectorAll("tr"));
    if (!trs.length) continue;
    let headCount = 0;
    while (headCount < trs.length && trs[headCount].querySelector("th")) headCount++;
    if (!headCount) continue;
    const base = headerBaseWidths(trs, headCount);
    if (!base.some((w) => w != null)) continue;
    const fit = bodyFit.get(tbl) ?? {};
    const hf = headFit.get(tbl) ?? {};
    let wrapCols = 0;
    base.forEach((w) => {
      if (w == null) wrapCols++;
    });
    let total = 0;
    base.forEach((w, col) => {
      const f = fit[col];
      const word = Math.max(f?.word ?? 0, hf[col]?.word ?? 0);
      const bw = headWidths ? headWidths[col] : undefined;
      total += w != null
        ? Math.max(bw ?? w, f?.full ?? 0, hf[col]?.word ?? 0)
        : word + (wrapCols === 1 ? MIN_NATURE_COL : 0);
    });
    if (total > widest) widest = total;
  }
  return widest;
}

/**
 * Side margin that fits the widest table on the page. When the required table
 * width exceeds what the default margins leave, the side margins shrink to
 * fit — but never below MIN_MARGIN.
 */
function effectiveMargin(
  root: Element,
  bodyFit: Map<Element, Record<number, ColFit>>,
  headFit: Map<Element, Record<number, ColFit>>,
  pageW: number,
  baseMargin: number,
  headWidths?: Record<number, number>
): number {
  const widest = requiredTableWidth(root, bodyFit, headFit, headWidths);
  if (widest <= 0) return baseMargin;
  const fitted = (pageW - widest) / 2;
  return Math.max(MIN_MARGIN, Math.min(baseMargin, fitted));
}

/**
 * Render the HTML produced by the export builders into a real PDF.
 * We control the markup shape (h1 / h2 / h3 / p / table / ul>li), so a small
 * DOM walk is enough and avoids pulling in a heavyweight rasteriser.
 * `contentSize` is the numeric pt size of the body text (10–96); headings and
 * tables scale relative to it so the whole document stays proportional.
 */
export function buildPdf(
  title: string,
  bodyHtml: string,
  contentSize: number,
  opts: { margin?: number; footer?: boolean; style?: ExportStyle; cellPad?: number; fixedHeader?: boolean; contentWidths?: Record<number, number>; fitMode?: boolean; orientation?: "portrait" | "landscape"; polish?: ExportPolish | null } = {}
): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: opts.orientation ?? "portrait" });
  registerPdfFonts(doc);
  const fs = contentSize / 9;
  // The TA journal's header/footer block — the SOUTH COAST RAILWAY title, the
  // TRAVELLING ALLOWANCE JOURNAL heading, the profile rows and the signature
  // lines — stays at its default size (the size it renders at content size 10).
  // Raising the content-size setting never shrinks or wraps them, and only the
  // table grows; the fixed block also sidesteps the cramped 5pt "Pay" column
  // that the proportional column layout produced at every size. Fit-on-one-page
  // is the exception: the title / heading still scale with the fitted size
  // (keeping them fixed ate ~40pt of vertical room the fit loop could spend on
  // a larger table font), while the cols blocks — profile rows, days summary,
  // signature lines — spread over the whole table width at up to the default
  // size instead of shrinking with the table.
  const headFs = opts.fixedHeader && !opts.fitMode ? DEFAULT_CONTENT_FONT_SIZE / 9 : fs;
  const baseMargin = opts.margin ?? 40;
  const withFooter = opts.footer ?? true;
  // "plain" drops every fill and colour so the report renders as the reference
  // black-and-white layout; "colour" uses the modern indigo / teal palette
  // (or an AI-chosen one when polish is on).
  const plain = opts.style === "plain";
  // AI polish: layout tweaks chosen in real time by the owner's model — see aiExport.ts.
  // Palette is only used for colour exports; plain exports still get padding, column widths,
  // zebra rows, Total-row tint and border style from the same response.
  const pal = !plain && opts.polish?.palette ? paletteOf(opts.polish.palette) : null;
  const exportPal = pal ?? MODERN;
  const INK: [number, number, number] = plain ? [0, 0, 0] : exportPal.ink;
  const ACCENT: [number, number, number] = plain ? [0, 0, 0] : exportPal.accent;
  const HEAD_FILL: [number, number, number] = plain ? [255, 255, 255] : exportPal.head;
  const HEAD_TXT: [number, number, number] = plain ? [0, 0, 0] : exportPal.headText;
  const cellPad = opts.polish?.cellPadding ?? opts.cellPad ?? (plain ? 4 : 5);
  const pageW = doc.internal.pageSize.getWidth();

  const parsed = new DOMParser().parseFromString(`<div>${bodyHtml}</div>`, "text/html");
  const root = parsed.body.firstElementChild;
  if (!root) return doc;

  // Pre-measure every table's body cells once: `full` is the width that lets a
  // column's content sit on one line, `word` the width of its widest word. A
  // fixed column then keeps at least its reference width but never goes narrower
  // than its content, so the dates / train numbers / times / stations in the
  // Diary and TA Journal stay on a single line even when the text size is
  // raised. Header cells are measured too, so a header word (e.g. "TRAIN" in
  // "TRAIN NO") never gets split mid-word. The widest table also decides the
  // side margins: when it needs more room than the default margins allow, the
  // margins shrink down to MIN_MARGIN.
  const bodyFit = new Map<Element, Record<number, ColFit>>();
  const headFit = new Map<Element, Record<number, ColFit>>();
  for (const tbl of Array.from(root.querySelectorAll("table"))) {
    bodyFit.set(tbl, measureBodyColumns(tbl, doc, fs, cellPad));
    headFit.set(tbl, measureHeadColumns(tbl, doc, fs, cellPad));
  }
  doc.setFont("helvetica", "normal").setFontSize(8 * fs);
    const margin = effectiveMargin(root, bodyFit, headFit, pageW, baseMargin, opts.contentWidths);
  const maxW = pageW - margin * 2;
  let y = margin;
  // Column segments (x start + drawn width) of the last "cols" paragraph, so a
  // following signature-labels paragraph can centre each label over the line
  // drawn just above it.
  let lastColsSegs: { x: number; w: number }[] | null = null;
  // Scale the most recent cols block settled in fit mode, so a following
  // signature-labels paragraph draws its labels at the same size as the lines.
  let lastColsK: number | null = null;
  // AI column widths apply to the main (first) table only.
  let aiWidthsUsed = false;

  const pageBreak = (needed: number) => {
    if (y + needed > doc.internal.pageSize.getHeight() - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const els = flatKids(root);
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    const next = els[i + 1];
    const nextIsTable = next?.tagName?.toLowerCase() === "table";
    const tag = el.tagName.toLowerCase();
    const text = tidy(el.textContent ?? "");

    // Explicit page-break marker (the diary's two-page layout): start a fresh
    // page so the second half of the month begins at the top of page 2.
    if (tag === "div" && (el.className || "").split(/\s+/).includes("page-break")) {
      doc.addPage();
      y = margin;
      continue;
    }

    if (tag === "h1") {
      pageBreak(38 * headFs);
      doc.setFont("helvetica", "bold").setTextColor(...INK);
      // The title stays on a single line — when it would wrap (e.g. a long
      // "DIARY OF SRI … FOR THE MONTH OF …"), shrink the heading font until it
      // fits the printable width. A right-hand note (the TA Journal's "In lieu
      // of G.A.31") reserves room on the baseline so the heading never crowds it.
      const rightNote = el.getAttribute("data-right-note");
      // Reserve just enough room for the right-hand note at its own size plus a
      // gap, so a wide heading never slides under it at large text sizes.
      let headingW = maxW;
      let noteW = 0;
      if (rightNote) {
        doc.setFont("helvetica", "normal").setFontSize(8 * headFs);
        noteW = doc.getTextWidth(rightNote) + 16;
        headingW = maxW - noteW;
      }
      let headingSize = 15 * headFs;
      let tw = 0;
      if (text) {
        // Measure at the real base size — otherwise getTextWidth reports the
        // previous/default size and the shrink factor comes out too big, so a
        // long heading still wraps onto a second line.
        doc.setFont("helvetica", "bold").setFontSize(headingSize);
        tw = doc.getTextWidth(text);
        if (tw > headingW) headingSize = Math.max(5, headingSize * (headingW / tw) * 0.98);
      }
      doc.setFontSize(headingSize);
      const lines = doc.splitTextToSize(text, maxW) as string[];
      // Centered headings (e.g. the TA Journal header) are centred on the page,
      // except when a right-hand note is present and the heading would reach it
      // — then the heading is pulled left so the two never overlap. Other
      // headings stay left-aligned at the margin.
      const centered = el.className.includes("centered");
      let centerX = centered ? pageW / 2 : margin;
      if (centered && rightNote && text) {
        const drawnW = Math.min(tw, headingW);
        const noteLeft = pageW - margin - noteW;
        if (pageW / 2 + drawnW / 2 > noteLeft) centerX = noteLeft - drawnW / 2;
      }
      doc.text(lines, centerX, y, centered ? { align: "center" } : undefined);
      // A right-hand note on the title's baseline (the TA Journal's "In lieu of
      // G.A.31"), drawn small and light so it never competes with the heading.
      if (rightNote) {
        doc.setFont("helvetica", "normal").setFontSize(8 * headFs).setTextColor(plain ? 15 : 30, 23, 59);
        doc.text(rightNote, pageW - margin, y, { align: "right" });
        doc.setFont("helvetica", "bold").setFontSize(headingSize).setTextColor(...INK);
      }
      const tight = el.className.includes("tight");
      y += lines.length * (tight ? 14 * headFs : 18 * headFs) + (tight ? 2 : 4);
      doc.setDrawColor(...(plain ? INK : ACCENT)).setLineWidth(plain ? 0.75 : 2.2).line(margin, y, pageW - margin, y);
      y += 14;
    } else if (tag === "h2") {
      pageBreak(30 * headFs);
      doc.setFont("helvetica", "bold").setFontSize(11 * headFs).setTextColor(...ACCENT);
      const lines = doc.splitTextToSize(text, maxW) as string[];
      const centered = el.className.includes("centered");
      doc.text(lines, centered ? pageW / 2 : margin, y, centered ? { align: "center" } : undefined);
      // A heading sits right above the table under it, leaving a small visible
      // gap (~4pt) between the glyphs and the table border; otherwise keep
      // normal line spacing for whatever follows (e.g. another heading, which
      // needs room for its ascenders).
      const size = 11 * headFs;
      y += nextIsTable
        ? (lines.length - 1) * (1.15 * size) + 0.21 * size + 4
        : lines.length * (1.15 * size);
    } else if (tag === "h3") {
      pageBreak(24 * fs);
      doc.setFont("helvetica", "bold").setFontSize(9.5 * fs).setTextColor(...INK);
      const lines = doc.splitTextToSize(text, maxW) as string[];
      doc.text(lines, margin, y);
      const size = 9.5 * fs;
      y += nextIsTable
        ? (lines.length - 1) * (1.15 * size) + 0.21 * size + 4
        : lines.length * (1.15 * size);
    } else if (tag === "p") {
      const cls = el.className;
      // A "rule" paragraph draws a horizontal line across the content width
      // (the rule under the foot plate form's heading block).
      if (cls.includes("rule")) {
        pageBreak(10);
        doc.setDrawColor(...(plain ? INK : exportPal.line)).setLineWidth(plain ? 1 : 0.8);
        doc.line(margin, y, pageW - margin, y);
        doc.setLineWidth(GRID_LINE_WIDTH);
        y += 10;
        continue;
      }
      if (!text) continue;
      // A "cols" paragraph renders its <span> children at fixed column offsets
      // (from data-cols="40,200,...") — used by the TA Journal header info
      // block and the days summary, where the reference sheet aligns columns.
      const colsAttr = el.getAttribute("data-cols");
      if (cls.includes("cols") && colsAttr) {
        // A cols paragraph may open with extra blank space (the TA signature
        // lines leave room for the handwritten signature above them).
        y += Number(el.getAttribute("data-space-top")) || 0;
        const offsets = colsAttr.split(",").map((s) => Number(s.trim()) || 0);
        const gap = 8;
        const right = pageW - margin;
        // Fit-on-one-page spreads these blocks (profile rows, days summary,
        // signature lines) over the whole table width instead of shrinking
        // them with the fitted table: the scale is the largest that keeps
        // every value on one line inside the table, capped at the default
        // size — the font only grows while nothing wraps and the columns keep
        // their clearance. The fixed layout (manual / two-page exports) draws
        // at one base size and lets only the offsets shrink.
        const fitSpread = !!opts.fitMode;
        const blockK = fitSpread ? (lastColsK ?? 1) : headFs;
        const baseSize = 9 * blockK;
        doc.setFont("helvetica", "normal").setFontSize(baseSize).setTextColor(15, 23, 42);

        // A "cols sigs" paragraph (the TA Journal's signature block) centres
        // each label over the underline drawn by the preceding cols paragraph.
        // When a label is wider than its line it is still centred on the line's
        // midpoint — never left-aligned to the line — so the line stays in the
        // middle of the label; the label is pulled back only if it would cross
        // the page margins.
        const sigs = cls.split(/\s+/).includes("sigs");
        if (sigs) {
          pageBreak(22 * blockK);
          const spans = Array.from(el.querySelectorAll("span")).map((s) => tidy(s.textContent ?? ""));
          spans.forEach((t, i) => {
            if (!t) return;
            const w = doc.getTextWidth(t);
            const seg = lastColsSegs ? lastColsSegs[i] : undefined;
            const x = seg
              ? Math.max(margin, Math.min(seg.x + (seg.w - w) / 2, right - w))
              : Math.max(margin, Math.min(margin + (offsets[i] ?? 0), right - w));
            doc.text(t, x, y);
          });
          y += 13 * blockK + 4;
          continue;
        }

        // Consecutive cols paragraphs that share data-cols are laid out as one
        // block: the column positions come from the widest value in each column
        // across the whole block, so vertically matching fields (the two TA
        // Journal profile lines) start at the same x on every line.
        const group: Element[] = [el];
        while (i + 1 < els.length) {
          const nxt = els[i + 1];
          const nxtCls = nxt.className || "";
          if (
            nxt.tagName.toLowerCase() === "p" &&
            nxt.getAttribute("data-cols") === colsAttr &&
            nxtCls.includes("cols") &&
            !nxtCls.split(/\s+/).includes("sigs")
          ) {
            group.push(nxt);
            i++;
          } else break;
        }
        const rows = group.map((g) => Array.from(g.querySelectorAll("span")).map((s) => tidy(s.textContent ?? "")));
        const nCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
        // A signature-labels paragraph following this one and sharing data-cols
        // centres its labels over the lines drawn here — reserve room for the
        // widest label so those lines sit far enough left for a centred label
        // to stay on the page.
        const nxtEl = els[i + 1];
        const sigSpans: string[] = [];
        if (
          nxtEl &&
          nxtEl.tagName.toLowerCase() === "p" &&
          (nxtEl.className || "").split(/\s+/).includes("sigs") &&
          nxtEl.getAttribute("data-cols") === colsAttr
        ) {
          Array.from(nxtEl.querySelectorAll("span")).forEach((s) => sigSpans.push(tidy(s.textContent ?? "")));
        }
        // Width of what the block draws in each column at a given scale. The
        // fit layout grows the text together with the offsets, so the widths
        // are re-measured while the scale is searched; the fixed layout draws
        // at one base size, so a single measurement suffices.
        const widthsAt = (k: number) => {
          doc.setFont("helvetica", "normal").setFontSize(9 * k);
          const dw = Array.from({ length: nCols }, (_, c) =>
            rows.reduce((m, r) => Math.max(m, r[c] ? doc.getTextWidth(r[c]) : 0), 0)
          );
          const cw = dw.slice();
          if (sigSpans.length)
            sigSpans.forEach((t, c) => {
              if (t) cw[c] = Math.max(cw[c] ?? 0, doc.getTextWidth(t));
            });
          return { dw, cw };
        };
        // Column positions reserve the widest of the drawn content and the
        // signature labels, but lastColsSegs keeps the actual drawn width so
        // the centring uses the real line.
        const lastOffset = offsets[offsets.length - 1] ?? 0;
        // Every value renders on one line — never wrapped. Columns start at
        // their reference offsets scaled by k; when a column would run over
        // its neighbour it is pushed right, and if the last column would pass
        // the table edge the spacing shrinks until everything still ends at
        // the right margin. The fit layout caps k at the default size, so the
        // block only gets roomier — it never grows past the reference layout.
        const kMax = lastOffset > 0 ? Math.min(fitSpread ? 1 : headFs, maxW / lastOffset) : fitSpread ? 1 : headFs;
        const place = (k: number, colW: number[]) => {
          const xs: number[] = [];
          for (let c = 0; c < offsets.length; c++) {
            const natural = margin + offsets[c] * k;
            xs.push(c === 0 ? natural : Math.max(natural, xs[c - 1] + colW[c - 1] + gap));
          }
          return xs;
        };
        const fits = (xs: number[], colW: number[]) =>
          xs.length === 0 || xs[xs.length - 1] + (colW[colW.length - 1] ?? 0) <= right;
        const fixed = fitSpread ? null : widthsAt(headFs);
        // Largest k in [0, kMax] that still fits the widest (last) column on the
        // page; column positions are monotonic in k, so binary search applies.
        let lo = 0;
        let hi = kMax;
        for (let it = 0; it < 40; it++) {
          const mid = (lo + hi) / 2;
          const w = fitSpread ? widthsAt(mid) : fixed!;
          if (fits(place(mid, w.cw), w.cw)) lo = mid;
          else hi = mid;
        }
        const found = fitSpread ? widthsAt(lo) : fixed!;
        const cols = place(lo, found.cw);
        lastColsSegs = cols.map((x, c) => ({ x, w: found.dw[c] ?? 0 }));
        if (fitSpread) lastColsK = lo;
        const stepK = fitSpread ? lo : headFs;
        const renderSize = fitSpread ? 9 * lo : 9 * headFs;
        rows.forEach((row) => {
          pageBreak(22 * stepK);
          doc.setFont("helvetica", "normal").setFontSize(renderSize).setTextColor(15, 23, 42);
          row.forEach((t, c) => {
            if (!t) return;
            doc.text(t, cols[c] ?? margin, y);
          });
          y += 13 * stepK + 4;
        });
        continue;
      }
      // <br/> inside a paragraph starts a new line (our builders use it for
      // multi-line blocks like the TO/Through address); a "centered" class
      // centres the paragraph like a centered heading.
      const paraText = el.querySelector("br") ? cellLines(el).join("\n") : text;
      const centeredP = cls.includes("centered");
      const left = Number(el.getAttribute("data-left")) || 0;
      const meta = cls.includes("meta") || cls.includes("empty");
      const right = cls.includes("right");
      const rightPad = right ? Number(el.getAttribute("data-right-pad")) || 0 : 0;
      const bold = el.querySelector("strong") ? "bold" : "normal";
      const spaceTop = Number(el.getAttribute("data-space-top")) || 0;
      const availW = right ? maxW - rightPad : maxW - left;
      // In the fit-on-one-page TA Journal the certification line spans the
      // whole table width on one line: use the largest size (at most the
      // default) that fits it without wrapping. It is the only block that may
      // wrap at all, so this is a best-effort stretch, not a hard guarantee.
      let paraSize = (Number(el.getAttribute("data-size")) || 9) * headFs;
      if (opts.fitMode && meta && !right && cls.includes("nocaps")) {
        // Largest size (at most the default) that still keeps the line on a
        // single line across the full table width. splitTextToSize is the
        // ground truth for wrapping, so bisect with it.
        doc.setFont("helvetica", "italic");
        const oneLine = (size: number) => {
          doc.setFontSize(size);
          return (doc.splitTextToSize(paraText, availW) as string[]).length === 1;
        };
        let lo = 1;
        let hi = 9;
        if (oneLine(9)) lo = 9;
        else
          for (let it = 0; it < 24; it++) {
            const mid = (lo + hi) / 2;
            if (oneLine(mid)) lo = mid;
            else hi = mid;
          }
        paraSize = lo;
      }
      doc.setFont("helvetica", meta ? "italic" : bold).setFontSize(paraSize);
      if (meta) doc.setTextColor(plain ? 15 : GREY[0], 23, 42);
      else doc.setTextColor(15, 23, 42);
      const lines = doc.splitTextToSize(paraText, availW) as string[];
      // Keep-together: plain paragraphs have no guard of their own, so a
      // Repairs-Required list walked past the bottom margin and the space-top
      // bump threw the signature block fully off-page (sep-26 report). Hop to
      // a fresh page when the paragraph as drawn would not fit — unless it
      // couldn't fit a fresh page either (then draw in place, as before).
      const estH = spaceTop + lines.length * (12 * (paraSize / 9)) + 8;
      if (estH < (doc.internal.pageSize.getHeight() - margin) * 0.9) pageBreak(estH);
      y += spaceTop;
      doc.text(
        lines,
        right
          ? pageW - margin - rightPad
          : centeredP
            ? pageW / 2
            : margin + left,
        y,
        right ? { align: "right" } : centeredP ? { align: "center" } : undefined
      );
      // Underline support for a single <u>word</u> inside a paragraph (the TA
      // certification line): locate the word on its wrapped line and draw a
      // short rule beneath it, tracking jsPDF's per-line baseline spacing.
      const uEl = el.querySelector("u");
      if (uEl) {
        const uText = tidy(uEl.textContent ?? "");
        const lineIdx = lines.findIndex((l) => l.includes(uText));
        if (lineIdx >= 0) {
          const line = lines[lineIdx];
          const baseline = y + lineIdx * (1.15 * paraSize);
          const w = doc.getTextWidth(uText);
          const x = right
            ? pageW - margin - rightPad - doc.getTextWidth(line.slice(line.indexOf(uText)))
            : margin + left + doc.getTextWidth(line.slice(0, line.indexOf(uText)));
          doc.setDrawColor(...INK).setLineWidth(0.7).line(x, baseline + 1.4, x + w, baseline + 1.4);
        }
      }
      y += lines.length * (12 * (paraSize / 9)) + 8;
    } else if (tag === "ul") {
      for (const li of Array.from(el.children)) {
        const parts = liText(li as HTMLElement).split("\n").filter((p) => p.trim());
        if (parts.length === 0) continue;
        pageBreak(20 * fs);
        doc.setFont("helvetica", "normal").setFontSize(9 * fs).setTextColor(15, 23, 42);
        const first = doc.splitTextToSize("•  " + parts[0], maxW - 10) as string[];
        doc.text(first, margin + 8, y);
        y += first.length * (12 * fs) + 3;
        for (const extra of parts.slice(1)) {
          pageBreak(20 * fs);
          const lines = doc.splitTextToSize(extra, maxW - 10) as string[];
          doc.text(lines, margin + 20, y);
          y += lines.length * (12 * fs) + 3;
        }
      }
      y += 16;
    } else if (tag === "img" && (el.className || "").split(/\s+/).includes("sigimg")) {
      // A signature image embedded above the matching signature / designation
      // line (PDF only — Word/Excel drop <img>). Centre comes from data-anchor:
      // "center" for the bottom-line reports, "col:<n>" to sit over the Nth
      // column of the preceding TA signature-lines block (the claiming-TA slot).
      const dataUrl = el.getAttribute("src") || "";
      const w0 = Number(el.getAttribute("data-w")) || 0;
      const h0 = Number(el.getAttribute("data-h")) || 0;
      const b64 = dataUrl.split(",")[1];
      if (b64 && w0 > 0 && h0 > 0) {
        const boxW = 132;
        const boxH = 46;
        let s = Math.min(boxW / w0, boxH / h0);
        const anchor = el.getAttribute("data-anchor") || "center";
        let centerX = pageW / 2;
        let maxRight = pageW - margin;
        if (anchor.startsWith("col:")) {
          const seg = lastColsSegs?.[Number(anchor.slice(4))];
          if (seg) centerX = seg.x + seg.w / 2;
        } else if (anchor === "right") {
          // Centre over the right-hand designation line drawn just below.
          // Cap width around the label so a wide signature image doesn't get
          // pushed left of the designation's midpoint when pad === 0.
          const label = el.getAttribute("data-anchor-text") || "";
          const pad = Number(el.getAttribute("data-anchor-pad")) || 0;
          if (label) {
            doc.setFont("helvetica", "bold").setFontSize(9 * headFs);
            const labelW = doc.getTextWidth(label);
            centerX = pageW - margin - pad - labelW / 2;
            const maxCenteredW = Math.max(labelW + 2 * pad + 16, 68);
            s = Math.min(s, maxCenteredW / w0);
            maxRight = Math.min(pageW - 8, pageW - margin + 12);
          } else {
            centerX = pageW - margin - pad - boxW / 2;
          }
        }
        const dw = w0 * s;
        const dh = h0 * s;
        centerX = Math.max(margin + dw / 2, Math.min(maxRight - dw / 2, centerX));
        const spaceTop = Number(el.getAttribute("data-space-top")) || 0;
        // "right" keeps the designation line under the signature; reserve a
        // little more so the pair never splits across a page boundary.
        pageBreak(spaceTop + dh + (anchor === "right" ? 26 : 12));
        y += spaceTop;
        const fmt = /image\/(jpeg|jpg)/.test(dataUrl) ? "JPEG" : "PNG";
        doc.addImage(b64, fmt, centerX - dw / 2, y, dw, dh);
        y += dh + 10;
      }
    } else if (tag === "table") {
      // A table can open with extra blank space above it (the muster sheet
      // sits a third of the page down like the office sample, leaving room
      // for the file header / stamp above the sheet).
      y += Number(el.getAttribute("data-space-top")) || 0;
      const allRows = Array.from(el.querySelectorAll("tr"));
      if (!allRows.length) continue;
      // Consecutive leading <tr> rows whose cells are <th> form the header
      // (the TA Journal uses a two-tier header with rowspan/colspan merges).
      let headCount = 0;
      while (headCount < allRows.length && allRows[headCount].querySelector("th")) headCount++;
      const headRows = allRows.slice(0, headCount);
      const bodyRows = allRows.slice(headCount);
      const hasHead = headRows.length > 0;

      type HeadCell = { content: string; rowSpan: number; colSpan: number; colIndex: number; el: Element };
      const headCells: HeadCell[][] = [];
      const activeSpan = new Map<number, number>();
      for (const tr of headRows) {
        const cells = Array.from(tr.querySelectorAll("th"));
        const row: HeadCell[] = [];
        let col = 0;
        for (const c of cells) {
          while (activeSpan.has(col)) {
            const left = activeSpan.get(col)! - 1;
            if (left <= 0) activeSpan.delete(col);
            else activeSpan.set(col, left);
            col++;
          }
          const rowSpan = Math.max(1, parseInt(c.getAttribute("rowspan") || "1", 10) || 1);
          const colSpan = Math.max(1, parseInt(c.getAttribute("colspan") || "1", 10) || 1);
          row.push({ content: cellLines(c).filter(Boolean).join("\n"), rowSpan, colSpan, colIndex: col, el: c });
          if (rowSpan > 1) activeSpan.set(col, rowSpan - 1);
          col += colSpan;
        }
        headCells.push(row);
      }

      // Per-column width / alignment from the header cells' data-width and
      // data-align (single-column cells only — a colspan cell carries its own
      // styles instead, so a merged "TIME" label can stay centred across the
      // two timing columns).
      type ColStyle = {
        cellWidth?: number;
        halign?: "left" | "center" | "right";
        valign?: "top" | "middle" | "bottom";
      };
      const columnStyles: Record<number, ColStyle> = {};
      const fit = bodyFit.get(el) ?? {};
      const hf = headFit.get(el) ?? {};
      for (const row of headCells) {
        for (const c of row) {
          const w = c.el.getAttribute("data-width");
          const a = c.el.getAttribute("data-align");
          const entry: ColStyle = { ...columnStyles[c.colIndex] };
           if (w && c.colSpan === 1) {
            // Keep the reference width but never narrower than the column's body
            // content or the header's widest word, so the dates / times / train
            // numbers / stations stay on a single line and a header like
            // "TRAIN NO" wraps between words instead of mid-word, even when the
            // text size is increased.
            // In fit-on-one-page mode, content-width overrides (measured at the
            // current reduced font size) replace the fixed data-width so columns
            // shrink with the text and cells don't end up with excess space.
             const cw = opts.contentWidths?.[c.colIndex];
              let cellW = Math.max(
                cw ?? Number(w),
                fit[c.colIndex]?.full ?? (cw ?? Number(w)),
                hf[c.colIndex]?.word ?? 0
              );
              entry.cellWidth = cellW;
          }
          if (a === "center" && c.colSpan === 1) {
            entry.halign = "center";
            entry.valign = "middle";
          }
          columnStyles[c.colIndex] = entry;
        }
      }

      // Headless tables (the muster's all-td grid) can pin widths from their
      // body cells too: walk the body rows column-accurately and take the
      // first data-width seen per column.
      if (!hasHead) {
        const activeW = new Map<number, number>();
        for (const tr of bodyRows) {
          const cells = Array.from(tr.querySelectorAll("td"));
          let col = 0;
          for (const c of cells) {
            while (activeW.has(col)) {
              const left = activeW.get(col)! - 1;
              if (left <= 0) activeW.delete(col);
              else activeW.set(col, left);
              col++;
            }
            const rowSpan = Math.max(1, parseInt(c.getAttribute("rowspan") || "1", 10) || 1);
            const colSpan = Math.max(1, parseInt(c.getAttribute("colspan") || "1", 10) || 1);
            const w = c.getAttribute("data-width");
            if (w && columnStyles[col]?.cellWidth == null) {
              // The pinned width alone, no content floor: the muster's
              // "AMC NO" header wraps to two lines like the office sample
              // instead of widening its column.
              columnStyles[col] = {
                ...columnStyles[col],
                cellWidth: opts.contentWidths?.[col] ?? Number(w),
              };
            }
            if (rowSpan > 1) activeW.set(col, rowSpan - 1);
            col += colSpan;
          }
        }
      }

      // A fixed-width "date" column (cells marked class="date") keeps dates on
      // one line instead of wrapping in a proportionally-narrow column.
      let dateCol: number | null = null;
      outer: for (const row of headCells) {
        for (const c of row) {
          if ((c.el.getAttribute("class") || "").split(/\s+/).includes("date")) {
            dateCol = c.colIndex;
            break outer;
          }
        }
      }
      if (dateCol === null) {
        for (const r of bodyRows) {
          const marked = r.querySelector("td.date");
          if (marked) {
            dateCol = Array.from(r.querySelectorAll("td")).indexOf(marked as HTMLTableCellElement);
            break;
          }
        }
      }
      if (dateCol !== null && !columnStyles[dateCol]?.cellWidth) {
        columnStyles[dateCol] = {
          ...(columnStyles[dateCol] ?? {}),
          cellWidth: Math.max(72, fit[dateCol]?.full ?? 72, hf[dateCol]?.word ?? 0),
        };
      }

      // Leftover-width handling for tables with pinned columns (no AI widths).
      // When every column is pinned (the muster's day grid) the pinned widths
      // are scaled so the table spans the printable width exactly — the
      // signature block right-aligns to that same edge, so the sheet stays one
      // coherent block instead of the signature overhanging a narrower table.
      // Otherwise (diary / TA journal) fit mode hands the spare room to the
      // one unpinned column (NATURE OF WORK). DATE / TRAIN / TIME stay at
      // content width so they never grow wider than their text.
      if (!opts.polish?.columnWidths) {
        const avail = pageW - 2 * margin;
        const pinned: Record<number, number> = {};
        for (const [col, st] of Object.entries(columnStyles)) {
          if (typeof st.cellWidth === "number") pinned[Number(col)] = st.cellWidth;
        }
        let colCount = 0;
        for (const row of headCells) {
          for (const c of row) colCount = Math.max(colCount, c.colIndex + c.colSpan);
        }
        if (!colCount) {
          colCount = Math.max(0, ...bodyRows.map((r) => r.querySelectorAll("td").length));
        }
        const wrapCols: number[] = [];
        for (let i = 0; i < colCount; i++) {
          if (pinned[i] == null) wrapCols.push(i);
        }
        const wrapCol = wrapCols.length === 1 ? wrapCols[0] : undefined;
        const allPinned = colCount > 0 && wrapCol == null && Object.keys(pinned).length >= colCount;
        const centered = el.hasAttribute("data-center");
        if (!centered && Object.keys(pinned).length > 0 && (allPinned || (opts.fitMode && wrapCol != null))) {
          const next = fitLeftoverWidths(pinned, allPinned ? undefined : wrapCol, avail);
          for (const [col, w] of Object.entries(next)) {
            const i = Number(col);
            columnStyles[i] = { ...(columnStyles[i] ?? {}), cellWidth: w };
          }
        }
      }

      // AI polish (main table only): the model's column percentages decide how
      // the printable width is shared. Each fixed column keeps at least the
      // width that holds its content on one line (dates / times / train
      // numbers / stations never wrap), and the single reference-less column
      // (the long free text, e.g. NATURE OF WORK) keeps at least its widest
      // word and MIN_NATURE_COL. Whatever slack is left is distributed exactly
      // in the model's proportions. The final widths always sum to the
      // available width, so no model reply can run the table past the page
      // edge; only as a last resort (font so large that even the one-line
      // minimums exceed the page) do fixed columns yield back toward their
      // widest word before the whole row is scaled to fit.
      if (opts.polish?.columnWidths && !aiWidthsUsed) {
        aiWidthsUsed = true;
        const pcts = opts.polish.columnWidths;
        const avail = pageW - 2 * margin;
        const wordMin: number[] = [];
        const bases: number[] = [];
        let wrapCol = -1;
        for (let i = 0; i < pcts.length; i++) {
          const word = Math.max(fit[i]?.word ?? 0, hf[i]?.word ?? 0);
          wordMin[i] = word;
          const cw = typeof columnStyles[i]?.cellWidth === "number" ? columnStyles[i]!.cellWidth : undefined;
          if (cw === undefined) wrapCol = i;
          bases[i] = Math.max(cw ?? word, word);
        }
        if (wrapCol >= 0) bases[wrapCol] = Math.max(bases[wrapCol], MIN_NATURE_COL);
        let widthSum = bases.reduce((a, b) => a + b, 0);
        let pass = 0;
        while (widthSum > avail && pass < 4) {
          pass++;
          const flexSum = bases.reduce((a, b, i) => a + Math.max(0, b - wordMin[i]), 0);
          if (flexSum <= 0) break;
          const take = Math.min(widthSum - avail, flexSum);
          for (let i = 0; i < bases.length; i++) {
            const over = bases[i] - wordMin[i];
            if (over > 0) bases[i] -= (take * over) / flexSum;
          }
          widthSum = bases.reduce((a, b) => a + b, 0);
        }
        if (widthSum > avail) {
          const k = avail / widthSum;
          for (let i = 0; i < bases.length; i++) bases[i] *= k;
          widthSum = avail;
        }
        const slack = avail - widthSum;
        for (let i = 0; i < pcts.length; i++) {
          const entry: ColStyle = { ...(columnStyles[i] ?? {}) };
          entry.cellWidth = bases[i] + (pcts[i] / 100) * slack;
          columnStyles[i] = entry;
        }
      }

      const head: { content: string; rowSpan?: number; colSpan?: number; styles?: ColStyle }[][] | undefined =
        hasHead
          ? headCells.map((row) =>
              row.map((c) => {
                const cell: { content: string; rowSpan?: number; colSpan?: number; styles?: ColStyle } = {
                  content: c.content,
                };
                if (c.rowSpan > 1) cell.rowSpan = c.rowSpan;
                if (c.colSpan > 1) cell.colSpan = c.colSpan;
                if (c.el.getAttribute("data-align") === "center") {
                  cell.styles = { halign: "center", valign: "middle" };
                }
                return cell;
              })
            )
          : undefined;
      const { body, notes } = parseTableBody(bodyRows);
          // Colour exports tint closing Total / Grand Total rows (the first
          // non-empty cell carries the word "total"). AI polish can turn that
          // off; plain exports never tint.
          let totalRows: number[] = [];
          if (!plain && (opts.polish?.highlightTotals ?? true)) {
            totalRows = body
              .map((row, i) => {
                const first = row.find((c) => (typeof c === "string" ? c : c.content).trim());
                if (!first) return -1;
                return /\btotal\b/i.test(typeof first === "string" ? first : first.content) ? i : -1;
              })
              .filter((i) => i >= 0);
          }
      // Capture the drawn geometry of every vtext column cell so the vertical
      // note can be drawn over it after the table (see drawVtextNotes).
      const vtextCols = new Set(notes.map((n) => n.colIndex));
      const vtextCells: { page: number; col: number; x: number; width: number; top: number; bottom: number }[] = [];
      const didDrawCell = notes.length
        ? (data: {
            section?: string;
            column: { index: number };
            cell: { x: number; width: number; y: number; height: number };
          }) => {
            if (data.section !== "body" || !vtextCols.has(data.column.index)) return;
            // autoTable's cached `data.table.pageNumber` counts only the pages
            // it added itself — a page inserted by the caller beforehand (the
            // two-page layout's explicit break) is invisible to it, so the
            // second half's cells would all report page 1 and its note would
            // be drawn over the first page. Read the page the cell is actually
            // being drawn on instead.
            vtextCells.push({
              page: (doc.internal as any).getCurrentPageInfo().pageNumber,
              col: data.column.index,
              x: data.cell.x,
              width: data.cell.width,
              top: data.cell.y,
              bottom: data.cell.y + data.cell.height,
            });
          }
        : undefined;
      const isCentered = el.hasAttribute("data-center");
      let tMarginL = margin;
      let tMarginR = margin;
      if (isCentered) {
        let totalW = 0;
        for (const st of Object.values(columnStyles)) {
          if (typeof st.cellWidth === "number") totalW += st.cellWidth;
        }
        if (totalW > 0 && totalW < maxW) {
          const offset = (maxW - totalW) / 2;
          tMarginL = margin + offset;
          tMarginR = margin + offset;
        }
      }
      autoTable(doc, {
        head,
        body,
        startY: y,
        margin: { left: tMarginL, right: tMarginR },
        styles: {
          fontSize: 8 * fs,
          cellPadding: cellPad,
          overflow: "linebreak",
          textColor: [15, 23, 42],
          lineColor: plain ? INK : exportPal.line,
          // data-valign="middle" on the table centres every cell's words in
          // its box (the foot plate form's boxed answers, like the sample).
          ...(el.getAttribute("data-valign") === "middle" ? { valign: "middle" as const } : {}),
          ...(opts.polish && opts.polish.borders === "none" ? {} : { lineWidth: GRID_LINE_WIDTH }),
        },
        headStyles: {
          fillColor: HEAD_FILL,
          textColor: HEAD_TXT,
          fontStyle: "bold",
          ...(opts.polish && opts.polish.borders === "none"
            ? {}
            : { lineWidth: GRID_LINE_WIDTH, ...(plain ? { lineColor: INK } : {}) }),
        },
          ...(plain
            ? {}
            : opts.polish && !opts.polish.zebra
              ? {}
              : { alternateRowStyles: { fillColor: exportPal.zebra } }),
        // AI "none" borders drop the internal grid; the modern default keeps a
        // restrained grid so dense operational reports remain easy to scan.
        theme: opts.polish && opts.polish.borders === "none" ? "plain" : "grid",
        ...(totalRows.length
          ? {
              didParseCell: (data: { section: string; row: { index: number }; cell: { styles: { fillColor?: unknown } } }) => {
                if (data.section === "body" && totalRows.includes(data.row.index)) {
                  data.cell.styles.fillColor = exportPal.total;
                }
              },
            }
          : {}),
        // Never split a row across pages: a day's movements (or the TOTAL row)
        // moves whole to the next page instead of leaving a fragment behind.
        rowPageBreak: "avoid",
        columnStyles: Object.keys(columnStyles).length ? columnStyles : undefined,
        ...(didDrawCell ? { didDrawCell } : {}),
      });
      const last = (doc as unknown as {
        lastAutoTable?: { finalY: number; startY: number; pageNumber?: number; startPageNumber?: number };
      }).lastAutoTable;
      // Close the KMS column and repeat its note per page (see drawVtextNotes).
      // The closing line matches the table's grid: grey in the colour export,
      // black ink in the plain export.
      drawVtextNotes(doc, notes, vtextCells, 8 * fs, plain ? INK : exportPal.line, GRID_LINE_WIDTH);
      if (process.env.DEBUG_VTEXT) {
        const dbg = vtextCells.map((c) => `page${c.page} col${c.col} top${c.top.toFixed(1)} bot${c.bottom.toFixed(1)} x${c.x.toFixed(1)} w${c.width.toFixed(1)}`);
        const spans: string[] = [];
        for (const note of notes) {
          const colCells = vtextCells.filter((c) => c.col === note.colIndex);
          const byPage = new Map<number, { top: number; bottom: number }>();
          for (const c of colCells) { const s = byPage.get(c.page) ?? { top: c.top, bottom: c.bottom }; s.top = Math.min(s.top, c.top); s.bottom = Math.max(s.bottom, c.bottom); byPage.set(c.page, s); }
          for (const [pg, s] of [...byPage.entries()].sort((a, b) => a[0] - b[0])) spans.push(`note col${note.colIndex} page${pg}: top${s.top.toFixed(1)} bot${s.bottom.toFixed(1)} (${(s.bottom - s.top).toFixed(1)}pt)`);
        }
        console.error('DEBUG_VTEXT cells:\n' + dbg.join('\n'));
        console.error('DEBUG_VTEXT spans:\n' + spans.join('\n'));
      }
      // The table may span pages; its last drawn page is where finalY lives.
      // Jump back there so the following block (summary, certificate, …) starts
      // right after the table instead of on the page drawVtextNotes last left.
      const tableStartPage = last?.startPageNumber ?? doc.getCurrentPageInfo().pageNumber;
      const tablePageCount = last?.pageNumber ?? 1;
      doc.setPage(tableStartPage + tablePageCount - 1);
      y = (last?.finalY ?? y + 40) + 24;
    }
  }

  // Footer on every page (skipped for the fit-on-one-page mode and for the
  // plain black-and-white export, which must match the reference report exactly)
  if (withFooter && !plain) {
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      const footY = doc.internal.pageSize.getHeight() - 20;
      doc.setDrawColor(...ACCENT).setLineWidth(0.6).line(margin, footY - 10, pageW - margin, footY - 10);
      doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...GREY);
      doc.text(
        `Railway S&T Field Logbook · generated ${new Date().toLocaleString()}`,
        margin,
        footY
      );
      doc.text(
        `Page ${i} of ${pages}`,
        pageW - margin,
        doc.internal.pageSize.getHeight() - 20,
        { align: "right" }
      );
    }
  }
  return doc;
}

/**
 * Fit-on-one-page rendering for the TA journal. Rebuilds the PDF with reduced
 * margins and no footer, shrinking the content size until it lands on a single
 * page (or hits the fit floor, below which the text would be unreadable).
 */
export function buildFitOnePagePdf(
  title: string,
  bodyHtml: string,
  startSize: number,
  style: ExportStyle = "colour",
  cellPad?: number,
  fixedHeader = false,
  polish?: ExportPolish | null,
  orientation: "portrait" | "landscape" = "portrait",
  marginOverride?: number
): jsPDF {
  const FIT_MARGIN = 24;
  // An export can widen the fit margins on purpose: the muster passes a large
  // margin so its pinned-width table sits centred, filling ~70-80% of the
  // landscape page instead of stretching edge to edge.
  const fitMargin = marginOverride ?? FIT_MARGIN;
  const FIT_FONT_MIN = 6;
  // Fit-on-one-page uses tighter cell padding than the default layout: rows
  // shrink by a couple of points each, which frees the vertical room that lets
  // the fit loop land on a larger font size (e.g. 8 instead of 6 for a dense
  // month). Only this one-page build is affected — the two-page and manual-
  // size exports keep the default padding.
  const fitPad = cellPad ?? 3;
  // The AI's column percentages fight the tuned fit layout on a dense month:
  // forcing a narrow NATURE OF WORK column wraps the long work text so much it
  // overflows the printable width (and the right edge goes blank / the report
  // spills to a second page), and the fit loop can no longer land on the max
  // font. The fit algorithm already sizes every column to fill the full width
  // with no overflow, so the AI's column widths are dropped here — the rest of
  // the polish (palette, padding, zebra, borders, Total tint, font nudge) still
  // applies. Standard (non-fit) PDFs and Word keep the AI column widths.
  const widthless = polish ? { ...polish, columnWidths: undefined } : polish;
  // Measure column content widths at the starting font size so we have a
  // reference to scale against as the size shrinks.
  const initDoc = new jsPDF({ unit: "pt", format: "a4", orientation });
  registerPdfFonts(initDoc);
  const pageW = initDoc.internal.pageSize.getWidth();
  const parsed = new DOMParser().parseFromString(`<div>${bodyHtml}</div>`, "text/html");
  const root = parsed.body.firstElementChild!;
  const measureAt = (fs: number) => {
    const bf = new Map<Element, Record<number, ColFit>>();
    const hf = new Map<Element, Record<number, ColFit>>();
    const pad = polish?.cellPadding ?? fitPad;
    for (const tbl of Array.from(root.querySelectorAll("table"))) {
      bf.set(tbl, measureBodyColumns(tbl, initDoc, fs, pad));
      hf.set(tbl, measureHeadColumns(tbl, initDoc, fs, pad));
    }
    return { bf, hf };
  };
  const initMeasure = measureAt(startSize / 9);
  let size = Math.max(FIT_FONT_MIN, Math.min(CONTENT_FONT_MAX, startSize + (polish?.fitFontNudge ?? 0)));
  let contentWidths: Record<number, number> = {};
  let curMeasure = measureAt(size / 9);
  let doc = buildPdf(title, bodyHtml, size, { margin: fitMargin, footer: false, style, fixedHeader, cellPad: fitPad, fitMode: true, orientation, polish: widthless });
  let required = requiredTableWidth(root, curMeasure.bf, curMeasure.hf);
  // The size must keep the report on one page AND leave the required table
  // width (fixed columns on one line + a readable free-text column) inside
  // the page even at the tightest margins — otherwise the largest usable
  // size would let the table run past the right edge.
  while ((doc.getNumberOfPages() > 1 || required + 2 * MIN_MARGIN > pageW) && size > FIT_FONT_MIN) {
    size -= 1;
    const fs = size / 9;
    curMeasure = measureAt(fs);
    contentWidths = {};
    for (const tbl of Array.from(root.querySelectorAll("table"))) {
      const trs = Array.from(tbl.querySelectorAll("tr"));
      let headCount = 0;
      while (headCount < trs.length && trs[headCount].querySelector("th")) headCount++;
      if (!headCount) continue;
      const base = headerBaseWidths(trs, headCount);
      const initFit = initMeasure.bf.get(tbl) ?? {};
      const curFit = curMeasure.bf.get(tbl) ?? {};
      const initHf = initMeasure.hf.get(tbl) ?? {};
      for (const [col, w] of base.entries()) {
        if (w == null) continue;
        const initFull = Math.max(initFit[col]?.full ?? 0, initHf[col]?.word ?? 0);
        const curFull = Math.max(curFit[col]?.full ?? 0, curMeasure.hf.get(tbl)![col]?.word ?? 0);
        if (initFull > 0) contentWidths[col] = w * (curFull / initFull);
      }
    }
    required = requiredTableWidth(root, curMeasure.bf, curMeasure.hf, contentWidths);
    doc = buildPdf(title, bodyHtml, size, {
      margin: fitMargin, footer: false, style, fixedHeader, cellPad: fitPad, fitMode: true, orientation, polish: widthless,
      ...(Object.keys(contentWidths).length ? { contentWidths } : {}),
    });
  }
  return doc;
}

/**
 * Fit-on-two-pages rendering for the two-page diary / TA journal layout. The
 * layout carries no manual text size — instead this picks the largest content
 * size that keeps the whole split on exactly two pages, so the first-page
 * table fills page 1 and the same size carries over to page 2. Page count is
 * monotonic in the size (a larger size never produces fewer pages), so the
 * boundary is found with a binary search.
 */
export function buildFitTwoPagePdf(
  title: string,
  bodyHtml: string,
  style: ExportStyle = "colour",
  cellPad?: number,
  fixedHeader = false,
  polish?: ExportPolish | null,
  orientation: "portrait" | "landscape" = "portrait"
): jsPDF {
  const TWO_PAGE_FONT_MIN = 6;
  const TWO_PAGE_FONT_MAX = 30;
  // See buildFitOnePagePdf: the AI's column percentages can overflow a dense
  // diary, so the fitted layouts own the column widths and only keep the rest
  // of the AI polish. Standard (non-fit) PDFs and Word still apply AI widths.
  const widthless = polish ? { ...polish, columnWidths: undefined } : polish;
  const probe = new jsPDF({ unit: "pt", format: "a4", orientation });
  registerPdfFonts(probe);
  const pageW = probe.internal.pageSize.getWidth();
  const root = new DOMParser().parseFromString(`<div>${bodyHtml}</div>`, "text/html").body.firstElementChild!;
  const render = (size: number) =>
    buildPdf(title, bodyHtml, size, {
      style,
      fixedHeader,
      orientation,
      polish: widthless,
      ...(cellPad != null ? { cellPad } : {}),
    });
  // A size fits when the split stays on two pages AND the required table
  // width (fixed columns on one line + a readable free-text column) stays
  // inside the page even at the tightest margins.
  const fits = (size: number): boolean => {
    const m = {
      bf: new Map<Element, Record<number, ColFit>>(),
      hf: new Map<Element, Record<number, ColFit>>(),
    };
    const pad = polish?.cellPadding ?? cellPad ?? 4;
    for (const tbl of Array.from(root.querySelectorAll("table"))) {
      m.bf.set(tbl, measureBodyColumns(tbl, probe, size / 9, pad));
      m.hf.set(tbl, measureHeadColumns(tbl, probe, size / 9, pad));
    }
    return requiredTableWidth(root, m.bf, m.hf) + 2 * MIN_MARGIN <= pageW;
  };
  // Even the smallest size may still exceed two pages for a very dense month —
  // fall back to it (best effort) when the search finds no fitting size.
  let best = render(TWO_PAGE_FONT_MIN);
  let lo = TWO_PAGE_FONT_MIN;
  let hi = TWO_PAGE_FONT_MAX + (polish?.fitFontNudge ?? 0);
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const doc = render(mid);
    if (doc.getNumberOfPages() <= 2 && fits(mid)) {
      best = doc;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/**
 * @param type export kind used to remember the last chosen text size per
 * export type (e.g. "monthly", "tomorrow", "diary", "ta", "pcdo",
 * "inspection").
 * @param sheet optional Excel grid — when provided the bottom sheet offers an
 * "Excel (.xlsx)" format alongside PDF and Word.
 */
export function exportDocument(
  title: string,
  bodyHtml: string,
  type = "general",
  sheet?: XlsxSheet,
  opts?: {
    onePage?: boolean;
    twoPageBody?: string;
    style?: ExportStyle;
    cellPad?: number;
    onComplete?: () => void;
    /** Page orientation for the PDF and the Word file (default portrait). */
    orientation?: "portrait" | "landscape";
    /** Starting content size for the fit-on-one-page loop (default: the
     *  remembered per-type size; the fit loop only shrinks from there). */
    fitStart?: number;
    /** Force a page layout, skipping the Fit / Two / Earlier chooser (used
     *  when an export must always follow one layout, e.g. the foot plate
     *  form's two-page rhythm). */
    pageMode?: ExportPageMode;
    /** Fit-mode page margin in pt (default 24) — a large margin centres a
     *  pinned-width table instead of stretching it edge to edge. */
    fitMargin?: number;
    /** File-name stem used verbatim for the PDF / Word / Excel files
     *  (default: the slug of the title) — the muster's
     *  JE_SIG_JMDG_SEP_OCT naming. */
    filename?: string;
  }
) {
  // Bottom sheet that offers the report as PDF, Word (.docx) or Excel (.xlsx),
  // with a text size prompt for the PDF path. The last chosen format is remembered.
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.5);display:flex;align-items:flex-end;justify-content:center";
  const box = document.createElement("div");
  box.style.cssText =
    "background:var(--surface);color:var(--n-800);width:100%;max-width:28rem;border-radius:16px 16px 0 0;padding:16px 16px 28px;font-family:system-ui,sans-serif";
  box.innerHTML =
    '<div style="width:40px;height:4px;background:var(--n-300);border-radius:99px;margin:0 auto 14px"></div>' +
    '<p style="margin:0 0 12px;font-size:14px;font-weight:600;color:var(--b-900);text-align:center">Export Report</p>';
  const status = document.createElement("p");
  status.style.cssText = "margin:0 0 10px;font-size:12px;color:var(--n-500);text-align:center;min-height:16px";
  // The sheet is plain DOM, so while it is open it claims the Android back
  // key (and Escape on the web) — otherwise back would fall through to tab
  // navigation and strand the sheet over whichever tab is shown.
  let unregisterBack = () => {};
  const onEsc = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  const close = () => {
    unregisterBack();
    window.removeEventListener("keydown", onEsc);
    overlay.remove();
  };

  // Format toggle — PDF, Word or Excel (Excel only when a grid was provided).
  type Format = "pdf" | "docx" | "xlsx";
  let format: Format = "pdf";
  try {
    const saved = localStorage.getItem("snt.exportFormat");
    if (saved === "docx" || (saved === "xlsx" && sheet)) format = saved;
  } catch {
    /* ignore */
  }
  // Style toggle — "colour" (modern indigo / teal fills) or "plain" (reference
  // black-and-white, no fills). Each export type remembers its own choice; the
  // default comes from the export builder (diary / TA journal default to plain).
  let style: ExportStyle = opts?.style ?? "colour";
  try {
    const saved = localStorage.getItem(`snt.exportStyle.${type}`);
    if (saved === "colour" || saved === "plain") style = saved;
  } catch {
    /* ignore */
  }
  const seg = document.createElement("div");
  seg.style.cssText = "display:flex;gap:8px;margin:0 0 14px";
  const segStyle = (active: boolean) =>
    `flex:1;padding:10px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid ${
      active ? "var(--b-900)" : "var(--n-200)"
    };background:${active ? "var(--b-900)" : "var(--n-50)"};color:${active ? "#fff" : "var(--n-700)"}`;
  const makeSegButton = (label: string, f: Format, enabled: boolean) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.disabled = !enabled;
    b.style.cssText = segStyle(format === f) + (enabled ? "" : "opacity:.45;cursor:not-allowed");
    return b;
  };
  const pdfBtn = makeSegButton("PDF", "pdf", true);
  const wordBtn = makeSegButton("Word (.docx)", "docx", true);
  const excelBtn = makeSegButton("Excel (.xlsx)", "xlsx", Boolean(sheet));
  const buttons = [pdfBtn, wordBtn, excelBtn];
  const applyFormat = (f: Format) => {
    format = f;
    buttons.forEach((b, i) => {
      const target = (["pdf", "docx", "xlsx"] as Format[])[i];
      b.style.cssText = segStyle(f === target) + (b.disabled ? ";opacity:.45;cursor:not-allowed" : "");
    });
    refreshPdfOptions();
    try {
      localStorage.setItem("snt.exportFormat", f);
    } catch {
      /* ignore */
    }
  };
  pdfBtn.onclick = () => applyFormat("pdf");
  wordBtn.onclick = () => applyFormat("docx");
  excelBtn.onclick = () => applyFormat("xlsx");
  seg.appendChild(pdfBtn);
  seg.appendChild(wordBtn);
  seg.appendChild(excelBtn);
  box.appendChild(seg);

  // Style toggle — plain (no colours, the reference layout) or the modern
  // coloured output. Only relevant for PDF and Word; Excel carries no fills.
  const styleRow = document.createElement("div");
  styleRow.style.cssText = "display:flex;gap:8px;margin:0 0 14px";
  const styleBtnStyle = (active: boolean) =>
    `flex:1;padding:10px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid ${
      active ? "var(--b-900)" : "var(--n-200)"
    };background:${active ? "var(--b-900)" : "var(--n-50)"};color:${active ? "#fff" : "var(--n-700)"}`;
  const colourBtn = document.createElement("button");
  colourBtn.textContent = "Colour";
  const plainBtn = document.createElement("button");
  plainBtn.textContent = "Plain (no colour)";
  const applyStyle = (s: ExportStyle) => {
    style = s;
    colourBtn.style.cssText = styleBtnStyle(style === "colour");
    plainBtn.style.cssText = styleBtnStyle(style === "plain");
    try {
      localStorage.setItem(`snt.exportStyle.${type}`, s);
    } catch {
      /* ignore */
    }
  };
  colourBtn.onclick = () => applyStyle("colour");
  plainBtn.onclick = () => applyStyle("plain");
  styleRow.appendChild(colourBtn);
  styleRow.appendChild(plainBtn);
  applyStyle(style);
  box.appendChild(styleRow);

  // Font size prompt — PDF written content only, 10–96.
  const row = document.createElement("div");
  row.style.cssText =
    "display:flex;align-items:center;gap:10px;margin:0 0 14px;padding:12px;background:var(--n-50);border:1px solid var(--n-200);border-radius:10px";
  row.innerHTML =
    '<label style="flex:1;font-size:13px;font-weight:600;color:var(--n-700)">Text size<span style="display:block;font-weight:400;font-size:11px;color:var(--n-500);margin-top:2px">Written content only — 10 to 96</span></label>';
  const input = document.createElement("input");
  input.type = "number";
  input.min = String(CONTENT_FONT_MIN);
  input.max = String(CONTENT_FONT_MAX);
  input.value = String(contentFontSizeSetting(type));
  input.style.cssText =
    "width:76px;padding:8px;border:1px solid var(--n-300);border-radius:8px;font-size:15px;text-align:center;font-weight:600;color:var(--b-900)";
  row.appendChild(input);
  row.style.display = format === "pdf" ? "flex" : "none";
  box.appendChild(row);

  // Page layout option (diary / TA journal): squeeze the whole report onto a
  // single page (reduced margins, no footer, auto-shrunk text), split the diary
  // roughly in half over two pages (first ~15/16 days then the rest), or keep
  // the earlier font-size driven output. The two-page body is provided by the
  // export builder as `twoPageBody`.
  const onePage = Boolean(opts?.onePage);
  const twoBody = opts?.twoPageBody;
  type PageMode = ExportPageMode;
  let pageMode: PageMode = "earlier";
  try {
    pageMode = resolveExportPageMode(
      onePage,
      localStorage.getItem("snt.exportPageMode"),
      localStorage.getItem("snt.exportOnePage"),
      Boolean(twoBody)
    );
  } catch {
    pageMode = resolveExportPageMode(onePage, null, null, Boolean(twoBody));
  }
  if (opts?.pageMode) pageMode = opts.pageMode;
  const fitNote = document.createElement("p");
  fitNote.style.cssText =
    "margin:0 0 14px;font-size:12px;color:var(--n-500);text-align:center";
  fitNote.textContent = "Auto-shrinks the text and trims margins so the whole report fits on one page.";
  fitNote.style.display = "none";
  box.appendChild(fitNote);
  // The two-page layout has no manual text size — the renderer picks the
  // largest size that keeps the split on exactly two pages.
  const twoNote = document.createElement("p");
  twoNote.style.cssText =
    "margin:0 0 14px;font-size:12px;color:var(--n-500);text-align:center";
  twoNote.textContent = "Text size is chosen automatically so the split fills both pages.";
  twoNote.style.display = "none";
  box.appendChild(twoNote);
  const refreshPdfOptions = () => {
    const fit = pageMode === "fit";
    const two = pageMode === "two";
    row.style.display = format === "pdf" && !fit && !two ? "flex" : "none";
    fitNote.style.display = format === "pdf" && fit ? "block" : "none";
    twoNote.style.display = format === "pdf" && two ? "block" : "none";
    styleRow.style.display = format === "pdf" || format === "docx" ? "flex" : "none";
  };
  if (onePage) {
    const pageSeg = document.createElement("div");
    pageSeg.style.cssText = "display:flex;gap:8px;margin:0 0 14px";
    const pageStyle = (active: boolean) =>
      `flex:1;padding:10px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid ${
        active ? "var(--b-900)" : "var(--n-200)"
      };background:${active ? "var(--b-900)" : "var(--n-50)"};color:${active ? "#fff" : "var(--n-700)"}`;
    const fitBtn = document.createElement("button");
    fitBtn.textContent = "Fit on one page";
    const twoBtn = twoBody ? document.createElement("button") : null;
    if (twoBtn) twoBtn.textContent = "Two pages (split by days)";
    const stdBtn = document.createElement("button");
    stdBtn.textContent = "Earlier output (font size)";
    const applyPage = (mode: PageMode) => {
      pageMode = mode;
      fitBtn.style.cssText = pageStyle(mode === "fit");
      if (twoBtn) twoBtn.style.cssText = pageStyle(mode === "two");
      stdBtn.style.cssText = pageStyle(mode === "earlier");
      refreshPdfOptions();
      try {
        localStorage.setItem("snt.exportPageMode", mode);
      } catch {
        /* ignore */
      }
    };
    fitBtn.onclick = () => applyPage("fit");
    if (twoBtn) twoBtn.onclick = () => applyPage("two");
    stdBtn.onclick = () => applyPage("earlier");
    pageSeg.appendChild(fitBtn);
    if (twoBtn) pageSeg.appendChild(twoBtn);
    pageSeg.appendChild(stdBtn);
    box.appendChild(pageSeg);
    applyPage(pageMode);
  }
  refreshPdfOptions();

  const chosenSize = () => {
    const v = Math.round(Number(input.value));
    if (!Number.isFinite(v)) return contentFontSizeSetting(type);
    return Math.min(CONTENT_FONT_MAX, Math.max(CONTENT_FONT_MIN, v));
  };

  type ExportArtifact = { filename: string; mimeType: string; base64: string };

  const isShareCancelled = (e: unknown) => {
    const s = String(e).toLowerCase();
    return s.includes("cancel") || s.includes("dismiss") || s.includes("abort");
  };

  const share = async (a: ExportArtifact): Promise<boolean> => {
    if (isNative()) {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([
        import("@capacitor/filesystem"),
        import("@capacitor/share"),
      ]);
      const written = await Filesystem.writeFile({
        path: `exports/${a.filename}`,
        data: a.base64,
        directory: Directory.Cache,
        recursive: true,
      });
      try {
        await Share.share({
          title,
          text: title,
          url: written.uri,
          dialogTitle: "Share export",
        });
        return true;
      } catch (e) {
        if (isShareCancelled(e)) return false;
        throw e;
      }
    }
    // Browser fallback
    const bytes = base64ToBytes(a.base64);
    const file = new File([bytes], a.filename, { type: a.mimeType });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title, text: title });
        return true;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return false;
        if (isShareCancelled(e)) return false;
      }
    }
    throw new Error("Sharing isn’t available here — use Save instead.");
  };

  const save = async (a: ExportArtifact): Promise<boolean> => {
    if (isNative()) {
      try {
        const { saveViaPicker } = await import("./documentSave");
        await saveViaPicker({ filename: a.filename, data: a.base64, mimeType: a.mimeType });
        return true;
      } catch (e) {
        const { isSaveCancelled } = await import("./documentSave");
        if (isSaveCancelled(e)) return false;
        throw e;
      }
    }
    try {
      const url = URL.createObjectURL(new Blob([base64ToBytes(a.base64)], { type: a.mimeType }));
      const link = document.createElement("a");
      link.href = url;
      link.download = a.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return true;
    } catch {
      throw new Error("Saving was blocked by the browser.");
    }
  };

  const makeButton = (label: string, primary: boolean, run: (a: ExportArtifact) => Promise<boolean>) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.style.cssText = `display:block;width:100%;margin-bottom:8px;padding:12px;border-radius:10px;font-size:14px;font-weight:600;cursor:pointer;border:1px solid ${
      primary ? "var(--b-800)" : "var(--n-300)"
    };background:${primary ? "var(--b-800)" : "var(--surface)"};color:${primary ? "#fff" : "var(--n-700)"}`;
    b.onclick = async () => {
      status.textContent = "Working…";
      try {
        let polish: ExportPolish | null = null;
        const html = pageMode === "two" && twoBody ? twoBody : bodyHtml;
        if (format === "pdf" || format === "docx") {
          const ai = loadAiConfig();
          if (ai.enabled && ai.hasCredential) {
            status.textContent = "Asking the AI to polish this report…";
            const layout = pageMode === "fit" ? "one-page" : pageMode === "two" ? "two-page" : "standard";
            const r = await requestAiPolish(buildReportSpec(title, type, layout, format, html, style), ai);
            polish = r.polish;
            if (r.error) status.textContent = r.error;
          }
        }
        let artifact: ExportArtifact;
        const stem = opts?.filename || slug(title);
        if (format === "docx") {
          const { buildDocx, docxToBase64 } = await import("./docx");
          artifact = {
            filename: `${stem}.docx`,
            mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            base64: docxToBase64(buildDocx(title, html, style, polish, opts?.orientation)),
          };
        } else if (format === "xlsx") {
          const { buildXlsx, xlsxToBase64 } = await import("./xlsx");
          artifact = {
            filename: `${stem}.xlsx`,
            mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            base64: xlsxToBase64(buildXlsx(sheet ?? { rows: [] })),
          };
        } else {
          const cellPad = opts?.cellPad;
          // The TA journal keeps its header/footer (title, heading, profile
          // rows, signature lines) at the default size — only the table grows
          // with the chosen content size.
          const fixedHeader = type === "ta";
          let doc: jsPDF;
          if (pageMode === "fit") {
            doc = buildFitOnePagePdf(
              title,
              bodyHtml,
              opts?.fitStart ?? chosenSize(),
              style,
              cellPad,
              fixedHeader,
              polish,
              opts?.orientation,
              opts?.fitMargin
            );
          } else if (pageMode === "two" && twoBody) {
            // The two-page layout has no manual size — the largest size that
            // keeps the split on exactly two pages fills page 1 and applies
            // the same size to page 2.
            doc = buildFitTwoPagePdf(title, twoBody, style, cellPad, fixedHeader, polish, opts?.orientation);
          } else {
            const size = chosenSize();
            doc = buildPdf(title, bodyHtml, size, {
              style,
              fixedHeader,
              orientation: opts?.orientation,
              polish,
              ...(cellPad != null ? { cellPad } : {}),
            });
            persistContentFontSize(type, size);
          }
          artifact = {
            filename: `${stem}.pdf`,
            mimeType: "application/pdf",
            base64: doc.output("datauristring").split(",")[1],
          };
        }
        const ok = await run(artifact);
        if (!ok) {
          status.textContent = "";
          return;
        }
        close();
        opts?.onComplete?.();
      } catch (e) {
        status.textContent = String(e);
      }
    };
    return b;
  };

  box.appendChild(makeButton("📤  Share to other apps (WhatsApp, Telegram…)", true, share));
  box.appendChild(makeButton("⬇  Save file", false, save));
  box.appendChild(status);
  const c = document.createElement("button");
  c.textContent = "Cancel";
  c.style.cssText =
    "display:block;width:100%;padding:10px;border:none;background:none;color:var(--n-400);font-size:14px;cursor:pointer";
  c.onclick = close;
  box.appendChild(c);
  overlay.appendChild(box);
  overlay.onclick = (e) => { if (e.target === overlay) close(); };
  document.body.appendChild(overlay);
  unregisterBack = registerBackClose(close);
  window.addEventListener("keydown", onEsc);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** True when running inside the Capacitor Android shell. */
function isNative() {
  const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  return Boolean(w.Capacitor?.isNativePlatform?.());
}
