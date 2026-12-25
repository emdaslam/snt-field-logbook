# S&T Field Logbook — Change Timeline

Version history of the offline Android app. Newest first.
For build / signing / Drive-setup details see [ANDROID_APK_GUIDE.md](ANDROID_APK_GUIDE.md).

## 1.7.8.60 — 2026-12-25

**Minor: fix Reports export modals opening above the scroll viewport**

- Portaled `Modal` (`src/components/ui.tsx`) to `document.body` via `createPortal` so `position: fixed` sheets and dialogs always anchor to the viewport even when opened from inside a scrolled or animated container.
- Switched `.view-enter`, `.home-enter`, `.card-rise`, and `.stagger-list > *` (`src/app/globals.css`) from `both` to `backwards` animation-fill-mode so `transform` is not retained after entrance animations finish.

## 1.7.8.59 — 2026-12-24

**Major: Open UI-inspired motion system, smooth sheet/tab transitions & reduced-motion support**

- Added GPU-composited motion primitives in `src/app/globals.css` (`.backdrop-enter`, `.sheet-enter`, `.popover-enter`, `.toast-enter`, `.view-enter`, `.stagger-list`) plus `@media (prefers-reduced-motion: reduce)` accessibility support.
- Updated `Modal`, `Chip`, and `PrimaryButton` (`src/components/ui.tsx`), plus `FeatureTutorials.tsx` and `Onboarding.tsx`, with smooth backdrop fades, spring bottom-sheet/dialog entrances, mobile sheet drag handles, and tactile press feedback.
- Updated `AppShell.tsx` so non-Home views animate on entry, notifications/export popovers scale in from top-right, the `+` FAB rotates 45° with staggered Quick Add / Drawer items, bottom nav icons lift smoothly, and the exit toast bounces in.
- Added `1.7.8.59` tutorial entry in `src/lib/tutorials.ts`.

## 1.7.8.58 — 2026-12-18

**Minor: fix Daily Log edit rows jumping/bouncing while typing or picking values**

- Stopped `JourneyLegRow` (`src/components/Forms.tsx`) from recording `getBoundingClientRect().top` on every render; FLIP position snapshots are now taken only right before an actual leg reorder (Move Up/Down or drag) and consumed once, preventing soft-keyboard or viewport shifts from bouncing cards when editing Train No., From/To stations, or timings.

## 1.7.8.57 — 2026-12-17

**Minor: up/down shift buttons in Daily Log edit rows**

- Added Move Up and Move Down buttons to each leg header in the Daily Log "Diary / TA export rows" editor (`JourneyLegRow` in `src/components/Forms.tsx`), alongside the existing drag handle and Remove button, so existing rows can be shifted up or down with a single tap.

## 1.7.8.56 — 2026-12-08

**Minor: per-device Drive delta sync with record-level merge & tombstones**

- Added globally unique `syncId`, `updatedAt`, and deletion tombstones (`snt.syncTombstones`) in [localdb.ts](src/lib/localdb.ts) and [driveDelta.ts](src/lib/driveDelta.ts) so entries from multiple devices merge record-by-record (last-writer-wins) instead of overwriting each other.
- Switched Google Drive backup/sync ([drive.ts](src/lib/drive.ts)) to per-device delta files (`snt-delta-<deviceId>-*.json`): saves upload only changed/added/deleted records, and two-way sync pulls only unseen delta files from other devices.
- Updated [DataProvider.tsx](src/components/DataProvider.tsx) for the balanced schedule: debounced push-only backup on save (1.5s), and automatic two-way delta sync on app open, resume, and online reconnect (throttled to 30s).

## 1.7.8.55 — 2026-12-06

**Minor: per-station, per-direction signals in the foot plate visibility table**

- Each station now carries its own signal names, configured separately for the UP and DOWN directions, in the order they should print (`src/db/schema.ts` — `signalsUp` / `signalsDown`; `src/components/StationForm.tsx`, `src/components/Settings.tsx`, `src/lib/api.ts`). The station editor in Settings has UP and DOWN signal fields; comma-separated, kept in entry order.
- The foot plate observation matrix (`src/components/Forms.tsx`) now asks for each station's signals as entered, and shows the UP list on Up sheets and the DOWN list on Down sheets (falls back to the other direction, then to the default `D, H, S, AD`).
- The printed grid (`src/lib/certificate.ts`) prints each station's block with its own signals — and the sheet's travel direction decides which — instead of the fixed D/H/S/AD columns; column order matches the order the station was added and the order its signals were entered. Stations still print left to right in added order.

## 1.7.8.54 — 2026-12-06

**Minor: all Indian Railways leave types, muster LAP code fix, centered signature, signature unchecked by default**

- Added all Indian Railways leave types to the daily log form (`src/lib/types.ts`, `src/components/Forms.tsx`), keeping the most-used (`CL`, `LAP`, `SICK`) on the top row and `LHAP`, `COMM`, `SCL`, `RH`, `LND`, `EOL`, `ML`, `PL`, `CCL`, `SL`, `IOD`, `COMP`, `SPCL` below.
- Fixed muster attendance code (`src/lib/muster.ts`): `LAP` now prints as `LAP` instead of `PL`.
- Centered right-anchored PDF signatures (`src/lib/pdf.ts`) directly over the midpoint of the designation label (so wide signature images no longer shift left on IC certificate / foot plate sheets).
- Defaulted **Attach profile signature image** to unticked (`false`) in `CertificateExportModal`, `DiaryExportModal`, and `MusterExportModal`.

## 1.7.8.53 — 2026-12-04

**Minor: Word (.docx) export preserves line breaks & signal visibility grid; SSE/JE designations aligned on one row**

- Fixed in `src/lib/docx.ts`: `<br/>` line breaks inside table cells and paragraphs are now preserved as Word line breaks (`Repairs done`, `Repairs Required`, multi-line headings, and date/time cells no longer collapse onto a single continuous line).
- Fixed in `src/lib/docx.ts`: empty `<th>`/`<td>` cells now emit `<w:p/>` inside `<w:tc>`, multi-column `rowspan`/`colspan` grids track all spanned columns, `matrix-table` uses compact padding/font so the Signal Visibility table renders cleanly, `<p class="centered">` and `<p class="rule">` are honoured, and `data-cols="0,600"` right-aligns to the printable margin.
- In both the IC certificate and foot plate footers (`src/lib/certificate.ts`), `Forwarded to …` sits above and `SSE/SIG/…` aligns on the same row as `JE/SIG/…`.

## 1.7.8.52 — 2026-12-04

**Minor: foot plate PDF footer aligned with JE designation (matching IC certificate)**

- In `footplateFormHtml` (`src/lib/certificate.ts`), `Forwarded to …` now sits on the same row as the right-side JE designation (`JE/SIG/…`), with the SSE designation directly beneath it, matching the IC certificate footer and saving extra vertical lines.

## 1.7.8.51 — 2026-12-04

**Minor: monthly certificate sums time bands per station; Forwarded/SSE footer aligned with JE designation**

- Monthly certificate (`Form S&T./IC.3.3`) now sums the time-spent bands across all monthly entries at the same station (`>8 Hrs` + `>8 Hrs` → `>16 Hrs`, `>4 Hrs` + `>4 Hrs` → `>8 Hrs`) instead of picking only the highest single entry.
- In the monthly certificate PDF footer, `Forwarded to …` now sits on the same row as the right-side JE designation (`JE/SIG/…`), with the SSE designation directly beneath it, saving extra vertical lines without affecting other exports.

## 1.7.8.50 — 2026-12-04

**Minor: monthly inspection "Both sides" now clears separate-side dues even when a footplate ride was on the same day**

- Fixed: in `collectLatest` (`src/lib/inspections.ts`), non-joint inspections (monthly, quarterly, maintenance, etc.) no longer include `inspectionPeriodicity` in their schedule key. Previously, a monthly entry on a day with a footplate ride saved `inspectionPeriodicity: "monthly"`, splitting it onto a separate schedule key from regular monthly entries (`null`) so a later "Both sides" entry failed to clear the earlier side-by-side due notification.

## 1.7.8.49 — 2026-11-29

**Minor: foot plate closing block moved up; signature upload limit raised to 3 MB**

- The "Forwarded to …" endorsement and SSE countersign block in the foot plate form now sits 4–5 lines higher (reduced gap above the designation).
- Signature image upload limit increased from 2 MB to 3 MB.

## 1.7.8.48 — 2026-11-28

**Minor: cleaner foot plate export — no phantom sheet, one-line forwarding, optional signature, per-journey sheet picker**

- Fixed: a foot plate day that only has journey (Day Up / Day Down / Night Up / Night Down) sheets no longer prints a phantom "DAY" observation sheet that was prefilled but never used.
- The "Forwarded to …" endorsement and the SSE countersign now print on separate lines on the LEFT side of the foot plate form (matching the IC certificate), with a gap for signing above the SSE line.
- The "Division & Section" row now shows the boarding-destination stations for each journey leg (e.g., "GTL, KLKA-YA") instead of a global section code.
- Diary, TA Journal, Muster and Monthly certificate exports now have an **Attach profile signature image** checkbox (ticked by default), so a PDF can be generated without the signature when needed.
- The monthly certificate export lists one row per printed foot plate sheet ("Day Up · 77211") so individual journeys can be unticked before generating the PDF.

## 1.7.8.47 — 2026-11-27

**Minor: foot plate observation sheet follows the footplate movement, sits under its own train details, and remembers last-entered answers per train**

- The Annexure 3-A2 observation sheet is no longer tied to the monthly inspection tag. Any entry with a footplate movement — a single Footplate movement or a Footplate stop in a multi-movement chain — now shows the sheet, exactly like a tagged footplate inspection did.
- The sheet sits directly under the Footplate Journey details (boarding / other end, Day / Night, direction, train No / engine No / LP / ALP) instead of at the bottom of the entry. A station entry that records a footplate inspection tag still shows it under its own Day / Night shift details.
- Each journey's sheet knows its own footplate details: the journey tab shows the train number and the opened sheet prints that journey's Train / Engine / LP / ALP line above the checklist.
- The checklist answers are remembered per journey: a journey whose train number was used before prefills from that train's last-entered sheet; a new train number falls back to the last-entered sheet of the same Day / Night + Up / Down combination. Edited answers are never overwritten.
- Fixed: a footplate that is one stop among several movements (a station entry with an "also footplate" ride) now saves its observation sheets with the log, so they print in the Annexure export.

## 1.7.8.46 — 2026-11-27

**Minor: one foot plate observation sheet per journey; signatures sit above the designation**

- A foot plate day with both Up and Down trains (and Day + Night) now prints a **separate Annexure 3-A2 observation sheet for every journey** (Day Up, Day Down, Night Up, Night Down), each with its own train No / engine No / LP details and its own observation list. Previously only one sheet per shift was printed.
- Each journey has its own fillable checklist in the entry form (one Day Up / Day Down / Night Up / Night Down tab), backed up with the log. Previously saved logs keep working — their shared Day/Night sheet is shown on each journey until edited.
- The uploaded profile signature is now placed **exactly above the right-hand designation line** (e.g. JE/SIG/JMDG) in the Foot plate, Diary, Muster and Monthly certificate PDFs, instead of being centred on the page. The TA Journal signature stays over the claiming-TA column. PDF only; Word/Excel unchanged.

## 1.7.8.45 — 2026-11-27

**Major: profile signatures embedded in PDF exports (Diary, TA, Muster, Monthly certificate, Foot plate)**

- Upload two signature images in Settings → My Profile → Signatures: one **without designation** (used by Diary, Muster, Monthly certificate and Foot plate) and one **with designation** (used by the TA Journal). Both are stored on your profile and backed up with it to Google Drive and the JSON backup.
- The signatures are printed in the **PDF export only** — Word (.docx) and Excel (.xlsx) exports are unchanged.
- Each signature sits centred directly above the designation/signature line it belongs to: above the bottom designation for Diary, Muster, Monthly certificate and Foot plate; above the "SIGNATURE OF OFFICER / CLAIMING TA" column for the TA Journal.
- When no signature is uploaded the existing blank signature line is kept as before — nothing breaks.

## 1.7.8.44 — 2026-11-26

**Minor: IC certificate + footplate table vertical centering; footplate name table narrowed and centred**

- The monthly inspection certificate table now vertically centres all its cell contents.
- The footplate name/designation/division/DAY-NIGHT header table is narrowed (no longer full-width) and centred on the page.

## 1.7.8.43 — 2026-11-26

**Minor: IC certificate zone in capitals, Through under TO, Repairs Required list below the table**

- The railway zone on the IC certificate (and the foot-plate heading) prints in capital letters, matching the office samples ("SOUTH COAST RAILWAY").
- The Through line always sits under "The Sr. DSTE/M/…" — it falls back to the Office profile when Details were left empty, and the muster `/O/` infix is stripped so it prints `SSE/SIG/JMDG`.
- The merged "Repairs Required" column now holds only "Details furnished below". The numbered list prints under the table as "Repairs Required:" (the old sample layout). Stuffing the list into the rowspan had pushed the whole table onto the next page.

## 1.7.8.42 — 2026-11-26

**Minor: IC certificate heading gap, matching zone/department size, TO/Through + Division/Station on separate lines**

- Title, zone and department now print as one bold block at the same size, so the extra line-gap between the inspection heading and the zone is gone.
- TO / Through sit on the left and Division / Station on the right as consecutive `cols` rows (one visual line each). Inner `<br/>` is no longer used — the PDF walker strips those, which had glued Division+Station onto one line and printed `----` instead of the TO block.

## 1.7.8.41 — 2026-11-26

**Minor: IC certificate heading layout and Repairs Required column restructured to match office samples**

- Para reference and Annexure/Form No now share one line (left / right) via `data-cols="0,600"`, matching the footplate form pattern.
- The inspection heading ("INSPECTION AND TESTING CERTIFICATE"), zone name and department, and month lines are now a bold centered block followed by a horizontal rule, with content flowing below rather than above.
- The TO/Through address and Division/Station lines now sit side-by-side in a single `cols` paragraph (TO left, Division right), mirroring sample PDFs.
- The "Repairs Required" column is vertically merged across all station rows when a footer list exists; the merged cell carries "Details furnished below" plus every numbered item, so the table never spills past its bottom edge.
- If the table breaks across two pages the same "details furnished below" text appears on the continuation page as part of the merged rowspan cell.
- The forwarded closing uses the division code ("Forwarded to Sr. DSTE/M/GTL"); SSE/SIG/JMDG prints directly below it with no "/O" suffix.

## 1.7.8.40 — 2026-11-24

**Minor: IC certificate and foot-plate forms print as ONE report, a remembered "Repairs Required" footer, and the forwarding line uses the division code**

- The Official Monthly Formats export now produces a single document: the IC certificate is followed (page-break separated) by every selected foot-plate observation form, so the office gets one file instead of two.
- The IC certificate's "Repairs Required" footer is now typed by hand below the table and remembered month to month; the previous month's list is carried forward as editable pre-fill (only a strictly earlier month — exporting a past month never resurrects a later month's list).
- The closing line prints the division's official short code ("Forwarded to Sr. DSTE/M/GTL") instead of the long name ("Guntakal"), with the SSE office designation ("SSE/SIG/JMDG") printed directly below it.

## 1.7.8.39 — 2026-11-24

**Minor: August-report reconciliation — highlights digest unified with station tables, YA-PRDT dash-row item recovered, NDL block-section label fixed**

- Checked the August PCDO against its generated inspection certificate. PRODDATUR (11 works), SANJAMALA (17), S.UPPALAPADU (4) and JAMMALAMADUGU all reconciled correctly; four residual defects fixed:
- Highlights-ghost labels: digest lines like "1.MADU - 1. MADU - BGNP both BPAC…" produced phantom station blocks ("MADU - 1. MADU", "BGNP -- 1. BGNP") that matched no app station, silently hiding MADU/BGNP/KLKA works and stray-highlighting others. Digest station capture is now laziest-cut ("MADU"), so digest items fold into their real station blocks — BGNP/KLKA/MADU BPAC card updates and JMDG data-logger/AI audits now travel with their stations.
- Near-duplicate digest vs table texts (aug-26 "AMARJA"/"AMARAJA" IPS AMC) counted the same work twice under NOSSAM — dedup key now compares consonant skeletons, collapsing one-glyph variants.
- The YA-PRDT BI&BPAC row's activity cell holds only a dash rule while its real item ("02 Nos of track relays replaced in 14T,10T circuits…") prints one row lower beside the PNM_IB label — the banding handed it to PNM IB, leaving YERRAGUNTLA's certificate row empty. Dash-only cells are now recorded and reclaim such orphan runs; YERRAGUNTLA gets its work.
- The NDL-PNM/NDL-MADU BI&BPAC block-section label ("NDL -PNM,NDL -") was rejected by the station-token grammar (comma), dropping its "Broken BPAC 2 coils…" work into a garbled "MADUBI & BPAC" ghost. Commas accepted; item stays with its block.
- Verified against August (92 works across 11 blocks, six registered stations fully matched incl. YERRAGUNTLA:1) and September (unchanged: 84/84) + April corpora; 148 assertions green.
- Note: MADU, BGNP (Bengalipalem?), KLKA (Kalluru?) and PNM (Panyam?) blocks still show as unmatched in the reviewer — add those stations (with codes MADU/BGNP/KLKA/PNM) in Settings → Stations to pull their works into certificates.

## 1.7.8.38 — 2026-11-23

**Minor: September-report repairs — Proddatur/PNM blocks parsed, future-month carry-over blocked, Repairs-Required overflow and vanished signature fixed**

- The September PCDO return left PRODDATUR (10 works), PNM (9) and PNM-IB (5) unparsed and splashed SUPP items onto NOSSAM/JAMMALAMADUGU. Root causes fixed in the station-table reader: Word drifts the activity column leftward block by block (rows at x103 after an x107 first block swallowed everything downstream), so the boundary now follows item-numbered rows safely inside the label gutter; station blocks are banded by their restarting item numbers ("1." opens the next block) with the block's own centred token preferred, replacing the midpoint refinement that stalled; `nd`/`th` superscript fragments and long "3.DIRECTED MAINTENANCE : 1. …" lines no longer poison blocks (colon-anchored heading cut). Verified against all five sample returns — September reconstructs 84/84 works, one item per work, zero cross-station strays.
- Carry-over into the "Repairs done" reviewer is now month-guarded: only a strictly earlier month's saved list prefills (exporting September after October used to resurrect October's rows — the "previous data" in PRODDATUR).
- PDF layout: plain paragraphs gained a keep-together page-break guard. A long "Repairs Required" list no longer spills past the bottom margin, and the Forwarded/signature block no longer lands off-page (invisible) when it follows a tall list.

## 1.7.8.37 — 2026-11-23

**Minor: PCDO parser hardening on the October return + editable "Repairs done" reviewer with last-month carry-over**

