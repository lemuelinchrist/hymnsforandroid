package com.lemuelinchrist.android.hymns;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.Test;

/**
 * Checks of assets/sheetLyrics (the words of a hymn or translation under a shared tune sheet):
 * <ul>
 *   <li>Every file is named with its book's <b>current</b> code (so a code rename like FY -> FRY never orphans files).</li>
 *   <li>Every note xml:id in {@code syl} exists in {@code assets/sheetMei/<parent>.mei}, and every verse-1 syllabled
 *       note of that sheet is covered in {@code syl} (either with a syllable or 0 for a held note), so sheet rewrites
 *       never silently break words files or leak the head hymn's words.</li>
 * </ul>
 */
public class SheetLyricsFilesTest {

    private static final Pattern PARENT_FIELD = Pattern.compile("\"parent\"\\s*:\\s*\"([^\"]+)\"");
    private static final Pattern NOTE_TAG = Pattern.compile(
            "<note\\b([^>]*?)(?:/>|>(.*?)</note>)", Pattern.DOTALL);
    private static final Pattern XML_ID = Pattern.compile("xml:id=\"([^\"]+)\"");
    private static final Pattern VERSE_1 = Pattern.compile(
            "<verse\\b[^>]*\\bn=\"1\"[^>]*>.*?</verse>", Pattern.DOTALL);

    @Test
    public void everyFileIsNamedWithACurrentBookCode() {
        File dir = new File("src/main/assets/sheetLyrics");
        File[] files = dir.listFiles((d, name) -> name.endsWith(".json"));
        assertTrue("sheetLyrics folder not found at " + dir.getAbsolutePath(), files != null && files.length > 0);
        List<String> wrong = new ArrayList<>();
        for (File file : files) {
            String id = file.getName().replace(".json", "");
            if (!id.equals(HymnGroup.currentId(id))) wrong.add(id + " (now " + HymnGroup.currentId(id) + ")");
            else if (HymnGroup.currentCode(id.replaceAll("[0-9]+$", "")) == null) wrong.add(id + " (no such book)");
        }
        assertEquals("files named with an old or unknown book code: " + wrong, 0, wrong.size());
    }

    @Test
    public void everyLyricsFileMatchesItsSheetNotes() throws IOException {
        File lyricsDir = new File("src/main/assets/sheetLyrics");
        File meiDir = new File("src/main/assets/sheetMei");
        File[] files = lyricsDir.listFiles((d, name) -> name.endsWith(".json"));
        assertTrue("sheetLyrics folder not found at " + lyricsDir.getAbsolutePath(), files != null && files.length > 0);

        Map<String, SheetNotes> cache = new HashMap<>();
        List<String> problems = new ArrayList<>();

        for (File file : files) {
            String json = new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8);
            Matcher pm = PARENT_FIELD.matcher(json);
            if (!pm.find()) {
                problems.add(file.getName() + ": missing parent");
                continue;
            }
            String parent = pm.group(1);
            SheetNotes notes = cache.get(parent);
            if (notes == null && !cache.containsKey(parent)) {
                File mei = new File(meiDir, parent + ".mei");
                notes = mei.isFile() ? scanMei(mei) : null;
                cache.put(parent, notes);
            }
            if (notes == null) {
                problems.add(file.getName() + ": missing sheet " + parent + ".mei");
                continue;
            }
            Set<String> sylIds = extractObjectKeys(json, "\"syl\"");
            if (sylIds == null) {
                problems.add(file.getName() + ": missing syl object");
                continue;
            }
            List<String> unknown = new ArrayList<>();
            for (String nid : sylIds) {
                if (!notes.allNoteIds.contains(nid)) unknown.add(nid);
            }
            List<String> uncovered = new ArrayList<>();
            for (String nid : notes.syllabledNoteIds) {
                if (!sylIds.contains(nid)) uncovered.add(nid);
            }
            if (!unknown.isEmpty() || !uncovered.isEmpty()) {
                problems.add(file.getName() + " -> " + parent
                        + (unknown.isEmpty() ? "" : " unknown=" + unknown.size() + unknown.subList(0, Math.min(3, unknown.size())))
                        + (uncovered.isEmpty() ? "" : " uncovered=" + uncovered.size() + uncovered.subList(0, Math.min(3, uncovered.size()))));
            }
        }
        assertEquals("sheetLyrics / sheetMei note-id mismatches (" + problems.size() + "): "
                + problems.subList(0, Math.min(15, problems.size())), 0, problems.size());
    }

    private static class SheetNotes {
        final Set<String> allNoteIds = new HashSet<>();
        final Set<String> syllabledNoteIds = new HashSet<>();
    }

    private static SheetNotes scanMei(File mei) throws IOException {
        String xml = new String(Files.readAllBytes(mei.toPath()), StandardCharsets.UTF_8);
        SheetNotes out = new SheetNotes();
        Matcher nm = NOTE_TAG.matcher(xml);
        while (nm.find()) {
            Matcher idm = XML_ID.matcher(nm.group(1));
            if (!idm.find()) continue;
            String nid = idm.group(1);
            out.allNoteIds.add(nid);
            String body = nm.group(2);
            if (body != null) {
                Matcher vm = VERSE_1.matcher(body);
                if (vm.find() && vm.group(0).contains("<syl")) {
                    out.syllabledNoteIds.add(nid);
                }
            }
        }
        return out;
    }

    /** Extracts top-level string keys of a named JSON object field (e.g. {@code "syl": {...}}). */
    private static Set<String> extractObjectKeys(String json, String fieldToken) {
        int idx = json.indexOf(fieldToken);
        if (idx < 0) return null;
        int i = json.indexOf('{', idx + fieldToken.length());
        if (i < 0) return null;
        Set<String> keys = new HashSet<>();
        int depth = 0;
        int len = json.length();
        boolean expectKey = true;
        for (; i < len; i++) {
            char c = json.charAt(i);
            if (c == '"') {
                int start = i + 1;
                i++;
                while (i < len) {
                    char ch = json.charAt(i);
                    if (ch == '\\') { i += 2; continue; }
                    if (ch == '"') break;
                    i++;
                }
                if (depth == 1 && expectKey) {
                    keys.add(json.substring(start, i));
                    expectKey = false;
                }
            } else if (c == '{' || c == '[') {
                depth++;
                if (depth == 1) expectKey = true;
            } else if (c == '}' || c == ']') {
                depth--;
                if (depth == 0) return keys;
            } else if (c == ',' && depth == 1) {
                expectKey = true;
            }
        }
        return keys;
    }
}
