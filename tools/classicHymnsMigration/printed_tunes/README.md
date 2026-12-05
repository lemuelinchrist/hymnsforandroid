# Printed tunes index (the printed hymnal's "Alphabetical Index of Tunes", pp. 1160-1163)

Read from four photos (2026-12-05) for the multiple-tunes project (docs/FEATURE_MULTIPLE_TUNES.md).

- `raw.txt`: the transcription, per page column: tune names and number groups in the same order (zipped by order, because the
  photos are curved and numbers sit half a row above their names).
- `build.py`: `python3 build.py [--db hymns.sqlite]` writes `printed_tunes.tsv` (tune, hymn, which, page) and prints a report against our tune codes.
- `printed_tunes.tsv`: 1,139 entries, one per (tune name, hymn). `which` is the number in brackets of the index.
- `report.txt`: the last report (hymns missing from the index; tune rows whose hymns have different tune codes in our database; the hymns with two
  printed tunes and which of them our sheet has).

## What the index says
- A bracketed number, `352(1)` and `352(2)`, tells which of a hymn's printed tunes it is: the hymn is listed under two tune names.
  66 hymns have two printed tunes (E10, E12, E22, E47, E57, E81, E100, E101, E163, E181, E200, E205, E220, E222, E253, E277, E300, E326, E339, E352,
  E355, E393, E407, E413, E424, E425, E431, E460, E466, E526, E533, E536, E543, E545, E548, E567, E578, E583, E599, E615, E621, E632, E634, E636, E638, E662,
  E696, E718, E773, E774, E785, E786, E805, E810, E870, E874, E881, E888, E907, E916, E926, E927, E955; E244, E793, E804 are listed twice without brackets
  (two names for one tune, or a tune-mate row), E815 only once).
- Check against our tune codes (hymnal.net's): wherever it could be compared, our sheet has the tune marked (1), and the (2) tune is the
  second, "alternate" tune of the multiple-tunes feature (E352: Mozart (1), Swanage (2); E548: Oneness (1), Mozart (2); E578: Maryton (1), Arizona (2)).
  The index's tune names can name the tunes in the switcher.
- The index confirms the tune groups: hymns listed under one name (unbracketed) mostly have the same tune code in our database. The differences
  are listed in `report.txt` (mostly tune codes that differ by their last notes, plus the (2) hymns).
- Not in the index: E7, E93, E500, E798, E802, E949, E1024 (not found, or not read: "Blaenwern" has no number read, E500 may be its hymn),
  and every hymn above 1080 (E501/E1403 and E1170, E1197 are not here; E501's printed tune is "O Glorious Christ", shared with E554).
- Reading caveats: names and numbers were zipped by order and checked against our database; Blaenwern has no number; the first row of the
  column 1160-2 is hidden under the page title (652). Spot-check a number against the book before relying on it.
