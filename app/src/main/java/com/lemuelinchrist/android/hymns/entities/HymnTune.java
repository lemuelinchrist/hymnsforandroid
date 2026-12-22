package com.lemuelinchrist.android.hymns.entities;

import java.util.Objects;

/**
 * One tune option for a hymn: either its primary/main tune ({@link #KIND_MAIN}), a classic alternate tune
 * ({@link #KIND_ALTERNATE}), or a New Tune ({@link #KIND_NEW}). Extra tunes come from the {@code hymn_tunes} table
 * (inherited from the parent hymn when {@code !ownTune}). A New Tune also lists the other tunes of its words
 * ({@link Hymn#getFamilyTunes()}), its parent's own tune being the original one ({@link #KIND_ORIGINAL}).
 */
public class HymnTune {
    public static final String KIND_MAIN = "main";
    public static final String KIND_ALTERNATE = "alternate";
    public static final String KIND_NEW = "new";
    /** The tune of the hymn a New Tune was made for: {@link #name} is that hymn's id, {@link #sheet} the sheet it uses. */
    public static final String KIND_ORIGINAL = "original";
    /** The {@link #name} of the main tune on a New Tune's own page, where "Main tune" would be unclear (a key, not shown: each label translates it). */
    public static final String THIS_TUNE = "This tune";

    public final String sheet;
    public final String kind;
    public final int ord;
    public final String tune;
    public final String name;

    public HymnTune(String sheet, String kind, int ord, String tune, String name) {
        this.sheet = sheet;
        this.kind = kind;
        this.ord = ord;
        this.tune = tune == null || tune.trim().isEmpty() ? null : tune.trim();
        this.name = name == null || name.trim().isEmpty() ? null : name.trim();
    }

    public boolean isMain() {
        return KIND_MAIN.equals(kind);
    }

    public boolean isAlternate() {
        return KIND_ALTERNATE.equals(kind);
    }

    public boolean isNewTune() {
        return KIND_NEW.equals(kind);
    }

    public boolean isOriginal() {
        return KIND_ORIGINAL.equals(kind);
    }

    /** The main tune on the page of a New Tune: labelled "This tune - BF484". */
    public boolean isThisTune() {
        return isMain() && THIS_TUNE.equals(name);
    }

    /** The hymn the Tunes card's label for this tune opens (a New Tune's own, or the one a New Tune was made for), or null. */
    public String hymnToOpen() {
        return isOriginal() ? name : isNewTuneHymn() ? sheet : null;
    }

    /** A New Tune that is a hymn of the app (sheet = its id, like "BF404"): the Tunes card's label for it opens that hymn. */
    public boolean isNewTuneHymn() {
        return isNewTune() && sheet != null && sheet.matches("[A-Z]+\\d+");
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof HymnTune)) return false;
        HymnTune that = (HymnTune) o;
        return ord == that.ord && Objects.equals(sheet, that.sheet) && Objects.equals(kind, that.kind);
    }

    @Override
    public int hashCode() {
        return Objects.hash(sheet, kind, ord);
    }
}
