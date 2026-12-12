# AGENTS.md: Hymns For Android

This document provides a comprehensive overview of the Hymns For Android project, optimized for AI agents to use as a development guide.

## 1. Project Overview

Hymns For Android is a digital hymnal application for Android. It provides users with a large collection of hymns, complete with lyrics and sheet music for piano and guitar. The app is designed for offline use and features a modern, searchable interface.

The project is divided into three main parts:
-   **`app`**: The main Android application.
-   **`databaseProvisioner`**: A Groovy-based tool for building the hymn database from source files.
-   **`sqlite`**: Contains the SQLite database and command-line tool.

## 2. File Structure

-   `app/`: The main Android application module.
    -   `src/main/java/com/lemuelinchrist/android/hymns/`: The root package for the app's Java source code.
    -   `src/main/assets/hymns.sqlite`: The pre-built SQLite database containing all hymn data.
    -   `build.gradle`: The build script for the Android app.
-   `databaseProvisioner/`: A Groovy project responsible for parsing raw hymn data and building the `hymns.sqlite` database.
    -   `src/main/groovy/`: The Groovy source code for the data provisioning process.
    -   `data/`: Contains raw data files (e.g., MIDI, SVG) used to generate the database.
-   `sqlite/`: Contains `hymns.sql`, the text dump of the database that git tracks (see `docs/database_spec.md`). Inspect the database with the `sqlite3` command-line tool, which the build also needs on the `PATH`.
-   `tools/web/`: The web app (PWA) for iPhone/iPad users: hymns, search, favorites, sheet music with chord editing and a piano part for both hands made from the chords ("Both hands"; its rules are `tools/lead-sheet-editor/music.js`), offline. The Android app's sheet viewer runs the same sheet code (`tools/web/android`). Built from the app's assets by `python3 tools/web/build.py`, published on GitHub Pages by `.github/workflows/web-app.yml` (run by hand from master after each release). See `tools/web/README.md`.
-   `tools/youtube-monitor/`: `check_channel.py` lists what the NYCYPCD YouTube channel (Videos and Releases tabs) has that the hymnal has not yet linked or marked; the sync steps are in the `match-youtube-songs` skill, see `tools/youtube-monitor/README.md`. The recording links an outside editor writes in a book's text file (`Video:` / `Soundcloud:`) are merged into its `recordings.tsv` by `sync_editor_links.py` and imported from there, never saved by the Provision scripts (`docs/EDITOR_LINKS.md`).
-   `tools/audio-transcribe/`: Turns a recording (YouTube or mp3) into a draft lead sheet (melody, words, chords) on the GPU: Demucs stems, CREPE melody, Whisper words, forced alignment, LilyPond/MusicXML. See its README and the `audio-transcription` skill.
-   `tools/lead-sheet-editor/`: A local web app to correct a lead sheet (notes, lengths, words, chords; plays it, also beside the recording) and to make a piano part of it in the browser (a left hand on a second staff, made from the chords by a pattern: struck chords, bass and chord, arpeggios, which can be written out and changed note by note; notes of the chord added under the melody): `python3 tools/lead-sheet-editor/server.py`, http://localhost:8777/. The sheet is `temp/transcribe/<song>/leadsheet.json` (from `from_musicxml.py`), which the page and an agent both edit; the logic is `music.js` (`node tools/lead-sheet-editor/test_music.js`), which the web app uses too; see its README.
-   `tools/chord-sheet/`: `make_chord_sheet.py` turns a song's words with `[chords]` (the songbase.life form) into a chords-only sheet (`sheetMei/<id>.mei` marked kind `chords`: the viewers show chords over the words, no staff) and the song's stanzas as JSON, for songs we have no melody for yet; see its docstring and `docs/HYMNAL_SPEC.md` §11.3.
-   `tools/sheet-lines/`: `mark_lines.py` marks in each sheet (`eol="1"` on a `<syl>`) where a line of the words ends, from the database's stanza 1, so the viewer's "Chords only" view breaks lines like the hymnal; run it with `--write` after sheets or stanza 1 change (see its docstring).
-   `tools/tune-sheets/`: Manages the `hymn_tunes` table and verifies sheet integrity: `extra_tunes.tsv` lists classic alternate tunes (`<hymnId>_a<n>.mei`) and custom entries; `populate_hymn_tunes.py` populates `hymn_tunes` from `extra_tunes.tsv` plus existing `BF` New Tunes with `.mei` sheets; `verify.py` validates every `hymn_tunes` row and every `sheetLyrics/*.json` overlay against its parent MEI.
-   `tools/classicHymnsMigration/`: The classic English sheets with four voices: the Original chords and the hand-checked Medium chords (`medium/<hymn>.txt`, written into the sheets by `tools/set_medium.py`). How to work on Medium (rules, tools, checks, the reviewer) is at the top of `medium/README.md`; see the `medium-chords` skill.
-   `tools/hymn-midi/`: Makes a simple two-hand piano MIDI from a hymn's sheet (`make_missing.py`, `make_midi.py`). Not used for the app any more: there is no `res/raw` (no MIDI files since 2026-11-26), the app plays the sheet itself when a hymn has no MIDI file (see the `generate-midi` skill).
-   `docs/`: Contains all supplementary documentation, including the architecture deep-dive (`APP_ARCHITECTURE.md`), accompaniment & dynamic style engine reference (`ACCOMPANIMENT_STYLES.md`), diagrams, database specification (`database_spec.md`), and other notes. `docs/HYMNAL_SPEC.md` is the full functional and data specification (enough to rebuild the app on another platform, e.g. a PWA). Per-version reports (plans, contributor correspondence, decisions) are **not** in this public repo: they are Lemuel's private Claude Docs ("Hymns For Android vX.Y Report"), and `docs/v[0-9]*/` is git-ignored. Contributors' original files go in the git-ignored `databaseProvisioner/src/main/resources/originals/`.
-   `AGENTS.md`: This file.
-   `README.md`: The original, human-focused README file.

