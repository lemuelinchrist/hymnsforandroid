---
name: hymn-provisioning
description: Use when applying hymn content corrections/updates, importing a language's hymn text files into hymns.sqlite, running a Provision*.groovy script, or investigating why a hymn's metadata field (tune, related, etc.) isn't showing up correctly. Covers the text-file -> Groovy -> sqlite -> hymns.sql pipeline for Hymns For Android.
---

# Hymn Provisioning

Read first, in this order, before touching provisioning code or data:
1. `docs/database_spec.md` — schema, Parent Hymn vs Related Hymn, hymn group codes.
2. `docs/LANGUAGE_PROVISIONING_GUIDE.md` — full workflow for adding a *new* language, git hygiene rules.

This skill is the condensed playbook for the common case: **correcting or updating an existing language's hymn data**, plus gotchas discovered while doing that work that aren't in the other docs yet.

## The pipeline, in one line

`databaseProvisioner/src/main/resources/*.txt` (git-tracked source) → `Provision*.groovy` (parses + writes via JPA) → `app/src/main/assets/hymns.sqlite` (gitignored binary, live DB) → `sqlite/hymns.sql` (git-tracked full SQL dump — the *actual* source of truth for content).

- **Run every `databaseProvisioner`/`sqlite` Gradle task from WSL with the Linux JDK**: `JAVA_HOME=/home/lemue/.jdk ./gradlew :databaseProvisioner:runGerman`. Running the same task through the Windows JVM (`cmd.exe /c "... gradlew.bat ..."`) against this SQLite file failed at random points with duplicate `stanza.id`/`hymns._id` PRIMARY KEY errors and once `SQLITE_CORRUPT` (2026-10-04). It's not EclipseLink pooling: forcing a single connection just deadlocked, because nested eager loads need a second connection.
- `./gradlew :sqlite:importSql` — wipes local `hymns.sqlite`, rebuilds it from `sqlite/hymns.sql`, copies it into `app/src/main/assets/`. Run this **before** provisioning, so you start from the last committed state.
- A `Provision*.groovy` script connects straight to `app/src/main/assets/hymns.sqlite` (path templated into `databaseProvisioner/src/main/resources/META-INF/persistence.xml` via `${sqliteFile}`). Each script deletes its own ID range first (e.g. `removeSpanishHymns()` wipes S1–S1000), then re-parses its `.txt` resource file and re-inserts via `Dao.save()`. This delete-then-reinsert pattern is what makes re-running a script safe/idempotent.
- **Re-runs are stable (since 2026-12-10).** `Dao.delete()` remembers each hymn's stanza ids and `Dao.save()` gives them back to the same hymn's stanzas, and `HymnsEntity` keeps `related` sorted, so a run over unchanged text leaves `hymns.sql` byte-identical (a hymn that gains stanzas takes new ids from the `SEQUENCE` for the extra ones). After a run, `git diff --shortstat sqlite/hymns.sql` should show only the hymns you meant to change: a diff of thousands of lines means something is wrong (a script that deletes rows without `Dao.delete`, for example). The same holds for `link` rows: `Dao` remembers the ids of the YouTube/SoundCloud links it deletes (also in `databaseProvisioner/build/freed-link-ids.tsv`, because a Provision task deletes them and `ImportNycypcdYoutube` in another JVM writes them again; `importSql` removes that file) and gives each link its old id back. Not covered: rows that are deleted and inserted again move to the end of their table in the dump (`.dump` follows insertion order), so running the books in another order than before still shows moved lines.
- `./gradlew :sqlite:exportSql` — dumps the now-updated `hymns.sqlite` back into `sqlite/hymns.sql`. Run this **after** provisioning, and commit `hymns.sql` (never the `.sqlite` binaries — they're gitignored on purpose). It first copies `app/src/main/assets/hymns.sqlite` over `sqlite/hymns.sqlite`, so a hand edit (`sqlite3 ... "DELETE ..."`) must go into the **assets** file; an edit to `sqlite/hymns.sqlite` is silently overwritten.
- **A new `HymnGroup` only for a complete hymnal.** A few songs in a language (3-4 hymns, a handful of translations) go into an existing group. Numbers that follow a printed book (Kiswahili = printed page numbers) are **never renumbered**: saints call hymn numbers in meetings, and the app must match their paper copies.

## Extract from hymnal.net with Groovy, not Python

Everything that downloads or parses hymnal.net pages lives in `databaseProvisioner` as Groovy/Java
(`HymnalNetExtractor`, the `Extract*`/`Update*` scripts, Gradle tasks). Keep it that way: when a new hymnal.net book or
sync is needed, write a Groovy script there that reuses `HymnalNetExtractor` (its download helpers,
`dl.hn-dl` metadata parser, and page validation), **not a Python script** (Lemuel 2026-10-26, after the Urdu hymns were fetched
with one-off Python scripts that were then removed). Python is fine for checking and analysing data, not for the
extraction pipeline.

## Which hymn is the parent

A translated hymn's `parent_hymn` is the hymn it inherits key, time, meter, tune, author, composer and sheet music from
(`HymnsDao` merges them at runtime), so pick the one those details really belong to:

1. **English (`E`) or New Songs (`NS`)**: the default, whenever the hymn has one.
2. Otherwise **Be Filled (`BF`)**.
3. Otherwise **traditional Chinese: `C`, or `CS` for the supplement**. Never simplified Chinese (`Z`, `ZS`): those are
   children of `C`/`CS` themselves (Z1 → C1), as are the Indonesian hymns translated from Chinese.

All other links go into `related` only. `ProvisionLanguageFile.parentOf()` follows this order (Lemuel, 2026-10-26, for
the Urdu hymns that hymnal.net translated from Chinese: UR8273 → C273). In the database (2026-10-26): about 9,800
children of `E`, 814 of `NS`, 489 of `CS`, 253 of `C`, 23 of `BF`.

## Where reports and contributors' files live

- **Version reports** ("Hymns For Android v5.7 Report" and so on) are Lemuel's private Claude Docs, not files in this
  public repo (moved 2026-10-27; `docs/v[0-9]*/` is git-ignored). Read and update them with the Claude Docs tools; the
  links are in Claude's memory. "The v5.7 report" below means that doc.
- **Contributors' original files** (Word, PDF, the `.txt` versions they email) go in `databaseProvisioner/src/main/resources/originals/`, which is
  git-ignored: they stay on Lemuel's PC. Only the resource files the scripts read are committed.
- Never put people's email addresses, or where saints live, into committed files (the repo is public).

## Known script ↔ resource ↔ ID-range mapping

| Script | Resource file | ID range owned |
|---|---|---|
| `ProvisionSpanish2026.groovy` | `Spanish2026.txt` | S1–S1000 |
| `ProvisionFrenchYouth.groovy` (Gradle `runFrenchYouth`) | `FrenchYouth.txt` (made from the PDF `Cantique des jeunes (Recueil lyonnais 19-07-2024).pdf`, kept in `databaseProvisioner/src/main/resources/originals/`, see the v5.6 report) | FRY1–FRY400 (book order; the book has no song numbers) |
| `ProvisionLanguageFile.groovy` (Gradle `runRussian`, `runBurmese` (groups RUS and BUR; their codes were R and MY until 2026-11: each task also removes the old rows, `legacyGroup`), `runTamil`, `runUrdu`, `runPortuguese`, `runPortugueseYouth`, `runPolish`; one script, a settings table per language; run them in **one** Gradle call, since each task's `importSql` resets the database) | `Russian.txt`, `Burmese.txt`, `Tamil.txt` (Brother Victor's format; fixes listed in the v5.7 report; an optional `Hymn code: <tune>` line gives a hymn with no English one its melody, e.g. R244); `Portuguese.txt` (POR1–1360, numbered like the English hymnal), `PortugueseYouth.txt` (file header `POR-YP-n`, group POY) and `Polish.txt` (POL1–424), all from Brother Victor's testers, in his format with notes between stanzas (the first books with a three-letter code; a `Related:` LB12 becomes NS10012 and E8255 becomes C255); `Urdu.txt` (same format, made from hymnal.net's Urdu pages, see the v5.7 report; the Urdu New Songs and Long Beach hymns, which hymnal.net lists in its sitemap (`sitemaps/hymns-ns.xml`, `hymns-lb.xml`: pages ending in `ur`), are appended by `ExtractUrduNewSongs.groovy`, Gradle `runExtractUrduNewSongs`, as UR10000 + NS number and UR20000 + LB number; a hymn whose parent is not in the database stops `runUrdu`) | RUS1–RUS1000, BUR1–BUR1100 (alt songs from BUR1001), TA1–TA2000, UR1–UR20999, POR1–POR1400, POY1–POY200, POL1–POL500 |
| `ProvisionSwahili.groovy` (Gradle `runSwahili`) | `Swahili.txt` (hand-made from the translator's `.docx`, kept in `databaseProvisioner/src/main/resources/originals/`, see the v5.5 report; send edits back to him) | SW1–SW300 (numbers = printed page numbers, with gaps) |
| `ProvisionKikuyu.groovy` (Gradle `runKikuyu`; extends `ProvisionSwahili`, same file format) | `Kikuyu.txt` (typed from the translator's `Kikuyu hymnal .pdf` of 2026-10-30 (his original uncorrected pages), kept in `databaseProvisioner/src/main/resources/originals/`; page images with no text layer; a few lines cut off in the screenshots are taken from the earlier `Updated and corrected Kikuyu hymnal.pdf`; send edits back to him) | KI1–KI300 (the order of his file, which has no hymn numbers; KI71–KI72 from the earlier PDF; holy names capitalized only where they mean God, as he asked; later songs he sends by message keep the number he gives, e.g. KI100–KI101). Run `runSwahili` **before** `runKikuyu` in the same call: a Kikuyu hymn's `Related: SW..` is saved on both sides, and re-provisioning Swahili afterwards drops those links (seen 2026-11-07) |
| `ProvisionSpanishSupplement.groovy` | `HImnosCanticosEspirituales.txt` (name doesn't match "supplement" — verify by reading the script's `spanishFile =` line, not just the filename) | SY1–SY506 (own `SY` hymn group; was `S2000`–`S2506` before the v5.4 split, then `SS1`–`SS506` until the v5.4.5 rename to `SY` for naming consistency with German Youth's `GY`) |
| `ProvisionGermanYouth.groovy` | `german/GermanYPsongs_v2.txt` | GY1–GY271 (own `GY` hymn group as of the v5.4 split; was `G2001`–`G2271` before that) |
| `ProvisionGermanV2.groovy` (Gradle `runGerman`) | `german/New_German_hymns.txt` (G1–G460, the main German hymnal, maintained by Isaiah's team) **and** `german/GermanNewHymn_2019Dec.txt` (G1001–G1020) | deletes G1–G1336, re-provisions both files. `G10001`/`G10002` (German "non-hymns", from the old one-off `UpdateV33.groovy`) are outside the range and untouched. Drops `R` (Russian) entries from `Related:`: German hymns reach the Russian ones through their English parent, and the `R` numbers in `GermanNewHymn_2019Dec.txt` follow another book (451 of 453 in `New_German_hymns.txt` do match the `R` group). |

`SY` and `GY` are dedicated `HymnGroup` entries (own section in the app, own icon), not just an ID-prefix convention — see `app/src/main/java/com/lemuelinchrist/android/hymns/HymnGroup.java`. English "New Songs" (`NS`) is a different case: it isn't sourced from an editable `.txt`/`Provision*.groovy` at all — it was populated long ago by one-off `Extract*.groovy`/`Update*.groovy` scripts that read hymnal.net's pages. There's no resource file to edit for an `NS` correction; see the one-off single-hymn fix section below.

When a new correction file arrives (e.g. via email) and you need to figure out which resource it replaces, don't guess from the filename alone:
1. Diff line counts (`wc -l`) against candidate resource files — an exact match is strong evidence.
2. Confirm by reading the actual `<scriptName>.groovy`'s hardcoded `getResource("/...")` call — the filename in the script is the ground truth, not the name of the file someone emailed you.

## Keeping Victor's copies of the Spanish/German source files in sync

`Spanish2026.txt`, `HImnosCanticosEspirituales.txt` (Spanish Youth/Supplement), and `german/GermanYPsongs_v2.txt` (German Youth) are maintained by an external contributor, Victor, over email — **he is not a developer and has no git access**, so our repo copy and his own working copy are two independent files that only stay in sync because we manually pass changes back and forth. Whenever we make **any manual edit directly to one of these three files** (a disambiguation fix, a `Related:` link, anything beyond just applying a file Victor sent verbatim), his copy is now stale and **must be sent back to him**, or his next round of corrections will silently overwrite our fix.

- Before editing, know that these are literally the same three files Victor edits and emails back — there is no separate "our version"/"his version" distinction in the pipeline; the resource `.txt` *is* his file.
- After any direct edit (not just re-applying a file he sent), copy the current resource file(s) into `databaseProvisioner/src/main/resources/originals/` (git-ignored: contributors' files stay private) with a dated filename, following the existing naming pattern (e.g. `Supplemental_spanish_hymns_hymnsapp2026_renumbered_<date>.txt`), and flag to the user that these need to go back to Victor.
- **When in doubt about whether a file has drifted from what Victor last sent**, don't guess — diff the live resource file against his last-received copy (kept in `databaseProvisioner/src/main/resources/originals/`; older ones are in the git history of `docs/v5.4/`, removed 2026-10-27) directly:
  ```bash
  diff <(tr -d '\r' < databaseProvisioner/src/main/resources/originals/<his_last_file>.txt) <(tr -d '\r' < databaseProvisioner/src/main/resources/<resource>.txt)
  ```
  A clean diff means no send-back is needed for that file; don't assume based on memory of what you think you touched — verify all three files this way if there's any uncertainty, since it's cheap and it's exactly what settled this question on 2026-09-05 (only the Supplement file had drifted; the other two were byte-identical to what he'd sent).
- If a fix diverges from what hymnal.net/Victor's own source literally shows (e.g. an invented disambiguation suffix on a tune code), explain *why* in the message back to him — he may otherwise "correct" it back to the literal value next time he touches that hymn.

## Splitting a combined collection into its own `HymnGroup`

Some collections were historically appended onto the end of a parent group's ID range instead of getting their own section (`SY`/`GY` used to be `S2000+`/`G2001+` before the v5.4 split — see the mapping table). If asked to split one out (e.g. an Indonesian Supplement still living as high-numbered `I` IDs), the app side needs no DAO/UI changes — `HymnGroup` is a clean enum everything else iterates generically — but the checklist is:

1. Add a new `HymnGroup` enum entry (`app/src/main/java/.../HymnGroup.java`) with its own display name and color.
2. Add a placeholder icon at `app/src/main/res/drawable-xhdpi/<lowercase-code>.png` (icon lookup is `getIdentifier(group.name().toLowerCase(), "drawable", ...)` — one file covers every UI surface).
3. In the owning `Provision*.groovy`: change the ID prefix/`hymn.hymnGroup` to the new code, and renumber the counter to start from 1 (not the old high offset).
4. **Critical**: update the script's `removeXxxHymns()` to delete **both** the new ID range **and** the old legacy range, permanently (a one-time migration cleanup that costs nothing to leave in place forever). Forgetting this leaves orphaned rows under the old prefix that never get cleaned up by any future re-run — verify with a targeted count query (`WHERE _id LIKE 'S2%' AND CAST(substr(_id,2) AS INTEGER) >= 2000`, not a naive `LIKE` that also matches legitimate low IDs).
5. Grep **every** resource file (not just the one being split) for cross-references to the old ID range in `Related:` lines, and remap them — a split commonly breaks reciprocal links from a sibling collection (e.g. German Youth hymns referencing old Spanish-Supplement IDs).
6. Document the new group in `docs/database_spec.md`'s hymn group table and this skill's ID-range table.

### Making the group icon (`<code>.png`)

The icons are 364×364 RGBA PNGs: a rounded square with a darker border, a lighter fill and off-white serif letters. The two colors are the group's own two colors from `HymnGroup.java` (the first is the day color, the second the night color): **darker = border, lighter = fill**. Check against an existing icon (e.g. `gk.png`, read with `convert gk.png -format "%[pixel:p{4,182}] %[pixel:p{60,60}]" info:`: border then fill) so the new one matches. Pick a color pair no other group uses, **except for a youth book: it takes exactly the colors of its language's main book** (FR/FRY, S/SY, G/GY, POR/POY; same `HymnGroup` colors, same icon colors, only the letters differ), and the `docs/HYMNAL_SPEC.md` group table must show the same two colors. ImageMagick and the C059 font (a free Century Schoolbook clone, which the other icons' letters look like) are available in WSL:

```bash
convert -size 364x364 xc:none \
  -fill "rgb(0,131,143)"  -draw "roundrectangle 0,0 363,363 64,64" \
  -fill "rgb(77,208,225)" -draw "roundrectangle 12,12 351,351 54,54" \
  -font /usr/share/fonts/opentype/urw-base35/C059-Roman.otf -pointsize 170 \
  -fill "rgb(242,242,242)" -gravity center -annotate -4+22 "SW" -depth 8 \
  app/src/main/res/drawable-xhdpi/sw.png
```

- **Center by measurement, not by `-gravity center` alone.** ImageMagick centers the font's whole line box, which has room below the baseline for letters like g/y, so capital-only text such as "SW" lands too high. Measure the visible letters and shift with the `-annotate +x+y` offset until their bounding box is centered at (182, 182):
  ```python
  from PIL import Image
  im = Image.open('sw.png').convert('RGB'); px = im.load(); w, h = im.size
  pts = [(x, y) for y in range(h) for x in range(w) if min(px[x, y]) > 225]
  xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
  print((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)
  ```
  (`-annotate -4+22` was right for "SW" at size 170; other letters need their own offset. Shrink `-pointsize` for 3-letter codes.)
- `-depth 8` keeps it 8 bits per channel like the other icons (ImageMagick otherwise writes 16-bit).
- Look at the result with the image Read tool next to a neighbour icon before committing. These are stand-ins; a designed icon from `docs/HymnIcons.pptx` can replace the file at any time (same name).

## Renaming an existing `HymnGroup`'s ID prefix (not a split — the group already has its own section)

Different from the split above: here the group already has its own `HymnGroup` enum entry and section, but the *ID prefix itself* needs to change (e.g. `SS` → `SY`, done in v5.4.5 so Spanish Youth's IDs would match German Youth's `GY` pattern, at Victor's suggestion). The hard part isn't the owning script — it's that `Dao.save()`'s reciprocal-linking (see the `Related:` gotcha elsewhere in this doc) will have auto-populated the *old* prefix into the `related` field of hymns in **completely unrelated groups** (English, Be Filled, New Songs, German Youth, etc.) that have no owning `Provision*.groovy` script to rerun. A resource-file-and-rerun approach alone cannot reach those.

1. **Bulk-rename directly in `sqlite/hymns.sql`** (the committed source of truth) with a precise, anchored regex — e.g. `perl -pi -e 's/\bSS([0-9]+)\b/SY$1/g' sqlite/hymns.sql`. Word-boundary-anchor it to `<prefix><digits>` so it can't match inside an unrelated substring. Verify before/after counts (`grep -oE '\bSS[0-9]+\b' | wc -l` should hit 0 after, and the new-prefix count should match the old one exactly). This single pass fixes the group's own `_id`/`parent_hymn` rows *and* every reciprocal `related` reference sitting in other groups' rows, in one shot.
2. Rename the `HymnGroup` enum constant itself (the enum name *is* the ID prefix — `getHymnGroupFromID()` parses it via `valueOf()`, so this is the only Java-side change needed for ID parsing to work).
3. Rename the icon file to match (`getIdentifier(group.name().toLowerCase(), ...)`).
4. In the owning `Provision*.groovy`: update the ID-generation prefix and `hymn.hymnGroup` literal, and add the old prefix to `removeXxxHymns()`'s permanent legacy-cleanup list (same reasoning as the split checklist's item 4).
5. Grep sibling resource files for `Related: <oldprefix><digits>` cross-references and remap them (needed so a *future* rerun of that sibling's script doesn't write the old prefix back).
6. `importSql` the bulk-renamed sql, then rerun the owning script. This is safe to do in this order and doesn't create duplicate reciprocal entries: `Dao.save()`'s reciprocal-add uses a `Set<String>`, so re-adding an ID that's already present (from the bulk rename) is a no-op.
7. Verify with three checks: `PRAGMA integrity_check`, zero rows with the old prefix anywhere in `hymns`/`stanza`, and that a known cross-group reciprocal link (e.g. the English/New Songs parent of a translated hymn) shows the new prefix.
8. **This does not require any user-data migration**, because `HymnsSqliteHelper` has no DB migration logic at all — `versionCode` always increases (it's timestamp-derived), so `onUpgrade()` always fires and unconditionally replaces the entire bundled `hymns.sqlite` with the new one on every app update (`doUpgrade()` is an empty no-op). The one accepted, unavoidable side effect: any user who had favorited/viewed a hymn under the old ID before the update will have a stale ID in their (separately-stored, not-wiped) Favorites/History log — this is the same tradeoff already incurred, apparently without incident, by the original `S2000+`→`SS` split.

## Gotcha: re-provisioning can silently undo fixes that were made directly in `hymns.sql`

Over the years some typo fixes were applied straight to `hymns.sql` (e.g. German fixes in commits `c2e4455d` 2020 and `712a39c6` 2023) and never made it back into the source `.txt` or to the external contributor. When a contributor later sends a "corrected" file, it can be **older than the DB in some places** — re-provisioning from it regresses those hymns with no error. Real case (v5.5 German import): Isaiah's file reintroduced `Lieht`/`Eingel`/`in ihn`/a dropped word, and turned a chorus back into a numbered stanza.

So before running a `Provision*` script on a new contributor file, **snapshot the DB and diff the owning group's stanzas/fields before vs after**:

```bash
cp app/src/main/assets/hymns.sqlite /tmp/.../before.sqlite   # after importSql, before provisioning
# ...provision...
# then compare per hymn: SELECT parent_hymn, group_concat(no||'|'||text,'##') ... GROUP BY parent_hymn on both DBs
```

For each changed hymn, decide which side is right. Fix the source `.txt` for any DB-side fix the file lacks, re-run, and repeat until only the contributor's intended changes remain. Then send the merged file back to the contributor (see the sync section above), or their next revision will drop those fixes again. Expect noise: `related` on English parents gets reordered (it's a `HashSet`), and `tune`/`related` get filled on the children by `Dao.save()`'s parent inheritance.

## Gotcha: each script parses a different, hand-rolled set of field keywords

**Links in the source files** (`Video:` / `Soundcloud:` lines of the Spanish, Spanish Youth, German Youth, Portuguese and Polish files): the
Provision scripts do **not** save them. They write `databaseProvisioner/build/editor-links/<book>.tsv` (`EditorLinks.groovy`),
`tools/youtube-monitor/sync_editor_links.py <book>` merges it into `recordings.tsv` (column `editor file`: his file wins, priority 1; the LSM /
NYCYPCD recordings of these languages are priority 2), and `ImportNycypcdYoutube` writes every link of the database from `recordings.tsv`. The
Gradle tasks of those books are finalized by the sync and the import, so a re-provision never loses a recording; run the books you change in **one**
Gradle call, then `:sqlite:exportSql` and `python3 -I tools/youtube-monitor/build_recordings.py`. See `docs/EDITOR_LINKS.md`.

`createNewHymn()` in each `Provision*.groovy` is a small state machine keyed on literal line prefixes like `Subject:`, `Related:`, `Meter:`, `Verses:`, `Soundcloud:`. **These keyword sets are not shared across scripts** — one script recognizing a field doesn't mean another does.

Confirmed example: `ProvisionSpanish2026.groovy` has a branch for `"hymn code hymnalnet:"` that sets `hymn.tune`. `ProvisionGermanYouth.groovy` has **no such branch**. So a `Hymn code Hymnalnet: <code>` line in a German source file doesn't get parsed as metadata — it falls through to the generic "unrecognized line" `else` branch and gets inserted as if it were the first line of stanza/chorus lyrics. The symptom in the app: a hymn's tune field is empty/wrong, and there may be a bogus extra "chorus" whose text is literally the metadata line.

**Before changing a "wrong metadata value" for a hymn**, check that the owning script actually has a keyword branch to parse that field at all — the fix may be adding a parser branch, not just editing the text file.

## Gotcha: duplicate hymn IDs in source files

`Dao.save()` keys database rows by `hymn.id`. If a source `.txt` file accidentally assigns the same ID to two different hymns (has happened in real correction files — e.g. two unrelated hymns both labeled `HSE-2430s`), provisioning will silently let one overwrite the other with no error. Before provisioning a new/updated file, grep for the hymn-header pattern (e.g. `^HSE-`, `^YPG`, `^S-`) and diff/sort to check for duplicates:

```bash
grep "^HSE-" path/to/file.txt | sort | uniq -d
```

If you find a duplicate introduced by an external contributor's file, flag it to them and wait for their decision rather than guessing a renumbering yourself.

## Gotcha: `Coro`/chorus-detection regex is brittle to punctuation changes

`ProvisionSpanishSupplement.groovy`'s main loop decides a line is a new chorus stanza with `line.matches(".*\\bCoro\\b.*") && !line.matches(".*Coro.*parte.*")` — i.e. "contains the word Coro, but isn't a 'Coro parte N' annotation". This guard is matched against the *exact wording* a contributor happens to use, not a stable marker. Real incident: Victor's file started writing `Coro; parte 1:` (semicolon) inside `End-note:` blocks instead of the previous `Coro parte 1:` (no semicolon) — the regex no longer excluded it, so it was misdetected as a real chorus header, creating an empty stanza that later crashed `wrapup()` (`firstChorus.text.indexOf("<")` returns `-1` on empty text → `substring(0,-1)` throws `StringIndexOutOfBoundsException`).

**When a `Provision*.groovy` run throws deep inside `wrapup()` or crashes on `.substring`/`.split` of a line that looks like ordinary lyric text**, suspect a punctuation drift against one of these hand-written regexes before assuming the data itself is broken — grep the new source file for near-miss variants (`grep -n "Coro.*parte"` etc.) and widen the exclusion pattern rather than asking the contributor to change their formatting back.

## Gotcha: a standalone `...` (repeat-notation) line can crash stanza-number detection

Also in `ProvisionSpanishSupplement.groovy`: `line.split("\\.")[0].isNumber()` is used to detect numbered stanza lines. Groovy/Java's `String.split()` **drops trailing empty strings**, so a line that is *only* `"..."` splits to an **empty array**, and `[0]` throws `ArrayIndexOutOfBoundsException`. Fix applied: guard with `line.split("\\.").length>0 && ...` before indexing. Any hand-rolled parser branch that indexes into a `.split(...)` result without checking length is at risk of the same crash on delimiter-only lines.

## Gotcha: an `End-note:` can appear *before* a hymn's first stanza, not just after

`createNewHymn()`'s inner metadata-parsing loop (reads `Subject:`/`Related:`/etc. until it hits the first stanza/chorus line, then breaks) did not originally have a branch for `End-note:` — only the **outer** `provision()` loop did, for notes that appear *after* stanza content. When a hymn's `End-note:` appears immediately after `Related:`/`Hymn code Hymnalnet:` (before any numbered stanza), the inner loop's generic "unrecognized line" fallback called `createNewStanza()` on it instead of `createNewNote()`, throwing "Cant make out line" (since `End-note:` isn't a number and doesn't contain `"Coro"`). Fixed by adding an explicit `End-note:` branch to the inner loop too, mirroring the outer one. If a script only handles a keyword in one of its two parsing loops (inner metadata loop vs. outer main loop), a contributor putting that content in the position the script doesn't check will break.

## Gotcha: `Extract*.groovy`/`Update*.groovy` scripts are NOT idempotent like `Provision*.groovy` scripts

`Provision*.groovy` scripts are safe to re-run because they call a `removeXxxHymns()`/delete step for their whole ID range *before* re-parsing (see the pipeline section above). One-off `Extract*.groovy` scripts (used to fetch new hymns from hymnal.net's pages — see the download section below) have **no such delete step**: they call `dao.save(hymn)` → `Dao.save()` → `em.persist(hymn)`, which **throws `SQLITE_CONSTRAINT_PRIMARYKEY`** if that hymn ID already exists (e.g. from a previous run of the same script, or because you need to re-run it after fixing a bug in `HymnalNetExtractor.java`).

If you need to re-run an `Extract*` script over IDs it already inserted (e.g. to pick up a downloader fix), delete those rows first:

```bash
for x in $(seq <start> <end>); do
  sqlite3 app/src/main/assets/hymns.sqlite "DELETE FROM stanza WHERE parent_hymn='NS$x'; DELETE FROM hymns WHERE _id='NS$x';"
done
```

Also: `Extract*`/one-off Gradle tasks should **not** `dependsOn ":sqlite:importSql"` the way `Provision*` tasks do — that would wipe the whole DB back to the last committed `hymns.sql`, discarding any other in-progress work in the same session. Run them standalone, or with `--exclude-task :sqlite:importSql` if the task object still declares that dependency.

## One-off fixes to a single hymn (no owning script/resource file)

Sometimes a fix is a one- or two-field correction to a single hymn that isn't covered by any `Provision*.groovy`/`.txt` pair — e.g. a hymn in the `NS` group (see table above), or any group where re-running the real provisioning script would be overkill for a single-value fix.

**Don't write a one-off `Update*.groovy` script for this**, even though older scripts like `UpdateV33.groovy`/`UpdateV34.groovy` set that precedent. A committed Groovy script for a single-hymn fix is dead weight: it doesn't get re-run automatically (unlike a real `Provision*` script wired into a Gradle task), so it just sits in the repo unless someone remembers to run it, and if a fix needs to survive future `importSql`/`exportSql` cycles, it needs to land in `hymns.sql` anyway.

Instead:
1. Query the current value(s) to confirm what needs to change (`sqlite3 app/src/main/assets/hymns.sqlite "SELECT ..."`).
2. Edit `sqlite/hymns.sql` directly — find the `INSERT INTO hymns VALUES(...)` line for that hymn ID and change the relevant field(s) in place (or the `INSERT INTO stanza`/`link` line, if that's what needs fixing).
3. Run `./gradlew :sqlite:importSql` to rebuild `hymns.sqlite` from the edited `hymns.sql` and confirm the fix with a `sqlite3` query.
4. Commit `sqlite/hymns.sql` as-is — no script needed. Because no `Provision*` script touches that hymn's ID range, the hand-edited row survives every future re-provisioning run untouched.

This is exactly the "Manual Developer Workflow" already documented in `docs/database_spec.md` — it's the right tool for a single-hymn fix, not a new provisioning script.

## Gotcha: rows added by hand need the `SEQUENCE` counters moved too (stanza and link ids)

The provisioner (EclipseLink) gives every new `stanza` and `link` row its id from the table `SEQUENCE`
(`SEQ_NAME` `stanza` or `link`, `SEQ_COUNT` = the id used last). A row you insert yourself (`sqlite3`, Python, an
`INSERT` in `hymns.sql`) with an id the counter has not handed out makes the next provisioning run fail with
`UNIQUE constraint failed: link.id` (or `stanza.id`), and the run can leave the database half-written. It happened on
2026-11-14: a SoundCloud link was inserted with id 62172 while the `link` counter still said 62171, and the next
`runImportNycypcdYoutube` stopped at its first row.

Rules for any hand-made row in `link` or `stanza`:
1. Prefer the provisioner's own path (`dao.saveLink`, `runImportNycypcdYoutube`, a `Provision*` script): it moves the counter.
2. By hand, take the id from the counter, not from a guess: `sqlite3 app/src/main/assets/hymns.sqlite "select * from SEQUENCE"`;
   the new id is `SEQ_COUNT + 1` (and one more for each further row).
3. **Then move the counter to the last id you used**, in the same step:
   `sqlite3 app/src/main/assets/hymns.sqlite "update SEQUENCE set SEQ_COUNT=(select max(id) from link) where SEQ_NAME='link'"`
   (same for `stanza`), then `./gradlew :sqlite:exportSql` so `hymns.sql` carries both the row and the counter.
4. Check before committing: `select max(id) from link`, `select max(id) from stanza` must not be larger than the matching
   `SEQ_COUNT` (`select * from SEQUENCE`). If the counter is behind (a row was added without it), set it to `max(id)` as in
   step 3 *in `sqlite/hymns.sql`* (`INSERT INTO SEQUENCE VALUES('link',...)`) when the import tasks are about to run:
   they begin by rebuilding the database from `hymns.sql`, so a change made only in the app's `hymns.sqlite` is lost.
5. Hand-edited stanza rows did not move the `stanza` counter for months (it was 420449 with stanzas up to 420547);
   fixed 2026-11-14. Do not trust the counter without step 4.

**Writing the lyrics of a new song** (typed from a recording, a review page or a site such as songbase.life), as Lemuel set the
rules on 2026-11-13/14: (1) the words follow the recording, not the Recovery Version or the ministry wording; (2) **the first
letter of every line is a capital**, also when the line continues the sentence of the line before ("once and for all, for every
man." becomes "Once and for all, ..." only if it starts a line); (3) we add the commas and periods at the line ends; (4) curly
apostrophes (’) as in the other hymns, also in "Whate’er" and "Jesus’"; (5) "He/Him/His/Thy/Thee/Thou" for the Lord, as the hymnal
does; (6) a stanza is `1`, `2` ..., a chorus is `chorus`, a source note is an `end-note`, a second-voice cue a `beginning-note`.
A song that is a scripture passage gets its references in the `verse` field (next section).

## Every new song: fill in all the information we can (Lemuel, 2026-11-17)

When a song is added to the database (a recording, a review page, a hymnal.net or songbase.life sync, a contributor's file),
do not leave the metadata empty to fill in "later": on 2026-11-17 it took a whole session to give 115 Be Filled songs without
a parent their `main_category`. Fill in, in the same change as the song, whatever can be known:

- **`title`**, only when the song's title is not its first line (hymnal.net's English hymns use the first line as the title, leave NULL then; NS and many songs have a real one). Take it from the sheet's `<title type="main">` in `sheetMei/<id>.mei` without any "(New Tune)"; a child hymn without one takes its parent's title at run time, so a translation or New Tune needs one only if it differs.
- **`main_category` (and `sub_category` when it is clear)**, only for a song **without a parent** (a song with a parent
  inherits it, leave it empty). Use the English hymnal's main categories (`select distinct main_category from hymns where
  hymn_group in ('E','NS')`: Praise of the Lord, Experience of Christ, Gospel, The Church, Longings, Consecration, Comfort in
  Trials, Encouragement, Scriptures for Singing, ...) with their exact spelling, and look at how E/NS file similar songs
  (`select main_category, sub_category from hymns where first_stanza_line like '...'`). Special cases: words taken from an
  outline or an excerpt of the ministry books = **Ministry Outlines and Excerpts**; a song whose words are at least roughly
  70% a Bible passage (loose is fine) = **Scriptures for Singing**; a banner-style song = **Banner Song**; songs about loving
  the Lord = **Experience of Christ** with the sub-category **Loving Him** (there is no "Loving the Lord" category); songs for
  new believers or people who have not decided = **Gospel**. When unsure between two, show Lemuel the lyrics and the
  options (a markdown file in `temp/`, a checkbox list per song) and apply his picks.
- **`verse`**: every scripture song, see the next section.
- **`key`, `time`, `tune`** (the melody code): from the sheet or the page data (`leadsheet-data`), or from the recording
  (the lead sheet pipeline). Key as the other rows write it (`Eb Major`, `B Major`), time as `4/4`.
- **`author`, `composer`, `meter`** when the source gives them.
- **`first_stanza_line`, `first_chorus_line`**, the stanzas in order, and `related` / `parent_hymn` (a translation, or the
  hymn a New Tune belongs to), `new_tune` for a New Tune.

Check before the commit: `select _id, first_stanza_line from hymns where hymn_group='<group>' and (parent_hymn is null or
parent_hymn='') and (main_category is null or main_category='')` must list none of the new songs. Rows are changed in
`sqlite/hymns.sql` as in the one-off fixes section (the `main_category` is the 8th value of the `INSERT INTO hymns` row,
`sub_category` the 11th), then `:sqlite:importSql` to rebuild and check.

## A new song that is a scripture verse

When a new song's words look like a Bible passage (e.g. NS "As for me, I will call upon God" = Psalm 55:16-18), look the
passage up in the Recovery Version and fill the hymn's `verse` column with the reference (full book name, as in `2 Timothy 3:16,`: here `Psalms 55:16-18,`; check a few NS rows for the exact form). Read the
chapter at `https://text.recoveryversion.bible/<nn>_<Book>_<chapter>.htm` (nn = book number 01-66 from
`https://text.recoveryversion.bible/RcV.htm`, e.g. `19_Psalms_55.htm`; WebFetch works, the home page has no chapter links).
Songs often follow the KJV/ASV wording, not the Recovery Version ("I will call upon God, and the Lord shall save me" vs
"I call out to God, And Jehovah will save me"), and may reorder or skip verses: match by meaning and give the whole range.
Keep the title as the song's first words, do not replace the words with the Recovery Version text. (Lemuel, 2026-11-11)

## Tunes and their MIDI file equivalent

> **New hymn without a MIDI?** hymnal.net serves no MIDI any more, and we **do not make one** (2026-11-21): the app plays the hymn's sheet itself when there is no MIDI file. Make the sheet (see `svg-to-lilypond` / `audio-transcription`), not a MIDI.

A hymn's `tune` field (parsed from a `Hymn code Hymnalnet:`/`Hymn code:` line — see the keyword gotcha above) is a numeric melody-shape code, e.g. `1233112353234321`. It is **shared across every hymn that uses that melody, in every language** — that's the entire point of the field: it's how the app finds "hymns with a similar tune" (`HymnsDao.getHymnsWithSimilarTune()` in the app) and how it plays the in-app MIDI preview.

- **MIDI playback (removed 2026-11-26: there are no MIDI files in the app; every hymn plays its sheet; the text below is the old design)**: `Hymn.playHymn()` (`app/src/main/java/.../entities/Hymn.java`) does a **reflection lookup** on `R.raw` for a field named `"m" + tune`, i.e. it plays whatever raw resource is named `app/src/main/res/raw/m<tunecode>.mid`. There is exactly **one MIDI file per tune code**, not per hymn — dozens of hymns across `E`, `C`, `S`, `NS`, etc. can and do point at the same `.mid` file.
- **Sheet music (SVG)** is the opposite: keyed by **hymn ID**, one file per hymn, in `tools/svg-to-lilypond/svg/pianoSvg/<hymnId>.svg` and `guitarSvg/<hymnId>.svg`. A hymn with no tune/no English parent has no sheet music of its own and shows nothing (see `LegacySheetMusic.java` / `HymnsDao.get()`'s parent-inheritance fallback).
- **Because MIDI files are keyed by tune code, not hymn ID, never blanket-overwrite `app/src/main/res/raw/*.mid` from a fresh download batch.** If a newly-extracted hymn happens to share a tune code with hymns already in the app (very common — verify with `sqlite3 ... "SELECT _id FROM hymns WHERE tune='<code>'"` before copying), a fresh re-download for that code is not guaranteed byte-identical to what's already there (real incident: 9 of 70 new downloads differed in size, one by 6x) and can silently change audio for unrelated existing hymns in every language. **Diff staged/incoming `.mid` files against `git show HEAD:<path>` first; only copy files that are genuinely new (no existing hymn currently uses that tune code) or that you've confirmed are equivalent.**
- Full download pipeline for one hymn: `HymnalNetExtractor.convertWebPageToHymn()` reads the hymn page, sets `sheetMusicLink` (in memory only: the `sheet_music_link` column was dropped in v5.6) from the page's `.leadsheet span.svg` element (see selector note below), then calls `downloadSheetMusicAndMidi()`, which appends `hymnId<TAB>link` to `databaseProvisioner/data/hymnalnet_links.tsv` and saves piano/guitar SVGs to `Constants.SHEET_PIANO_DIR`/`SHEET_GUITAR_DIR` (`databaseProvisioner/data/pianoSvg`/`guitarSvg` — a **local staging directory**, not the app) and the MIDI to `Constants.MIDI_PIANO_DIR` (`databaseProvisioner/data/midi`, also staging). **None of this lands in the app automatically** — after extraction, manually `cp` the new SVGs from `databaseProvisioner/data/{pianoSvg,guitarSvg}/` into `tools/svg-to-lilypond/svg/{pianoSvg,guitarSvg}/` (then the `svg-to-lilypond` skill makes the app's `.mei`), merge the rows of `data/hymnalnet_links.tsv` into `tools/svg-to-lilypond/svg/hymnalnet_links.tsv`, and copy the MIDI into `app/src/main/res/raw/` (after the MIDI dedup check above). `Constants.MIDI_DIR` (from the `midi.dir` property) is a *different*, unused-by-download constant that happens to point at `app/src/main/res/raw` — don't confuse it with `MIDI_PIANO_DIR`.
- **hymnal.net format notes (handled in the downloader):** Metadata details use `<dl class="hn-dl">` of `<dt>`/`<dd>`
  (`HymnalNetExtractor.readDetails`); **no MIDI is served any more** (pages now use MP3 audio instead of `.mid`), so a
  new tune gets no MIDI from hymnal.net. **Make it ourselves with the `generate-midi` skill** (a two-hand piano MIDI from our own sheet; run it after every sync, it lists the hymns that still have a tune but no MIDI). The related-songs block is not re-read yet: check `related` of a downloaded hymn.
- **Gotcha — hymnal.net "fake" (decoy) pages:** When a hymn number does not exist or when pages are fetched too fast,
  `hymnal.net` returns **HTTP 200 with a fake page** (the scrambled words, sheet music link, tune code, and MIDI of
  another hymn) instead of an HTTP error. Always verify that `hymn.sheetMusicLink` contains the requested hymn's own
  zero-padded number (e.g. `ns0881_p.svg` on `ns/881`, `child0082_p.svg` on `c/82`), and never save a page that doesn't
  match. To replace a single `NS` hymn that was saved from a fake page: delete its rows in `stanza` and `hymns`, then run
  `./gradlew :databaseProvisioner:runExtractNSFakePageReplacements --exclude-task :sqlite:importSql -Phymns=752` (checks the sheet number and retries).
- **Known site-markup bug (fixed 2026-09-05):** hymnal.net changed its HTML at some point — the old selector `.leadsheet.piano span` no longer matches anything (should be `.leadsheet span.svg`). If a sync run logs `"warning no sheet Music link"` for hymns that visibly have sheet music on the live site, check `HymnalNetExtractor.java`'s two `.select(...)` calls for this selector before assuming the hymn genuinely lacks sheet music — the site can change markup again in the future.

## Sheet music from hymnal.net since 2026-11: page data, not SVG files

The site's sheet SVG addresses are gone; the hymn page holds the sheet as JSON and draws it in the browser.
`HymnalNetExtractor.convertWebPageToHymn()` now also saves that JSON as `databaseProvisioner/data/leadsheetData/<id>.json`
(with the page's title), and `ExtractLeadsheetData.groovy` fetches it for hymns we already have, reading the database only:
`./gradlew :databaseProvisioner:runExtractLeadsheetData -Phymns=NS226,NS1166,BF69:h/8773` (an id, plus `:<page>` when
the page is not the book's plain one; a page is saved only when its address and hymn code are the hymn's; 15 s between
pages). Turning the JSON into our sheet is in the `svg-to-lilypond` skill (section 9b), the MIDI in `generate-midi`.

## Syncing the New Tunes (`BF436` and up) from hymnal.net (reusable)

A New Tune is another tune for an English hymn (hymnal.net `en/hymn/nt/<key>`; key = the English number, plus `b` for a
second tune, e.g. `284b`). In our DB it is a BF row whose `parent_hymn` is that English hymn; BF numbers do not follow
hymnal.net's keys, so a tune is recognised by its sheet link in `hymnalnet_links.tsv` (`BF440 .../NewTunes/svg/e0251_new_p.svg`
is key 251). `SyncNewTunes.groovy` reads the site's index (`/en/song-index/nt/<letter>`, saved in `data/nt_keys.txt`), then for each key
replaces the tune we have (its YouTube/SoundCloud links are kept) or adds a new one as the next BF number. A key whose tune BF1-435 already has (its row in `hymnalnet_links.tsv` is a `_new_g.svg` link) is skipped, so it is never added twice (61 such duplicates, e.g. BF455 = BF171, were removed 2026-11-09, and 9 more with identical sheets on 2026-11-10: BF473, BF476, BF458, BF493, BF494, BF519, BF541, BF547, BF555; the old number stays). BF439 is a
regular-hymn alternate (`e0300b`), not a New Tune: it is not touched. Category and subcategory are the parent's; `new_tune` is 1 (that column, not the BF group or a tune, decides the label; the apps add " (New Tune)" to the first lines, the stored lines have no such text). `Dao.save` also sets `new_tune` on a hymn whose parent is a New Tune (its translations). A key whose English hymn we do not have (`8409`) is skipped.

```shell
JAVA_HOME=/home/lemue/.jdk ./gradlew :databaseProvisioner:runSyncNewTunes --exclude-task :sqlite:importSql \
  -Pnew=true -Plimit=6             # only tunes we do not have, in small batches
# other options: -Pkeys=251,284b (only these)   -Prefresh=true (read the index again)
```

The tool pauses 30 s (`PAUSE_MS`) between pages to avoid overloading the server; use `-Plimit=6` (or `-Pkeys=...`) to sync in small, polite batches spaced out over time rather than all at once. After a sync: copy the new SVGs from `databaseProvisioner/data/{pianoSvg,guitarSvg}`
into `tools/svg-to-lilypond/svg/`, merge the rows of `data/hymnalnet_links.tsv` into the tracked `hymnalnet_links.tsv`
(drop duplicate rows), `exportSql`, then the `svg-to-lilypond` skill for `.ly`/`.mei`. hymnal.net serves no MIDI for New Tunes.

## Syncing the Children (`CH`) collection from hymnal.net (reusable)

`SyncChildrenFromHymnalNet.groovy`, run from WSL: `JAVA_HOME=/home/lemue/.jdk ./gradlew :databaseProvisioner:runSyncChildren -Pfrom=1 -Pto=243`.
Replaces or adds each `CH<n>` with hymnal.net's `c/<n>` on the current DB (no importSql), verifies every page's sheet number
(`child0082_p.svg` on `c/82`), keeps links other hymns made to it, and fetches the
MIDI itself (children MIDIs are `c0082.mid`, not `child0082.mid`). Find the current size from the index
(`/en/song-index/c/<letter>`; `c/57` is real but not indexed). Afterwards, as for NS: copy staged SVGs, copy only MIDI
files for tune codes the app doesn't have yet, `exportSql`, then the `svg-to-lilypond` skill for `.ly`/`.mei`.
First full run: 2026-10-10, 74 → 243 songs (see the v5.5 report).

## Downloading new hymnal.net songs (syncing the `NS`/"New Songs" collection)

`NS` (English New Songs) isn't sourced from a resource `.txt` (see the ID-range table above) — it was built up over time by one-off `Extract*.groovy` scripts (`ExtractNS523To543.groovy`, `ExtractNS1001To1091.groovy`, etc.), each just a `for` loop over a numeric range calling `HymnalNetExtractor.convertWebPageToHymn(Constants.HYMNAL_NET_NEWSONGS, "<n>", 'NS', "<n>")` then `dao.save(hymn)`. New hymns get added to hymnal.net's New Songs collection over time, so our copy drifts out of sync — a missing hymn (like NS1128) is often a symptom of a whole unsynced range, not an isolated gap.

Note that requesting `hymnal.net/en/hymn/ns/<n>` for an out-of-range number `n` still returns HTTP 200 with a fallback hymn rather than a 404, so always determine valid IDs from the site's published sitemap or song index rather than guessing numbers.

**Finding missing IDs via the sitemap (one request) or first-line index:**
- **Sitemap (`https://www.hymnal.net/sitemaps/hymns-ns.xml`):** Lists every New Songs page in all languages, with a `<lastmod>` date. Extract the `/en/hymn/ns/<n>` entries and diff against the DB below to find new songs or gaps (e.g. on 2026-11-05, NS1162–1166 and NS1171 were new, and NS598 was an old gap). Note that `lastmod` indicates when a page changed on the site, not what changed.
- **First-line index (`/en/song-index/ns/<letter>`):** Alternatively, the alphabetical index pages (`(`, `1`, `2`, `A`–`Z`) list the collection by first line:

```bash
# Diff a list of hymnal.net NS IDs (/tmp/ns_all_ids.txt) against what is in the DB:
sqlite3 app/src/main/assets/hymns.sqlite \
  "SELECT CAST(substr(_id,3) as int) FROM hymns WHERE hymn_group='NS' AND CAST(substr(_id,3) as int) < 10000 ORDER BY 1" \
  > /tmp/our_ns_ids.txt
python3 -c "
hymnalnet = set(int(l) for l in open('/tmp/ns_all_ids.txt') if l.strip())
ours = set(int(l) for l in open('/tmp/our_ns_ids.txt') if l.strip())
print('missing from ours:', sorted(hymnalnet - ours))
print('in ours but not in hymnalnet list:', sorted(ours - hymnalnet))
"
```

Cross-check any "in ours but not in hymnalnet list" IDs before assuming they're invalid — the first-line index can omit an entry that lacks a first-line index entry, so don't treat that list as hymns to delete.

**Fetching the missing ones: `ExtractNSMissing.groovy` (Gradle `runExtractNSMissing`).** It is the same loop as the range scripts, over an explicit list of numbers, with a 30 s pause after each song. Edit the list for the next sync (or copy the file). It runs on the current DB and does **not** reset it, but check that the Gradle task chain does not pull in `:sqlite:importSql` (add `--exclude-task :sqlite:importSql` if it does): an `importSql` would throw away anything not yet exported to `hymns.sql`, e.g. a sync of other hymns still in progress.
```shell
JAVA_HOME=<jdk17> ./gradlew :databaseProvisioner:runExtractNSMissing --exclude-task :sqlite:importSql
```
Keep each run to a small batch (around 7 songs / ~20 requests per run) so request volume stays low.

**After the fetch (all of it, like the New Tunes):**
1. Check the rows on a copy of the DB: category, stanzas, no empty text. (An NS hymn has no parent, so no `related`.) The staged sheets are in `databaseProvisioner/data/{pianoSvg,guitarSvg}/NS<n>.svg`: a real sheet, not an HTML page, not the same size as another.
2. Copy the SVGs into `tools/svg-to-lilypond/svg/{pianoSvg,guitarSvg}/` and append the `NS<n>` rows of `databaseProvisioner/data/hymnalnet_links.tsv` to `tools/svg-to-lilypond/svg/hymnalnet_links.tsv` (one row per id, the last wins).
3. `./gradlew :sqlite:exportSql`; `git diff --stat sqlite/hymns.sql` should show the new `NS` rows and their stanzas, and the SEQUENCE line.
4. Convert with the `svg-to-lilypond` skill: `python3 tools/convert.py <the piano and guitar SVGs> -j 8` from `tools/svg-to-lilypond`; copy the accepted `build/ly/piano/<id>.ly` into `ly/piano/`; `ly_to_mei.py --all --out app/src/main/assets/sheetMei`; commit. A sheet with `unknown glyph ids` (2026-11-05: NS1166, a long sheet with a boxed "Chorus" and triplets) stays without `.ly`/`.mei`: the app shows its SVG; extending the glyph catalog is a separate job.

After extraction: `Dao.save()` auto-maintains **reciprocal `Related` links** — if the newly-fetched (or re-provisioned) hymn has `parentHymn` set, saving it also adds its own ID into the parent's `related` set automatically (see `Dao.java`'s `save(HymnsEntity)`). So wiring a translation to its newly-added English parent is usually just: add `Related: NS<n>` to the translation's source line and re-run its owning `Provision*` script — no separate manual DB edit needed for the reciprocal side.

## Verifying a fix without building the app

```bash
sqlite3 app/src/main/assets/hymns.sqlite "SELECT _id, tune, related FROM hymns WHERE _id='G2163'"
sqlite3 app/src/main/assets/hymns.sqlite "SELECT no, text FROM stanza WHERE parent_hymn='G2163' ORDER BY n_order"
```

## Git hygiene for this workflow

- Never `git add .` / `git add -A` — this repo commonly has untracked build/IDE artifacts (and has had a stray `.pem` certificate) sitting in the working tree. Stage the specific files you changed (e.g. `sqlite/hymns.sql`, the `.txt` resource, the `.groovy` script).
- Commit only `sqlite/hymns.sql`, never `sqlite/hymns.sqlite` or `app/src/main/assets/hymns.sqlite` (already gitignored, but double-check `git status` before committing if something looks off).
- Only commit/push when the user asks in that turn — a prior approval doesn't carry forward.
