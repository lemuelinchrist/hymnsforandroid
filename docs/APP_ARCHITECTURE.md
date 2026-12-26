# Hymns for Android: App Architecture Deep-Dive

This document provides a detailed architectural overview of the main Android application located in the `app/` directory. It supplements the full specification in `docs/HYMNAL_SPEC.md`.

For *what* the app does (exact display rules, search behaviour, settings, data quirks), see [`HYMNAL_SPEC.md`](./HYMNAL_SPEC.md). This document is about *how the code is organized*.

## Core Components and Flow

The application follows a model-view-controller-like pattern, with clear separation of concerns between the UI (Activities/Fragments), data management (DAOs/Entities), and navigation/business logic.

The overall flow is as follows:
1.  `HymnsActivity` serves as the main entry point and primary controller.
2.  It initializes a `HymnBookCollection`, which manages the `ViewPager` for swiping between hymns.
3.  The `HymnBookCollection` uses an inner `HymnBookGroup` adapter to provide hymn pages.
4.  The `HymnBookGroup` adapter fetches a list of hymn numbers for the current hymn book from `HymnsDao`.
5.  For each page, the adapter creates a `ContentArea` fragment.
6.  The `ContentArea` fragment is given a `hymnId`. It then uses `HymnsDao` to fetch the full `Hymn` object and its `Stanza` objects.
7.  `ContentArea` renders the hymn's lyrics (using `LyricsArea`), the other languages' numbers (using `OtherLanguagesSection`) and initializes the action buttons (`PlayButton`, `FaveButton`, `SheetMusicButton`, etc.).
8.  When the user swipes to a new page, the `ContentArea` fragment for that page becomes visible and notifies its listeners: `HymnsActivity` updates the title bar and colours, and `HymnBookCollection` stops any playing melody and logs the hymn to history.

---

## Key Class Descriptions

Before any screen opens, `HymnsApplication` sets the night mode from the Theme setting (`style/Theme.apply`). The colours themselves are in XML, not code: `values/attrs.xml` names the hymn page's colour roles, `values/themes.xml` and `values-night/themes.xml` set them for Light and Dark, `ThemeOverlay.Hymns.Black` (applied by `HymnsActivity`) makes Black, and the layouts use them as `?attr/...`; the other screens use `values/colors.xml` and `values-night/colors.xml`. The book colours stay in `HymnGroup`; `style/BookColors` combines them with the theme (toolbar, button pill, stanza numbers, chorus, "Hide"), and `style/BookIcons` composes each book's dynamically tinted three-layer `VectorDrawable` badge (`book_icon_border`, `book_icon_fill`, `book_glyph_<code>`) for the drawer, search lists, and Hymn Books dialog.

### 1. `HymnsActivity.java`
-   **Role:** Main Controller / Entry Point.
-   **Responsibilities:**
    -   Manages the main UI, including the `Toolbar` (Action Bar) and the `DrawerLayout` (for the navigation drawer: a header, the list of books filled by `HymnDrawer` in their fixed order, and a "Languages…" link to Settings (the Languages (Hymn Books) setting)).
    -   Initializes and holds a reference to `HymnBookCollection`.
    -   Handles user interactions from the menu (Search, Settings) and the navigation drawer (switching hymn books).
    -   Listens for `onLyricVisible` events from `ContentArea` to update the hymn title and theme colours in the action bar.
    -   Starts `SearchActivity` and receives the selected hymn via `onActivityResult`.
    -   Handles Back: closes the drawer, else goes to the previous hymn (`HymnBookCollection.goToPreviousHymn`), else leaves the app.
    -   Shows and hides the round back-to-hymn button (`showBackToHymn`, `hideBackToHymn`; the view `back_to_hymn` in `main_hymns_activity.xml`), in the left hymn's book colour.
    -   Implements `HymnSwitcher`, which the related-hymn chips and the similar-tune dialog use to open a hymn (`HymnsActivity.getHymnSwitcher()`).
    -   Re-applies settings (theme, font, keep-screen-on, disabled languages) in `onResume` when a preference changed.