- Fixed the three October-PCDO defects: works slipping into the neighbouring station (e.g. SUPP's "LC 02 EOLB cables laying" landing under JAMMALAMADUGU), highlight rows going missing when serial/station cells share the bullet's line, and the completion date printing twice ("… done on 22-10-2026 (22-10-2026)"). Station attribution now balances whole blocks (midpoint boundaries refined between adjacent stations, wrapped lines inherit their parent item), rows are read with a number-aware grammar, and the parenthesis is suppressed when the text already ends with that date.
- The IC Certificate PCDO panel now opens a reviewer listing EVERY station of the register: works harvested from the PDF are editable in place (text + dd-mm-yyyy date), misfiled rows can be fixed, anything can be added ("+ Add work") or removed (×) before the PDF is generated.
- Stations the PDF says nothing about start blank ("· blank") so they print "----" unless filled once; if the previous export had entries for them, those are pre-filled ("· from last month") and equally editable. PDF labels that match no registered station (e.g. heading fragments) become one-line movers — pick the station and their works merge there.
- Exported "Repairs done" lists are remembered per month; the next month's reviewer carries them forward automatically.

## 1.7.8.36 — 2026-11-23

**Minor: PCDO PDF upload feeds the IC certificate's "Repairs done" column; unconditional Forwarded/SSE closing**

- The IC Certificate export (Official Monthly Formats → IC Certificate) gains a PCDO PDF uploader. Attach the office PCDO return (e.g. "JMDG PCDO FEB-26.pdf") and the works printed in its Highlights, Signalling-works and Engineering-works sections — all three — fill the "Repairs done during the Month" column, station-matched against your register (name or code), each station's items sorted by the date the work was carried out (ascending), duplicates across sections dropped.
- While a PCDO PDF is attached the column is fed only from that PDF (the daily-log work-done roll-up is not mixed in); stations absent from the PDF print "----". Detach the PDF ("Remove") to return to the log-fed column.
- The modal summarises the harvest per station and warns about station labels from the PDF that match nothing in your register (those works are left off until the station/code is added).
- Both official forms now always print the countersign closing — the IC certificate and the foot plate form print "Forwarded to …" (falling back to "Sr. DSTE/M/<division>" when the Details were left empty) and the SSE office designation below it, so the closing can never silently vanish.

## 1.7.8.35 — 2026-11-23

**Minor: foot plate form — one bold heading block, bold boxed answers, vertically centred cells, sample signature close**

- The heading is a single bold block — FOOT PLATE INSPECTION OF SIGNALS, zone, month and (RECORD OF OBSERVATION) all bold beneath the title, with the rule moved to below the block (previously the title carried its own line under it, splitting the block in two).
- Every boxed answer prints bold: the header table (official, designation, division & section, DAY/NIGHT) and both value columns of the General / Signalling / Train-running checklists, including the date answer.
- Words sit vertically centred in their table boxes across all foot plate tables (header, checklists, visibility grid, observations).
- Closing block matches the sample: signing space above the right-hand designation, "Forwarded to …" at the left one line below, and after a further gap the SSE/SIG/JMDG office designation to counter-sign over.

## 1.7.8.34 — 2026-11-23

**Minor: foot plate form polishes — heading line, rule, bold stubs, one unbroken grid, two pages**

- Para reference and annexure number now share one heading line (para left, annexure right), a rule closes the heading block, and the whole heading sits flush at the top of page 1.
- The visibility grid's stub groups (Signal Lamp / Visibility / LED brightness) print as bold merged cells like the sample — the rotated letter columns (which overlapped) are gone.
- The grid is a single continuous table again for any number of stations, and the form follows the sample's two-page rhythm: page 1 header + General + Signalling, page 2 Train running + grid + observations, chosen automatically at the largest text size where both pages hold (three pages only for very dense station registers).
- The separate "+ Add via station" picker is removed — "+ Add station" covers everything (added order = printed left-to-right).

## 1.7.8.33 — 2026-11-23

**Minor: via stations in the footplate grid — added-order printing, discs-only rows**

- The Station visibility matrix gains an "+ Add via station" picker: pick the intermediate stations the run passes, in run order — the exported grid prints them left to right in exactly that order (first added = left-most).
- Via station rows ask only for the discs — the YY/G/Y/R buttons under Distant / Home / Starter / Adv. Starter. Visibility / LED grades and interference stay blank for them on the print; regular stations keep the full set.
- Entries of any inspection kind that carry a footplate ride (e.g. a monthly inspection day that also ran a footplate) now show the Observation sheet (Annexure 3-A2) in the entry form and save its ticks — previously only entries whose kind was "footplate" exposed it, which is why the lamp-tick UI was impossible to find.

## 1.7.8.32 — 2026-11-23

**Minor: foot plate visibility grid now lists every section station and explains lamp ticking**

- The visibility grid previously seeded only the journey's boarding and destination stations when a trip had no matrix; it now seeds **all stations in your register** (list order, banks of five) — matching the sample, which lists every station of the section. Trim unwanted rows in the entry's matrix editor (Remove).
- The export modal now warns when lamp ticks are blank and explains where they come from: open the trip entry → Footplate observation → Station visibility matrix → tap the YY/G/Y/R buttons under Distant / Home / Starter / Adv. Starter. Tapped lamps print as √.
- The preview line per trip now shows "N stations · M lamp ticks" (counts included the seeded stations), so 0-tick exports are visible before generating.
- Station visibility editor hint updated — stations pre-fill the PDF automatically; lamps are tapped there to record what each aspect showed.

## 1.7.8.31 — 2026-11-23

**Minor: Foot Plate form now matches the office sample layout**

- The station-wise signal visibility grid now prints in the sample's shape: a rotated left stub groups the option rows (Signal Lamp / Visibility / LED brightness), every station gets four sub-columns (Distant / Home / Starter / Adv. Starter), and answers show as a √ in each sub-cell of the station — lamp rows first, then Good / Adequate / Insufficient / Reason (Code), then Excellent / Very Good / Good / Out of focus, with the interference YES/NO row closing the grid.
- Trips whose observation sheet had no visibility grid yet get one printed automatically from the journey's endpoint stations — the grid can no longer go missing because "+ Add station" was never pressed.
- General, Signalling and Train-running checklists print in the sample's two-column arrangement — (a) faces (m), (a)–(d) face (e)–(h) — instead of one long single column.
- Section order now matches the sample exactly: General items, Signalling items, Train running items, then the visibility grid.
- Export footplate forms with more than five stations and the grid repeats in banks of five (marked "contd.") so columns stay readable instead of collapsing into hairline slivers.

## 1.7.8.30 — 2026-11-23

**Minor: fixes to the official monthly formats export (follow-up to 1.7.8.29)**

- Foot Plate forms were printing blank pages — the PDF renderer skipped every block grouped inside a wrapper `<div>`; wrappers now melt away so all content draws.
- The IC certificate had no heading for the same reason — title, railway/department, MONTH OF line and the TO / Through / Division / Station block now print again (title centred, para left, annexure/form-number right).
- `<br/>` line breaks inside table cells and paragraphs were silently collapsed — the Date of inspection cell now prints `DD` on the first line and `MMM YYYY` beneath (e.g. `28` / `OCT 2026`, multi-visit days grouped `13,14`), and "Nature of inspection & time spent" shows the hours band on its own line.
- Monthly-inspection entries recorded before 1.7.8.29 carry no time-spent band; the cell now prints `-` instead of an invisible blank — edit those entries once to set the band.
- Visit day digits keep their leading zero, months print uppercase, and centred/right alignment attributes are honoured in the certificate tables.
- Selecting a footplate trip whose observation sheet was never filled now still prints one default DAY sheet instead of nothing.

## 1.7.8.29 — 2026-11-21

**Major: official monthly formats — IC certificate (Form S&T./IC.3.3) and Foot Plate observation (Annexure 3-A2)**

- Generate Reports has a new "Official Monthly Formats (IC / Foot Plate)" export producing the two office forms from the uploaded PDF samples, A4 landscape.
- IC Certificate: one table row per inspected station — dates visited, nature + time spent (\u22644 / >4 / >8 / >16 Hrs), gear type, condition, the month's repair items gathered from every daily log touching that station (each with its own date), and a "Repairs Required" footer built automatically from the open Signalling deficiencies at those stations.
- Monthly-inspection entries gain four certificate columns: Time spent, Condition, Gear type (pre-filled with "All Signaling & Interlocking Equipment") and Repairs required.
- Foot Plate Forms: one RECORD OF OBSERVATION per shift per trip — general items (a)–(w), signalling items (a)–(n), the station-wise signal visibility matrix (Distant / Home / Starter / Adv. Starter slots against YY / G / Y / R lamps, visibility grade, LED brightness, interference), train-running items (a)–(h) and the two free-text closing items, all headed with the trip's date, train, engine, loco pilot, ALP and guard.
- Observation sheets pre-fill every answer from your previous footplate trip, so only deviations need editing; each answer stays freely editable.
- The TO / Through-SSE / Section lines (one-time) are asked inside the export modal and remembered; railway, division, name and designation come from your profile.

## 1.7.8.28 — 2026-11-18

**Minor: repeated deficiencies count up and raise priority (shown in notifications)**

- When the same deficiency turns up again in the next maintenance / monthly round, record it with one tap: the task list has a "+1 Repeated" action on every pending deficiency, and the Add Deficiency form suggests similar titles entered earlier — tapping one copies it in and adds the repeat. A "Recorded Again" stepper (+/−) sits in the form too.
- The repeat count shows as "×N" wherever the priority appears (task list, Tomorrow's Work, Search, reports, monthly-report export).
- Priority rises with repeats automatically: 2+ repeats mean at least Normal, 3+ mean Urgent (manual choice is never weakened).
- Notifications now lead with the priority — "[Urgent ×3] Title" — and the daily Android notification title shows the urgent count, e.g. "S&T Field Logbook — 5 pending (2 urgent)".

## 1.7.8.27 — 2026-11-12

**Minor: leg drag now follows the finger**

- Dragging a leg by its three-line handle now carries the card along with the touch 1:1; the neighbouring row slides aside (smoothly, not snappily) only once more than half of it has passed under the dragged card, and the card settles into its slot smoothly on release.

## 1.7.8.26 — 2026-11-12

**Minor: temporary-station suggestions, temp stations in row editor, smooth leg drag**

- "Temporary station…" boxes (primary movement and extra stops) now suggest the temporary station names you typed on earlier logs — pick one from the list or keep typing a new name.
- With "Edit the rows" on, the log's temporary stations appear in every leg's From / To dropdown alongside the saved stations.
- Dragging a leg by its three-line handle now slides the rows smoothly (and lifts the dragged card), so the reorder is visible.

## 1.7.8.25 — 2026-11-12

**Minor: drag-to-reorder export legs; footplate details kept separate from inspections**

- "Edit the rows" legs get a three-line drag handle — hold it and move the leg up or down to reorder the Diary / TA export rows (the first leg still feeds the outbound timings, the last the return).
- The daily log view now always shows a separate **Footplate details** section on footplate days — Day / Night shift, direction and the full train / engine / LP / ALP / TMR / remarks rows for every ride.
- Monthly (and other) inspection boxes no longer embed the footplate ride details; they keep only their own fields (station, towards, joint department, periodicity, next due).

## 1.7.8.24 — 2026-11-09

**Minor: thicker table borders on every export**

- PDF, Word and Excel tables (Diary, TA Journal, Muster, PCDO, inspections, materials and the rest) draw a heavier grid so rows and columns stay readable in print.

## 1.7.8.23 — 2026-11-06

**Minor: landscape Search, Notes and Reports actually scroll**

- Landscape Search and Notes put the card grid on a scroller, so logs, deficiencies and note bodies are visible again (Show more / Read full note works). Reports’ left column scrolls; Generate Reports stays a fixed right column.
- Reports tiles sit 5 + 5 in landscape. Logs by Station and Inspection Schedule sit side by side under them. Portrait is unchanged.

## 1.7.8.22 — 2026-11-06

**Major: landscape layout for every tab, not only Home**

- Rotate to landscape and the whole app uses the extra width: Tasks, Search, Reports, Notes, Attachments, Materials and Settings split like Home (filters / nav on the left, content on the right). Cards sit two or three across. Portrait is unchanged.
- Forms, export pickers, log detail, onboarding and tutorials grow with the screen instead of staying a phone-width sheet. Quick Add puts the three actions in a row.

## 1.7.8.21 — 2026-11-06

**Major: landscape Home puts the calendar on the left**

- Rotate to landscape and Home splits: the calendar sits in a narrow column on the left, the timeline on the right. Portrait is unchanged (calendar on top, list below). Collapse stays a portrait-only control.

## 1.7.8.20 — 2026-11-01

**Minor: one-page diary columns stay as wide as their text**

- Fit-on-one-page handed leftover table width to DATE / TRAIN / TIME (hardcoded as column 9, which is only NATURE OF WORK on the TA Journal). A dense month like October stretched those columns past their content, squeezed the work text, and shrank the fitted font.
- Spare room now goes to the real unpinned column (diary col 6, TA col 9). DATE / TRAIN / TIME keep their content width, so the one-page diary matches August / September.

## 1.7.8.19 — 2026-11-01

**Minor: TA Journal Excel opens in Excel and Google Sheets**

- Excel reported an undeclared prefix on the certification underline (a Word `w:` tag in the sheet) and replaced the whole sheet, so the file looked empty. That tag is SpreadsheetML now. One-cell merges are skipped.

## 1.7.8.18 — 2026-11-01

**Minor: TA Journal Excel keeps every date**

- The TA Journal Excel file stopped after the first few dates because the KMS note’s line breaks broke the sheet XML. Every TA day in the period is written now.

## 1.7.8.17 — 2026-10-29

**Minor: Drive no longer overwrites a log you just saved**

- Saving an entry (and the first app-open of the day) only **backs up** new or changed days to Drive. It never pulls the cloud copy over the device.
- Two-way sync (and restore) runs when you **Sign in** or tap **Sync to Drive**.
- A restore that races a save keeps the device copy.
- If more than three dirty days differ from Drive, you are asked whether to push this device or restore Drive; one to three changed days just back up.

## 1.7.8.16 — 2026-10-24

**Minor: muster AMC / DMC span the station row; multi-movement days print station/station**

- With “Include movement station under P / OL”, the AMC NO and DMC NO placeholder cells now merge across the P / OL band and the station row, same as a Rest / NH cell.
- A day with more than one movement prints every station in that cell, joined with a slash (code, or the typed name; FP for Footplate) — extra stops on one log, or several logs on the same day.

## 1.7.8.15 — 2026-10-24

**Minor: shorter P / OL band and merged REST / NH cells when stations are on**

- With “Include movement station under P / OL”, the attendance-code row shrinks to fit P / OL. Rest, NH, CR and leave days merge that cell with the station row so the code sits in one tall stacked cell; Footplate stays split (OL + FP).

## 1.7.8.14 — 2026-10-24

**Minor: optional movement-station row on the muster**

- Export Muster now has “Include movement station under P / OL”. When ticked, a second stacked row prints under the attendance codes with that day’s movement station (code, or the typed name; FP for Footplate). Rest / NH / Leave / CR days stay blank there.

## 1.7.8.13 — 2026-10-22

**Minor: re-editing a Footplate daily log no longer adds a spare movement**

- Opening a saved daily log after “Edit the rows” no longer invents an extra Footplate (or other) stop from the train legs. Extra movements come only from the stops you actually added.

## 1.7.8.12 — 2026-10-20

**Minor: writable remarks on Rest / NH / Leave / CR**

- Rest, NH, Leave and CR daily logs already showed a Remarks box, but it was disabled and the text was discarded on save. You can type a note there now; it stays on the log for your own reference and is not printed in the Diary or TA Journal.

## 1.7.8.11 — 2026-10-11

**Minor: muster file naming, period label and centred sheet**

- The muster file is now named after the designation and the two muster months — JE/SIG/JMDG for the 11 Sep – 10 Oct muster exports as **JE_SIG_JMDG_SEP_OCT** (PDF, Word and Excel); without a designation it falls back to MUSTER_SEP_OCT.
- The export picker shows the full period, not one month: "September - October 2026" instead of "September 2026".
- The printed sheet sits exactly in the middle of the page — equal blank space above and below (with the signature line) and symmetric side margins — instead of leaning on the lower half.

## 1.7.8.10 — 2026-10-11

**Minor: taller muster sheet with header space above**

- The muster PDF sheet now matches the office sample's vertical layout: it starts about a third of the page down, leaving blank **header space above the sheet** (for the file header / stamp), instead of hugging the top edge.
- The sheet itself is taller: every row grows past its text (~24pt) and the attendance-code row is the sample's tall band (~88pt), so printed sheets look like the office muster instead of a compact table. Still one page — the day columns and their widths are unchanged.

## 1.7.8.9 — 2026-10-11

**Minor: temporary stations in search's station filter**

- Search's "All Stations" dropdown now lists every **temporary station** typed on a daily log (the "Temporary station…" one-off names) under a "— Temporary stations —" group, alphabetically, so entries at them can be filtered too.
- Picking one narrows the results to the logs whose movement chain — primary stop, extra stops or legacy row legs — includes that name; Deficiency / Planned Work / Note / Material results are unaffected (temporary stations exist only on logs).

## 1.7.8.8 — 2026-10-10

**Minor: muster sheet enlarged to fill the page**

- The muster table now stretches to the printable width of the landscape page (~94% of the page, like the office sample) instead of the narrower ~75% strip — in the PDF and in Word.
- The header font starts larger (≈12.4pt, matching the sample's ≈12.2pt); the OFFICE / PF NO / NAME / DESIGNATION row still keeps to a single line.
- AMC NO / DMC NO columns run wider than the day columns, like the sample, so their header wraps cleanly to AMC / NO.
- The signature designation line now right-aligns inside the table edge instead of overhanging past it, with extra space above the signature.

## 1.7.8.7 — 2026-10-10

**Minor: muster sheet prints like the office sample**

- The muster export is now **landscape**, and the sheet fills about 70-80% of the page, centred, instead of hugging the edge.
- Attendance codes print **vertically** (one letter under the other) — P, OL, REST and the leave codes, exactly like the office muster.
- Absence codes — REST, NH, CR and every leave kind — print in **red**; P and OL stay black.
- Header fields (OFFICE / PF NO / NAME / DESIGNATION) were re-spanned so each keeps to a single line.

## 1.7.8.6 — 2026-10-10

**Major: Muster export — the attendance sheet, generated from your daily logs**

- Reports → Generate Reports (and the top-bar Export menu) gains **Export Muster (attendance sheet)**. Pick the muster month and the sheet runs from the 11th of that month to the 10th of the next, printed as the two half-rows of days (11 → end of month, then 1 → 10) with AMC NO / DMC NO columns and the designation signature line.
- Every day gets its muster code from that day's daily logs: **OL** for days with a TA-claimed movement (the same rule as the TA Journal), **P** for other logged days (office / HQ / within-8 km movement), **REST / NH / CR** from those entries, **PL** (the app's LAP leave), **CL** or **SICK** from the leave kind. Days without a daily log stay blank.
- The header comes from your profile: railway zone, **Office** (new field in Settings → My Profile, e.g. SSE/SIG/O/JMDG — it falls back to SSE/SIG/O/<HQ> until set), PF No, name (printed as SRI …) and designation with the HQ station appended. AMC NO / DMC NO print as --- to fill in by hand.
- Available as PDF (fit on one page), Word and Excel through the usual Export Report sheet, in Colour or Plain.
- Implemented in `f93c2f9`.

## 1.7.8.5 — 2026-10-01

**Major: live Diary preview while editing export rows**

- While entering a daily log with “Edit the rows” on, a Diary preview of just that entry appears below the row editor. It shows exactly how the DATE / TRAIN NO / TIME DEP / TIME ARR / FROM / TO / NATURE OF WORK rows will print, updating as you edit each leg.
- The preview uses the same row-building logic as the Diary export, so the times, ROAD / train labels and HQ endpoints match the generated PDF and Word output.
- Implemented in `21b1e28`.

## 1.7.8.4 — 2026-09-30

**Minor: Appearance copy, WhatsApp icon, saved legs on Edit, centred monthly dates**

- Appearance no longer shows the long descriptions under Themes and Fonts.
- The S&T manuals WhatsApp group in About uses the WhatsApp symbol.
- Editing a saved daily log keeps the legs and timings that were saved — they stay as they are until you change them. Removed legs no longer come back on their own.
- Dates in the monthly report export sit in the vertical middle of the row.
- Lilac is the default theme and Delius is the default font. This install also switches existing users once; later installs keep whatever they pick.
- Implemented in `c4a2701`.

## 1.7.8.3 — 2026-09-29

**Major: raised surfaces, deeper Home calendar, exact timeline-date sync**

- Key controls and tiles sit raised with a soft shadow, in every theme: the calendar’s Today, go-to-date and month buttons, today and the selected day, the timeline’s date blocks, the Reports stat slabs, and the selected pills in Settings, Tasks, Attachments and Search.
- The Home calendar casts a ledge shadow over the top of the timeline, so the days appear to slide under it as you scroll.
- The calendar’s green highlight now follows the timeline exactly: it jumps from the upper tile to the lower one the moment the calendar’s bottom line crosses the middle of the gap between two daily log tiles — at any date, month or screen size. The solid green block still marks the day you tapped.
- Implemented in `e2cec92`.

## 1.7.8.2 — 2026-09-28

**Major: modern colour PDF and Word exports**

- Colour PDF and Word reports of every type share a new look: deep indigo headings and table headers with white text, a teal accent rule, soft zebra rows and a tinted Total row.
- Plain (no colour) and Excel are unchanged. AI polish can still pick another palette; if it is off or unreachable the new look is the default.
- Implemented in `36e9a81`.

## 1.7.8.1 — 2026-09-27

**Major: eight extra Appearance themes**

- Settings → Appearance adds Butter (yellow + iris), Champagne (cream + emerald), Dragonfruit (night violet + pink), Spark (graphite + lime), Ultra (apricot + violet), Vanilla (cream + burnt orange), Neon (violet ink + lime) and Lilac (lilac + indigo).
- Supporting neutrals and status tints follow each pair so chips, buttons and text stay readable.
- Implemented in `a06393e`.

## 1.7.8.0 — 2026-09-26

**Major: Attachments restyle, manuals groups, extra themes and fonts**

- The Attachments tab matches Notes and Home: glass search, photo/PDF filter chips, rounded cards with a colour stripe, stroke icons instead of a plain list.
- Settings → About no longer calls the Telegram and WhatsApp links “materials groups”. They are S&T manuals groups, with a short note that they are the hub for official PDFs, technical manuals and important updates.
- Appearance gains Forest, Midnight and Rose themes, plus Lexend, IBM Plex and Merriweather typefaces (bundled, offline).
- Implemented in `c562ec1`.

## 1.7.7.95 — 2026-09-26

**Minor: Settings, Materials and the menu share the rest of the app’s look**

- Settings groups sit in rounded cards with a colour stripe, pill tabs, and the same action chips as Home and Reports. Station, staff and tag rows are no longer a flat list.
- Materials uses station cards, a glass toolbar, and a dashed Add row like Notes. Low-stock sits in a rounded banner instead of a full-width strip.
- The hamburger slides in with a brand mark and icon rows for Home, Notes, Attachments, Materials and Settings.
- Implemented in `64bcc27`.

## 1.7.7.94 — 2026-09-26

**Minor: footplate Diary/TA rows stay boarding → other end → boarding → HQ**

- Up still links to the Up train (and Down to Down) on the inspection sheet. Diary and TA rows no longer follow that label: after the road to the boarding station, the first train is always boarding → other end, the next is other end → boarding, then the road back to HQ.
- Clock times stay on those rows in order, so swapping which way is Up does not jump a later time onto an earlier row.
- Implemented in `55b13a2`.

## 1.7.7.93 — 2026-09-26

**Minor: footplate inspection export one From/To per train, Date merged**

- Up and Down now each get their own From and To. A single direction is boarding → other end. When both directions are entered, the daily log asks which way is Up (Down is the opposite).
- Trains on the same date share one Date cell in the PDF.
- Implemented in `d1f8551`.

## 1.7.7.92 — 2026-09-26

**Minor: footplate inspection export includes From and To**

- The footplate inspection PDF (and its preview) now has From and To columns next to Train No., so each ride shows the boarding and other-end stations.
- Implemented in `2779233`.

## 1.7.7.91 — 2026-09-26

**Minor: Home daily-log tile date column vertically centered**

- The weekday / date / month on the left of each tile now sit in the vertical middle of the row, instead of hugging the top. Even gaps between those items are unchanged.
- Implemented in `731ef62`.

## 1.7.7.90 — 2026-09-26

**Minor: Home daily-log tile date column centered with even gaps**

- The weekday / date / month on the left of each tile now sit in a centered column with consistent spacing, instead of stretching to fill the row height. Looks clean on both short and tall entries.
- Implemented in `7247c23`.

## 1.7.7.89 — 2026-09-25

**Minor: restore export/daily-log glyphs, S&T materials groups, Diary preview rows**

- Reports Generate Reports rows keep the pre-1.7.7.70 glyphs (document, calendar, star, diary, money, repeat) in the modern coloured tiles, instead of the later stroke SVGs.
- Home daily-log chips use those same glyphs again (shared, PCDO, disc, resets, inspection, attachments, deficiency, planned).
- Settings → About adds the S&T materials Telegram group and WhatsApp group, next to the existing feedback group.
- Diary / TA Journal export preview now shows edited From/To (and extra legs) instead of always putting headquarters on the From column. The generated file was already correct.
- Implemented in `f781ff0`.

## 1.7.7.87 — 2026-09-25

**Minor: Reports month snap, Search Footplate, attachments chip**

- Reports Custom range → By month now loads the current month when the custom dates are not a full calendar month, instead of keeping the custom data under a month label.
- Search → Stations includes Footplate, so footplate daily logs can be filtered like a station.
- Search “Has attachments” stays on one line.
- Implemented in `59fc5e8`.

## 1.7.7.86 — 2026-09-25

**Minor: Home daily-log tiles no longer show a created-at time**

- The clock under the date on the left of each Home tile is gone. Sparse days (little work, or only a due/planned line) shrink with the content instead of staying tall for that time.
- Implemented in `fef376a`.

## 1.7.7.85 — 2026-09-25

**Minor: Home calendar takes less vertical space**

- Day cells are shorter and tag dots sit inside the cell, so a 6-week month no longer fills about half the screen at Medium font.
- Gradients, the focus ring, swipe, and weekday labels are unchanged.
- Implemented in `6a39cbd`.

## 1.7.7.84 — 2026-09-25

**Minor: calendar highlighter no longer clipped on the first and last rows**

- Scrolling the daily-log tiles draws a ring on the matching day. That ring sat flush with the grid edge, so the first and last weeks cut it off.
- The month carousel now leaves a little vertical room so the ring stays whole.
- Implemented in `fcb979b`.

## 1.7.7.83 — 2026-09-24

**Minor: Alerts grouped by type, then priority, then due date**

- The Alerts list is now Inspections (monthly/quarterly and repeat tags), Planned works, Deficiencies, then Material order.
- Inside each group, Urgent comes before Normal and Later. Overdue items and nearer due dates sit above later ones.
- Implemented in `860c97e`.

## 1.7.7.82 — 2026-09-24

**Minor: Home calendar no longer keeps a blank last week**

- Swiping months rendered previous, current and next side-by-side, so a 6-week neighbour stretched a 5-week month and left an empty row.
- Height now follows the month on screen. Neighbouring months stay off to the side for the swipe animation.
- Implemented in `8f1e9cc`.

## 1.7.7.81 — 2026-09-24

**Major: Modernized calendar with smooth swipe transitions**

- The calendar now renders three months side-by-side (previous, current, next) so swiping between months is buttery smooth — you see the next month sliding in as you drag.
- Day cells have rounded corners and soft shadows. Today is a bold blue gradient, selected dates are a green gradient, and focused dates get a soft ring.
- Weekend headers (Sun/Sat) are tinted blue for visual hierarchy.
- Tag dots are slightly larger and more visible.
- Go-to-date and Today buttons have a frosted-glass style with subtle shadows.
- The carousel uses spring-back physics when you don't swipe far enough.
- Implemented in `89596f7`.

## 1.7.7.80 — 2026-09-24

**Minor: Footplate Night Up from the other end clears that direction**

- Footplate reminders were keyed by boarding station. Riding Night Up+Down from Yerraguntla, then Night Up from Koilakuntla on the same section, still warned Night Up as due from the first ride.
- The same section (either end), shift and direction now share one schedule. Night Up from the other end refreshes Up; Night Down stays on its own last-done date until you ride it again.

- Implemented in `62e47f7`.

## 1.7.7.79 — 2026-09-24

**Minor: Home tiles all animate; every movement shows; footplate calendar dots follow inspection tag colour**

- Daily-log cards on Home all ease in, not only the first few.
- A card with extra stops shows every movement as its own pill, not just the first station. Opening the entry lists the full chain too.
- A Footplate day gets the same calendar dot as Monthly inspection, or Quarterly inspection when the ride is quarterly. Changing those tag colours in Settings updates the dots.

- Implemented in `97dde2d`.

## 1.7.7.78 — 2026-09-24

**Minor: station names on Home, and smoother Home transitions**

- Daily-log cards no longer show an arrow before the station. The name is a small blue pill.
- Opening Home, the calendar chevron, and the first daily-log cards ease in instead of snapping.
- Implemented in `f0d100a`.

## 1.7.7.77 — 2026-09-24

**Major: pick a font style in Appearance**

- Settings → Appearance gains Font style. System keeps the phone default; Delius and Patrick Hand are handwritten, Nunito is rounded, Caveat is a brush script, Atkinson is high-legibility, Literata is a book serif.
- The chosen typeface applies to the whole app. Fonts are bundled in the APK so they work offline. The choice is saved on this device and included in JSON backups.
- Implemented in `26481df`.

## 1.7.7.76 — 2026-09-23

**Minor: Tasks, Reports, Notes and Search look like the rest of the app**

- Task Manager gets a pill sub-tab bar, accent-stripe cards, staggered enter, and rounded filter/action chips — same visual language as Home daily-log cards.
- Reports stat tiles, period picker, station/inspection lists and export rows use stroke icons, colour stripes and press transitions instead of the old emoji outline buttons.
- Notes and Search match: glass search bars, category-coloured cards, pin without the photo-emoji, and typed result rows with a colour stripe.
- Purely visual — no changes to how the app works or to your data.
- Implemented in `198c2e7`.

## 1.7.7.75 — 2026-09-23

**Minor: weekday names on daily-log cards are easier to read**

- Sat, Sun and weekday labels on the left of Home daily-log cards were pale grey. Weekdays are now ink, Saturday amber, Sunday rose, and today stays blue.
- Implemented in `e60aa17`.

## 1.7.7.74 — 2026-09-23

**Minor: daily log date sits on the left again**

- The date on Home daily-log cards under the Calendar is back on the left of each row (day name, number, month), matching 1.7.7.71, instead of a full-width header bar.
- Implemented in `90a7f55`.

## 1.7.7.73 — 2026-09-23

**Minor: Alerts stay on screen; daily log cards look like a new layout**

- The Alerts panel from 1.7.7.71 could spill off the right of a phone. It now sits under the header, full card width, with wrapping titles and a scrollable list.
- The warning photo-emoji on due items is gone. Alerts and the + button sheet use the same stroke symbols as the + button (log, wrench, calendar, repeat, tag, box).
- Daily log rows on Home now have a date header bar (gradient for today, green for the selected day) instead of the old left-hand date column, so the 1.7.7.71 restyle is actually visible.
- Implemented in `b32d04d`.

## 1.7.7.72 — 2026-09-23

**Minor: the app can no longer get stuck on “Loading logbook…”**

- The app reads everything from the device’s own offline storage (IndexedDB). If the phone’s storage was busy in another window or the open request never answered, every read waited forever and the loading screen never cleared.
- Opening storage now gives up with an error instead of hanging, discards the failed connection so the next attempt can retry, and a startup watchdog always reveals the app after a short wait even if storage is slow or wedged.
- Implemented in `cad8ac2`.

## 1.7.7.71 — 2026-09-23

**Minor: notifications and daily log entries look modern**

- The Alerts panel now gives each reminder a colour-coded icon (planned, due, inspection, tag, stock), roomier cards and a friendly “all caught up” empty state.
- Daily log entries on Home got a cleaner card: a tinted date tile (gradient for today), an accent stripe on today / the selected day, clearer chips for PCDO, department, disconnections, counter resets, inspections and attachments, and tinted rows for deficiency-due and planned-work lines.
- Purely visual — no changes to how the app works or to your data.
- Implemented in `943d3bb`.

## 1.7.7.70 — 2026-09-23

**Minor: refreshed, more modern app design**

- Header, bottom navigation, quick-add button, drawer, modals, inputs and buttons all got a cleaner, modern look: deep-blue gradient header, translucent blurred bottom bar with an active pill, gradient quick-add button, rounded glass panels and dropdowns, and softer rounded fields with a clear focus ring.
- Purely visual — no changes to how the app works or to your data.
- Implemented in `77647b6`.

## 1.7.7.69 — 2026-09-22

**Minor: text size shows again on PCDO / monthly exports after a diary or TA Journal PDF**

- After exporting a Diary or TA Journal as Fit on one page or Two pages, the next PCDO, monthly, inspections or other PDF hid the text-size field. Those reports have no page-layout toggle, so a leftover Fit / Two choice was still applied and the size row stayed hidden.
- Fit / Two pages now apply only to Diary and TA Journal. Other exports always show text size (10–96) for PDF.
- Implemented in `797fc4f`.

## 1.7.7.68 — 2026-09-22

**Minor: Export Inspections no longer crashes when Footplate is ticked**

- Opening Export Inspections with Monthly still selected (the default) and then ticking Footplate crashed the page (“this page couldn’t be loaded”). A log that has a footplate ride but no tagged inspection kind has a blank kind, and the combined-types label looked that up as a missing rule.
- The date list and the preview now skip or fall back when the kind is blank, so Footplate (alone or with Monthly) opens as usual.
- Implemented in `45ea1ae`.

## 1.7.7.67 — 2026-09-22

**Minor: split-screen / floating window shows the timeline, not only the calendar**

- Android split-screen and floating windows now resize with the actual window. The home screen used `100vh` (full physical screen), so in a short split pane the calendar filled the window and the log list below it was off-screen and unscrollable.
- The shell now uses dynamic viewport height (`dvh`), so header, calendar and timeline all fit the pane; the list under the calendar scrolls as usual. Horizontal month-swipe on the calendar is unchanged.
- Implemented in `62b7a56`.

## 1.7.7.66 — 2026-09-21

**Minor: profile zone and division fill the TA Journal heading**

- Settings → My Profile (and first-run details) now have Railway Zone and Division dropdowns. The list is the 18 Indian Railways zones as on 1 June 2026, with each zone’s divisions; picking a zone refreshes the division list.
- Nothing selected defaults to South Coast Railway and Guntakal Division. That pair is the TA Journal heading (and the Excel sheet title) unless you pick something else.
- Implemented in `fd36e12`.

## 1.7.7.65 — 2026-09-20

**Minor: monthly inspection reminders track each station side; JSON/PDF Save no longer writes a 0-byte file**

- Monthly, quarterly and maintenance tags now ask for a side by default. The daily log already showed “towards which side?” when those tags were picked; reminders now follow that choice, so doing NOSM only leaves the KLKA side on its own due date.
- Existing monthly / quarterly / maintenance tags are flipped on at next app open. New installs seed them with the side flag already on.
- Save as file for the JSON backup and for PDF/Word exports stages the file in app cache, then copies it through the system picker. A large backup no longer kills the app and leaves a 0-byte file.
- Implemented in `b65b62f`.

## 1.7.7.64 — 2026-09-19

**Minor: AI-polished diary / fit-on-one-page PDFs keep the tuned layout and max font — no overflow**

- With AI Export enabled, the model's chosen column widths could break a dense diary's "Fit on one page" render: giving the long NATURE OF WORK column a narrow share wrapped the work text so much that the table overflowed the printable width (the right edge went blank) and spilled onto a second page, and the fit loop could no longer land on the largest font. The fitted one-page and two-page layouts now own the column widths (the same tuned algorithm that makes the normal export look right); the AI polish still supplies the palette, padding, zebra rows, Total tint and border style.
- The AI can no longer shrink the export's font: its font-size hint is clamped to 0..+2 pt, so the fitted layouts keep the largest size that truly fits.
- Normal exports, standard-size PDFs and Word exports are unchanged — they keep the AI column widths as before.
- Implemented in `92f3439`.

## 1.7.7.63 — 2026-09-19

**Minor: Backup & Drive settings show the total backup on Drive**

- Settings → Backup & Drive now shows how much backup data is stored on Google Drive (size and file count), plus the size of the last upload. The figure is the whole sharded backup, not only the files sent in the latest sync.
- Opening the page while signed in refreshes the total from Drive. Sign-out clears it.
- Implemented in `7f68667`.

## 1.7.7.62 — 2026-09-19

**Major: several PCDO station entries on one daily log**

- A daily log can now file more than one PCDO card. Each card is a station and asks for that station’s special work (by department), disconnection counts and counter resets.
- Tick PCDO, fill the first station, then **+ Add station** for the next. The PCDO export, Reports and log detail group each card under its own station. An older single-station log still opens as one card.
- Implemented in `a5e7dcb`.

## 1.7.7.61 — 2026-09-16

**Minor: a leg added in the Diary / TA export rows editor opens with the From / To dropdowns**

- In “Edit the rows”, a leg added via **+ Add leg** showed From / To as free text: an empty value looked like a typed station name that is not on the list, so the new leg opened in “— Other —” mode. A new leg now opens with the station dropdowns (showing “— Select —”), and free text stays reachable through — Other —. Existing legs with typed or temporary names still open as free text.
- Implemented in `a235260`.

## 1.7.7.60 — 2026-09-12

**Minor: TA for temporary stations, and By Train when both times are ---**

- A typed temporary station (not on Settings → Stations) now counts as farther than 8 km from HQ, so the day’s 100 / 70 / 30 % pick is included in Total TA, the Diary TA list and the TA Journal — the same as a saved “above 8 km” station.
- On Edit the rows, ticking --- on both Time dept and Time arr of a leg selects By Train and sets Train No to --- for that leg only. By Road stays the default until both dashes are ticked.
- Implemented in `34c0781`.

## 1.7.7.59 — 2026-09-12

**Major: copy one daily log onto several other dates**

- Open any daily log and tap **Copy to dates**. Pick one or more dates on the month grid (or type a date) and the same movement, work, timings, tags and attachments are saved as new entries on each date. The original is unchanged; each copy can be edited on its own.
- The entry’s own date cannot be picked. Dates that already have a log are marked with a green dot; copying onto them adds another entry rather than replacing what is there (you are asked first).
- PCDO special-work date follows the copy; a CR’s “rest day earned on” stays on the original rest day.
- Implemented in `0c6ec79`.

## 1.7.7.58 — 2026-09-10

**Minor: Logs by Station counts every stop on a multi-movement day, and Medium is the default font size**

- Reports → Logs by Station used only the first station of a daily log, so a chain HQ → A → B → C was listed under A alone. Second and third (and further) extra stops now each get the log: the count goes up for every stop, and tapping a station opens every log that visited it, including temporary typed names.
- Settings → Appearance font size now defaults to Medium (was Large). An already-saved Small / Medium / Large choice is unchanged.

## 1.7.7.57 — 2026-09-10

**Major: a daily-log movement can use a temporary station without adding it to the stations list**

- Station / Movement now has **Temporary station…** under the saved stations. Type a name for a one-day (or few-day) stop; it is stored only on that log and extra stops — **Save station** / Settings → Stations is unchanged.
- Reopening the log still shows the typed name. Extra stops in a multi-movement chain can be temporary too.
- Home, Reports → Logs by Station, Diary / TA print, search and log detail use the typed name like any other movement. TA Journal still needs a saved station with distance from HQ; auto-timings stay blank until times are entered by hand.
- With “my stations only” on, a temporary name still appears on Home (Rest / Leave / CR / NH / Footplate do not).
- Implemented in `e363baa`.

## 1.7.7.56 — 2026-09-09

**Minor: AI-polished exports can no longer run past the page edge, and fit layouts use the largest font that truly fits**

- Fixed a layout overflow in AI-polished PDFs: the model's column percentages were floored by each column's full single-line width, so a long work-description cell (e.g. "CARRIED OUT REPLACEMENT OF 18A POINT ROLLERS..." at a large text size) inflated its column to several times the printable width and pushed the table off the right edge of the page. The model's percentages now only distribute the *slack* left over after every fixed column is guaranteed its one-line width and the long free-text column its widest word plus a readable minimum — the final column widths always sum exactly to the printable width, so no model reply can overflow the page. As a last resort (text size so large that even the one-line minimums exceed the page) fixed columns yield back toward their widest word before the row is scaled to fit.
- Fit-on-one-page (and fit-on-two-pages) now pick the largest text size that satisfies **both** constraints: the report stays on one (or two) pages *and* the required table width — fixed columns on one line plus a readable free-text column — still fits inside the page at the tightest margins. Before, a size that fit vertically but overflowed horizontally was accepted.
- The model prompt now states explicitly that the column percentages must add up to 100 and that the longest free-text column gets the largest share (the previous reply gave it 4 of 100, which the floor then magnified into the overflow).
- Implemented in `ffac9e6`.

## 1.7.7.55 — 2026-09-08

**Minor: AI export calls now go through the device's own network stack (fixes "The AI endpoint could not be reached")**

- The Capacitor WebView serves the app from its internal `capacitor://` scheme — not `file://` — so the `setAllowUniversalAccessFromFileURLs` flag added in 1.7.7.54 never applied, and every JavaScript `fetch` to `router.bynara.id` was still rejected by the WebView's CORS check (the router sends no `Access-Control-Allow-Origin` header).
- All AI calls — the export polish request, the Settings "Test connection" probe and the "Load models" listing — now run through Capacitor's built-in native HTTP bridge on the Android shell. The request is made by the device's own network stack (no WebView involved, so no CORS applies), with a 20 s timeout; in a regular web preview the same calls keep using the `/api/ai` proxy routes.
- Web-preview fallbacks are unchanged: a bad model reply still degrades to the standard look, and the model dropdown still falls back to the built-in list when the endpoint can't be reached.
- Removed the ineffective `WebView` flag from `MainActivity` (it only applies to `file://` origins, which this app does not use).
- Implemented in `d9e91ff`.

## 1.7.7.54 — 2026-09-08

**Minor: AI export now works on-device, plain exports get layout polish too, and Settings gains a model dropdown**

- Fixed an in-app proxy route (`src/app/api/ai/route.ts` and `/api/ai/models`) so the app can call the owner's `router.bynara.id` endpoint from the Capacitor WebView without hitting CORS blocks — the server forwards requests and adds the required `Access-Control-Allow-Origin` header.
- Plain (no colour) PDF and Word exports now also receive AI layout polish: column widths, cell padding, zebra rows, Total-row tint and border style. The palette is ignored for plain exports; only the layout settings are applied. Excel exports remain untouched.
- Settings → AI Export: the free-text model field is replaced by a `<select>` dropdown populated from the upstream `/v1/models` endpoint ("Load models" button). Base URL, API key and model are no longer auto-saved on every keystroke — they are committed with an explicit **Save settings** button. A "Test connection" button remains below.
- The default model is `agnes-2.5-flash` (the build-time `.env` default); the router also lists `qwen3.8-27b` as temporarily unavailable, so it stays in the dropdown but won't work until the upstream recovers.
- Implemented in `ffac9e6`.

## 1.7.7.53 — 2026-09-08

**Minor: AI export now works on-device via an in-app proxy route (fixes CORS block)**

- The upstream AI router (`router.bynara.id`) does not return `Access-Control-Allow-Origin` headers, so the Capacitor WebView on the phone blocked every AI call outright — even though the same endpoint works fine from a normal browser or curl. Added `src/app/api/ai/route.ts` as an origin-side proxy: the app calls `/api/ai/chat/completions`, the server forwards it to the router with the device's stored API key, and returns the response with correct CORS headers. No user-visible change; the Settings UI already had a model field you can edit at any time.
- Implemented in `e6df5f1`.

## 1.7.7.52 — 2026-09-08

**Minor: the AI export default model now matches the router.bynara.id endpoint**

- The build-time default model was `qwen3.8-27b`, which the owner's `router.bynara.id` endpoint does not recognise, so Colour PDF / Word exports fell back to the standard look even when AI Export was enabled. Changed to `agnes-2.5-flash`. The model field in Settings → AI Export remains editable for users who want a different model.
- Implemented in `ee9c378`.

## 1.7.7.51 — 2026-09-08

**Major (p-build only): AI export polish — Colour PDF and Word reports get a live layout pass from your AI model, with the standard look as fallback**

- New **AI Export** tab in Settings (personal / auto-timings build only). Switching it on asks for a password; switching it off does not. Base URL, API key and model are configurable; this build ships with the owner's defaults. The key stays on the device and is included in Settings backup.
- When enabled, a **Colour** PDF or Word export sends the report's structure (headers, row count, relative column widths — not the cell values) to an OpenAI-compatible model. The model returns a JSON layout: a curated palette (navy / indigo / forest / teal / burgundy / slate / charcoal / classic), column widths, cell padding, zebra rows, Total-row tint and border style. The answer is strictly validated and clamped, so a bad reply cannot break the export.
- If the AI is unreachable, times out (~20 s) or returns something unusable, the export proceeds with the standard 1.7.7.50 look. **Plain (no colour)** reference forms and Excel never go through the AI.
- Implemented in `a002641`.

## 1.7.7.50 — 2026-09-05

**Minor: a stray tap in the "Edit the rows" panel no longer deletes export rows**

- With an entry's **Diary / TA export rows** open for editing (a single-station entry after tapping "Edit the rows", or a multi-stop entry where the rows are on automatically), tapping the panel's **blank areas** — the description text, the gaps between row cards, a card's border — was forwarded by the browser to the first row's **Remove** button, so every stray tap silently deleted one export row. It affected single and multi-stop entries alike, including entries carrying a Footplate ride.
- The rows panel and the form's other many-control sections (Station / Movement, Timings, Travel Details, the KMs-marker question, Tags, Attachments) — plus the staff form's Assigned Stations picker — no longer wrap everything in one HTML `<label>`, so a tap on a blank area can no longer fire one of them; every control now reacts only to a tap on itself.
- Implemented in `89aee17`.

## 1.7.7.49 — 2026-09-05

**Minor: station filter for the completed-task archive, and photo / file attachments on important notes**

- Tasks → **Archive** tab gains a **Station** dropdown (alongside the From / To dates) to show only the completed deficiency tasks and planned works finished at one station. The Clear button now also resets the station.
- **Important Notes** can now carry **photos and PDF files**, using the same attachment picker and thumbnail row as the task forms. Thumbnails sit under each note's chips and open in the same full-screen preview; the Add / Edit Note form gains an attachments field with per-file remove buttons. Existing notes without attachments are unaffected.
- Implemented in `bf7954c`.

## 1.7.7.48 — 2026-09-04

**Minor: joint inspections run on a half yearly cycle instead of monthly, with dedicated half yearly / quarterly reminder settings**

- The joint inspection tag no longer offers a **monthly** cycle: in a log entry the joint inspection's periodicity is now **Half yearly** (180 days) or **Quarterly** (90 days). Joint entries previously recorded as monthly are read as half yearly everywhere (schedule, log details, inspections report).
- New **Joint inspection reminder** in Settings → Notifications, under the footplate one: switch the **half yearly** and **quarterly** reminders on or off, and for each set the **periodicity** in days (blank = default 180 / 90) and the number of days **before due** to start warning (blank = 5) — both fields editable.
- Joint reminders stay tracked **per station, per partner department** (Engg / OHE) and per cycle, exactly as before. Due-date notifications and Reports → Inspection Schedule now also show the cycle, e.g. "Joint Inspection — STN (with Engg) · Half yearly".
- The inspections report's Periodicity filter now offers the cycles available for the selected types (half yearly / quarterly for joint, monthly / quarterly for footplate).
- The "next due" line in a joint entry's details now follows the chosen cycle (180 / 90 days) instead of the fixed default.
- Implemented in `f5a4d33`.

## 1.7.7.47 — 2026-09-04

**Major: tap a timeline date that has no daily log to add that day's log**

- On Home, a date card in the bottom timeline that has **no daily log** is now tappable: an empty date shows a blue "No entry — tap to add" line, and tapping the card opens the **Add Daily Log** form with that date already filled in. Saving files the entry on the tapped date, exactly like adding from the + button.
- The tap also works on dates that only show "Deficiency due" or "Planned" lines — those dates still have no daily log, so a small "+ Add daily log for this date" hint appears under the task lines and tapping opens the same form for that date.
- Dates that already have a log are unchanged: tapping an entry still opens its details.
- Implemented in `4d53aae`.

## 1.7.7.46 — 2026-09-04

**Minor: zoomed photos no longer clip, and BACK on the export sheet returns to the Generate modal**

- Zooming a photo in an attachment preview no longer clips the left side of the picture or leaves a blank strip on the right. Pinch, double-tap and drag still work the same way.
- After tapping **Generate PDF** (Diary, TA Journal, Tomorrow's Work, PCDO, Inspections, Monthly), the Generate options card stays open under the "Export Report" sheet. **Back** or **Cancel** closes only the sheet and you are back on that card; **Share** or **Save** still closes both once the file is actually shared or saved.

## 1.7.7.45 — 2026-09-04

**Minor: the Android back key now closes the export report sheet properly, and attachments can be zoomed**

- In Reports (and the top-bar Export menu), after tapping **Generate PDF** the "Export Report" sheet (PDF / Word / Excel, Colour / Plain, page layout) now claims the Android **back** key: pressing back closes that sheet and you stay on the screen you were on (e.g. Reports) instead of the app silently jumping to the Home tab behind the still-open sheet. A further back press then closes the export options card as before, and **Cancel** (or tapping outside the sheet) likewise simply closes it — you end up back where you started, never on Home.
- **Attachments can now be zoomed.** In every place you preview an attachment (log details, task rows, the Attachments tab):
  - **Photos** — pinch with two fingers to zoom (up to 600%), double-tap to jump to 250% (double-tap again to go back), and drag to pan. A small "percentage · Reset" chip appears while zoomed. In the web preview the mouse wheel and double-click work the same way.
  - **PDFs** — pinch, double-tap (to 200%) or drag to move, plus a small **− 100% +** toolbar with a **Fit** button (up to 400%).
  - At 100% everything looks exactly as before.

## 1.7.7.44 — 2026-09-04

**Minor: materials are searchable in Global Search, the Tasks sub-tabs can be swiped, and the calendar month swipe is more sensitive**

- Global Search now also searches **materials**: type a material name (or the equipment it is filed under) and a "Material" result appears with its required and in-hand quantities. The type filter gains a "Material" option, and the station filter works for materials too (it only lists a material when it actually has a requirement, stock or a transfer at that station). Tapping a result opens the Materials screen with the relevant station group expanded, scrolls to the material and highlights it briefly.
- The **Tasks** tab now responds to a horizontal swipe: swiping left / right moves between its sub-tabs (Deficiencies / Planned / Archive) with the same slide-in animation the Settings groups use. Tapping the tab labels still works, and swiping is ignored while a task form or an attachment preview is open.
- The Home **calendar**'s sideways month swipe is more sensitive — a noticeably shorter drag now flips to the previous / next month. Vertical scrolling of the calendar is unchanged.

## 1.7.7.43 — 2026-09-03

**Major: reminders for tags that ask for the station side are now tracked per side, and the side picker remembers each station's sides**

- An inspection tag flagged "asks for side" in Settings (e.g. point oiling) now tracks **each side of the station separately**: every side you pick ("towards X side") keeps its own last-done date and its own due date. Do one side on Monday and the other on Friday, and the Friday side is due a full cycle after Friday while the Monday side is due a full cycle after Monday — each warns on its own count-down and is tracked as overdue after its due date, exactly like the footplate Up / Down split.
- An entry done as **"Both sides"** refreshes the schedules of **both** sides of the station at once, so one entry satisfies both. Do only one side during a period and the other keeps waiting: its warning comes on its own due date and it is tracked as overdue after it.
- Until you have named sides, the schedule shows as "Both sides" (no specific side entered yet) or "The other side" (exactly one side named). Once both sides are named, only the two specific side schedules remain.
- The "towards which side?" question in the log form (and the per-tag question for custom "asks for side" tags) now offers only the **two sides remembered for that station**, plus **Both sides** and **Pick another station…** (the full list of stations). The first two sides you pick for a station become its remembered sides for the next entries at the same station.
- Picking a new, unremembered station for a station that already remembers two sides asks **which remembered side the new one replaces**; cancelling keeps the current selection.
- The remembered sides live in app settings, so they are carried by backup and restore.
- Reports → Inspection Schedule now lists each side of the station as its own row, e.g. "Point Oiling · SECUNDRABAD JN → towards ALVARPET side" with its last done and next due.

## 1.7.7.42 — 2026-09-03

**Minor: footplate reminders are now tracked per direction (Up / Down, Day / Night), with a dedicated reminder setting**

- Footplate inspection is now scheduled **per direction**: a station's Day Up, Day Down, Night Up and Night Down each keep their own "last done" date and their own due date. Doing only Up no longer refreshes the Down schedule — Down stays due on its own cycle, and its warning starts on its own count-down. Doing **Both** satisfies both directions at once.
- Each direction is due again **after the periodicity it was entered with** (the Monthly / Quarterly period picked in the entry — the Settings values below set those lengths), you are warned a set number of days **before that due date**, and once the due date passes the direction is tracked as overdue until you do it again.
- Day and Night are tracked completely independently, exactly the same way.
- New setting in **Settings → Notifications**, below the deficiency reminder: **Footplate inspection reminder** — switch the monthly and quarterly reminders on or off, set the **periodicity** (blank = default 30 days monthly / 90 days quarterly), and the number of days **before due** to start warning, each separately for monthly and quarterly. Blank warn fields default to 5 days. Overdue directions always warn, and the tag-level "Remind me" still switches all footplate reminders off.
- The Reports → Inspection Schedule now shows each footplate direction as its own row, e.g. "Footplate Inspection · SECUNDRABAD JN — Day Up" with its last done and next due.

## 1.7.7.41 — 2026-09-03

**Minor: the row editor has a Cancel edit button, and the Android back key now closes open screens and returns to the previous tab**

- The Diary / TA export rows editor (opened from a single entry via "Edit the rows") now has a **Cancel edit** button next to "+ Add leg". It discards the row session: a plain single entry goes back to the normal Timings block, while rows that are structural for the entry (two or more movements, or an entry that saved custom rows) revert to the saved / auto-generated rows.
- On Android, the hardware back key now first closes the topmost open screen — the Reports export modals (Tomorrow Work, PCDO, Diary, TA Journal, Inspections), the attachment preview in log details and task rows, the note form and category manager, the Materials forms and export menu, and the Settings modals — instead of jumping to the Home tab.
- Back inside the row editor (entered via "Edit the rows") first cancels the row edit; one more press closes the log form.
- With no screen open, back on a tab now returns to the previously visited tab (e.g. Reports → Tasks → Home) instead of always jumping straight to Home. Double-press-to-exit on Home is unchanged.

## 1.7.7.40 — 2026-09-03

**Minor: a tagged inspection on a day with a Footplate movement is no longer lost from the Inspection Schedule**

- When a daily log carries more than one movement and one of them is a Footplate, the inspection tagged on that day (e.g. a Monthly Inspection at a station) is no longer clobbered by the Footplate ride. The log keeps the tagged inspection in its own fields, and the Footplate ride is tracked separately from its Footplate journey data — so the Inspection Schedule, the due/overdue notifications and the Inspection reports now show BOTH the station's monthly schedule and the Footplate schedule.
- A Footplate ride still counts as a Footplate inspection even when the Footplate tag is not ticked. Footplate reports (PDF export and its preview) now list every ride, including rides on logs saved under another tag.
- Logs saved before this fix that combined a Footplate ride with another inspection tag kept only the Footplate fact — re-saving such an entry (confirming the tagged station) restores its missing schedule.

## 1.7.7.39 — 2026-09-03

**Minor: TA Journal one-page export spreads the profile, days-summary and signature blocks over the full table width**

- In the fit-on-one-page TA Journal the profile rows (Name / Designation / P.F.NO / Pay Metric and Headquarters / Month / B.U.No / Pay), the days-summary lines (100 % / 70 % / 30 % / TOTAL) and the signature lines with their labels no longer shrink with the fitted table — they spread over the full table width at up to the default size: the font only grows while every value stays on one line and the columns keep their clearance. Very long profile values still shrink the block rather than wrap or overflow it.
- The certification line ("I here certify that…") now spans the full table width on a single line instead of sitting small and left-aligned; it is the only block in that layout that may wrap.
- Both profile lines keep their four columns vertically aligned (same x start on every line). The fitted table font is unchanged — a dense 16-day month still fits at 7.11pt, and a 12-day month now lands one size up at 8.89pt.
- Two-page and manual-size TA exports are unchanged.

## 1.7.7.38 — 2026-09-02

**Minor: TA Journal one-page export sizes the Nature of Work column to its content and fits a larger font**

- In the fit-on-one-page TA Journal, the Nature of Work column no longer absorbs the whole leftover row width — it is sized to the widest work-text line (floor 40pt, never wider than the room the other columns leave). Any leftover room is spread over the date / train / time / station / kms / days / amount columns, so the table still fills the full page width and those cells get roomier.
- On a fitted one-page TA Journal the title, heading, profile rows and signature block now shrink with the table instead of staying at their default size. The freed vertical room lets the fit land on a larger body font — a dense 16-day month now renders at 8.0pt instead of 6.2pt, and 8–10 day months at 8.9pt.
- No overflow: the Nature of Work column can never exceed the room available, and every fitted render stays inside the page margins. Two-page and manual-size TA exports are unchanged.

## 1.7.7.37 — 2026-09-02

**Minor: Footplate train numbers in the Diary / TA row editor keep every digit as you type**

- Typing a train number in Footplate details no longer leaves only the first digit on that ride's Diary / TA export row. Each extra character now updates the matching train leg, and boarding / alighting times from the Footplate form follow through as well.

## 1.7.7.36 — 2026-09-02

**Minor: Footplate details sit above Diary / TA rows, and single-Footplate Edit the rows is no longer inside Disconnections**

- A daily log with Footplate now asks for boarding / trains (Footplate details) first; the Diary / TA export-row editor and the single-ride Timings / Edit the rows block sit below that group.
- On a single Footplate entry, tapping Edit the rows no longer opens inside the Disconnections Given card — those rows belong with the Footplate details above.

## 1.7.7.35 — 2026-09-02

**Major: tap a Reports list row to open that entry, Back returns to the same list**

- Every Reports list that shows entries — Daily Logs, Total TA, PCDO Special Works, Disconnections, Counter Resets, Leaves, Logs by Station, Inspection Schedule, Deficiencies and Planned Works — now opens the matching daily log (or task) when you tap a row.
- Closing the entry, or pressing Android Back, returns you to the same Reports list you came from, not Home.

## 1.7.7.34 — 2026-09-02

**Minor: single-movement entries can edit Diary / TA rows after tapping Edit the rows**

- A daily log with only one station or Footplate movement now has an **Edit the rows** button on the Timings block. The Diary / TA export-row editor stays locked until that button is tapped; after the click, each leg can be edited the same way as a multi-movement chain (From / To, times, Road / Train, ---). Two or more movements still open the editor automatically.

## 1.7.7.33 — 2026-09-02

**Minor: multi-movement export rows can print --- instead of a clock time**

- When two or more movements are selected, each Diary / TA export row now has a **---** tick next to Time dept and Time arr. Ticking it writes --- in that column of the Diary and TA Journal instead of a clock time (or the auto-generated fallback). A single movement keeps the normal time pickers with no --- option.

## 1.7.7.32 — 2026-09-01

**Minor: Down-only Footplate train legs follow boarding → other-end instead of reversing or repeating the boarding station**

- A single Footplate ride with only Down selected (Day or Night) no longer swaps From/To on the train movement — the train now leaves the boarding station for the other end, matching the rest of the journey sequence.
- When two or more Footplate rides are in the same daily log and a ride is Down-only, that ride no longer writes boarding → boarding and no longer starts the HQ return from the boarding station. Each Down hop now goes boarding → other end, and the next road leg (or HQ return) continues from the other end.

## 1.7.7.31 — 2026-09-01

**Minor: multi-movement inspection export lists every Footplate ride, and tags pick which chain station they apply to**

- A daily log with two (or more) Footplate rides now lists each ride on its own row in the Inspection export — Day/Night, train numbers and date — instead of showing only the first ride.
- When a daily log has two or more station movements, selecting an inspection tag (monthly, point oiling, and the rest) shows **Applies at which station?** so the tag is recorded against the chosen stop, not always the first.

## 1.7.7.30 — 2026-09-01

**Minor: each Footplate in a movement chain has its own boarding / trains form and export legs**

- Selecting Footplate more than once on the same daily log no longer reuses a single shared boarding-and-trains form. Each Footplate stop now has its own Journey panel — boarding station, other end, Day / Night, train numbers and times — and the Diary / TA export rows follow each ride in chain order instead of combining them.

## 1.7.7.29 — 2026-09-01

**Minor: extra-stop picker keeps Footplate selected and available more than once**

- Selecting Footplate as a later movement no longer falls back to "Select another stop" — the extra-stop picker now keeps Footplate as the chosen value.
- Footplate stays in the extra-stop list after it is used, so a second or third stop can also be Footplate. Extra Footplate stops still share the same boarding / trains form.

## 1.7.7.28 — 2026-09-01

**Major: mix a Footplate ride into a daily-log movement chain**

- **Footplate joins the chain as a stop.** In a daily log you can now combine station stops with a single Footplate journey in the same entry. The Footplate appears as a special stop in the movement chain — set its boarding and other-end station and the Day / Night trains exactly as on a regular Footplate day.
- **Export rows follow the ride order.** The Diary and TA Journal list every leg of the chain in order — the road legs to each station plus the Footplate's boarding and train legs — so a mixed trip reads top-to-bottom as you actually travelled it.
- **One Footplate per entry.** Only one Footplate journey is allowed per daily log; once the chain already includes one, the option is hidden from the extra-stop picker. Use a separate daily log for a second Footplate ride.

**Minor: multiple movements per daily log — export rows open by adding another movement, and no longer appear before one is selected**

- **Add another movement below the picker.** In a station-movement daily log, once a movement is selected an **Add another movement** button appears beneath it. Tap it to add a second (or further) station to the same entry; every extra stop gets its own picker with a Remove button.
- **Export rows enable with two or more movements.** The always-visible "Edit export rows" panel is removed — the form no longer offers it when no movement is selected. Instead, selecting **two or more** movements automatically switches the entry to the editable leg list (HQ → station → … → station → HQ), one row per leg with its own From / To, times and Road / Train details. Removing the extra stops falls back to the normal two-row layout.
- **Saved chains are remembered.** Entries saved with multiple movements re-open with the same stops in the pickers, and the legs keep their typed times and modes while the stops are changed or reordered.

## 1.7.7.26 — 2026-08-31

**Major: editable Diary / TA export rows in the daily log**

- In the daily-log form for a station movement, you can now switch on **Edit export
  rows** and replace the fixed two-row layout (HQ → station, station → HQ) with an
  editable list of journey legs. Each leg carries its own From / To, Time dept,
  Time arr and Road / Train (with train number). You can add, delete or reorder
  legs freely. The first leg&apos;s times feed the primary tour timings; the last
  leg feeds the return timing so the LogDetail modal and auto-generated-timings
  builds stay consistent.
- Both the Diary and the TA Journal exports honour custom legs — each leg becomes
  one table row with the date and nature-of-work columns spanning all legs, just
  like footplate days. When no custom rows are present the layout falls back to
  the original two-row format unchanged. From and To can be picked from the saved
  stations list (including the HQ) or typed as free text when the required place
  is not yet in the station list.

## 1.7.7.25 — 2026-08-31

**Minor: auto timings — the going (HQ → station) and return (station → HQ) travel durations are now drawn independently**

- In the personal (auto-timings) build, every generated tour previously used a single one-way travel duration for both directions, so the going and return legs always had exactly the same length even though the two journeys can differ in reality.
- **Fix:** `tripTimes` in `src/lib/travel.ts` now draws two separate one-way durations from the station's travel range — one for the HQ → station leg and one for the station → HQ leg — so the outbound and return legs can differ. The tour-length window condition (minHrs → maxHrs) still applies to the overall return-arrival minus departure span. A safety clamp keeps the return departure after the outbound arrival even when the two drawn legs together would exceed the tour. Generated times stay deterministic per (date, TA rate, travel range) and on the 5-minute grid; the manual-timings build is unaffected.

## 1.7.7.24 — 2026-08-31

**Minor: Materials list — material name moves on top, stats laid out horizontally, action buttons no longer overlap**

- Each material row previously showed the material name + Required / Min spare / Received / Used / In hand pills in a left column that was squeezed between the page edge and the Receive / Use / Transfer / Req buttons on the right. Long material names overlapped onto the buttons, and the pill stack wrapped vertically, wasting horizontal space.
- **Fix:** restructure the row vertically — the material name sits on its own full-width line at the top, the Required / Min spare / Received / Used / Transferred / In hand pills follow on a horizontal line beneath it (wrapping only when truly needed), and the action buttons (Receive, Use, Transfer, + Req, Req, Details) sit on a row below the stats. Nothing overlaps and the row uses the full width.

## 1.7.7.23 — 2026-08-30

**Minor: two-page Diary export fills page 1 before spilling to page 2**

- The previous two-page layout used a manual half-split (`Math.ceil(dayKeys.length / 2)`) with an explicit `<div class="page-break">` marker. When a month had fewer entries than roughly half its days, page 1 still ended up with a small table and a large empty gap, while page 2 carried the rest — leaving both pages looking sparse.
- **Fix:** drop the manual split entirely. The Diary now exports as one continuous table (all day rows) followed by the signature line. autoTable's native pagination takes over — each row lands whole; if it won't fit on page 1 it moves to page 2. Page 1 therefore fills to capacity before anything spills, giving a balanced layout even for months with few diary entries. The Excel sheet stays one continuous grid unchanged.

## 1.7.7.22 — 2026-08-30

**Minor: two-page TA Journal fills page 1 before spilling to page 2**

- The previous two-page layout used a manual half-split (`Math.ceil(taDays.length / 2)`) with an explicit `<div class="page-break">` marker. When a month had few TA days the split still forced a second table onto page 2, leaving page 1 looking sparse and under-filled.
- **Fix:** drop the manual split entirely. The TA Journal now exports as one continuous table (all day rows + the TOTAL row) followed by the summary/cert/signature block. autoTable's native pagination takes over — each full day row (or the TOTAL row) lands as one unit; if it won't fit on page 1 it moves whole to page 2. Page 1 therefore fills to capacity before anything spills, so the layout looks balanced and no day row is ever split in half. The column header repeats automatically via autoTable's default `showHead: "everyPage"` setting. The Excel sheet stays one continuous grid unchanged.

## 1.7.7.21 — 2026-08-30

**Minor: one-page TA Journal NATURE OF WORK column uses all remaining space instead of being capped at content width**

- The v1.7.7.20 fix gave column 9 an explicit `cellWidth` equal to
  `Math.min(content9, avail - used)`, which prevented it from swallowing the
  whole page margin but also capped it at its own text width — leaving empty
  space inside the column whenever the nature-of-work description was shorter
  than the room available. The column's space utilisation remained poor.
- **Fix:** drop the content-width cap and assign column 9 the full remaining
  room (`avail - used`) directly. It now fills every available pixel up to the
  page edge while still being floored at `MIN_NATURE_COL` (40pt) so the column
  never collapses. No extra wrapping is introduced because the cap was removed,
  not lowered. Only the one-page fit build is affected; two-page and manual-size
  exports keep their existing behaviour.

## 1.7.7.20 — 2026-08-30

**Minor: one-page TA Journal export lands on a larger font and stops giving the whole right margin to NATURE OF WORK**

- The fit-on-one-page loop was shrinking the font all the way down to the 6pt
  floor for a typical 31-day month because the default cell padding left
  enough vertical space only at that minimum. At the same time, autoTable's
  default layout gave every unassigned column the remaining table width — so
  NATURE OF WORK (the only unfixed column) absorbed the full ~280pt leftover
  and sat next to very narrow fixed columns, with the body text barely using
  the extra room.
- **Fix — tighter padding in the one-page build only.** `buildFitOnePagePdf`
  now passes `cellPad = 3` internally (down from the default 4) when no
  explicit pad is requested. Rows shrink by a couple of points each, freeing
  enough vertical room for the fit loop to land on a larger font size — for a
  dense 31-day month with medium-length nature text the final size rises from
  6 to 8, with short-text months still rendering at the user's chosen size.
  The two-page and manual-size exports keep `cellPad = 4` untouched.
- **Fix — cap the NATURE OF WORK column at its own content width.** In the
  same one-page build (`fitMode`), the renderer gives column 9 an explicit
  `cellWidth` equal to the measured content width (`fit[9].full` / `hf[9].word`),
  floored at 40pt and capped at the remaining room left by the fixed columns.
  This stops autoTable from handing the column the entire leftover strip
  (a near-empty ~280pt column) while never forcing text below its natural
  width — so no extra wrapping is introduced, and the "rigid fixed width
  caused overflow" failure from the previous data-width attempt is avoided.
  Implemented in `src/lib/pdf.ts`.

## 1.7.7.19 — 2026-08-30

**Minor: fix overflow in TA Journal NATURE OF WORK column caused by wrong fix in 1.7.7.18**

- The 1.7.7.18 fix added `data-width="90"` to the NATURE OF WORK column header,
  but that made autoTable treat it as a rigid fixed-width column — when work text
  was longer than 90pt the cell overflown instead of shrinking or wrapping. At the
  same time the proportional scaling that fit-on-one-page relies on no longer
  helped because the body-fit fallback (which raises the width when content is
  wider than the reference) overrode the cap entirely.
- **Fix:** drop `data-width` on the NATURE OF WORK header again and instead apply
  a 120pt upper cap directly in the PDF renderer (`src/lib/pdf.ts:871`). The cap
  only activates when content-width overrides are present (i.e. inside the
  fit-on-one-page shrink loop), so the regular two-page layout stays fully
  flexible. Capping at 120pt prevents the column from hogging all remaining room
  and lets the fixed columns take more of the page, which pushes the one-page
  font size up without any text overflow.

## 1.7.7.18 — 2026-08-30

**Minor: the TA Journal NATURE OF WORK column is capped so fit-on-one-page uses a larger font**

- The NATURE OF WORK column had no fixed width, so it absorbed all remaining
  table room and left the fixed columns (DATE, TRAIN NO, TIMES, STATIONS, KMS,
  DAYS, AMOUNT) with a disproportionate share of the page — the available font
  size shrank more than necessary before fitting on one page.
- **Fix:** in fit-on-one-page mode the renderer now caps the NATURE OF WORK
  column at 120pt (`src/lib/pdf.ts:871`). Before the cap the body-fit fallback
  could expand it far beyond what the page allowed, eating space that should
  have gone to the fixed columns. Capping it lets the margin shrink further and
  pushes the one-page font size up; the cap only applies when content-width
  overrides are active (fit-on-one-page), so the regular two-page layout is
  unaffected.

## 1.7.7.17 — 2026-08-30

**Minor: fit-on-one-page shrinks TA Journal columns with the text instead of keeping fixed widths**

- When "Fit on one page" reduced the font size the fixed `data-width` values
  kept the columns at their original pt widths while the text shrank, leaving
  more empty space than content in each cell.
- **Fix:** `buildFitOnePagePdf` now re-measures body and header content widths
  at each reduced font size and derives per-column scale factors, replacing the
  fixed widths so columns shrink in lockstep with the text. Both margins and
  autotable `cellWidth`s use the scaled values, maximising the final font size
  without overflow. Implemented in `90925a0`.

## 1.7.7.16 — 2026-08-30

**Minor: the TA Journal signature lines have more space above them for signing**

- The certification paragraph and the three signature lines (CONTROLLING OFFICER,
  HEAD OF OFFICE, SIGNATURE OF OFFICER/ CLAIMING TA) were too close together on
  the printed page, leaving little room for the handwritten signature.
- **Fix:** the signature underline paragraph now opens with extra vertical space
  (24pt), doubling the blank area above the line compared to the reference form.
- Implemented in `ea1c5c9`.

## 1.7.7.15 — 2026-08-30

**Minor: two-page TA Journal export draws its KMS-column note on the correct page**

- **The vertical "ALL ARE ABOVE 8 KMS" note now appears once per page.** Before
  this fix, when the layout split the month across two pages via an explicit
  page break, jspdf-autotable reported the second half's body-cell coordinates
  as being on page 1 (it only increments its internal page counter on its own
  splits, not on caller-inserted breaks), so both halves' notes landed on page 1
  and page 2 got none. The renderer now reads the actual current page from
  jsPDF's internal state, matching where autoTable is physically drawing.
- No change to the fit-on-one-page or single-table-auto-split paths — those
  already incremented autoTable's own counter correctly and were unaffected.

## 1.7.7.14 — 2026-08-30

**Minor: the two-page TA Journal / Diary export sizes itself — no more "more than two pages"**

- **No manual text size for the two-page layout.** The "Text size" prompt no
  longer appears for the "Two pages (split by days)" option, so the font can
  no longer be raised past the point where the report spills onto a third
  page.
- **The size is chosen automatically.** The renderer picks the largest text
  size that keeps the split on exactly two pages — the first-half table fills
  page 1 and that same size is applied to page 2, which carries the remaining
  days (plus the TOTAL row, the rate summary, the certification line and the
  signature block). Both the diary and the TA Journal use it.
- The "Fit on one page" and "Earlier output (font size)" options are
  unchanged.

## 1.7.7.13 — 2026-08-29

**Major: two-page TA Journal export — the first half of the TA days on page 1, the remaining days on page 2**

- **Split the TA journal by days.** In the TA Journal export, tap “Two pages
  (split by days)”. The month's TA days are then printed across two pages —
  the first half on page 1 and the remaining days on page 2, each with its own
  DATE / TRAIN NO / TIME / STATION / KMS / DAYS / AMOUNT / NATURE OF WORK
  column heading. The vertical "ALL ARE ABOVE 8 KMS" note is drawn in full
  down its column on every page.
- **PDF and Word.** The split applies to both the PDF and Word exports; the
  TOTAL row, the rate summary (100 / 70 / 30 %), the certification line and
  the signature block sit at the end of the second page. Excel stays one
  continuous sheet.
- **Footer in colour, none in plain.** Colour exports carry the page footer on
  both pages; the plain reference layout stays clean without one. The existing
  “Fit on one page” and “Earlier output (font size)” options are unchanged.
- A "What's New" tutorial introduces the change.

## 1.7.7.12 — 2026-08-29

**Minor: TA Journal PDF KMS column borders now render at the correct weight in plain output**

- The 1.7.7.11 fix drew the KMS column's top and bottom borders, but in plain
  output those lines still appeared lighter than the neighbouring grid lines.
- **Fix:** the per-page stroke state (`setDrawColor` / `setLineWidth`) was being
  written into the previously-active page's content buffer before the target
  page was selected, so the KMS lines on each page were drawn with the page
  default (grey, zero width). The stroke state is now applied after switching to
  the target page, so the borders match the grid colour and weight exactly.
- Implemented in `a6334c9`.

## 1.7.7.11 — 2026-08-29

**Minor: TA Journal PDF KMS column top/bottom borders now match grid on every page**

- In the two-page TA Journal PDF export, the KMS (vertical "ALL ARE ABOVE 8 KMS") column
  was missing its top horizontal border at the head→body boundary on each page,
  and its bottom closing line used a different grey. Neighboring columns were
  continuous.
- **Fix:** the per-page vtext renderer now draws both the head→body separator
  (top of the first body cell) and the page-bottom closing line for the KMS
  column, using the same grid colour and line width as the table. The column
  now reads as a closed cell on every page.
- Implemented in `46eeffc`.

## 1.7.7.10 — 2026-08-29

**Minor: CR "Worked on rest day" date now capped at the movement (log) date**

- The 1.7.7.9 cap (yesterday) was replaced with the correct constraint: a rest
  day worked can only be on or before the movement date for the entry, since a
  rest day after the journey's date cannot be claimed retrospectively.
- **Fix:** the "Worked on rest day" date picker's `max` is now the entry's
  movement date (`logDate`); if no movement date is chosen yet, the picker is
  unrestricted until one is.
- Implemented in `9e4376e`.

## 1.7.7.9 — 2026-08-29

**Minor: for a CR entry, the "Worked on rest day" date capped at yesterday**

- The CR (Compensatory Rest) form asks which rest day was worked, and that date
  picker previously accepted any date, including today and the future.
- **Initial fix:** the "Worked on rest day" date input now caps its selectable
  range at yesterday, so only dates strictly before today are allowed. Native
  pickers grey out today and any later date.
- Implemented in `8ade465`.

## 1.7.7.8 — 2026-08-29

**Minor: TA Journal PDF signature labels are centred over their lines — the "SIGNATURE OF OFFICER/CLAIMING TA" label no longer overflows**

- Each signature label was centred over the underline drawn above it, but a
  label wider than its line was pinned to the line's left edge, so the longest
  label ("SIGNATURE OF OFFICER/ CLAIMING TA") ran past the end of its line and
  off the right edge of the page.
- **Fix:** a label wider than its line is still centred on the line's midpoint
  — the line now sits in the middle of the label — and is pulled back only if
  it would cross a page margin. The underline layout also reserves room for the
  widest label, so the signature lines shift left just enough for a centred
  label to stay on the page.
- Result: CONTROLLING OFFICER, HEAD OF OFFICE and SIGNATURE OF OFFICER/CLAIMING
  TA each sit centred above their line, and none overflows the page.
- Implemented in `ff3bcca`.

## 1.7.7.7 — 2026-08-29

**Minor: TA Journal PDF closes the KMS column bottom border on every page and repeats the "ALL ARE ABOVE 8 KMS" note per page without overflow**

- The vertical "kms" column of the TA Journal table rendered as one merged cell
  that flowed across pages: the note was centred over the whole column and cut
  off at page boundaries, and the column's bottom border only appeared once at
  the very end of the table.
- **Fix:** the column's bottom border is now closed at the bottom of every
  page, so the merged column reads as a finished cell on each page. The
  "ALL ARE ABOVE 8 KMS" note is drawn in full, centred vertically within each
  page's column span; a page too short to fit the whole note shows no note at
  all instead of a clipped fragment — the note never overflows the column.
- The closing border uses the table grid colour (grey in the colour export,
  black ink in the plain export).
- Implemented in `7ec9903`.

## 1.7.7.6 — 2026-08-28

**Minor: TA Journal PDF profile details align vertically and signature labels sit centred above their lines**

- The two profile lines below the TRAVELLING ALLOWANCE JOURNAL heading
  (`Name: …` / `Designation: …` / `P.F.NO: …` / `Pay Metric: …` and
  `Headquarters: …` / `Month: …` / `B.U.No: …` / `Pay: …`) each computed their
  own column positions from their own content, so matching fields started at
  different x positions between the two lines.
- **Fix:** consecutive `cols` paragraphs that share the same `data-cols` are now
  laid out as one block — the column positions come from the widest value in
  each column across the whole block, so `Name` and `Headquarters` start at the
  same point, and likewise `Designation`/`Month`, `P.F.NO`/`B.U.No` and
  `Pay Metric`/`Pay`.
- The three signature labels (CONTROLLING OFFICER, HEAD OF OFFICE, SIGNATURE OF
  OFFICER/ CLAIMING TA) are now centred horizontally above their underline
  instead of left-aligned at a fixed offset.

## 1.7.7.5 — 2026-08-28

**Minor: TA Journal PDF keeps its header and footer at the default size — only the table scales with the text size**

- Raising the content-size setting in the TA Journal export scaled everything
  proportionally, so the header block (the SOUTH COAST RAILWAY title, the
  TRAVELLING ALLOWANCE JOURNAL heading, the profile rows) grew too — and at
  large sizes the profile columns were crushed down to ~5pt with the 4th
  column ("Pay Metric" / "Pay") shrunk into a cramped wrapped block even at
  the default size.
- **Fix:** the header/footer block (title, heading, profile rows, signature
  and certification lines) now always renders at the default size — it never
  shrinks, wraps or grows — while only the table scales with the chosen text
  size. The profile values render at full size on one line, and the columns
  shift to the right only when needed to fit on the page. Sizes 10–18 fit
  cleanly with no overlap or overflow.

## 1.7.7.4 — 2026-08-28

**Minor: stray horizontal lines removed from the TA Journal KMS column**

- On the TA Journal export, return-leg rows (which have no cell under the KMS
  note) ended before the KMS column, so the PDF builder left that column empty
  for those rows and autoTable drew a default-styled cell there — a stray
  stroked border line down the middle of the merged KMS note.
- **Fix:** after every row, the pending KMS note cells are now flushed as
  borderless empties, matching the Word export. The KMS note stays cleanly
  merged with no stray line.

## 1.7.7.3 — 2026-08-28

**Major: the export sheet now follows the app theme — no more light-theme popup in Dark, Ocean or Sunset**

- The Export Report bottom sheet (the PDF / Word / Excel choice, the text-size
  prompt and the Colour / Plain toggle) used its own hard-coded light colours,
  so in the Dark, Ocean and Sunset themes it still popped up white with the old
  navy accents — the only part of the app that ignored the selected theme.
- **Fix:** every colour in the export sheet now comes from the same theme tokens
  as the rest of the app. In Sunset it shows warm cream surfaces with the coral
  accent, in Ocean the cool coastal tints, and in Dark the dark surface with
  light text. The sheet picks up the active theme live, so it even updates while
  it is on screen.

## 1.7.7.2 — 2026-08-27

**Minor: a new Sunset theme joins the appearance options**

- **Sunset — a bright, warm look.** Choose Sunset in Settings → Appearance and
  the app switches to sunlit cream surfaces with warm sand neutrals and a vivid
  coral accent on buttons, links and selected chips. Light remains the default,
  and Dark, Ocean and Sunset now all sit together in Appearance.

## 1.7.7.1 — 2026-08-27

**Minor: report headers wrap between words instead of breaking mid-word**

- At larger text sizes the Diary and TA Journal headers broke mid-word:
  "TRAIN NO" rendered as "TRAI" / "N NO" and "TIME DEPT" as "TIME" / "EPT".
  The fixed column widths were sized only from the body cells, so the header
  text was never measured.
- **Fix:** each fixed column is now also floored at its header's widest word
  (measured in the bold header font), with a small buffer so jsPDF's line
  wrapper never splits a word. Headers now wrap cleanly at spaces — "TRAIN" /
  "NO", "TIME" / "DEPT" — at every text size.
- Result: header words stay whole; column widths grow only as much as needed.
- Implemented in `89800d9`.

## 1.7.7.0 — 2026-08-27

**Minor: TA Journal PDF renders the KMS note column as one merged cell — no stray lines cross the vertical "ALL ARE ABOVE 8 KMS" text**

- The TA Journal table carries a full-column note ("ALL ARE ABOVE 8 KMS" set
  vertically) that is emitted as separate empty cells per row. In the grid
  theme each cell drew its own horizontal borders, so the note column looked
  like a stack of small boxes with border lines crossing the vertical text.
- **Fix:** cells belonging to a full-column vtext note now drop their
  horizontal borders (`lineWidth: { top: 0, bottom: 0 }`) while keeping the
  left/right frame identical to the neighbouring cells, so the column reads as
  one clean merged cell.
- Result: the KMS column no longer shows stray box lines crossing the vertical
  note; normal cell borders are unchanged.
- Implemented in `15c81b6`.

## 1.7.6.99 — 2026-08-27

**Minor: TA Journal export at larger text sizes no longer overlaps the summary onto the table header, and the TOTAL row is never split across pages**

- At text size 10 the TOTAL row did not fit in the space left on page 1, so the
  table split it in two: the top half stayed on page 1 while a loose "DAYS"
  (from "10.9 DAYS") spilled onto a page 2 that otherwise held only the repeated
  header. The table's end position referred to that fragment page, but the
  drawing cursor was still on page 1 — so the summary block (100% / 70% / 30% /
  TOTAL) and the certificate were drawn over the table header and the first
  day rows, exactly as seen at size 10.
- **Fix:** a row that does not fit is now moved whole to the next page instead
  of being split across the boundary (no more stray "DAYS" fragment). And after
  the table, the export jumps to the table's last page before drawing anything,
  so the summary block and the certificate land right after the table wherever
  it ends.
- Result: page 1 carries the complete day rows, and the TOTAL row, the summary
  block and the certificate all sit together on the following page.

## 1.7.6.98 — 2026-08-27

**Major: a new Ocean theme joins Light and Dark in Settings → Appearance**

- **Ocean — a light, coastal look.** Choose Ocean in Settings → Appearance and
  the whole app switches to a cool blue-grey palette with a deep ocean-blue
  accent on buttons, links and selected chips. Cards, borders and headings all
  pick up the softer, airier tints.
- **Sits alongside Light and Dark.** Light remains the default look and Dark is
  unchanged. The theme you choose is remembered on the device and reapplies
  every time you open the app.

## 1.7.6.97 — 2026-08-26

**Minor: signing into a different Google account no longer silently overwrites either side's data**

- The first sync after signing into an account the app has not synced with before
  (account switch, fresh install, or after clearing the app data) compares the
  data on the device with the account's Drive backup and, when they differ,
  stops and asks which one to keep — the account backup or the device. Nothing
  is overwritten until the user chooses; either choice warns what it replaces.
- An account whose Drive folder holds no data is still backed up silently, and
  a device holding no real data (fresh install) still restores silently — the
  prompt appears only when both sides hold something different.
- The comparison is content-based (record count, day count and a per-record
  hash), so it also works after a fresh install where per-account sync stamps
  no longer exist. Reference rows the app seeds on first run are ignored.
- When the user picks "use this device's data" the account's backup is replaced
  in full, so no trace of the old backup survives to mix with the pushed data.
- `be49e01` (1.7.6.95) added materialTransfers to the Drive data file; this
  change builds on that schema.

## 1.7.6.96 — 2026-08-26

**Minor: PDF report titles are centred instead of starting at the middle of the page and running right**

- The headings of Tomorrow's Work, Monthly S&T Report, PCDO — Special Works
  (and its Disconnections / Counter Resets sections) and the monthly
  Inspection exports were drawn with their left edge at the page centre, so
  every title sat to the right instead of being centred. Only the TA Journal
  and Diary headings were unaffected.
- `b6a63a8` — heading centring is decided in `buildPdf` by the heading's
  `centered` class, but the 1.7.6.91 text-overlap fix made every non-centred
  heading start at the page centre without a centre alignment. Titles that
  are meant to be centred now carry the `centered` class, and every other
  heading draws left-aligned at the page margin again.

## 1.7.6.95 — 2026-08-26

**Major: material transfers between stations, and every use/transfer picks the exact received batch**

- **Transfer material to another station.** Each material now has a
  “Transfer” button. Pick the station the stock is leaving, the received
  batch it is taken from, the quantity and the destination station; the
  transfer is recorded with its own date and where the material was placed
  at the destination.
- **Use marks a specific received batch as used.** When recording a use,
  choose the exact received delivery the material is taken from — shown with
  its quantity, date, station and where it was kept (room and remarks, e.g.
  “IPS Room · birwa”). The batch’s remaining in-hand is shown and a use
  cannot take more than what the batch still has.
- **Stock records follow the material.** A station’s in-hand now counts what
  was received there, minus what was used, minus what was transferred out,
  plus what was transferred in — so low-stock alerts and the Materials
  report stay correct after a transfer. Each batch shows how much of it is
  still in hand, and the report lists every transfer (from → to, quantity,
  batch, destination room/remarks).

## 1.7.6.94 — 2026-08-26

**Minor: TA Journal export — the first row's Days / Amount / Work columns no longer shift right or lose the work text**

- The TA Journal table carries a vertical "ALL ARE ABOVE 8 KMS" note in its KMS
  column that spans every data row. The column walker forgot to advance past
  that spanning cell, so in the **first** data row the DAYS and AMOUNT values
  landed one column to the right (overlapping the KMS note) and the NATURE OF
  WORK text was pushed out of the table entirely. At the default text size the
  affected row looked like its percentages sat in the wrong column; at larger
  sizes the whole first row was visibly misaligned.
- **Fix:** advance the column past the spanning vtext cell so every row keeps
  its DAYS / AMOUNT / NATURE OF WORK values in the correct column, exactly like
  the rows below it.

## 1.7.6.93 — 2026-08-26

**Minor: footplate recorded per Day/Night shift with direction and per-train remarks**

- **Each footplate shift is recorded separately.** A footplate movement now
  keeps Day and Night as two shifts, each with its own direction (Up / Down /
  Both) and its own boarding and alighting times for every train ridden in that
  shift.
- **Per-train remarks.** Every footplate train can carry a short remark (for
  example a deficiency noted while riding); remarks show in the log detail and
  in the export rows.
- **One export row per train.** The TA Journal export prints the HQ → boarding
  station leg, one row for each footplate train (with its times and remarks),
  and the final station → HQ return leg, so a full footplate day is printed.
- **The footplate entry point moved to the movement form** — the standalone
  “footplate” tag was removed from the quick-add list; use the footplate
  movement type on the daily log instead.

## 1.7.6.92 — 2026-08-25

**Minor: a footplate movement is counted as TA everywhere — Reports, the export preview and the TA Journal agree**

- **Footplate days now count as TA in the Reports tab.** A Footplate daily log
  is a working tour away from HQ (departure → return), so the Total TA (days)
  tile and its drill-down now include it, at the day's manual 100 / 70 / 30
  rate — matching what the TA Journal export already printed.
- **The export preview agrees too.** The Generate TA Journal dialog's preview
  now lists footplate days with their route ("Footplate: boarding → other end
  (direction)") and counts them in the total, exactly as the exported report
  does.

## 1.7.6.91 — 2026-08-25

**Minor: Diary and TA Journal PDF text never overlaps at larger text sizes**

- **The work column no longer spills over the next row.** In the TA Journal the
  vertically-written note (“ALL ARE ABOVE 8 KMS”) and every day's NATURE OF WORK
  text is drawn as a separate layer, so the two rows of a day always grow to the
  same height and the work text stays inside its own rows at any text size.
- **The header lines stop colliding.** The TA Journal's heading (“South Coast
  Railway…”), the In-lieu-of-G.A.31 note and the NAME / DESIGNATION / P.F.NO /
  PAY METRIC columns now reserve their own room: a value that is too wide for its
  column is gently shrunk instead of running into its neighbour, and the columns
  scale up with the chosen text size.

## 1.7.6.90 — 2026-08-25

**Minor: leave days print the leave kind (CL / LAP / SICK) in the Diary's NATURE OF WORK**

- **A leave day now writes the leave type in the NATURE OF WORK column** exactly
  as chosen on the daily log — CL, LAP or SICK.
- **Leave days recorded without a leave type keep the earlier "LEAVE" label.**

## 1.7.6.89 — 2026-08-25

**Major: two-page diary export — the first half of the month on page 1, the remaining days on page 2**

- **Split the diary by days.** In the Diary export, tap “Two pages (split by
  days)”. The month's diary is then printed across two pages — the first half
  of the month (15 or 16 days) on page 1 and the remaining days on page 2,
  each with its own DATE / TRAIN NO / TIME / FROM / TO / NATURE OF WORK column
  heading.
- **PDF and Word.** The split applies to both the PDF and Word exports; the
  designation line sits at the end of the second page. Excel stays one
  continuous sheet.
- **Footer in colour, none in plain.** Colour exports carry the page footer on
  both pages; the plain reference layout stays clean without one. The existing
  “Fit on one page” and “Earlier output (font size)” options are unchanged.

## 1.7.6.88 — 2026-08-25

**Major: the PCDO, disconnections and counters on a daily log share one station — defaulting to the movement station, and changeable from any of the three**

- **The station is yours to change.** Every daily log now shows a station picker
  for the PCDO special work, the disconnections and the counter resets — even
  when the movement itself is a station. The picker defaults to the station of
  the movement, and you can switch it to any other station.
- **Change one, change all three.** The PCDO station, the disconnection station
  and the counter station are one shared value — pick a station in any of the
  three sections and the other two follow it, so the whole entry groups under
  the same station in the PCDO export.
- **The pick survives the movement.** Once you pick a different station it stays
  even if you change the movement or switch to a Rest/Leave/CR/NH entry; a
  station movement with no explicit pick keeps following the movement as before.
- A "What's New" tutorial introduces the change.

## 1.7.6.87 — 2026-08-25

**Minor: diary and TA Journal PDF columns never wrap their dates, times, train numbers or stations — the columns grow and the side margins shrink instead**

- **Content stays on one line at any text size.** The fixed-width columns of the
  Diary and TA Journal exports (DATE, TRAIN NO, TIME DEP/ARR, FROM, TO) now
  widen to fit their widest cell, so raising the export text size no longer
  wraps dates, times, train numbers or stations onto a second line.
- **Margins give way when needed.** When the table needs more room than the
  default margins allow, the side margins shrink to fit — down to a minimum of
  20 pt.
- **Only headers may wrap.** The column headings and the flexible NATURE OF WORK
  column can still wrap; the body content in the fixed columns never does.

## 1.7.6.86 — 2026-08-24

**Major: the personal build lets you edit the timings — every daily log now shows its tour times, pre-filled from your settings**

- **Timing fields on every daily log.** In the personal (auto-timings) build the
  four clock-time fields now appear on each daily log, pre-filled with the times
  the exports would generate for that day (from the TA Auto-Generation windows
  and the station's travel range).
- **Change any time.** Edit a field and your value is saved and printed verbatim
  in the Diary and TA Journal exports — an entry you touched no longer changes
  on the next export.
- **Footplate legs too.** The boarding / alighting times of each footplate train
  leg are shown and editable the same way.
- **Untouched entries stay automatic.** Entries you never edit store no times, so
  changing the TA Auto-Generation settings still drives their exports exactly as
  before.
- A "What's New" tutorial introduces the change.

## 1.7.6.85 — 2026-08-24

**Minor: one inspection reminder per station even when the station is recorded by picker and free text; one towards-side picker for inspection tags**

- **A station recorded both ways no longer double-fires its reminder.** The
  inspection schedule is now keyed by the resolved station name (normalised),
  so an entry saved with the station picker and another saved as free text (or
  with different casing) land on the same schedule — the most recent entry
  wins and the reminder fires exactly once for the station.
- **Inspection tags show one "towards" side picker.** The side selector no
  longer repeats for every inspection tag on the form; only the inspection
  block's own picker is shown, so you pick the side once.

## 1.7.6.84 — 2026-08-24

**Minor: a station's inspection reminder clears once both its sides are done in the period**

- **One reminder per station, not per side.** A station inspection (monthly,
  quarterly, maintenance, point oiling, battery, joint) now keeps a single
  schedule driven by the most recent entry for that station — whichever side
  was done, or "Both sides" in one go.
- **Doing one side one day and the other side another day now clears the
  due/overdue reminder.** Previously each side kept its own schedule, so the
  older side's reminder (or an older "Both sides" entry from a previous
  period) lingered until that exact side was entered again. Now the reminder
  comes back one period after the last side of the station was done.
- **Footplate schedules are unchanged** — they still track each shift/direction
  run separately.

## 1.7.6.83 — 2026-08-23

**Minor: TA Journal export — one centred TRAIN NO heading, TOTAL lines up before the equals, tighter header spacing and a sentence-case certification line**

- **TRAIN NO is one centred heading over the train column.** TRAIN and NO previously hung on two separate header tiers; the header now shows a single TRAIN NO cell spanning both rows, centred over the train legs — in the PDF, Word and Excel exports.
- **The summary TOTAL word sits right before the "=" sign.** The line now reads "TOTAL = 12 DAYS" instead of TOTAL floating in its own column at the far left, aligned with the 100/70/30% rows above it. Applies to the PDF/Word body and the Excel summaries.
- **The TA heading sits closer to the line under it.** The separator now follows "SOUTH COAST RAILWAY. GUNTAKAL DIVISION" at the same tighter spacing the Diary export already used.
- **The certification line stays in sentence case with "employee" underlined.** The "I here certify …" line no longer prints in capitals like the rest of the report; "employee" is underlined in the PDF, Word and Excel exports.

## 1.7.6.82 — 2026-08-23

**Minor: Export polish — plain PDFs carry no generated footer, TA totals align, diary signature inset**

- **Plain (black-and-white) PDF exports no longer print the generated footer**
  ("Railway S&T Field Logbook · generated …" and "Page i of N"). The footer now
  only appears on the coloured export — the plain report matches the reference
  sheet exactly, even when it runs to several pages.
- **The TA Journal's bottom TOTAL row aligns with the 100/70/30% rows above it.**
  The "=" sign now lands under the same column as the upper amounts' equals, in
  the PDF, Word and Excel exports.
- **The diary's signing designation is set slightly in from the right edge**
  instead of sitting flush in the corner — it reads as an intentional signature
  block rather than a stray corner label. Applies to PDF and Word exports.

## 1.7.6.81 — 2026-08-23

**Minor: Diary table cells fit their content — tighter rows, and the work text left-aligned**

- **The Diary table rows are no taller than their content.** The cell padding is
  halved, so a row holding a single line (e.g. "ROAD") is just tall enough to
  hold it, and the whole month's table takes visibly less vertical space.
- **When a day has two rows and the NATURE OF WORK text is long, both rows grow
  equally** so the merged work cell always fits — one leg never grows while the
  other stays short.
- **NATURE OF WORK content is now left-aligned** in the Diary and TA Journal
  exports — the heading stays centred, but the work text lines up on the left
  like a written description instead of floating in the middle. Applies to the
  PDF, Word and Excel exports.

## 1.7.6.80 — 2026-08-23

**Minor: Diary export — tighter heading gap and slimmer train-no / time / station columns**

- **The gap between the Diary heading and the separator line under it is smaller.**
  The line now sits close to the "DIARY OF SRI …" heading instead of a full line-height below it.
- **The TRAIN NO, TIME DEP, TIME ARR, FROM and TO columns are now just wide enough
  for their content** — in the PDF, Word and Excel exports. The space they free up
  goes to the NATURE OF WORK column, which gets more room for the work text.

## 1.7.6.79 — 2026-08-23

**Minor: Diary and TA Journal exports print everything in capitals**

- **All text in the Diary and TA Journal exports is now in capital letters.**
  Work descriptions, station names, the profile block, the certification line and
  every note are shown in capitals in the PDF, Word and Excel exports — even when
  typed in small letters. Headings, dates, times, amounts and the header row are
  unaffected (they were already uppercase).

## 1.7.6.78 — 2026-08-22

**Minor: plain Diary / TA Journal exports fixed — table heading boxes and even TA profile spacing**

- **The table heading now shows its boundary boxes in the plain black-and-white exports.** The PDF grid drew the header row without any cell borders — invisible while the heading was coloured, but in the plain layout the DATE / TRAIN NO / TIME / … heading floated without its boxes. The Diary and TA Journal header cells now print with the same black grid lines as the rest of the table.
- **The TA profile block sits on even spacing.** Name / Designation / P.F.NO / Pay Metric and Headquarters / Month / B.U.No / Pay are now spaced evenly across the width, and the Pay Metric field keeps the same space after its colon as the other fields.

## 1.7.6.77 — 2026-08-22

**Major: plain black-and-white Diary and TA Journal exports, with the coloured style one tap away**

- **The Diary and TA Journal now export in the plain reference layout.** Both
  exports default to the simple black-and-white look of the reference sheets —
  no shaded table headers, no navy/green headings, no alternating row colours.
  Word (.docx) exports follow the same plain styling.
- **Keep the colours when you want them.** The export sheet that opens when you
  tap **Generate Diary / Generate TA Journal** now has a **Colour / Plain (no
  colour)** style selector. Pick **Colour** for the earlier branded look. Each
  export type remembers its own choice, so your next export of the same report
  uses the style you picked.

## 1.7.6.76 — 2026-08-22

**Major: travel details on daily logs, and exact TA amounts in the exports**

- **Daily logs ask how you travelled.** On a station or footplate movement (away
  from HQ) the form now has a **Travel Details** block that asks about both the
  on-board journey (HQ → station / boarding station) and the return journey
  (station / boarding station → HQ). **By Road** is the default; choose **By
  Train** to enter the train number. The choice and train number are stored per
  log.
- **Printed in the Diary and TA Journal.** Both exports show **ROAD** or the
  train number in the train column for each leg, and the entry detail view shows
  the travel summary too. Logs made before this version show **ROAD**.
- **TA amounts keep their paise.** TA Journal amounts and totals are no longer
  rounded to whole rupees — a 192.85 amount stays 192.85, and totals are exact
  to the paisa. (The daily-log times and the TA Journal format are unchanged.)

## 1.7.6.75 — 2026-08-22

**Minor: low-stock alerts and station delete fixed for station-wise materials**

- **Low-stock alerts now name only the right stations.** A material kept at one
  station used to raise a low-stock alert at every station that held any
  material stock. Alerts are now raised only at the stations where the material
  itself is present — where it has stock or a requirement override — so adding a
  material to one station no longer flags the others.
- **Deleting a material from one station no longer deletes it everywhere.** The
  Delete action in a station's list used to remove the material from every
  station. It now removes the material, its requirement and its receipts / usage
  from that station only; other stations keep it, and the material itself is
  deleted only when no other station needs it.

## 1.7.6.74 — 2026-08-22

**Minor: older materials stay visible, and equipment groups collapse like stations**

- **Unassigned materials no longer vanish.** Materials created before station-wise
  tracking (they were never assigned to a station and have no stock recorded) used
  to be missing from the list — they only showed up in the low-stock banner. They
  now appear under an **Unassigned** group at the top of the Materials list, with
  their requirement and minimum spare, ready to be assigned via Edit.
- **Equipment groups hide and expand.** Inside a station, the equipment sub-groups
  (point, signal, general, …) now collapse and expand on tap, just like the station
  headers — handy for long station lists.

## 1.7.6.73 — 2026-08-22

**Major: materials assigned to stations — equipment-wise lists and a station picker when adding**

- **New materials need a station.** When you add a material you now pick the
  station(s) it belongs to. A material saved without a station used to vanish —
  it counted in the totals but never appeared in the station-wise list. Now the
  Add / Edit form has a station checklist, and a material shows under every
  station you assign it to.
- **Equipment-wise sub-sections.** Inside each station, the materials are
  grouped by equipment — point, signal, block instrument, general and your own
  custom groups — each with its own heading, so the required list reads like
  the maintenance stock books.
- **Assignments stay editable.** Edit a material any time to add or remove the
  stations it belongs to; the per-station requirement and minimum spare you set
  with the "Req" / "+ Req" buttons are never touched.
- A "What's New" tutorial introduces the change.

## 1.7.6.72 — 2026-08-22

**Minor: Diary and TA Journal table cells aligned like the reference forms**

- Every table heading in the Diary and TA Journal exports is now centred both
  horizontally and vertically (PDF, Word and Excel).
- The content under the headings is centred too, except the "NATURE OF WORK"
  column, which stays left aligned while its heading is centred and its text
  is vertically centred across a day's merged rows.

## 1.7.6.71 — 2026-08-22

**Major: station-wise materials — per-station requirements, low-stock alerts and three export types**

- **Materials tracked station by station.** The Materials tab now groups
  everything by station. Each station's list shows how many of a material were
  received, used and are still in hand there, with per-material detail expandable
  to every receipt and issue.
- **Requirement per station.** Every material has a default requirement. From a
  station's own list you can set a different requirement for that station (the
  "Req" button) or add more to it (the "+ Req" button). Station requirements are
  remembered and restored with your backup.
- **Low-stock alert per station.** Each station can have a minimum spare for a
  material. When a station's in-hand quantity falls below its minimum, the app
  raises a low-stock alert naming the station. Stations without a minimum set are
  never alerted, and a station that has a minimum but is out of stock is flagged.
- **Three export types.** The Materials export menu now offers **In-Hand
  Materials**, **Required Materials** and the full report. The first two give an
  overall and a station-wise summary; the full report keeps the existing detailed
  output (required list, every receipt and issue with running balances).
- A "What's New" tutorial introduces the feature.

## 1.7.6.70 — 2026-08-22

**Minor: station entry asks for all station details and onboarding requires at least one station**

- **Onboarding now needs at least one station.** The "Continue" button on the
  first setup step stays disabled until you add at least one station — it no
  longer lets you proceed with an empty list.
- **Onboarding station form asks for the full details.** Alongside name and
  code it now collects the distance from HQ (below / above / variable with the
  KMs marker) and the travel time range from HQ, exactly like Settings. The
  new stations are saved with those details, so the TA journal has the data it
  needs.
- **Daily-log quick add asks for all station details.** The green "+ Add"
  button next to the movement selector used to create a station from just a
  name; it now shows the full station form (code, distance, travel time) before
  saving. Stations created earlier with only a name keep working as before.

## 1.7.6.69 — 2026-08-21

**Major: one-page Diary export with a single-line heading**

- **Fit on one page.** The Diary export now offers the same **"Fit on one page"**
  toggle as the TA Journal. When selected, the whole month's diary — heading,
  table and signature line — is scaled down to fit on a single A4 page, with
  trimmed margins and no page footer.
- **Single-line heading.** The *"DIARY OF SRI … FOR THE MONTH OF …"* title now
  always stays on one line; if it would wrap, the heading font shrinks slightly
  to fit the page width. This also applies to the regular multi-page output and
  the TA Journal header.
- A "What's New" tutorial introduces the feature.

## 1.7.6.68 — 2026-08-21

**Minor: Google Drive sign-in no longer fails after switching accounts**

- After signing out, signing in again could fail with *"Could not determine the
  signed-in Google account"* whenever the phone held more than one Google
  account: the sign-in result came back as a cached/partial account (no email)
  that could not be matched to a device account.
- When that happens the app now shows the Android **account picker** and lets
  you choose the Google account to use explicitly, instead of failing. The
  picked account is remembered, so later syncs stay silent.
- The ID-token email decoder also tolerates cached tokens that use standard
  base64 characters.

## 1.7.6.67 — 2026-08-20

**Minor: TA journal export — fit-on-one-page option and date column fix**

- **"Fit on one page" export option.** When exporting the TA Journal, you can
  now choose **Fit on one page** or **Earlier output (font size)**. The one-page
  mode trims the page margins, drops the "generated …" / "Page X of Y" footer
  and auto-shrinks the text until the whole report fits on a single page. The
  choice is remembered for next time.
- **DATE column widened** in the PDF/Word TA table so the dd-mm-yyyy date
  ("01-06-2026") stays on one line instead of wrapping.

## 1.7.6.66 — 2026-08-20

**Minor: TA journal export fixes**

- **Pay metric and pay now save and appear in the Excel export.** The TA
  journal's XLSX output now carries the pay metric and pay alongside the name,
  designation, P.F. no and B.U. no, matching the PDF/Word header.
- **TA percentage shown as "100%"** instead of "100.00%" in the PDF/Word DAYS
  column.
- **Dates zero-padded** as dd-mm-yyyy ("01-06-2026") in the PDF/Word table.
- **Column widths rebalanced** in the PDF/Word TA table: a wider AMOUNT column,
  tighter TIME DEPT / TIME ARR columns and a DATE column that just fits the date.

## 1.7.6.65 — 2026-08-20

**Feat: minimum spare alerts — the app warns when a station's in-hand stock runs low**

- **Set a minimum spare per material.** When adding or editing a material you
  can now set a **Minimum required spare** (e.g. 10). It is the level of in-hand
  stock you want to keep available at every station; leave it empty or 0 to
  disable alerts for that material.
- **Low-stock alerts.** As soon as a station's in-hand quantity (received minus
  used) drops **below** the minimum, the material appears in a red **Low stock**
  section at the top of the Materials tab — *"only X in hand at STATION, minimum
  required Y"* — and the item is added to the **Alerts** bell in the header.
  Tapping the alert opens the Materials tab.
- **Daily reminders too.** Low-stock items are included in the daily reminder
  notifications (8/12/16/20 h), so the phone alerts you even when the app is
  closed.
- A "What's New" tutorial introduces the feature.

## 1.7.6.64 — 2026-08-20

**Feat: a WhatsApp feedback group and safer Google Drive sync when you switch accounts**

- **WhatsApp feedback group.** Settings → About now has a **Join WhatsApp feedback
  group** button that opens the app's official feedback group in WhatsApp — the
  easiest way to report an issue or ask for a feature. A "What's New" tutorial
  for this release points to it.
- **Safer Drive sync across accounts.** The sync version is now remembered **per
  Google account** instead of globally. Signing into a different account no
  longer compares timestamps written by another account's backup:
  - the first sync after switching accounts **pushes the current app data** to
    the new account rather than overwriting it with the new account's own backup;
  - the previous account's Drive backup is left untouched, so nothing already
    synced is ever lost;
  - restoring a backup from the new account is still always possible through the
    explicit **Import from Drive** button.

**Minor fixes bundled into this release**

- **Reports TA summary corrected:** the TA count and its drill-down now include
  only days that actually qualify for TA — a movement to a station above 8 km,
  or to a Variable station where the log confirms the work was done at/after its
  KMs marker at a claimable TA percentage. Entries to below-8 km stations are no
  longer counted.
- **Deleted default tags / categories / equipment stay deleted.** Deleting one of
  the built-in defaults used to bring it back on the next app start or update.
  The app now remembers what you deleted and never re-adds it (a full **Reset all
  data** still restores the defaults).
- **Drive sign-in after logout fixed.** Picking the Google account again after
  signing out no longer fails with "Could not determine the signed-in Google
  account" — the full account is resolved silently before the token is fetched.

## 1.7.6.63 — 2026-08-19

**Minor: Variable KMs marker is now free text and editable on any station**

- The **KMs marker** of a Variable station is no longer restricted to numbers —
  it accepts text such as `8+` or `12/4`, so the marker can match the on-ground
  kilometre notation. The marker can be set both when adding a station and when
  editing an existing (older) station in Settings → Manage Stations → Edit.
- Existing stations that were created before the Variable feature can now be
  switched to **Variable** and given their KMs marker in the same edit dialog.

## 1.7.6.62 — 2026-08-19

**Feat: Variable TA for stations split across the 8 km boundary**

- Some stations sit right on the 8 km line: one side of the station is within
  8 km of headquarters and the other side is beyond it. A station can now be
  marked **Variable** in Settings → Manage Stations, with a **KMs marker** —
  the KMs at which the "greater than 8 km" side starts.
- When you log work at a variable station, the daily log asks **"Worked at
  [KMs] KMs?"**. Answer **Yes** to claim TA for that day (the work was done on
  the > 8 km side); **No** records the work as within 8 km, with no TA.