## 3. Core Data Concepts

The application's data model revolves around a few key concepts:

-   **Hymn ID**: A unique string identifier for a hymn, combining a `HymnGroup` and a number (e.g., "E1", "C215"). It is the primary key in the `hymns` table.
-   **HymnGroup**: A high-level category for hymns, usually based on language or collection (e.g., "E" for English, "C" for Chinese). The app uses this to switch between different hymn books. The full list is in the `HymnGroup.java` enum.
-   **Parent Hymn**: A data inheritance feature. A "child" hymn can inherit data (like composer, meter, tune) from a "parent" hymn to reduce data duplication. The `HymnsDao.java` class handles this logic, merging parent and child data at runtime.
-   **Related Hymn**: A system for linking different language versions of the same hymn. The `related` column in the `hymns` table stores a comma-separated list of other hymn IDs, allowing the app to show translations of a hymn.

## 4. Database Schema

The core data is stored in a SQLite database in `app/src/main/assets/hymns.sqlite`. The main tables are:

### `hymns`
Stores the main metadata for each hymn.

| Column | Type | Description |
|---|---|---|
| `_id` | VARCHAR | Primary Key. The unique Hymn ID (e.g., "E1"). |
| `hymn_group` | VARCHAR | Hymn group code (e.g., "E", "C"). |
| `no` | VARCHAR | Hymn number within its group. |
| `main_category` | VARCHAR | Main category of the hymn. |
| `sub_category` | VARCHAR | Sub-category of the hymn. |
| `first_stanza_line` | VARCHAR | First line of the first stanza for quick display. |
| `parent_hymn` | TEXT | ID of the parent hymn for data inheritance. |
| `related` | TEXT | Comma-separated list of related hymn IDs. |
| `title` | TEXT | The hymn's own title when it differs from its first line; NULL = the first line is the title. A child without one takes its parent's; searched. |
| `new_tune` | INTEGER | 1 = New Tune or a translation of one (header and lists show "(New Tune)"); NULL otherwise. |
| ... | ... | Other metadata like `author`, `composer`, `key`, `time`, `tune`. |