### 2. `HymnBookCollection.java`
-   **Role:** Navigation and ViewPager Logic.
-   **Responsibilities:**
    -   Acts as the primary coordinator for the `ViewPager` (`utils/SafeViewPager`, which survives two fingers on a page).
    -   Creates and caches one `HymnBookGroup` adapter per hymn book, on first use.
    -   Contains the core logic for switching between hymns (`switchToHymn`, `switchToHymnAndRememberChoice`) and translating between related hymns in different languages (`translateTo`). A switch to a related hymn (`switchToRelatedHymn`) also asks `HymnsActivity` to show the round back-to-hymn button for the hymn left; any other hymn shown (`onLyricVisible`) hides it. The hymn left is remembered as a scroll fraction (`ContentArea.getScrollFraction`) and the related hymn is scrolled to it (`scrollToFraction`, kept while the page is laid out); other switches open at the top. A book is opened on the target page at once (`switchHymnBook(group, hymnNo)`), so hymn 1 is never shown on the way.
    -   Maintains a `HymnStack` (`utils/HymnStack.java`) of hymns for the Back button. `switchToHymnAndRememberChoice` pushes the current hymn and then the target; plain `switchToHymn` and swiping do not touch the stack.
    -   Uses `HymnsDao` to get the list of hymn numbers for a given hymn book.
    -   On start (`refresh`), opens the most recent hymn from history, or `E1`.

### 3. `HymnBookGroup` (Inner class of `HymnBookCollection`)
-   **Role:** `ViewPager` Adapter.
-   **Responsibilities:**
    -   Extends `FragmentStatePagerAdapter`, without saving any page's state (it outgrew Android's 1 MB limit after about 200 hymns).
    -   `saveState` keeps the hymn being read and the Back stack for when Android closes the app in the background or makes the screen again (`HymnsActivity.onSaveInstanceState`). `HymnsActivity` gives `super.onCreate` no saved state, so the old pages are not made again; the book opens anew on that hymn. `opening` is the hymn on its way to being shown, which a refresh in between goes on to (a hymn chosen in Search after the app was closed).
    -   Provides the `ViewPager` with `ContentArea` fragments for each hymn.
    -   Holds the ordered list of hymn numbers for a specific hymn book.