- Only **Yes** answers are written into the **TA Journal**. The work text of
  qualifying entries (TA Journal and Diary) carries **"at [KMs]"** at the end,
  e.g. *"Attended signal failure at 12 KMs"*.
- The TA Journal preview in the export dialog shows the same "at [KMs]" suffix
  and the same inclusion rule.

## 1.7.6.61 — 2026-08-19

**Minor: Drive backup and restore now show their progress as a percentage**

- Syncing to Drive (and importing from Drive) now displays a live progress bar
  with the **percentage done** and how many files are left, both in
  Settings → Backup & Drive and on the sync icon in the header.
- The percentage reflects the real upload/download of the per-day backup
  files, so large backups with many photos no longer look stuck while they run.

## 1.7.6.60 — 2026-08-18

**Feat: a new daily log starts on the calendar date you have selected** — `81510de`

- Selecting a date in the calendar and then tapping **+ → Add Daily Log** now
  opens the form pre-set to that selected date, instead of always defaulting to
  today. The date field stays editable, so you can still switch days.

## 1.7.6.59 — 2026-08-18

**Feat: a Dark theme, switchable from Settings → Appearance → Theme** — `7b5468f`

- A new **Theme** picker in Appearance offers **Light** (the default look) and
  **Dark**. Dark switches the whole app to dark surfaces with lighter text.
