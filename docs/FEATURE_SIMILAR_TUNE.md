# Feature Guide: Similar Tune

This document explains the implementation and architecture of the "Similar Tune" feature in Hymns for Android.

## Overview

The "Similar Tune" button lets users find other hymns sung to the same melody as the one they are viewing. It is
**off by default**: users turn it on in Settings ("Similar Tune Button"). The button is also hidden when the hymn has
no tune code.

## Architecture

The feature combines data denormalization at provisioning time with a fallback at runtime.

### 1. Data Denormalization (The Database)

- **English (and NS/BF/CH) hymns** are the primary source of tune codes (`hymns.tune`, scale-degree digits such as
  `5553216153222`).
- **Translations** usually inherit their tune from a parent hymn. When a child hymn is saved with an empty tune,
  `Dao.save()` in the `databaseProvisioner` module copies the parent's `tune` into the child's row.
- Only the tune is copied, not the key, so many translated books (Spanish, Portuguese, Russian, ...) have tunes but no
  key in the database. The search for same-tune hymns must therefore never ask for a key: an earlier version did, and with
  only such a book enabled the button found nothing for any hymn.

### 2. Runtime Logic (The Android App)

`HymnsDao.getSameTuneHymns()`, the same list as the "ALSO SUNG TO THIS TUNE" card on the hymn page (`SameTuneSection`):

1.  **Find by tune**: all hymns whose tune code is exactly this one, as their main tune or in `hymn_tunes`. They are
    grouped by hymn family (a parent and its translations); the current hymn's own family is left out.
2.  **One hymn per family**: the version in the current hymn's book if there is one; otherwise the family's main hymn
    if its book is enabled; otherwise the first translation in an enabled book. A family with none of these is left out.
3.  The current book comes first, then the books in their order, by hymn number.

`SimilarTuneButton` shows the list in a dialog ("Go to hymn with similar tune"); when it is empty, it shows
"Sorry! No hymn with a similar tune available".

## Key Files

- **`app/src/main/java/com/lemuelinchrist/android/hymns/dao/HymnsDao.java`**: `getSameTuneHymns()`.
- **`app/src/main/java/com/lemuelinchrist/android/hymns/content/SimilarTuneButton.java`**: the button and the dialog.
- **`databaseProvisioner/src/main/groovy/com/lemuelinchrist/hymns/lib/Dao.java`**: the `save()` logic that copies tune codes during imports.
- **`docs/database_spec.md`**: the broader context of the database lifecycle.
