# Database Specification

This document specifies the schema of the `hymns.sqlite` database and provides guidance on how it's used within the application.

## Application-Level Concepts

- **Hymn ID**: A string that uniquely identifies a hymn, composed of a `HymnGroup` prefix and a number (e.g., "E1", "C215"). This ID is the primary key in the `hymns` table.
- **HymnGroup**: A high-level categorization of hymns, typically by language or collection. The `HymnsActivity` uses this to manage which hymn book is currently active. The available hymn groups are defined in the `HymnGroup.java` enum.
- **Parent Hymn**: A data inheritance mechanism that allows a "child" hymn to inherit data from a "parent" hymn. This is implemented in the `HymnsDao.java` file and is used to avoid data duplication. When a hymn is loaded, the DAO checks for a `parent_hymn` and merges the data, with the child's data taking precedence. For example, if a Tagalog hymn has an English parent, it can inherit the composer, meter, and tune, while still providing its own Tagalog stanzas.
- **Related Hymn**: A system for linking different versions of the same hymn across various hymn groups (usually languages). The `related` column in the `hymns` table stores a comma-separated list of other hymn IDs. This allows the app to find and display hymns with the same tune in different languages, creating a web of connections between hymn translations.

### Choosing Between Parent and Related

When connecting hymns across languages, use this rule of thumb:
- **Parent**: Use when the child hymn is a direct translation or adaptation that should **inherit** metadata (key, time, meter, tune, author, composer, category, and sheet music) from another hymn to avoid duplication. Pick the parent in this priority order (`ProvisionLanguageFile.parentOf()`):
  1. **English (`E`) or New Songs (`NS`)**: the default whenever the hymn has one.
  2. Otherwise **Be Filled (`BF`)**.
  3. Otherwise **traditional Chinese (`C`, or `CS` for the supplement)**. Never simplified Chinese (`Z`, `ZS`), which are children of `C`/`CS` themselves (`Z1` → `C1`).
- **Related**: Use for all other cross-language links, or when hymns merely share a tune or are loosely connected. This creates a link in the UI but does **not** trigger data inheritance.

### The Rule of Reciprocity
Unlike the `parent_hymn` (which is a one-way pointer), the `related` column should ideally be **reciprocal**. If `Hymn A` lists `Hymn B` as related, `Hymn B` should also list `Hymn A` in its `related` column to ensure the connection works regardless of which hymn the user starts from (`Dao.save()` automatically adds a child's ID to its parent's `related` set when saving).

### Available Hymn Groups