- The theme is remembered on the device and is saved with JSON backups, so a
  restore brings it back.

## 1.7.6.58 — 2026-08-18

**Feat: "What's New" tutorials now catch you up across every version you missed, not just the last one**

- Tutorials are defined **per major change** instead of once per app version. The
  current catalog covers the major feature releases: **1.7.6.38** (PCDO
  department-wise), **1.7.6.39** (search highlighting), **1.7.6.43** (search
  covers notes + backups include settings), **1.7.6.44** (counter resets),
  **1.7.6.54** (Materials tab) and **1.7.6.55** (equipment groups).
- If a user jumps several versions at once (for example from 1.7.6.37 straight
  to this build), every missed major-change tutorial is queued in order, oldest
  first, so nothing is skipped over — the progress bar at the top shows how many
  updates are left.
- Progress is remembered per version: finish one update's slides and the queue
  advances to the next; close the app mid-way and it resumes where you stopped.
- The **Skip tutorials** button still dismisses them permanently, and everything
  can be replayed any time from **Settings → About → Watch tutorials**.
- Brand-new installs skip the version queue entirely — the first-run onboarding
  tour covers the basics instead.

## 1.7.6.57 — 2026-08-18

**Feat: tutorials for the newly added Materials features, shown once per update with a "Skip tutorials" option**