### 4. `ContentArea.java` (package `content`)
-   **Role:** View for a Single Hymn.
-   **Responsibilities:**
    -   A `Fragment` that displays the entire content for one hymn (layout `content_area.xml` in every theme, coloured by the theme's attributes; the other-languages grid and the details rows are `other_languages_row.xml`, `other_languages_cell.xml` and `detail_row.xml`).
    -   Takes a `hymnId` and uses `HymnsDao` to fetch the complete `Hymn` object. If the hymn no longer exists, removes it from history and favorites and shows `E1`.
    -   Delegates rendering to helper components, all subclasses of `ContentComponent`:
        -   `Scripture` (plain Java, `content/`): reads a hymn's `verse` text into references and their links to the Recovery Version text (`https://text.recoveryversion.bible/...`); `LyricsArea` shows them as links in the Details card; the web app has the same rules in `tools/web/src/scripture.js`.
        -   `LyricsArea`: the header (category, meter, time, key, tune, verses (as links), author, composer) and the stanzas, including chorus repetition and the two-column layout in landscape (`layout-land/` and `layout-w720dp/stanza_linear_layout.xml`). Colours come from the theme's attributes (the layouts), `style/BookColors` and `style/HymnTextFormatter`; the font from `style/ScriptFont` (Noto Nastaliq Urdu, `res/font/`, for Urdu; the search lists use it too).
        -   `OtherLanguagesSection`: the "OTHER LANGUAGES" number grid under the subject on phones, or in its own card in the right Companion Rail on `sw600dp+` (foldable; the setting `otherLanguagesFolded` is kept for every hymn).
        -   `SameTuneSection`: the foldable "ALSO SUNG TO THIS TUNE" card (`CardFold.SAME_TUNE`, matching the web app's `sameTuneNode`), showing other hymn families that share the exact same tune code (`HymnsDao.getSameTuneHymns`), each row with a book-colored pill badge and first line; hides itself when empty. On multi-tune hymns, it shows **"TUNES FOR THIS HYMN"** with one grouped section per tune (`Hymn.getAllTunes()`), inline `▶ Play` and `Sheet` pill buttons (wired via `TuneActions` to `JukeboxCard.playTune` and `SheetMusicButton.launchSheetMusic`), and other hymn families matching each tune's code (`HymnsDao.getSameTuneHymnsForCode`). A New Tune with its own sheet shows the same card from its side (`Hymn.getFamilyTunes()`: "This tune - BF484", "Original tune - E383 ›", the other New Tunes); a label with `›` opens that hymn (`HymnTune.hymnToOpen()`).
        -   `LinksSection`: the "LISTEN AND LINKS" card (below the lyrics in the left pane on `sw600dp+`, at the bottom on phones), built from the `link` table in sections (Recordings, Instrumental, Piano videos, New tunes) of rows (2-column tile grid on `sw600dp-w840dp`, `R.integer.links_columns`), each with the publisher and the album (`entities/Recording`, `HymnsDao.getRecordings` for sung recordings by hymn/parent, `HymnsDao.getInstrumentals` for universal instrumentals keyed by trimmed tune code); a section shows 3 links and "Show N more"; the card hides itself when it has nothing; `LinkTitles` numbers links of one list that have the same title ("Saints' Singing 1", "Saints' Singing 2"), as the web app does.
        -   `CardFold`: folds the JUKEBOX, ALSO SUNG TO THIS TUNE, and LISTEN AND LINKS cards into their title row ("Hide ▴" / "Show ▾"), as OTHER LANGUAGES folds; kept for every hymn in a preference, which the pages next to it follow.
        -   `soundcloud/SoundCloudPlayer` and `soundcloud/SoundCloudBar`: the SoundCloud bar (`HYMNAL_SPEC.md` §7.7). `LinksSection` sends a tap on a sung SoundCloud recording to `SoundCloudBar.playRecording`, which builds the queue (the tapped recording, then the rest of its album from `HymnsDao.getAlbumTracks`, or with no album up to 30 of the artist from `getArtistTracks`, shuffled: `SoundCloudPlayer.queueFor`). `SoundCloudPlayer` is one object for the whole app: it keeps the queue and a WebView of the application (created with the application context, like `SheetPlayer`'s) running `assets/soundcloud/player.html`, SoundCloud's embedded player (Widget API) which tells the app what happens (loaded, playing, paused, finished, failed, unreachable, previous, progress, sound) through a `WebMessagePort` only that page is given, so SoundCloud's frame cannot call the app. Unseen, the WebView is still measured and laid out at 360×120 dp: SoundCloud's player draws its waveform before it plays and fails on a page of no size; the app calls `scPlay()` once the recording is `loaded`, if it is still wanted (`wanted`: a pause while it loads holds). `SoundCloudBar` is the bar's view in `HymnsActivity` (layout `soundcloud_bar`, included at the bottom of the `CoordinatorLayout`), a listener of the player; its queue is a `BottomSheetDialog` (layout `soundcloud_queue`) into which the player's WebView is moved while it is open, so SoundCloud's own player is seen. `HymnsActivity.layoutBottom` keeps the bar above the navigation bar and the pages and the back-to-hymn button clear of it; `openHymnFromSoundCloud` opens a hymn from the queue. One player at a time: `SheetPlayer.play` and the sheet viewer's `HymnsEdits.playing()` (called from `tools/web/android/android.js` through `player.js onStart`) call `SoundCloudPlayer.pauseIfActive()`, and a recording that starts calls `SheetPlayer.stopIfActive()` and `PlayButton.stopCurrentlyPlayingButton()`. `soundcloud/SoundCloudService` is a `mediaPlayback` foreground service that runs while it plays, as Android freezes an app that is not seen: it plays nothing itself, but follows the player as a listener and shows it in a media notification (a framework `MediaSession`, no media library) with Play/Pause, Next and Close, and holds a wake and a Wi-Fi lock so the next recording loads with the screen off. `SoundCloudPlayer` starts it (`SoundCloudService.start`) from the reader's tap; it ends when the player is closed, the app is swiped away, or 10 minutes after a pause. Audio focus (calls, other players) is the WebView's own. `HymnsApplication` pauses the player when the app goes to the background only if the service could not start.
        -   `JukeboxCard`: the inline Jukebox card (above the lyrics on phones, hidden until Play; in the right Companion Rail on `sw600dp+`, visible by default in an idle state via `R.bool.jukebox_default_open` — collapsed on `sw600dp`, expanded on `sw600dp-w840dp`, close button hidden) (unified Proposal 1 look matching the sheet music dock: 3 dp top progress bar, 1-row Play/Style/Loop/Expand/Close bar — on multi-tune hymns displaying the active tune `Main tune ▾` with a `PopupMenu` picker beside Play — collapsible drawer with 4 segmented category tabs — Hymn's own, Piano, Guitar, Melody — horizontal style pills, Chorale `More walking`, and Tempo slider); plays through `sheetmusic/SheetPlayer` (`play(id, Options, Listener)`: the page, `tools/web/android/play.js`, makes the notes with `tools/web/src/jukebox.js` and reports the bar and the end; see [`ACCOMPANIMENT_STYLES.md`](./ACCOMPANIMENT_STYLES.md)); hidden when the hymn has nothing to play.
        -   The button bar: `FaveButton`, `PlayButton` (loops `res/raw/m<tune>.mid`, or the hymn's sheet through `sheetmusic/SheetPlayer`, a hidden WebView running `assets/viewer/play.html`, when the sheet is ours or there is no MIDI file; hidden when there is neither), `sheetmusic/SheetMusicButton` (hidden when no sheet resolves), `YoutubeButton` (with `YouTubeSearchLauncher`), `SimilarTuneButton`, `ShareButton` (share the lyrics or a web app link, or copy the lyrics). Each button logs the hymn to history when tapped.
    -   Fires the `onLyricVisible` event when it becomes visible to the user, signaling a page change.
    -   The three WebViews (`SheetMusicActivity`, `SheetPlayer`, `SoundCloudPlayer`) all answer `onRenderProcessGone`: when Android ends a WebView's process, the sheet closes or the play stops, and the next tap makes a new page. A new WebView needs the same, or it takes the app with it.

### 5. `HymnsDao.java` (package `dao`)
-   **Role:** Data Access Layer.
-   **Responsibilities:**
    -   Encapsulates all SQLite database interactions. The database is `assets/hymns.sqlite`, copied to the app's database folder by `HymnsSqliteHelper` on first run and again whenever the app's `versionCode` changes. The copy is made beside the old file and replaces it only when complete: on a full phone the hymns of the last version stay in use (and the copy is tried again at the next start); with none at all `NoSpaceActivity` asks to free some space.
    -   The `get(String hymnId)` method is the most critical. It fetches a `Hymn` and its `Stanza` objects.
    -   **Implements the "Parent Hymn" logic:** When fetching a hymn, it also fetches its parent (if one exists) and merges the data, providing a unified view to the rest of the app. This is a key piece of business logic located in the data layer.
    -   Provides the search queries (`getBy...`), which return a `Cursor` for the search lists, and `getHymnsWithSimilarTune` (see [`FEATURE_SIMILAR_TUNE.md`](./FEATURE_SIMILAR_TUNE.md)).
    -   Uses a small `QueryBuilder` to assemble the search SQL (word filters, disabled-language filter, ordering). Note that values are concatenated into the SQL string rather than bound as parameters; `QueryBuilder` strips quotes and a few special characters from search text, but `get()` concatenates IDs directly (the `link` lookup binds them).

### 6. `Hymn.java` / `Stanza.java` / `HymnTune.java` (package `entities`)
-   **Role:** Data Entities.
-   **Responsibilities:**
    -   Model the data from the `hymns`, `stanza`, and `hymn_tunes` tables.
    -   `Hymn` also holds helpers for related hymns (`addRelated`, `getRelatedHymnOf`), chorus/stanza counts, sheet availability (`hasOwnSheetMusic`, `hasSheetMusic`, `isPlayableSheet`), and multi-tune resolution (`getAllTunes()`, `getPlayableTunes()`, `hasMultipleTunes()`).

### 7. `SearchActivity.java` (package `search`)
-   **Role:** The Index / Search screen.
-   **Responsibilities:**
    -   A `ViewPager` with 5 tabs, each a `TabFragment` subclass in `search/fragments/`: Hymn Numbers, Search, Favorites, Recordings, History. The adapters are in `search/searchadapters/` (most extend `HymnCursorAdapter`).
    -   `HymnNumberTabFragment` (the Hymn Numbers tab): while typing, `HymnNumberAdapter` lists the number in every enabled book; with an empty box a row of choices (the `search_tab_bar` layout, as on the Search tab) picks **By number** (`HymnNumberAdapter`) or **By category** (`CategoryBrowseAdapter`: the book's main categories folded with their counts, sub-category headings, the hymns; categories as the hymn page shows them, read by `HymnsDao.getCategoryListOf`, kept per book for the app's life; no row for books whose categories do not group, `CategoryBrowseAdapter.worthBrowsing`). The choice, the folds and the scroll position last while the search screen is open (saved with the fragment's state).
    -   `SearchTabFragment` (the Search tab): with an empty box it lists the current book with the old adapters (`FirstLineChorusAdapter`, `CategoryAdapter`, `AuthorAdapter`, `MusicKeyAdapter`); while typing it runs `HymnSearch` on a background thread and shows `SearchResultAdapter` (one row per hymn, matched words in bold, a "why it matched" line, an optional "Go to <ID>" row).
    -   `HymnSearch` reads the query (words, quoted phrases, a hymn ID or number), finds and ranks hymns in the `search` table (first line, title, chorus, subject, author, key/tune, lyrics; a hymn's title is its own or its parent's); `SearchText.norm` is the search form shared with the web app. The table is built by `dao/SearchIndex` into its own `search.sqlite`, in the background, once per app version (started by `HymnsActivity`).
    -   `RecordingsTabFragment` (the Recordings tab, `HYMNAL_SPEC.md` §9.1.2): browses and searches the sung SoundCloud recordings by album and account. `HymnsDao.getSoundCloudCatalog` reads them on a background thread into a `content/soundcloud/SoundCloudCatalog` (albums, accounts, tracks and the live search, all in memory; recordings only in hidden books left out), shown by `RecordingsAdapter`. The open album or account is a small stack in the fragment (saved with its state), which Back and Up go through first (`popBack`). A tap plays through `SoundCloudBar.playAlbum` (the whole album) or `playAccount` (`SoundCloudPlayer.playBatched`: 50 at a time, the rest in the player's pool, added by Load more or by itself near the end) and returns to the hymn of the first recording.
    -   One shared `SearchView`; each tab remembers its own query. The Hymn Numbers tab uses a phone keypad and jumps straight to the typed number on submit; in the Search tab, submit opens a typed hymn ID or number.
    -   Returns the chosen hymn ID to `HymnsActivity` with `setResult`.

### 8. `LogBook.java` (package `logbook`)
-   **Role:** History and favorites storage.
-   **Responsibilities:**
    -   A set of `HymnRecord` (hymn ID, group, first line, date), serialized to an internal file with `InternalStorage` (Java serialization). Two files: `logBook` (history, constant `ContentArea.HISTORY_LOGBOOK_FILE`) and `faveLogBook` (favorites, `FaveButton.FAVE_LOG_BOOK_FILE`).
    -   Reloads the file before every change, since several pages hold their own `LogBook` instances. A page's components read History only when they log a hymn (each reading the whole file while the page was made froze slow phones).
    -   `InternalStorage` saves with an `AtomicFile`: the old file stays until the new one is complete, so an app closed halfway through a save does not lose the Favorites.
    -   `getOrderedRecordList()` returns newest first, at most 100.

### 9. `SettingsActivity.java` (package `settings`)
-   **Role:** The Settings screen: one scrolling page of cards (`layout/settings_activity.xml`), no `PreferenceFragment`.
-   **Responsibilities:**
    -   Each control reads and writes the default shared preferences under the keys the rest of the app reads
        (`FontSize`, `theme`, `keepDisplayOn`, `youtubeSearch`, `similarTune`, `sheetMusicType`, `disableLanguages`, `bookColor_<CODE>`).
        `xml/root_preferences.xml` is no longer shown: it only holds the default values, which `HymnsActivity` loads at start.
    -   `MaxWidthLinearLayout` keeps the page a centred column at most 640 dp wide on tablets.
    -   The Text size and Theme rows (each opens a popup: a slider with a sample stanza (`layout/dialog_text_size.xml`) for the size, four small theme pictures from `layout/settings_theme_tile.xml` for the theme) and the Piano | Guitar switch are built here;
        the switch rows and the other rows are `SettingsRow` views (`rowIcon`, `rowTitle`, `rowSummary`, `rowTrailing`).
    -   The Hymn books row opens `HymnBooksDialog` (the books list with per-book colour chooser backed by `BookColors.PRESETS` and `bookColor_<CODE>`; also counts the hymns per book for the drawer).
    -   "Favorites" opens `logbook/FavoritesBackup`'s dialog (also used by the Favorites tab's Back up / Restore bar,
        and by `logbook/RestoreFavoritesActivity`, which opens a backup file tapped in another app).
    -   "Chord edits" opens `logbook/ChordEditsBackup`'s dialog: the sheets whose chords were changed on this device, Export
        (share or save a `hymns-chord-edits-<date>.json`) and Import. `RestoreFavoritesActivity` hands it a chord edits file
        tapped in another app, and a favorites backup to `FavoritesBackup`.
    -   "Share the app" draws a QR code on the page (`io.nayuki.qrcodegen`, Nayuki's QR Code generator, MIT licence, copied
        into the source tree) for the Google Play page or the web app, with Copy link and Share link.
    -   "App language" opens `LanguageSetting`'s dialog (Phone's language, English, 繁體中文, 简体中文), which sets the
        AppCompat per-app language (`AppCompatDelegate.setApplicationLocales`; kept on Android 12 and older by the
        `AppLocalesMetadataHolderService` in the manifest, and listed for Android 13+ by `generateLocaleConfig`).
        Every text the app shows is in `res/values/strings.xml`, translated in `values-b+zh+Hant` and `values-b+zh+Hans`;
        book names come from `HymnGroup.getDisplayName` (strings `book_<code>`), the first hymn of a new user from
        `HymnGroup.firstHymn` (the string `first_hymn`), and the sheet viewer's texts from `tools/web/src/strings.js` (the web app's, which the viewer shares).
    -   "About" opens `AboutActivity`: the version, Send feedback (an email) and Source code (a link).
    -   The edits themselves are kept by `logbook/ChordEdits` in `files/chord-edits.json`, in the web app's export format.

### 10. `SheetMusicActivity.java` (package `content.sheetmusic`)
-   **Role:** Full-screen sheet music viewer.
-   **Responsibilities:**
    -   A `WebView` that loads the viewer in `assets/viewer/` (Verovio compiled to WebAssembly) through `WebViewAssetLoader`, at `https://appassets.androidplatform.net/assets/viewer/index.html?id=<id>&variant=piano|guitar&theme=light|dark|black&accent=…&accentNight=…&lyrics=<id>&tune=m<tune>&lang=…`; `/res/` serves the tune file, whose tempo the sheet plays at.
    -   The viewer is the web app's own sheet code: `app/build.gradle` (`copyViewer`) copies the files of `tools/web/src` listed in `tools/web/android/shared.txt`, the Android page around them (`tools/web/android`: `index.html`, `android.js`, `android.css`) and `tools/lead-sheet-editor/music.js` into `build/generated/viewer-assets/viewer` at every build; Verovio stays in `src/main/assets/viewer`. So the toolbar, Both hands, playing the sheet, chord editing and the rendering (`sheet.js`: guitar chords and capo, transposing, translated lyrics from `assets/sheetLyrics/<id>.json`) are the web app's, and change with it. `tools/web/tests/android.cjs` tries the page as the app serves it.
    -   The page keeps its settings (zoom, Both hands and its style, light paper) in the WebView's local storage (DOM storage is on).
    -   `SheetMusicButton` picks the sheet (the hymn's own MEI, else its parent's, or an explicit sheet passed to `launchSheetMusic(sheetId)`) and passes `tunesJson` when the hymn has multiple tunes; `SheetMusicActivity` forwards `&tunes=` to the viewer and allows chord reads/writes in `EditsBridge` for every sheet in `tunesJson`.
    -   The page closes the activity by navigating to `hymnsviewer://close`; the activity passes camera-cutout insets to the page with `setInsets(...)`.
    -   Chord editing (`docs/HYMNAL_SPEC.md` §11.5), on every screen (the panel folds its rarer rows away on a phone): the page
        reads and saves a sheet's edits through `window.HymnsEdits`, the activity's `EditsBridge` over `ChordEdits`; while it edits,
        Back closes the panel, and `setKeyboard(...)` keeps the panel above the on-screen keyboard. Save MIDI hands the file to
        `EditsBridge.saveFile`, and the activity asks where to save it (a WebView does not download). Print calls `EditsBridge.print`, which hands
        the WebView's `createPrintDocumentAdapter` to `PrintManager` and calls the page's `afterPrint()` when the job is over. No page other than the
        viewer may load in the WebView.

---

## Visual Architecture Diagrams

For a visual representation of the architecture and component interactions, please see the following PlantUML diagram files. These can be viewed with any standard PlantUML viewer or IDE plugin.

-   **[`component_diagram.puml`](./component_diagram.puml)**: Shows the static relationships and dependencies between the major components of the reading screen.
-   **[`sequence_diagram.puml`](./sequence_diagram.puml)**: Illustrates the dynamic interaction for displaying a hymn selected from the search results.
