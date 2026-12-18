package com.lemuelinchrist.android.hymns.content;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Keeps two links of one list from reading the same: when a title comes up more than once ("Saints' Singing" twice) each one
 * gets its number in list order ("Saints' Singing 1", "Saints' Singing 2"); a title that is alone stays as it is.
 * The web app does the same (tools/web/src/app.js, numberSame).
 */
final class LinkTitles {
    private LinkTitles() {
    }

    static List<String> numbered(List<String> titles) {
        Map<String, Integer> total = new HashMap<>();
        for (String t : titles) total.merge(t, 1, Integer::sum);
        Map<String, Integer> seen = new HashMap<>();
        List<String> out = new ArrayList<>(titles.size());
        for (String t : titles) {
            out.add(total.get(t) > 1 ? t + " " + seen.merge(t, 1, Integer::sum) : t);
        }
        return out;
    }
}