- A **What's New** tutorial opens once after each update (and right after the
  first-run onboarding for new installs). It teaches the newly added features in
  six slides: the **Materials tab**, **Receive & Use**, **Add / + Req**,
  **equipment groups**, the **collapsible group dropdowns** and the
  **Station-wise Summary**.
- **Skip tutorials** dismisses it permanently for users who are not interested;
  pressing through to **Done** marks it shown for the current version so it will
  not re-open after the next app start.
- The same tutorials can be replayed any time from **Settings → About → Watch
  tutorials**.

## 1.7.6.56 — 2026-08-18

**Feat: Equipment groups and the station-wise summary are collapsible dropdowns**

- In the **Materials** tab every equipment group is now a dropdown: its
  materials are hidden by default and drop down when the group header is
  pressed (the header shows a ▾ / ▴ arrow and the material count).
- The **Station-wise Summary** below it works the same way — each station is a
  collapsible row that expands to show the materials received / used / in hand
  there and the station total.

## 1.7.6.55 — 2026-08-18

**Feat: Materials grouped by equipment + custom equipment; hamburger menu trimmed** — `1b28ca6`

- The **Materials** tab now groups the required list by **equipment**. Every
  material starts under **general**, and materials entered before this release
  (which had no equipment) are grouped under **general** too.