### `stanza`
Stores the lyrics for each stanza of a hymn.

| Column | Type | Description |
|---|---|---|
| `id` | INTEGER | Primary Key. |
| `parent_hymn` | TEXT | Foreign Key to `hymns._id`. |
| `no` | TEXT | Stanza number (e.g., "1", "chorus"). |
| `text` | TEXT | The text of the stanza. |
| `n_order`| INTEGER | The display order of the stanza. |

### `hymn_tunes`
Lists additional tunes for a hymn beyond its primary sheet (`sheetMei/<hymnId>.mei`): classic alternates (`<hymnId>_a<n>`) and New Tunes (`BF<n>` or `<hymnId>_n<n>`). Inherited by translations unless `ownTune` is true. See `docs/database_spec.md`.

## 5. Code Architecture

The Android app's source code is located in `app/src/main/java/com/lemuelinchrist/android/hymns/`. The architecture is organized into the following key packages:

> **Note:** For a more detailed architectural overview and an explanation of how the major classes interact, please see the [`APP_ARCHITECTURE.md`](./docs/APP_ARCHITECTURE.md) file.

-   **`dao` (Data Access Objects)**: Contains classes responsible for all database interactions. `HymnsDao` is a key class here, providing methods to query the `hymns` and `stanza` tables. It also implements the "Parent Hymn" logic.
-   **`entities`**: Contains the Java objects that map to database tables, such as `Hymn`, `Stanza`, and `HymnTune`. These are the data models for the application.
-   **`content`**: Displays one hymn. `ContentArea` is the fragment for a hymn page (single column on phones; two-pane Companion Rail on `sw600dp` / `sw600dp-w840dp` tablets and foldables, capped at `1280dp` centered with padding: left pane holds Header, Lyrics [2-col on `sw600dp-w840dp`] and Links; right Companion Rail holds Details at top, default-open Jukebox, Other Languages card, and SameTuneSection); `LyricsArea` renders the header and stanzas; `OtherLanguagesSection` shows the foldable "OTHER LANGUAGES" number grid under the subject (or in its own card in the Companion Rail); `SameTuneSection` shows the foldable "ALSO SUNG TO THIS TUNE" card (`CardFold.SAME_TUNE`, deduplicated per hymn family via `HymnsDao.getSameTuneHymns`), or on multi-tune hymns **"TUNES FOR THIS HYMN"** with grouped sections per tune (inline `Play` and `Sheet` actions + matching hymn families via `getSameTuneHymnsForCode`); `JukeboxCard` is the inline Jukebox card (styled in the unified Proposal 1 look with a 3 dp top progress edge, 1-row Play/Style/Loop/Expand/Close bar — on multi-tune hymns displaying the active tune with a `PopupMenu` picker beside Play — and collapsible drawer with 4 segmented category tabs, horizontal style pills without shuffle buttons to keep the lyrics player simple for singing, Chorale `More walking`, and Tempo slider, through `sheetmusic/SheetPlayer` and `jukebox.js`; visible by default in an idle state on `sw600dp+` via `R.bool.jukebox_default_open` / `jukebox_default_expanded`; see `docs/ACCOMPANIMENT_STYLES.md`); `LinksSection` is the "LISTEN AND LINKS" card (`CardFold`) (the `link` table in sections: recordings with their publisher and album, piano videos, New tunes; rows, or cards in a 2-column grid on `sw600dp-w840dp` and `w600dp` landscape; "Show N more"); `PlayButton`, `FaveButton`, `ShareButton`, `YoutubeButton`, `SimilarTuneButton` and `sheetmusic/SheetMusicButton` are the button bar. `sheetmusic/SheetPlayer` plays a hymn's sheet for `PlayButton` in a hidden WebView (`play.html`/`play.js` of `tools/web/android`; used for every hymn since 2026-11-26, as there are no MIDI files); `sheetmusic/SheetMusicActivity` shows sheet music in a WebView running the web app's own sheet code (the same toolbar, upper-left tune switcher dropdown on multi-tune hymns synced with the Unified Bottom Dock's tune dropdown beside Play, playback + Both hands + style/strumming/tempo, Simplify (simpler chords on a Chorale sheet, `simplify.js`, shown only), chord editing on phones and tablets): `app/build.gradle` copies `tools/web/src` (the files in `tools/web/android/shared.txt`) and the Android page around it (`tools/web/android`) into `assets/viewer` at build time, so the two apps cannot drift apart; edits are saved through `logbook/ChordEdits`, Save MIDI and Print through the activity.
-   **`search`**: The search screen (`SearchActivity`): Hymn Numbers, Search, Favorites and History tabs. `HymnSearch` finds and ranks hymns in the `search` table that `dao/SearchIndex` builds on the phone (`search.sqlite`), using `SearchText.norm`, the search form shared with the web app.
-   **`logbook`**: Handles user-specific data, such as history and favorites, and the chord edits (`ChordEdits`, exported and imported by `ChordEditsBackup` in Settings).
-   **`settings`**: The Settings screen (`SettingsActivity`, one page of cards with every choice on the page, `SettingsRow`, `HymnBooksDialog`, `LanguageSetting` (the app's language), a QR code to share the app) and its About page (`AboutActivity`). `res/xml/root_preferences.xml` only holds the default values.
-   **`style`**: `Theme` (the Theme setting, System default / Light / Dark / Black: it only chooses; `HymnsApplication` applies it at start), `BookColors` (a book's `HymnGroup` colours as the theme uses them), `BookIcons` (builds dynamically tinted three-layer `VectorDrawable` book badges from `book_icon_border`, `book_icon_fill`, and `book_glyph_<code>`, generated by `tools/book-icons/generate_glyphs.py`), `HymnTextFormatter`, `ScriptFont`. The colours themselves are in XML: `values/attrs.xml` (the hymn page's colour roles), `values/themes.xml` and `values-night/themes.xml` (Light, Dark, the Black overlay), `values/colors.xml` and `values-night/colors.xml` (the other screens).
-   **`HymnsActivity.java`**: The main entry point and primary activity for the app. It coordinates the various components.
-   **`HymnGroup.java`**: An enum that defines the different hymn books available in the app.

## 6. Development and Build

### Environment Setup
-   **Android Studio**: a version that supports Android Gradle Plugin 8.13.
-   **Android SDK**: compileSdk/targetSdk 36, minSdk 24.
-   **JDK**: 17.
-   **sqlite3** on the `PATH` (the build runs `:sqlite:importSql`).

### Building the App
1.  Open the project in Android Studio.
2.  Build the app using the Gradle panel or by running `./gradlew assembleDebug`. The database is imported automatically during the build.

### Running the Database Provisioner
The `databaseProvisioner` module is used to build the `hymns.sqlite` database from source files. To run it, execute its Gradle tasks from within Android Studio.

## 7. Publishing a GitHub Release

There is no CI/CD workflow for this (no `.github/workflows`) — releases are created manually. The pattern below is inferred from past releases (v4.23–v5.1) and is not officially documented elsewhere, so treat it as the convention to follow, not a guaranteed spec.

1. Bump `hymnAppVersion` in `app/build.gradle` (e.g. `"v5.1"` -> `"v5.2"`). `versionCode` is auto-derived from a timestamp, so it doesn't need manual bumping.
2. Build the release artifacts: `./gradlew assembleRelease bundleRelease` (no `clean`: it costs about 2 minutes and forces a full rebuild; add it only when a stale build is suspected). This produces:
   - `app/build/outputs/apk/release/HymnsForAndroidvX.Y-PianoAndGuitar.apk`
   - `app/build/outputs/bundle/release/HymnsForAndroidvX.Y-PianoAndGuitar.aab` (for Google Play)
3. Create the GitHub release with the APK attached, using the `gh` CLI. Tag and title follow the `vX.Y` convention (title is `vX.Y - <short description>`), major.minor only even when `hymnAppVersion` has a patch number (`v5.7.6` → tag `v5.7`); the APK keeps its full-version file name:
   ```shell
   gh release create vX.Y \
     "app/build/outputs/apk/release/HymnsForAndroidvX.Y-PianoAndGuitar.apk" \
     --draft \
     --title "vX.Y - <short description>" \
     --notes "<release notes>"
   ```
   Use `--draft` first so it can be previewed on GitHub before publishing; drop the flag (or `gh release edit vX.Y --draft=false`) to publish. Check `gh release view vX.Y` or recent releases (`gh release list`) for tone/format examples.
4. The `.aab` bundle is for Google Play Console upload, not attached to the GitHub release. With every release build, also write the Play Console release notes in the `<en-US>…</en-US>` form (at most 500 characters inside the tags), see `.claude/commands/google-play-release.md`.
5. After publishing, deploy the web app from master: `gh workflow run web-app.yml --ref master` (`.github/workflows/web-app.yml`). Publishing does not deploy it: the github-pages environment only lets master deploy.

## 8. Keeping the Public Docs Current

The per-version reports are private (see `docs/` in section 2), so **the files in `docs/`, this file, the tools'
READMEs and the GitHub release notes are the only public record of how the app works and why**. Keep them true as part
of every change, in the same commit, not later:

-   Behaviour or a screen changes (search, the hymn page, buttons, settings, favorites, sheet music): `docs/HYMNAL_SPEC.md`
    (it must stay enough to rebuild the app) and, for new or renamed classes, `docs/APP_ARCHITECTURE.md` and section 5 above.
-   The data changes (a new book or group code, a column, how parents and related hymns are chosen, numbering):
    `docs/database_spec.md`, the group table in `docs/HYMNAL_SPEC.md`, and section 3/4 above.
-   A new song is added to the database: fill in everything we can in the same change (main category and sub-category for a
    song without a parent, verse for a scripture song, key, time, tune, author, composer, first lines, related), as the
    `hymn-provisioning` skill says ("Every new song"); do not leave it for later.
-   A tool or pipeline changes (provisioning, the web app, the sheet music converter): its README, and the skill in
    `.claude/skills/` that describes it.
-   A release: the GitHub release notes say what changed for users (section 7).

-   A text the user sees: put it in `res/values/strings.xml` (never a literal in Java or a layout; lint's
    HardcodedText is an error) and add its drafts to `values-b+zh+Hant` and `values-b+zh+Hans` (and
    `tools/web/src/strings.js` for the sheet viewer, which both apps share) in the same change (a missing one shows in English;
    `StringsTranslationsTest` checks the placeholders). Be Filled and New Songs stay English.

Write what the app does and why it was designed that way, not who asked or what was said: no names of the people who
send feedback or contributions, no email addresses, no places where saints meet. Those stay in the private reports.


## 9. Working in This Checkout

-   **Small changes go straight to master** (a UI tweak, a one-line fix, a doc touch-up): commit and push, no feature
    branch. Bigger work (a new language, a data resync, a multi-file fix) gets its own branch, merged when the owner says so.
-   **Several agent sessions share this checkout and its git index.** Before a commit, run `git diff --cached --name-only`;
    commit only your own paths (`git commit <paths>`), never a bare `git commit`, which would sweep another session's
    staged files into yours.
-   Run `databaseProvisioner` and `sqlite` Gradle tasks from WSL with the Linux JDK (see the `hymn-provisioning` skill).