| Code | Simple Name | Description                       |
| ---- | ----------- | --------------------------------- |
| E    | English     | English hymns.                    |
| C    | Chinese (Traditional) | Traditional Chinese hymns.        |
| CS   | Chinese Supplement (Traditional) | Traditional Chinese supplement.   |
| Z    | Chinese (Simplified) | Simplified Chinese hymns.         |
| ZS   | Chinese Supplement (Simplified) | Simplified Chinese supplement.    |
| CB   | Cebuano     | Cebuano hymns.                    |
| T    | Tagalog     | Tagalog hymns.                    |
| FR   | French      | French hymns.                     |
| S    | Spanish     | Spanish hymns.                    |
| SY   | Spanish Youth | Spanish supplement.              |
| K    | Korean      | Korean hymns.                     |
| G    | German      | German hymns.                     |
| GY   | German Youth | German youth hymns.              |
| J    | Japanese    | Japanese hymns.                   |
| I    | Indonesian  | Indonesian hymns.                 |
| BF   | Be Filled   | "Be Filled" collection. BF436 and up are hymnal.net's New Tunes: another tune for an English hymn, whose `parent_hymn` is that hymn (see [`LANGUAGE_PROVISIONING_GUIDE.md`](./LANGUAGE_PROVISIONING_GUIDE.md)). |
| NS   | New Songs   | "New Songs" collection.           |
| CH   | Children    | Children's hymns.                 |
| F    | Farsi       | Farsi hymns.                      |
| SK   | Slovak      | Slovak hymns.                     |
| GK   | Greek       | Greek hymns.                      |
| SW   | Kiswahili   | Kiswahili hymns; numbers are the printed page numbers, so they have gaps (SW102 and SW103 continue after the last page number). |
| RUS  | Russian     | Russian hymnal; its own numbering (the code was `R` until 2026-11). |
| BUR  | Burmese     | Burmese (Myanmar) hymnal; its own numbering, extra songs from BUR1001 (the code was `MY` until 2026-11). |
| TA   | Tamil       | Tamil hymns; numbered like the English hymnal (TA1 = E1), with gaps; TA1501 and up are additional songs. |
| UR   | Urdu        | Urdu hymns from hymnal.net; numbered like the English hymnal (UR1 = E1), with gaps; UR8273 and similar follow hymnal.net's English translations of Chinese hymns (8000 + the Chinese number) and have the Chinese hymn as parent. The Urdu New Songs are UR10000 + the NS number (UR10292 = NS292) and the Urdu Long Beach hymns UR20000 + the LB number (UR20082 = LB82 = NS10082), with the New Songs hymn as parent; hymnal.net lists them at `/hymn/ns/<n>ur` and `/hymn/lb/<n>ur`, not in its Urdu hymnal. Right to left. |
| KI   | Kikuyu      | Kikuyu hymns; numbered in source-file order (KI1–KI96, as the original pages have no hymn numbers). Holy names are capitalized where they refer to God: Jesu, Ngai, Baba, Mwathani and the like always; Roho, Muoyo and the possessives (Waku, Wake, Yaku, Riaku, ...) only where they mean God ("roho-ini witu" stays lowercase; "Muti wa Muoyo", the Tree of Life, is capitalized). Parents come from the page's English hymn number, or from the matching Kiswahili hymn. |
| POR  | Portuguese  | Portuguese hymns; numbered like the English hymnal (POR1 = E1, POR1–POR1360), with the English hymn as parent. The first book with a three-letter code. |
| POY  | Portuguese Youth | Portuguese young people's songs (POY1–POY140); parent is the New Songs hymn where the file names one (76 do), with Spanish Youth hymns in `related`. |
| POL  | Polish      | Polish hymns (POL1–POL424); parent is the English hymn (hymnal.net's E8xxx translations of Chinese hymns are linked to the Chinese hymn: E8255 = C255), LB12 = NS10012. |
| FRY  | French Youth | French young people's songbook; numbered in book order (the book has no song numbers; the code was `FY` until 2026-11). Most have an English parent for the sheet music. |

## Database Lifecycle & Source of Truth

Understanding the flow of data is crucial for maintaining the hymnal. The database is not edited directly; instead, it follows a multi-stage generation process.

### 1. The Real Source of Truth: Text Files
The definitive content of the hymns (lyrics, metadata) lives in raw text files within the `databaseProvisioner/src/main/resources/` directory (e.g., `Spanish2026.txt`). Any permanent changes to hymn content **must** be made in these files.

### 2. Provisioning (Groovy Scripts)
When the text files are updated, specialized Groovy scripts in `databaseProvisioner/src/main/groovy/` (like `ProvisionSpanish2026.groovy`) are executed. These scripts:
1.  Read the raw text files.
2.  Parse the stanzas and metadata.
3.  Wipe the existing data and re-populate the local `sqlite/hymns.sqlite` file using the `Dao.java` class.

### 3. The SQL Export (`hymns.sql`)
Since `hymns.sqlite` is a binary file and not ideal for version control, the "Source of Truth" for the database structure and data in Git is `sqlite/hymns.sql`. 
- To capture changes made by the Groovy scripts into Git, run: `./gradlew :sqlite:exportSql`. This task dumps the state of `sqlite/hymns.sqlite` into the `hymns.sql` file.

### 4. Build-Time Import
When the Android app is built (Debug or Release), the Gradle build process automatically triggers the `:sqlite:importSql` task. 
- This task deletes any existing `hymns.sqlite`, recreates it by executing the commands in `hymns.sql`, and copies the resulting binary into the app's assets folder (`app/src/main/assets/hymns.sqlite`).

### Manual Developer Workflow
If you make manual edits to `sqlite/hymns.sql` (e.g., for quick fixes to relationships):
1.  Apply your changes to `sqlite/hymns.sql`.
2.  Run `./gradlew :sqlite:importSql` to rebuild the binary `hymns.sqlite` and copy it to the app's `assets` folder.
3.  Verify the change in the app or by querying the asset directly.

**Summary Table:**

| File / Component | Role | Persistence |
| :--- | :--- | :--- |
| `*.txt` (Resources) | **The True Source** | Permanent / Version Controlled |
| `hymns.sqlite` | Transient Working DB | Volatile / Ignored by Git |
| `hymns.sql` | DB Source of Truth | Permanent / Version Controlled |
| `app/.../hymns.sqlite` | Final App Asset | Generated / Overwritten on Build |

---

## Database Schema

The database contains the following tables:

### `hymns`

| Column              | Type    | Description                                       |
| ------------------- | ------- | ------------------------------------------------- |
| `_id`               | VARCHAR | The unique ID of the hymn (e.g., "E1").           |
| `author`            | VARCHAR | The author of the hymn.                           |
| `composer`          | VARCHAR | The composer of the hymn.                         |
| `first_chorus_line` | VARCHAR | The first line of the chorus.                     |
| `first_stanza_line` | VARCHAR | The first line of the first stanza.               |
| `hymn_group`        | VARCHAR | The group of the hymn (e.g., "E" for English).    |
| `key`               | VARCHAR | The key of the hymn (e.g., "Ab Major"). It names the key of the hymn's sheet, which may be lower than a printed book's (the Chinese hymnal's often are too high to sing together).           |
| `main_category`     | VARCHAR | The main category of the hymn.                    |
| `meter`             | VARCHAR | The meter of the hymn.                            |
| `no`                | VARCHAR | The number of the hymn within its group.          |
| `sub_category`      | VARCHAR | The sub-category of the hymn.                     |
| `time`              | VARCHAR | The time signature of the hymn.                   |
| `tune`              | TEXT    | The tune of the hymn.                             |
| `parent_hymn`       | TEXT    | The parent hymn, if any.                          |
| `verse`             | TEXT    | The scripture verse associated with the hymn.     |
| `related`           | TEXT    | A comma-separated list of related hymn IDs.       |
| `title`             | TEXT    | The hymn's own title, only when it differs from its first line (NULL means the first line is the title, as hymnal.net's English hymns have it). A child hymn without one takes its parent's (like the author), and may have its own, e.g. a translation; no "(New Tune)" text. Backfilled from the `<title type="main">` of the hymn's `sheetMei` file; for Be Filled songs without a sheet, from the song's NYCYPCD (or other clean) recording title in `tools/youtube-monitor/recordings.tsv`. |
| `new_tune`          | INTEGER | 1 for a New Tune (hymnal.net's, another tune for an English hymn, or a translation of one): the hymn page header says "(New Tune)" and the lists add it to the first line (the stored first lines have no such text). NULL for every other hymn, including BF songs that have a tune of their own. Never inherited from the parent. |

### `stanza`

| Column        | Type    | Description                               |
| ------------- | ------- | ----------------------------------------- |
| `parent_hymn` | TEXT    | The ID of the hymn to which this stanza belongs. |
| `no`          | TEXT    | The stanza number (e.g., "1", "2", "chorus"). |
| `text`        | TEXT    | The text of the stanza.                   |
| `note`        | TEXT    | Any notes associated with the stanza.     |
| `id`          | INTEGER | The unique ID of the stanza.              |
| `n_order`     | INTEGER | The sorting order of the stanza.           |

### `link`

Stores the links of a hymn or tune to places outside the app, one row per link. These are the curated piano videos (`kind` = `piano`), used by the "Piano videos" line of the links card; when a hymn has no piano rows, its parent hymn's rows are used. Sung YouTube and SoundCloud recordings are keyed by `hymn_id` (`E8`, `C1`); when a hymn has none of its own, it inherits the sung recordings of the nearest hymn above it through `parent_hymn` (labelled with that hymn's language when it differs, see `docs/HYMNAL_SPEC.md`). Universal instrumental recordings (`instrumental` = 1) are keyed by the trimmed **tune code** in `hymn_id` (e.g. `'113355666653'`) rather than a hymn ID, so any hymn across any language sharing that tune displays them in its `INSTRUMENTAL` section. Index `link_hymn (hymn_id, kind, n_order)`.

| Column    | Type    | Description                                |
| --------- | ------- | ------------------------------------------ |
| `id`      | INTEGER | Primary key (generated by the provisioner; sequence `link`). |
| `hymn_id` | TEXT    | For `piano` and sung `youtube`/`soundcloud` links: the **hymn ID** (e.g. `"E8"`). For instrumental links (`instrumental = 1`): the trimmed **tune code** (e.g. `"113355666653"`). |
| `kind`    | TEXT    | What the link is: `piano` (a piano video of the hymn's tune), `youtube` or `soundcloud` (a sung or instrumental recording). |
| `label`   | TEXT    | `piano`: the text shown for it (e.g. "1st tune", "Alt tune: 295", "New tune"). `youtube` / `soundcloud`: the **publisher** of the recording (`NYCYPCD`, `Living Stream Ministry`, `TWGBR`, `Hymn CDs`, ...), empty when unknown; never the YouTube channel. |
| `url`     | TEXT    | The whole web address, e.g. `https://www.youtube.com/watch?v=DL6lgn78DcU`. The Android YouTube button opens the `embed` form of a YouTube address (`https://www.youtube.com/embed/DL6lgn78DcU`); the web app opens the stored address. |
| `n_order` | INTEGER | The order among links of the same `hymn_id` (hymn or tune) and `kind`, from 1. |
| `album`   | TEXT    | `youtube` / `soundcloud`: the album or playlist the recording is from (the card's second line). A recording with neither `label` nor `album` is a link a book's editor chose (the youth books): the card always shows it. |
| `instrumental` | INTEGER | `youtube` / `soundcloud`: 1 for an instrumental recording (keyed by tune code), else NULL. |
| `artist`  | TEXT    | `youtube` / `soundcloud`: who made the recording as the source names them (the `publisher / studio` column of `recordings.tsv`), kept even when `label` shows a mapped group name (`tools/youtube-monitor/label_map.tsv`). The links card shows it on the second line under an album that has no `label` (when it differs from the album); also kept for a Jukebox. NULL when unknown or for a hand-added link. |
| `track`   | TEXT    | `youtube` / `soundcloud`: the recording's own title (the `title` column of `recordings.tsv`). Not shown yet; kept for a Jukebox. |

`ImportNycypcdYoutube.groovy` reads the rows of `tools/youtube-monitor/recordings.tsv` with status `linked` (`hymns`, `video id`, `soundcloud url`, `link label`, `album / playlist` without a trailing "(by ...)", `publisher / studio` (stored as `artist`), `title` (stored as `track`), `instrumental`, `priority`, `link order`; tab separated). When `PREFER_SOUNDCLOUD` is `true` (default; overridable with `--soundcloud` / `--youtube`), rows that have a `soundcloud url` twin are imported as kind `soundcloud` with that URL, falling back to `youtube` when blank. For `instrumental` rows it resolves the hymn's trimmed `tune` code (or accepts a raw tune code directly) as `link.hymn_id` and caps instrumental links at **one per tune code** (keeping the single highest-priority match; any non-imported instrumental already on that tune, such as SoundCloud, counts toward the cap, while all matched instrumentals stay preserved in `recordings.tsv`). It sorts each target's entries by `priority` from `tools/youtube-monitor/recordings.tsv` (default 3; then sung before instrumental, then `link order`, then file order), and replaces every imported `youtube`/`soundcloud` row that has a publisher or an album (preserving pinned youth-book rows and hand-added `SoundCloud N` rows), so it can be run again. A hymn gets at most **5 sung recordings** (`MAX_SUNG`; links kept by hand count too, the first by the order above win), and a row with priority 6 or more (`SKIP_PRIORITY`) is imported only when its hymn (for an instrumental: its tune) has no other recording of that kind.

The `piano` rows come from `recordings.tsv` too (since 2026-12-28; first collected in `pianohymns202112.txt`): its rows with `piano` in the column `kind`. `ImportNycypcdYoutube` deletes and rewrites them on every run, always as YouTube links, outside the caps and priorities of the recordings; `n_order` follows `link order`, and a `link label` that differs per hymn holds one label for each hymn, separated by ` | `. So edit a piano video in `recordings.tsv`, never in the database. The Spanish and German youth provisioners (`ProvisionSpanishSupplement`, `ProvisionGermanYouth`, and the unused French and Slovak ones) write the `youtube` and `soundcloud` rows through `Dao.saveLink`, and `Dao.delete` removes them with their hymn.

### `hymn_tunes`

Lists additional tunes for a hymn beyond its primary sheet (`sheetMei/<hymnId>.mei`): classic alternate tunes (`<hymnId>_a<n>.mei`, e.g., `E1340_a1`), existing `BF` New Tunes (`BF<n>`), and future New Tunes without BF IDs (`<hymnId>_n<n>.mei`). Translations inherit their parent's `hymn_tunes` rows unless `ownTune` is true (e.g., a New Tune whose tune differs from its parent's). A New Tune shows its parent's tune and the parent's other tunes from these same rows, so it needs none of its own. After a New Tune gets a sheet, run `tools/tune-sheets/populate_hymn_tunes.py --write` and `:sqlite:exportSql`, or its parent does not list it. Primary key `(hymn_id, sheet)`; indexes `hymn_tunes_hymn (hymn_id, ord)` and `hymn_tunes_tune (tune)`.

| Column    | Type    | Description |
| --------- | ------- | ----------- |
| `hymn_id` | TEXT    | Parent hymn ID (e.g., `"E1340"`, `"E1057"`). |
| `sheet`   | TEXT    | Sheet ID without `.mei` (e.g., `"E1340_a1"`, `"BF345"`). Must exist in `app/src/main/assets/sheetMei/`. |
| `kind`    | TEXT    | `'alternate'` (classic alternate tune) or `'new'` (New Tune). |
| `ord`     | INTEGER | Display order within `kind` (`1`, `2`, …) — used for labels `"Alternate 1"`, `"New Tune 1"`, etc. |
| `tune`    | TEXT    | Scale-degree tune code for this sheet, used by `findSheetByTune` and same-tune lookups. |
| `name`    | TEXT    | Optional printed label shown alongside the kind label (e.g., `"Printed hymnal"`). |

Populated by `tools/tune-sheets/populate_hymn_tunes.py --write` from `tools/tune-sheets/extra_tunes.tsv` (classic alternates and custom entries) plus existing `BF` New Tunes with `.mei` sheets; verified by `tools/tune-sheets/verify.py`.

### `soundcloud_art`

The addresses of the SoundCloud covers in the Recordings list (`HYMNAL_SPEC.md` §9.1.2); the pictures themselves are not stored. Primary key `(kind, key)`. An album or account without a row shows an icon. Only the accounts in `tools/youtube-monitor/account_pictures.txt` have a row (the script removes the others).

| Column | Type | Description |
|---|---|---|
| `kind` | TEXT | `album` or `account`. |
| `key` | TEXT | Album: `<album>::<artist as shown>`; account: the SoundCloud handle. |
| `url` | TEXT | Address of the picture (200 × 200). |

Filled by `tools/youtube-monitor/fetch_soundcloud_art.py` (run it after a new album or account is linked, then `:sqlite:exportSql`).

### `soundcloud_playlist`

Maps a SoundCloud `(account, album)` pair to its SoundCloud playlist (`/sets/`) URL so the SoundCloud player queue header and the Recordings album detail header can open the album on SoundCloud (`HYMNAL_SPEC.md` §7.7, §9.1.2). Primary key `(account, album)`. An album without a row (no playlist on SoundCloud) stays plain unclickable text.

| Column | Type | Description |
|---|---|---|
| `account` | TEXT | SoundCloud account handle in lowercase (e.g. `hymnstream`, `nycypcd`). |
| `album` | TEXT | Album name as stored in `link.album`. |
| `url` | TEXT | Full SoundCloud playlist URL (`https://soundcloud.com/<account>/sets/<slug>`). |

Filled by `tools/youtube-monitor/fetch_soundcloud_playlists.py` (run it after a new album is linked, then `:sqlite:exportSql`).

### `SEQUENCE`

| Column    | Type    | Description                           |
| --------- | ------- | ------------------------------------- |
| `SEQ_NAME`| VARCHAR | The name of the sequence.             |
| `SEQ_COUNT`| NUMBER  | The current value of the sequence.    |

The provisioner takes the id of every new `stanza` and `link` row from this table (`SEQ_NAME` `stanza` / `link`; `SEQ_COUNT` is
the id used last). A row inserted by hand must take `SEQ_COUNT + 1` and then move the counter to its id, or the next provisioning
run fails with `UNIQUE constraint failed`; the counter must never be below `max(id)` of its table.

## How to Query

**Important Note on Character Encoding:** The database contains text with special characters (e.g., accented letters, curly apostrophes). When querying the database and exporting data to files (like CSV), it is crucial to use **UTF-8 encoding** to prevent character corruption. Failure to do so will result in characters being replaced by placeholders like `?`.

The database can be queried with the `sqlite3` command-line tool (install it and put it on the `PATH`; the build needs it too). Run these from the repository root.

### Example Queries

**Get a hymn by its ID:**

```shell
sqlite3 app/src/main/assets/hymns.sqlite "SELECT * FROM hymns WHERE _id='E1'"
```

**Get the stanzas for a hymn:**

```shell
sqlite3 app/src/main/assets/hymns.sqlite "SELECT * FROM stanza WHERE parent_hymn='E1' ORDER BY n_order"
```

For stanza `no` conventions, field quirks and how the app assembles a hymn at runtime, see [`HYMNAL_SPEC.md`](./HYMNAL_SPEC.md) §4–§5.