- Default equipment groups, in order: **general**, point, signal, block
  instrument, IPS, BPAC, MSDAC, TRACK CIRCUIT, PANEL, WIRE COILS, CABLE,
  BATTERY, GENERATOR, RELAYS, DATALOGGER, EI, records.
- **+ New Equipment** (Materials tab) or **Add new equipment…** in the Add /
  Edit Material form creates a custom equipment group, shown after the
  defaults. Custom equipment syncs to Drive and is included in JSON backups.
- The PDF export's summary is grouped by equipment in the same order, and each
  material's detail section shows which equipment it belongs to.
- The hamburger menu now shows only **Home, Important Notes, Attachments,
  Materials** and **Settings** — Reports, Task Manager and Search were removed
  from it (they remain available in the bottom navigation).

## 1.7.6.54 — 2026-08-17

**Feat: Materials tab in the hamburger menu — required list with receipts, usage and a station-wise summary** — `ccac1e7`

- New **Materials** tab (hamburger menu) keeps the materials required for
  maintenance work. Each material has a name, a required quantity and a unit
  (Nos / Kg / Sets / Units, or any custom unit typed via **Add new unit…**; a
  unit is optional).
- **Receive** records each delivery — quantity, date, station, room and a
  remark for exactly where it was placed. **Use** records quantity, date,
  station and purpose.
