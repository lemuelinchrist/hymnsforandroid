# Recording links written by a book's editor

Some books are maintained by an outside editor in a plain text file (`Spanish2026.txt`, `HImnosCanticosEspirituales.txt`,
`german/GermanYPsongs_v2.txt`, `Portuguese.txt`, `PortugueseYouth.txt`, `Polish.txt`). Under a hymn the editor may write a
`Video: <YouTube url>` or `Soundcloud: <SoundCloud url>` line. This note is how those lines reach the database and
`tools/youtube-monitor/recordings.tsv` (the one file of every recording link) without anything being lost or duplicated.

## Why

Provisioning a book deletes its hymns, and with them every link on them. Links written by the editor used to be saved straight
into the `link` table by the Provision script, so `recordings.tsv` never knew them, and the links that came from `recordings.tsv`
(NYCYPCD and the other channels) on the same hymns were lost whenever the book was provisioned again.

## Design

1. **One writer.** The Provision script no longer saves the editor's links. It writes them to
   `databaseProvisioner/build/editor-links/<book>.tsv` (hymn id, kind, url) through `EditorLinks.groovy`.
2. **`sync_editor_links.py <book>`** merges that file into `recordings.tsv` (new column `editor file`: the hymns for which the
   editor's file lists the recording). The editor's file decides, for the recordings it lists:
   - a link that is not in `recordings.tsv` becomes a new row (status `linked`, channel `Editor file (<book>)`, priority 1);
   - a link that is already there (same YouTube video id, same SoundCloud path, or the SoundCloud twin of a YouTube row) keeps its row.
     The row's hymns **of that book** become the hymns the file lists: a recording the editor puts under another hymn moves there.
     Hymns of other books on the row stay. The row becomes `linked`, priority 1, and the hymns are written in `editor file`;
   - a hymn that was listed and is not any more loses the tag. A row the editor made (no publisher, no album) is deleted when no hymn
     is left; a row from a channel stays and only loses the tag (its priority goes back to the default).
   - A row without the tag is never touched by the sync.
3. **`ImportNycypcdYoutube` writes every link of the database from `recordings.tsv`.** Rows with an `editor file` value are imported
   on either platform, with or without publisher and album. It first deletes the imported rows and, for the books that have a sync
   (S, SY, GY, POR, POY, POL), the links with neither publisher nor album. Links added by hand on other books stay.
4. **Priority.** Priority 1 is the editor's: everything listed in his file. For Spanish, German, Portuguese and Polish recordings the
   LSM, NYCYPCD and other priority-1 recordings become priority 2 (`apply_editor_priority` in `build_recordings.py`, applied on
   every run, keyed by the `language` column). For other languages nothing changes.

## Running it

The Gradle tasks do it: `runSpanish2026`, `runSpanishSupplement`, `runGermanYouth`, `runPortuguese`, `runPortugueseYouth` and
`runPolish` are finalized by their book's `syncEditorLinks<Book>` task and by `runImportNycypcdYoutube`. Run the books you
change in **one** Gradle call (each task starts with `:sqlite:importSql`), then `:sqlite:exportSql`, then
`python3 -I tools/youtube-monitor/build_recordings.py` (it mirrors the database's SoundCloud links that have no YouTube twin, and keeps the tags). The sync
prints what it changed (new rows, moved recordings, removed rows); `--dry-run` only prints it.

## Edge cases

- The same recording in two forms of a URL (`youtu.be`, `watch?v=`, extra parameters) is one key.
- A link that cannot be read (no video id or path) is reported and skipped.
- A file that is an older copy only removes the editor's own rows, never a channel's.
- A hymn the editor lists a recording for, while the row had another hymn of his book: the file wins (the old hymn loses it).
