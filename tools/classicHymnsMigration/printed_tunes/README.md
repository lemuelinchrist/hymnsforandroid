# Printed tunes index (the printed hymnal's "Alphabetical Index of Tunes", pp. 1160-1163)

Read from four photos (2026-12-05) for the multiple-tunes project (docs/FEATURE_MULTIPLE_TUNES.md).

- `raw.txt`: the transcription, per page column: tune names and number groups in the same order (zipped by order, because the
  photos are curved and numbers sit half a row above their names).
- `build.py`: `python3 build.py [--db hymns.sqlite]` writes `printed_tunes.tsv` (tune, hymn, which, page) and prints a report against our tune codes.
- `printed_tunes.tsv`: 1,139 entries, one per (tune name, hymn). `which` is the number in brackets of the index.
- `report.txt`: the last report (hymns missing from the index; tune rows whose hymns have different tune codes in our database; the hymns with two
  printed tunes and which of them our sheet has).
- `alt_tunes.tsv`: lookup (2026-12-06) for the 22 dual-tune hymns whose `(2)` tune wasn't matched by name inside `E1–E1080` — recording each tune's exact `tune_code`, `composer`, `key`, `time`, `meter`, and any existing DB sheets matching that `tune_code`.

## What the index says
- A bracketed number, `352(1)` and `352(2)`, tells which of a hymn's printed tunes it is: the hymn is listed under two tune names.
  63 hymns have `(1)`/`(2)` printed tunes (E10, E12, E22, E47, E57, E81, E100, E101, E163, E181, E200, E205, E220, E222, E253, E277, E300, E326, E339, E352,
  E355, E393, E407, E413, E424, E425, E431, E460, E466, E526, E533, E536, E543, E545, E548, E567, E578, E583, E599, E615, E621, E632, E634, E636, E638, E662,
  E696, E718, E773, E774, E785, E786, E805, E810, E870, E874, E881, E888, E907, E916, E926, E927, E955; E244, E793, E804 are listed twice without brackets
  (two names for one tune, or a tune-mate row), E815 only once).
- **Coverage in `sheetMei/` (checked 2026-12-06 across all books):**
  - **44 of 63** already have a sheet for their alternate tune on another hymn in `sheetMei/`:
    - 37 matched directly inside `E1–E1080`
    - 1 reversed (`E888` has its `(2)` tune as the only one listed, so its missing `(1)` tune *Diademata* already exists on `E142`/`E422`/`E893`)
    - 3 matched in `E1081+` / `C` / `NS` by meter & composer (`E181` *Ar Hyd y Nos* → `E1096`/`E1277`; `E300` *Lenox* → `E1109`/`E1209`/`E1244`; `E870` *Webb* → `C239`/`NS1079`)
    - 3 matched by tune code (`E326` *Federal Street* → `C315`; `E339` *Foundation* → `E1129`; `E460` *Jesus, I My Cross* → `C174`/`CS750`)
  - **19 of 63** (**18 unique tunes**, since *Buckland* is shared by `E425` and `E632`) do not yet have a `.mei` sheet in the app. All 19 are documented in `alt_tunes.tsv` with their tune codes and composers; they will be scanned as 4-part voice sheets from the printed pages.
- Check against our tune codes (the database's): wherever it could be compared, our sheet has the tune marked (1) (except `E888`), and the (2) tune is the
  second, "alternate" tune of the multiple-tunes feature (E352: Mozart (1), Swanage (2); E548: Oneness (1), Mozart (2); E578: Maryton (1), Arizona (2)).
  The index's tune names can name the tunes in the switcher.
- The index confirms the tune groups: hymns listed under one name (unbracketed) mostly have the same tune code in our database. The differences
  in `report.txt` were verified bar-by-bar against `sheetMei/*.mei` on 2026-12-06: 5 identical-length groups were unified (`Glory Song`, `Missionary Hymn`,
  `Work`, `Nain`, and 24-bar `Foundation (Haydn)` `E1063`→`E663`), while 4 different-length groups (`All Saints, New` 9-bar vs 17-bar, `Foundation` 16-bar vs 24-bar,
  `Hermas` 16-bar vs 24-bar, `Abington (Var.)` 12-bar vs 20-bar) intentionally keep distinct `hymns.tune` codes so `findSheetByTune` and instrumental links preserve exact length.
- Not in the index: E7, E93, E500, E798, E802, E949, E1024 (not found, or not read: "Blaenwern" has no number read, E500 may be its hymn),
  and every hymn above 1080 (E501/E1403 and E1170, E1197 are not here; E501's printed tune is "O Glorious Christ", shared with E554).
- Reading caveats: names and numbers were zipped by order and checked against our database; Blaenwern has no number; the first row of the
  column 1160-2 is hidden under the page title (652). Spot-check a number against the book before relying on it.