- **Required** shows the *outstanding* quantity (required − received), so it
  drops automatically as material is received.
- **+ Req** adds extra requirement on top of the current amount without
  opening the edit form.
- A **Station-wise Summary** table lists every station with the material
  received / used / in hand there and per-station totals — shown both in the
  Materials tab and in the PDF export.
- The PDF export covers the required list with received / used / in hand per
  material and the station-wise summary.
- Deleting a material also removes its receipts and usage records. All three
  tables sync to Drive and are included in JSON backups.

## 1.7.6.52 — 2026-08-17

**Fix: the CR entry now asks which rest day was worked, not when the CR is availed** — `348bfd3`

- CR (Compensatory Rest) is taken when the user works on a rest day. Selecting
  **CR** in the daily log used to show a "CR availed on" From/To date range,
  which asked for the dates the rest was taken.
- It now asks **"Worked on rest day"** — a single **Date** for the rest day the
  user actually worked on, which earned the compensatory rest.
- The movement text and stored date (`cr_from`) now carry that worked-on rest
  date, e.g. `CR (worked 12 Aug 2026)`.
- The Diary / Excel exports write **"AVAILED CR OF &lt;date&gt;"** (e.g.
  `AVAILED CR OF 12-08-2026`) instead of a bare "AVAILED CR".

## 1.7.6.51 — 2026-08-17

**Fix: Deficiencies Pending / Done and Planned Pending / Done always stay side by side in the Reports tab** — `63ac7ca`

- The *Deficiencies Pending* and *Deficiencies Done* tiles now sit next to each
  other, and the *Planned Pending* / *Planned Done* tiles do too.
- Each pair is rendered in its own two-column grid, so adding new stats to the
  Reports tab in the future can never push the pairs apart again.

## 1.7.6.50 — 2026-08-17

**Fix: converting a deficiency to planned work no longer counts it as completed** — `76d0d68`

- Converting a deficiency ("Convert to Plan") previously marked the deficiency
  **Completed** on the spot, so the *Deficiencies Done* count rose even though
  the work had only been planned, not executed.
- The conversion now sets the deficiency to a new **Planned** status: it leaves
  the pending deficiency list and moves to the planned works account, and it is
  counted as neither pending nor done.
- The planned work remembers which deficiency it came from. When that planned
  work is marked **Complete**, the linked deficiency becomes Completed and only
  then shows in *Deficiencies Done* and the Archive.
- Reopening a converted planned work (Mark Incomplete) returns the deficiency
  to Planned; deleting the planned work reverts the deficiency to Pending so
  the work is never silently lost.
- The conversion notice inside the form explains the new behaviour.

## 1.7.6.49 — 2026-08-17

**Feat: TA Journal and Diary PDF/Word exports now follow the official G.A.31 railway form** — `d67c711`

- **TA Journal header:** title is "SOUTH COAST RAILWAY. GUNTAKAL DIVISION" with
  a small "In lieu of G.A.31" note on its right, the centred
  "TRAVELLING ALLOWANCE JOURNAL" heading, and two fixed-column info rows
  (Name / Designation / P.F.NO / Pay Metric, then Headquarters / Month / B.U.No
  / Pay) matching the reference sheet.
- **Two-tier table header:** DATE · TRAIN · TIME (NO / TIME DEPT / TIME ARR) ·
  STATION (FROM / TO) · KMS · DAYS · AMOUNT · NATURE OF WORK, with the merged
  TIME / STATION spans centred across their columns.
- **Form-style numbers:** dates print as d-m-yyyy ("1-6-2026"), the DAYS column
  as "100.00%"/"70.00%", amounts as "₹ 1,000", and the vertical KMS note is kept
  ("ALL ARE ABOVE 8 KMS").
- **Summary in the form layout:** a "TOTAL NO. OF DAYS … ₹ …" row closes the
  main table, followed by the 100% X n / 70% X n / 30% X n calculation lines,
  underline and "TOTAL = n DAYS", exactly like the official form.
- **New profile fields:** Pay Metric (e.g. "L-VI") and Pay (e.g. "42,300/-")
  in Settings → Staff Details feed the TA Journal header.
- **Diary:** the title is now centred ("DIARY OF SRI … FOR THE MONTH OF
  JUNE-2026") and the old meta line was dropped; dates stay dd-mm-yyyy and the
  designation remains right-aligned at the foot.
- **Excel export untouched** — the TA/Diary .xlsx sheets keep exactly their
  previous layout; only the PDF and Word outputs were restyled.

## 1.7.6.48 — 2026-08-16

**Feat: Settings swipe polish — tab headings follow the swipe, content slides in smoothly, and swipes work over the blank areas too** — `5f970ae`

- **Smooth transition:** switching tabs (by swipe or by tapping a tab chip) now
  slides the incoming tab in from the direction the swipe came from, instead of
  swapping the content instantly.
- **Headings move:** the tab-chip row scrolls so the active chip is centred and
  visible whenever the tab changes.
- **Blank areas swipe:** the swipe gesture is now caught across the whole
  Settings screen (including the empty space below and around the sections),
  not just on the section cards. Vertical scrolling and horizontal scrolling of
  the chip row are unaffected, and swiping over an open dialog never changes
  the tab behind it.

## 1.7.6.47 — 2026-08-16

**Feat: Settings tabs can be switched with a horizontal swipe** — `aadb259`

- Swiping left or right over the Settings content moves between the tab groups
  (Account & Directory, Tags & Notifications, Backup & Drive, Appearance & Font
  Size, About). Vertical scrolling is unaffected — only clearly horizontal
  gestures change the tab.

## 1.7.6.46 — 2026-08-16

**Fix: the calendar's "Today" (and "Go to date") now also scroll the entry list back to that date** — `6891ced`

- After swiping the entry list away from a date, tapping *Today* in the calendar
  header only moved the calendar highlight — the lower list stayed where it was
  scrolled because the selected date hadn't actually changed.
- Tapping *Today* or *Go to date* now always re-scrolls the timeline so the
  chosen day sits directly under the calendar, even when it was already the
  selected date.

## 1.7.6.45 — 2026-08-16

**Fix: counter-reset sections print as "Station A - Station B", and special-movement days ask for both stations** — `f169030`

- The **PCDO export** Counter Resets table (and the Reports breakdown, timeline badge and
  log-detail card) now writes a UFSBI Block Instrument / BPAC section as *Station A -
  Station B* instead of *Station A → Station B*.
- On special-movement days (Rest / Leave / CR / NH / Footplate) the daily log now asks for
  **both** ends of the section for a UFSBI / BPAC counter reset — a *From station* and a
  *Next station* — instead of silently reusing the PCDO station. The two stations must
  differ, and the chosen From station is what the PCDO export and the station filter group
  by. On ordinary station days the near end still comes from the daily-log station.

## 1.7.6.44 — 2026-08-16

**Feat: Counter resets (UFSBI Block Instrument / MSDAC / BPAC) recorded in the daily log and summarised in the PCDO export** — `c2a7b23`

- **Daily log — Counter Resets section:** tick *Counter Resets* to record resets on the
  equipment that carry registers. Pick the equipment — **MSDAC**, **UFSBI Block
  Instrument** or **BPAC** — and enter the number of resets due to **Failures** and due to
  **Testing**. Several resets can be entered on the same day (one row per equipment /
  section), and the form shows the running total.
- **MSDAC counters belong to a station** — the same station as the daily entry, exactly like
  the disconnection counts; for Rest / Leave / CR / NH special movements you pick the station
  yourself.
- **UFSBI and BPAC counters belong to the section between two stations** — the daily-log
  station and a **next station** you select; the entry reads *Station A → Station B*.
- **PCDO export:** the report now prints a **Counter Resets** summary right after
  Disconnections, grouped station-wise with the Failures / Testing / Total per equipment and
  a grand total (both resets counted). The export dialog also shows the counter resets
  recorded in the selected period.
- **Reports tab:** a new **Counter Resets** count with a per-equipment breakdown, and the
  timeline / log detail now show each entry's resets.

## 1.7.6.43 — 2026-08-16

**Feat: Global Search now covers Important Notes** — `c9d244f`

- Notes appear in Global Search together with logs, deficiency tasks and
  planned works — search their title or body text from any tab, and a *Note*
  entry in the *All Types* filter narrows the results to notes.
- Tapping a note result opens the **Important Notes** tab with that note
  expanded to its full text, scrolled into view, and any active note
  category/search filter cleared so the note is always visible.

**Change: the backup now includes every app setting as well** — `c9d244f`

- The JSON backup already carried the logbook tables (logs, tasks, stations,
  staff, tags, notes, note categories); the manifest now also lists **Note
  Categories** and the exported **App settings**.
- Backing up now captures the device settings too: font size, entry-text size,
  reminder lead time, the TA auto-generation windows, the export format and
  each export's remembered PDF text size. Restoring a backup that contains
  settings reapplies them, and the app reloads once so they take effect.

## 1.7.6.42 — 2026-08-15

**Change: PCDO export now accepts a manually picked date range** — `2dc5fc3`

- The PCDO export used to be limited to the preset PCDO period (26th of the
  previous month to 25th of this month). You can now select any **From** and
  **To** dates directly in the export dialog.
- The default is still the current PCDO period, and a *Reset to current PCDO
  period* link restores those dates at any time.

**Fix: TA Auto-Generation timing windows no longer overflow in Settings** — `7a4f096`

- In Settings → TA Auto-Generation, the departure and return time fields now
  stack vertically on narrow screens instead of spilling over one another, and
  the inputs shrink to fit instead of overflowing their column.
- The *Tour duration condition* is shown as two separate rows (more than / less
  than) with flexible inputs so it never runs off the screen on small phones.

## 1.7.6.41 — 2026-08-15

**Change: TA is shown as a percentage, and the TA Journal AMOUNT column now uses a per-staff TA rate** — `3bc6a44`

- The TA claim is now indicated as a percentage (e.g. **70%**) instead of a
  fraction of a day (0.7) — in the daily-log form, the log detail, the reports
  and the exported TA Journal's *TA %* column.
- Staff details (Settings → Staff Directory) now include a **TA Rate (₹ per day)**.
  The TA Journal multiplies the days by this rate to fill the **AMOUNT** column.
- If the current user's TA rate is not set, the export shows a note in the
  AMOUNT column and a hint on the TA Journal screen pointing to Settings.

## 1.7.6.40 — 2026-08-15

**Change: notes show a preview and expand on tap instead of the full text** — `420c942`

- The Notes screen now shows each note's title, category/tags and only the first
  few lines of its body; the rest stays hidden.
- Tapping the body opens the note to its full content, with a *Show less* link
  to collapse it again.

## 1.7.6.39 — 2026-08-14

**Feat: search results now highlight the matched text** — `3f03710`

- **Global search:** the station/work title and the matching body text in every
  result (logs, deficiencies, planned works) are highlighted in amber where the
  search term appears.
- **Notes search:** the note title and body highlight the matching text as you
  type in the notes screen too.
- Highlighting is case-insensitive and mirrors each screen's existing search
  matching, so whatever currently returns a result now visibly marks the match.

## 1.7.6.38 — 2026-08-14

**Feat: PCDO special works are now recorded and exported department-wise** — `196bfda`

- **Daily log — department-wise PCDO:** when *PCDO — Special Work* is ticked on
  an entry you now pick one or more departments (Signalling / Engg / OHE /
  Telecom) and describe the special work done for **each** selected department
  in its own box. Entries saved before this release (single free-text special
  work) still open and export as before, grouped under *General*.
- **PCDO export:** the report is still grouped station-wise, but each station
  now has a **sub-section per department** with the date and special-work text
  of that department's entries. The selection preview in the export dialog
  shows each department's work with its colour-coded badge.

## 1.7.6.37 — 2026-08-14

**Change: TA Journal "ALL ARE ABOVE 8 KMS" note now runs vertically down the KMS column** — `e4a73dd`

- The note in the merged KMS column is now written one letter per line, reading
  top-to-bottom, with a blank line between each word (ALL / ARE / ABOVE / 8 / KMS).
- The KMS column is widened enough for its "KMS" header to stay on one line in
  every format; NATURE OF WORK keeps the remaining width and the whole table
  still fits inside the page / text area.

## 1.7.6.36 — 2026-08-14

**Fix: NATURE OF WORK column missing in the TA Journal PDF / Word exports (and too narrow in the Diary)** — `4809651`

- The TA Journal table's fixed column widths (556 pt) were wider than the page
  (515 pt), so the PDF renderer squeezed the last column — NATURE OF WORK — to
  ~10 pt (invisible) and the Word layout overflowed the text area, dropping it.
- Column widths are rebalanced in both tables so every column fits and the
  flexible NATURE OF WORK column keeps a healthy width: ~115 pt in the TA
  journal and ~165 pt in the Diary (both PDF and Word, Excel unchanged).

## 1.7.6.35 — 2026-08-13

**Fix: Word export's second row of each merged day is misaligned** — `02313ec`

- The Diary / TA Journal tables carry vertical merges (the date and nature-of-work
  cells span the two legs of a day). The Word writer was emitting merged
  continuation cells without an explicit column grid and without a paragraph
  inside the empty cells, so Word inferred the column positions from widths and
  shifted the second row's cells. Now every table declares a `<w:tblGrid>` with
  one column per cell, continuation cells keep their column's width, and each
  cell contains a real `<w:p>` — the rows line up under the correct headers.

## 1.7.6.34 — 2026-08-13

**Fix: Word (.docx) exports dropped the table, leaving only the heading** — `4cbe3cc`

- The Diary and TA Journal Word exports were producing an unreadable table
  (each cell was closed twice, breaking the document's XML) so Word discarded
  the whole table and showed only the heading. Fixed the cell writer so every
  `<w:tc>` is closed exactly once; the date / nature-of-work merges
  (`vMerge` / `gridSpan`) are unchanged and now render in Word.

## 1.7.6.33 — 2026-08-13

**Fix: PDF and Word exports merge the date and nature-of-work cells across a movement's legs** — `1608ee9`

- In the **Diary** export every away day prints two rows (outbound + return). The
  **DATE** and **NATURE OF WORK** cells now visually span both rows — and the
  whole journey's rows on a Footplate day — in the PDF and Word outputs, matching
  what the Excel export already did. Rest / NH / Leave / CR days merge their
  label across the movement columns too.
- In the **TA Journal** the **DATE / DAYS / AMOUNT / NATURE OF WORK** cells of a
  two-leg day merge across its rows, and the **KMS** note ("ALL ARE ABOVE 8 KMS")
  spans every TA day in the PDF and Word outputs (Excel already did both).
- Implemented by teaching the PDF renderer about `rowspan`/`colspan` cells and
  the Word renderer about `vMerge`/`gridSpan`, then rendering the Diary / TA
  tables from the same merge map the Excel sheet uses — so PDF, Word and Excel
  now all show the same merged layout.

## 1.7.6.32 — 2026-08-13

**Feat: Pre-filled default timings in manual mode** — `6bd5d34`

- When a new daily log opens in the manual (normal) build, the timing fields
  come pre-filled with sensible defaults: departure from HQ `08:00`, arrival at
  station `09:00`, departure from station `16:30`, arrival at HQ `17:30` (the
  outbound pair in the morning, the return pair in the afternoon).
- Editing an existing entry still shows its stored times; the exports keep
  printing 24-hour `HH:MM` as before, and the personal build is unaffected
  (fields stay hidden / generated).

## 1.7.6.31 — 2026-08-13

**Fix: Footplate single-movement return leg (Up / Down) shows the wrong "From" in the Diary and TA journal** — `8626f8f`

- On a one-way footplate (no return train) the third journey row is the road
  return to HQ **from the other-end station**, not from the boarding station.
- With a return train (Both) the ride ends back at the boarding station, so that
  row still goes boarding station → HQ.
- Fix applies to both the Diary and the TA journal exports (shared leg builder).

## 1.7.6.30 — 2026-08-13

**Feat: Footplate special movement in the daily log** — `f559e0f`

- A new **Footplate** option in the daily-log Movement selector. Instead of a
  Rest-style special day it behaves like a working tour: HQ → boarding station →
  ride the engine of a train Up / Down / Both to the other end, optional
  opposite-direction return train, then back to HQ. Work Done and TA stay
  available.
- The journey captures only the **boarding station** and the **other-end**
  station (intermediate stations are skipped), the direction (Up / Down /
  Both), the shift (Day / Night), and for each train leg its **train no. and
  engine no.** plus the boarding / alighting clock times. The movement row shows
  `Footplate: <Boarding> → <Other end> (<direction>)`.
- **Diary export** prints the day as 3 journey rows (HQ → boarding ROAD, the
  train leg, boarding → HQ ROAD) or 4 rows when riding back, each with its own
  time / from / to, and the date + work spanning the legs.
- **TA journal** treats a Footplate day as qualified (boarding station decides
  the distance rules) and prints the same 3–4 leg rows with the day count and
  amount spanning them; the TA rate stays the manual 100 / 70 / 30 pick.
- The personal (auto-timings) build generates the tour clock times
  deterministically, keeping them inside the configured TA window.

## 1.7.6.28 — 2026-08-12

**Feat: HQ-movement entries no longer need timings + configurable TA auto-generation windows** — `e7c2879`

- **HQ movements (normal build):** when the daily-log movement is the
  headquarters station, the four clock-time fields no longer appear and nothing
  is stored — the Diary already prints these days as `AT <HQ>` without times.
- **TA Auto-Generation (personal build):** a new Settings section (shown only
  in the auto-timings build) lets you pick, **per TA rate**, the departure
  window from HQ, the return-arrival window at HQ, and the tour-duration
  condition — e.g. for **1 TA**: depart 06:30–07:30, return 18:30–20:00, and
  the generated tour must last **more than 12 hrs and less than 14 hrs**. Each
  rate (1 / 0.7 / 0.3) has its own set; the station reach times still come from
  each station's travel-time range from HQ. A *Reset* button restores the
  defaults and *Save TA Settings* keeps the values on the device.
- The generator now draws the departure and return-arrival so the tour length
  always stays inside the configured condition (when the windows allow it), on
  the same deterministic 5-minute grid as before.

## 1.7.6.27 — 2026-08-11

**Chore: one codebase builds both the normal and the personal APK** — `ee127cc`

- The old `master` (manual timing entry) and `personal/owner` (auto-generated
  timings) branches are merged into **one** source tree. A build-time flag
  (`NEXT_PUBLIC_TIMINGS_MODE=manual|auto`) picks the behaviour for each APK, so
  there is no longer a second branch to keep in sync.
- `npm run apk:build` (or `scripts/build-variants.sh`) produces **both** APKs
  from the same tree: `SnTFieldlogbook-v1.7.6.27.apk` (manual timings, typed in
  the daily log) and `SnTFieldlogbook-v1.7.6.27p.apk` (auto-generated timings,
  the owner's personal build). Pass `normal` / `p` to build just one variant,
  e.g. `npm run apk:build normal` when only the manual-timing path changed.
- Everything else is identical to 1.7.6.26 / 1.7.6.26p (one-line Diary/TA
  columns, reference TA summary, explicit "missing" placeholders).
- Both variants share `versionCode 39`; the version shown in Settings gets the
  `p` suffix only in the personal build.

## 1.7.6.26 — 2026-08-11

**Feat: one-line Diary/TA columns, TA summary matching the reference workbook, and explicit "missing" placeholders** — `32b7cf2`
- The Diary and TA Journal tables are re-spaced so every column is wide enough
  for its content to sit on one line — matching the widths of the reference
  `JE_SIG_JMDG DIARY.xlsx` and `JE SIG JMDG TA.xlsx` workbooks — with only
  **NATURE OF WORK** wrapping.
- The **TA summary** is corrected to the reference layout: a `TOTAL NO. OF DAYS`
  row showing the weighted day total and the amount, then the three rate lines
  (`1.0 X n = x DAYS`, `0.7 X n`, `0.3 X n`), the underline, and the
  `TOTAL = x DAYS` line, followed by the certification and signature block.
  This also fixes the Excel sheet's summary merges, which were applied one row
  too high, so the underline / TOTAL / certification cells now land on the
  right rows.
- Missing information is now labelled where it is missing: a missing **B.U.No**
  or **P.F.NO** (and Name / Designation) shows `not updated in profile`, and a
  missing departure/arrival time shows `not entered in daily log` instead of a
  bare dash.

## 1.7.6.25 — 2026-08-10 (current)

**Feat: TA Journal refined — 8 km rule, South Coast Railway, centred & wrapped cells**
- The **TA Journal only includes movements to stations recorded as above 8 km**
  from the headquarters (`stations.distanceFromHq` = "above8"); below-8 km and
  unrecorded stations no longer generate TA rows. The preview count and the
  generated sheet stay in sync.
- The header now reads **SOUTH COAST RAILWAY. GUNTAKAL DIVISION** (was South
  Central Railway) and is **centred** in the PDF, Word and Excel exports, like
  the TRAVELLING ALLOWANCE JOURNAL line under it.
- In the TA sheet the **DATE, TIME DEP, TIME ARR, FROM, TO and KMS** columns are
  **centred both horizontally and vertically**, and **Nature of Work wraps**
  within its cell (also wrapped in the Diary Excel export).
- Each qualifying movement is still listed **vertically** as its own two-leg
  row pair.

## 1.7.6.24 — 2026-08-10

**Feat: a day with two movements exports as one — the TA movement wins, and the work merges with "and"** — `c391dca`
- When two daily log entries exist for the same date (two movements), the Diary
  and TA Journal exports now show them as **one movement** instead of two
  separate row pairs.
- The **TA movement** (the station trip that claims 100 / 70 / 30 % TA) drives
  the route and the timings in `FROM / TO`; the other movement's entry no
  longer prints its own rows.
- The **NATURE OF WORK** column merges both entries' work with **"and"** between
  them (e.g. *CARRIED OUT DAY FOOTPLATE INSPECTION. and CARRIED OUT YA-PRDT
  BLOCK AND BPAC MONTHLY INSPECTION.*); identical work is not repeated.
- The TA Journal counts such a day **once** towards the month's day total.

## 1.7.6.23 — 2026-08-10

**Feat: Diary and TA Journal exports in the reference workbook layout — with timings you enter yourself**
- The **Diary** export is rewritten to the reference format
  `DATE | TRAIN NO | TIME DEP | TIME ARR | FROM | TO | NATURE OF WORK`, two rows
  per away day (HQ → station and the return), `AT <HQ>` rows for days at
  headquarters, and single `AVAILED REST/NH/LEAVE/CR` rows for rest days.
- New **TA Journal** export: a SOUTH CENTRAL RAILWAY. GUNTAKAL DIVISION header
  with Name / Designation / P.F.NO and HQ / Month / B.U.No, the 10-column
  KMS / DAYS / AMOUNT table, a month summary by rate and the certification /
  signature block.
- Both exports print **station codes** (e.g. JMDG, GTL) instead of full names,
  and the export sheet gains an **Excel (.xlsx)** format alongside PDF and Word.
- **No timings are generated anymore.** When you add a daily log for a station
  movement, you now enter the four clock times yourself — departure from HQ,
  arrival at station, departure from station, arrival back at HQ. Those exact
  times appear in the Diary and TA Journal exports.
- Staff profiles gain optional **PF No** and **B.U. No** fields (shown in the TA
  Journal header).

## 1.7.6.22 — 2026-08-10

**Feat: station travel time is now a range (min–max) instead of a single value** — `3e80ce9`
- The travel time from the headquarters to a station is stored as a **range**,
  e.g. *40 to 55 min*, reflecting how long the trip typically takes.
- The Add Station form and the station Edit dialog take a **min** and a **max**
  travel time; the list shows the range (`40–55 min`) or a single value when
  both ends match.
- The **headquarters station** stays locked at *below 8 km* and *0–0 min* with
  its inputs disabled.

## 1.7.6.21 — 2026-08-10

**Feat: stations record their distance from the headquarters and travel time** — `fc412b5`
- Each station now stores whether it is **below 8 km** or **above 8 km** from
  the headquarters station, plus the **travel time (minutes)** from the
  headquarters to that station.
- The new fields are entered when adding a station and editable later via a new
  Edit button on each station row in Settings → Manage Stations; the distance /
  time also shows next to every station in the list.
- The **headquarters station** (the one selected as HQ in the current user's
  profile) is locked: its distance is fixed at *below 8 km* and its travel time
  at *0 min*, and those inputs are disabled in the editor.

## 1.7.6.20 — 2026-08-09

**Feat: easier date navigation and a reorganised Settings page**
- The calendar now shows a compact calendar-icon button (opens the native date
  picker) and a "Today" button that jumps straight back to the current day,
  both 25 px tall and side by side.
- Settings is collapsed into horizontally grouped sections — Account &
  Directory, Tags & Notifications, Backup & Drive, Appearance & Font Size, and
  About — so you reach what you need with one tap.

## 1.7.6.19 — 2026-08-09

**Feat: Google Drive backups are stored per day, so each sync uploads only what changed instead of the whole database** — `cd0b024`
- The single `snt-logbook-backup.json` is replaced by one small file per log
  date (photos included), one data file for the non-log tables, and a tiny
  index. A normal sync pushes only the touched day(s) plus the index — entering
  one daily log no longer re-uploads the entire backup, and the app-data
  storage quota is no longer wasted on redundant uploads.
- Restore pulls the index, the data file and every day file and imports them
  all at once, so nothing is missed on a new device.
- The first sync after the update migrates the existing single-file backup
  into the per-day layout automatically and then removes the old file — data
  is never lost in between.
- Every write (log, deficiency, planned work, station, staff, tag, note) marks
  exactly what changed, so unchanged days are never re-sent.
- The Drive Sync panel in Settings now remembers the outcome of the last sync —
  e.g. `Synced to Drive (1 day, 3.2 KB)` or `Already up to date (37 days backed
  up)` — so the per-day upload is visible even when an automatic sync performed
  it. — `9c45bca`

## 1.7.6.18 — 2026-08-09

**Feat: deficiency station defaults to the latest daily-log station; PCDO export keeps only the all-stations disconnection summary** — `989f438`
- Adding a deficiency now pre-fills the Affected Station with the station from
  the most recent daily log entry (the user can still change it).
- The PCDO export no longer prints the per-station, date-wise disconnection
  tables — the single station-wise summary table with the grand total is enough.

## 1.7.6.17 — 2026-08-08

**Fix: disconnection counts no longer show NaN in reports** — `f1e9c68`
- Logs saved before the Not Permitted purpose was added stored the disconnection
  fields as missing, so reports (PCDO export, monthly report, report summaries)
  summed `undefined` values into NaN. Reads are now sanitised so every
  disconnection count defaults to 0 for older entries.

## 1.7.6.16 — 2026-08-08

**Feat: Not Permitted disconnection purpose, 3-row global search filters, entry text size, grouped Drive/backup settings, per-version About** — `7948bd8`
- Disconnection counts gain a fourth "Not Permitted" purpose: the daily log
  form counts it, PCDO exports and reports include a "Not Permitted" column
  with totals, and the timeline / log detail / monthly report show it.
- The global search filters now sit in a fixed 3-column grid, so they take
  three rows even at the Large app font size instead of overflowing.
- An "Entry text size" option (100 / 125 / 150%) scales the written content on
  the Home and Tasks tabs independently of the app-wide font size.
- Deficiency / planned-work reminder days in Settings now apply via an explicit
  Edit + Save flow instead of an always-on input.
- Go-to-date now warns with the nearest valid boundary date, not the date you
  typed, when the pick is out of range.
- Settings groups manual Data Backup & Restore directly under Google Drive
  sync, and the About panel shows the exact app version.
- Tomorrow's Work export drops the priority badge and keeps the bullet dots.

## 1.7.6.15 — 2026-08-08

**Feat: attachments on deficiencies/planned works, Task Manager station+department filters, DOCX export** — `cff8ce1`
- Deficiency tasks and planned works now support attachments (photos/PDFs),
  added from their forms and shown as tappable thumbnails on the Task Manager
  rows, opening the same image/PDF preview with open-with and share actions.
- Planned works gain a Department field (defaults to Signalling), and both the
  Deficiencies and Planned tabs get Department + Station dropdown filters at
  the top, so the pending lists can be narrowed down in one tap.
- The monthly export's planned-work table now includes a Department column.
- Every export report (Tomorrow's Work, PCDO, Diary, Inspections, Monthly) can
  be produced as a PDF or as a Word (.docx) document via a toggle in the export
  sheet, remembering the last chosen format. The DOCX is generated fully
  offline by a built-in OOXML/ZIP writer — no new dependency.

## 1.7.6.14 — 2026-08-07

**Fix: persistent Drive sign-in, reliable auto-sync, smarter sync icon** — `998e3c8`
- Google sign-in now persists: the app remembers the account and silently
  refreshes the token, so it stays logged in until you sign out and no longer
  asks for a login on every sync.
- Signing out and signing in with another account no longer fails with "Could
  not determine the signed-in Google account" — the picked account is resolved
  from its ID token even when Google returns it without profile fields.
- New logs, deficiency/planned-work changes and notes now auto-sync to Drive
  (previously only new daily logs attempted it). Manual sync never pops the
  Google picker unless you are not signed in at all.
- Header sync button now performs a real Drive sync and shows its state:
  spinning while syncing, a static arrow when local changes are pending, and a
  green tick when everything is synced.

## 1.7.6.13 — 2026-08-07

**Fix: PDF heading/table spacing + configurable reminder window** — `ba27075`
- PDF exports: a station name heading now sits right above its table with only a
  small visible gap, and a clear 24pt gap follows the table before the next
  heading, so each station group reads as one block (applies to tables and
  bullet-list groups in all exports).
- Settings: new "Warn before (days)" under Notifications sets how many days
  before its due date a deficiency task or planned work starts warning.
  Default is 3 days; the value is remembered per device. Overdue items always
  warn.

## 1.7.6.12 — 2026-08-07

**Feat: station-filtered "Tomorrow's Work" selection + direct go-to-date + per-export font size** — `a7dab00`
- **Tomorrow's Work**: the export sheet gains a station multi-select filter, plus
  "Select all"/"Clear" buttons scoped to the filtered items, so picking one
  station's deficiencies and planned works is a single step.
- **Go to date**: the calendar now shows a visible bordered "Go to date" button
  that opens the native date picker directly (no extra sheet/step), and jumping
  outside the timeline range reports the exact chosen date
  ("No entry beyond 15 Aug 2026" / "No entry before …").
- **Export text size**: the fixed default in Settings is gone. Each export type
  (monthly, tomorrow's work, diary, PCDO, inspections) remembers the last text
  size chosen in its share/save sheet and reuses it next time; the size can
  still be changed on every export.

## 1.7.6.11 — 2026-08-06

**Feat: per-export text size + upgraded monthly report** — `cff4b17`
- **Export text size** — Settings gains a numeric text size (10–96) that scales
  only the written content in exported PDFs (the app UI is untouched). Every
  PDF export now asks for the text size at the top of the share/save sheet,
  pre-filled with the saved value; changing it there also updates the default.
- **Monthly export filters** — Station and Department are now multi-select
  (tick several, or none = all). The header lists every chosen station/dept.
- **Monthly report layout** — Deficiency Tasks and Planned Works are grouped
  station-wise (a heading per station with its own table, station column
  dropped since it's already the group header). Daily Logs are exported in
  ascending date order.

## 1.7.6.10 — 2026-08-06

**Feat: four new user-requested behaviours** — `f58f17d`
- **"No entry today" reminders** — when no daily log entry exists for today,
  four notifications (9:00 / 12:00 / 15:00 / 18:00) keep nagging until the
  entry is added; they are cancelled the moment the entry is recorded.
- **Automatic cloud sync** — new "Automatic cloud sync" toggle in the Google
  Drive Sync settings (on by default). Auto-sync runs when a new daily log
  entry is added and once on the first app open of the day. Silent and
  best-effort; the manual "Sync to Drive" button still reports errors.
- **New defaults** — app font size defaults to Large (was Medium) and a new
  daily log entry defaults to 70 % TA (was 100 %). Special cases are
  unchanged: Rest/Leave/CR/NH, headquarters visits and dates that already
  carry a TA claim force 0 %.
- **Calendar slide sensitivity & month jump** — swiping between months now
  needs a much shorter flick, and when a slide commits to another month the
  timeline jumps to the 1st of that month (dates outside the timeline range
  clamp silently to the nearest boundary).

## 1.7.6.9 — 2026-08-06

**Fix: notifications are station-based, side text only when explicitly chosen** — `40e3b92`
Deficiency notifications no longer say "towards … side" — they show just the
station. Planned-work notifications now name their station too. Inspection
reminders keep the "towards … side" phrasing only when the driving tag has
"asks for side" enabled in custom tag management; otherwise they show the
station only.

## 1.7.6.8 — 2026-08-06

**Feat: "Go to date" from the calendar header** — `b6596fa`
Tapping the month/year label in the upper calendar opens a date picker that
jumps the calendar and timeline straight to the chosen date. If the date falls
outside the timeline's range (no entries there), a message appears ("No entry
beyond the nearest date" / "No entry before the earliest date") and the app
lands on the nearest boundary date instead.

## 1.7.6.7 — 2026-08-06

**Fix: PDF export & backup save no longer fail with EACCES on Android 10+** — `9d2ff86`
Android scoped storage blocks direct writes to `/storage/emulated/0/Documents`,
which broke "Save file" for PDFs and the JSON backup ("open failed: EACCES").
Added a native `DocumentSave` plugin that saves via Android's Storage Access
Framework ("Save to…" picker), so the user chooses the location and no storage
permission is needed. "Share" now stages the PDF in the app cache (always
writable) before handing it to the share sheet, matching how attachments work.

## 1.7.6.6 — 2026-08-05

**Fix: never overwrite the Drive backup with an unknown local database**
`519a79e` — Sync used to push first and pull second, so on a fresh install the
good Drive backup was overwritten with the empty/default database and Sync then
reported "already up to date". Sync is now timestamp-aware (last-write-wins on
the backup's `exportedAt`): if the local version is unknown or older, the Drive
copy is restored first; the local copy is only uploaded when it is proven at
least as new, or when no backup exists yet. Also added HTTP status codes to
Drive API error messages.

## 1.7.6.5 — 2026-08-05

**Fix: app-data files now created with the appDataFolder parent**
`138d067` — The `drive.appdata` scope only allows files inside the app's
private Drive folder. The old `uploadType=media` create dropped the metadata and
tried to write to the user's root Drive, failing with `403`. New-file creation
now uses a multipart/related upload with `parents: ["appDataFolder"]`, so uploads
succeed and the backup lives in the hidden app-data folder.

## 1.7.6.4 — 2026-08-05

**Fix: fall back to the device Google account for the Drive token**
`1a89565` — When the sign-in result exposes no email/account, the plugin now
uses the single Google account registered on the device (AccountManager) and
reports `idTokenEmail` + `googleAccounts` counts for diagnosis.

## 1.7.6.3 — 2026-08-05

**Fix: sign out before sign-in to force a fresh account pick**
`b2cce56` — Diagnostics showed the restored sign-in had an ID token but no email
or account (a cached Google sign-in with missing profile data). Signing out first
makes the sign-in intent show the account picker again and return a complete
account.

## 1.7.6.2 — 2026-08-05

**Fix: extract the sign-in email from the ID token when the profile is empty**
`ec264aa` — Google cached sign-ins can return an account with empty email/account
fields. The plugin now decodes the ID token JWT (which carries the `email` claim)
in both the sign-in and scope-consent paths, and the failure message reports which
account fields were available.

## 1.7.6.1 — 2026-08-05

**Fix: remember the signed-in email across the Drive scope consent**
`bad5836` — After Google's scope-consent relaunch, `getLastSignedInAccount()` can
return an account with no email, breaking the token fetch. The email captured at
sign-in time is now reused in `fetchAccessToken`.

## 1.7.6 — 2026-08-05

**Fix: handle a null `Account` from `GoogleSignInAccount` during token fetch**
`7547894` — `GoogleAuthUtil.getToken()` throws "account cannot be null" when
`getAccount()` returns null. The plugin now builds the `android.accounts.Account`
from the sign-in email when that happens.

## 1.7.5 — 2026-08-05

**Fix: corrected Google web client ID (removed the `cli` prefix)**
`31381cf` — The embedded OAuth client ID had a spurious `cli` prefix, so the
ID-token exchange failed with `SIGN_IN_FAILED (10)` right after the consent
screen. Client IDs are `<project-number>-<suffix>.apps.googleusercontent.com`
with no prefix.

## 1.7.4 — 2026-08-05

**Fix: registered the GoogleDrive plugin before bridge creation**
`efff692` — `registerPlugin()` was called after `super.onCreate()`, by which
point the Capacitor bridge was already built without the plugin, so the JS
`isConfigured()` call threw and Settings reported "Not configured" even though a
real client ID was embedded.

## 1.7.3 — 2026-08-05

**Chore: embedded the real Google OAuth web client ID** — `ff12539`

## 1.7.2 — 2026-08-05

**Feat: Google Drive sync (first build)** — `de9456d`
Native Google Sign-In via a project-local Capacitor plugin
(`GoogleDrivePlugin`), push/pull of the whole database as one JSON backup in the
app's private Drive app-data folder, Settings UI section, and a `disabled`
state for the primary button. This build shipped with a placeholder client ID;
the real one arrived in 1.7.3.

## 1.7.1 — 2026-08-04

**Feat + bump** — `3c0d67b`, `ba123bf`
Rich notification details (due item names on the lock screen), calendar dot
spacing fix, and tappable search results. Corrected the APK spelling from
"Feild" to "Field".

## 1.7.0 — 2026-08-04

**Feat + bump** — `9f9b287`, `7415d1d`, `cfede91`
First-run onboarding (stations, profile, tutorials), attachments filter that
means "files only" and highlights when active. First version shipped under the
new `SnTFieldlogbook-v*.apk` naming (older archive kept as `SnTFeildlogbook-…`).

## 1.6.0 — 2026-08-04

**Feat: v1.6** — `cc5830a`
PDF viewing, smart reminders, attachments hub, and tag sides. Plus calendar swipe
to flip months (`b722902`) and smooth drag-follow sliding (`619e0b5`).

## 1.6.1 — 2026-08-03

Maintenance build (debug-signed), included in the archived APK list.

## 1.5 — 2026-08-02

Earlier feature build (archived APK only).

## 1.4 — 2026-08-02

Earlier feature build (archived APK only).

## Initial commit — 2026-07-31

Project bootstrap and the offline-first logbook web app. — `de81a61`

---

## How versions are shipped

1. Bump `versionCode` (always +1) and `versionName` in `android/app/build.gradle`.
2. Rebuild the web bundle (`npm run apk:sync`) and the APK (`./gradlew assembleDebug`).
3. Copy to `.apk-download/SnTFieldlogbook-v<version>.apk`.
4. Publish as a GitHub release (tag `v<version>`, "Latest") with the APK attached.
