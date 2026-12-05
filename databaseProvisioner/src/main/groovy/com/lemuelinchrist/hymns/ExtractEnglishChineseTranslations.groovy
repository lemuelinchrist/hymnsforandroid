package com.lemuelinchrist.hymns

import com.lemuelinchrist.hymns.lib.Constants
import com.lemuelinchrist.hymns.lib.Dao
import com.lemuelinchrist.hymns.lib.HymnalNetExtractor
import com.lemuelinchrist.hymns.lib.beans.HymnsEntity
import org.jsoup.nodes.Document
import org.jsoup.nodes.Element

/**
 * Extracts English translations of Chinese hymns from hymnal.net (/en/hymn/h/<n>) that have no English version
 * anywhere in our database yet (174 hymns: h/5001, h/6xxx, h/7002, h/8xxx, h/9xxx).
 *
 * - Lyrics + metadata only (downloadResources = false): Chinese parents (C/CS) already have .mei sheets.
 * - Keeps hymnal.net's exact number under the E group (e.g. E6017, E8015, E7002, E9002).
 * - Points parent_hymn to the Chinese counterpart (CS<n-6000> or C<n-8000>) when present in DB, and adds
 *   reciprocal related links.
 * - Resumable: skips any E<n> already in hymns.sqlite.
 * - Polite rate limit: 30 seconds pause between songs.
 *
 * Usage (WSL with Linux JDK):
 *   JAVA_HOME=/home/lemue/.jdk ./gradlew :databaseProvisioner:runExtractEnglishChineseTranslations
 *   JAVA_HOME=/home/lemue/.jdk ./gradlew :databaseProvisioner:runExtractEnglishChineseTranslations -Pkeys=6017,8015
 *   JAVA_HOME=/home/lemue/.jdk ./gradlew :databaseProvisioner:runExtractEnglishChineseTranslations -Plimit=10
 */
class ExtractEnglishChineseTranslations {
    static final long PAUSE_MS = 30_000L

    static final List<Integer> ALL_TARGETS = [
        5001, 6017, 6104, 6114, 6117, 6119, 6123, 6126, 6203, 6205, 6213, 6222,
        6224, 6239, 6240, 6242, 6244, 6304, 6309, 6311, 6313, 6411, 6413, 6420,
        6429, 6454, 6459, 6461, 6465, 6466, 6467, 6510, 6517, 6522, 6526, 6531,
        6601, 6602, 6607, 6704, 6705, 6707, 6708, 6746, 6748, 6751, 6805, 6807,
        6808, 6819, 6822, 6823, 6824, 6827, 6829, 6830, 6837, 6838, 6839, 6844,
        6848, 6864, 6871, 6874, 6875, 6903, 7002, 8015, 8017, 8028, 8039, 8043,
        8047, 8067, 8071, 8086, 8089, 8090, 8103, 8107, 8111, 8127, 8128, 8132,
        8137, 8174, 8182, 8183, 8188, 8189, 8191, 8195, 8198, 8199, 8205, 8206,
        8212, 8239, 8243, 8245, 8255, 8261, 8273, 8283, 8293, 8310, 8315, 8316,
        8319, 8326, 8327, 8329, 8347, 8352, 8353, 8360, 8380, 8385, 8392, 8393,
        8413, 8421, 8430, 8432, 8438, 8439, 8442, 8444, 8450, 8463, 8474, 8485,
        8488, 8490, 8511, 8512, 8518, 8519, 8548, 8570, 8577, 8617, 8619, 8620,
        8623, 8625, 8635, 8649, 8651, 8652, 8660, 8661, 8678, 8689, 8690, 8691,
        8697, 8710, 8712, 8713, 8714, 8715, 8716, 8734, 8736, 8744, 8753, 8757,
        8761, 8762, 8770, 9002, 9006, 9007
    ]

    static String chineseParentOf(int n) {
        if (n >= 6000 && n < 8000) return "CS" + (n - 6000)
        if (n >= 8000 && n < 10000) return "C" + (n - 8000)
        return null
    }

    static String normText(String s) {
        if (s == null) return ""
        return s.toLowerCase().replaceAll("[^a-z0-9]+", " ").trim()
    }

    static boolean isExpectedPage(Document doc, int n) {
        Element canonical = doc.selectFirst("link[rel=canonical]")
        String href = canonical != null ? canonical.attr("href").trim() : ""
        boolean canonicalOk = href.endsWith("/en/hymn/h/" + n)
        String title = doc.title() ?: ""
        boolean titleOk = (title =~ /\bHymns\s+${n}\b/).find()
        return canonicalOk && titleOk
    }

    static String distinctTitle(Document doc, String firstStanzaLine) {
        String rawTitle = (doc.title() ?: "").trim()
        int dash = rawTitle.lastIndexOf(" \u2013 ")
        if (dash <= 0) return null
        String pageTitle = rawTitle.substring(0, dash).trim()
        if (pageTitle.isEmpty()) return null
        String nt = normText(pageTitle)
        String nf = normText(firstStanzaLine)
        if (nt.isEmpty() || nf.isEmpty()) return null
        if (nt == nf || nf.startsWith(nt) || nt.startsWith(nf)) return null
        return pageTitle
    }

    static void main(String[] args) {
        String keysArg = (args.length > 0 && args[0] != null) ? args[0].trim() : ""
        String limitArg = (args.length > 1 && args[1] != null) ? args[1].trim() : ""

        List<Integer> targets = keysArg.isEmpty()
                ? ALL_TARGETS
                : keysArg.split(",").collect { it.trim() }.findAll { !it.isEmpty() }.collect { Integer.parseInt(it) }
        int limit = limitArg.isEmpty() ? Integer.MAX_VALUE : Integer.parseInt(limitArg)

        Dao dao = new Dao()
        int saved = 0
        int skipped = 0
        List<String> failed = []

        // Filter out already-saved IDs up front so we know when to skip the trailing sleep
        List<Integer> pending = []
        for (int n : targets) {
            String id = "E" + n
            if (dao.find(id) != null) {
                println "SKIP ${id} (already in DB)"
                skipped++
            } else {
                pending.add(n)
            }
        }
        if (pending.size() > limit) {
            pending = pending.subList(0, limit)
        }
        println "To extract: ${pending.size()} (skipped ${skipped} already in DB)"

        for (int i = 0; i < pending.size(); i++) {
            int n = pending[i]
            String id = "E" + n
            String url = Constants.HYMNAL_NET_HYMNS + n
            println "[${i + 1}/${pending.size()}] Fetching ${id} from ${url} ..."

            Document doc = null
            for (int attempt = 1; attempt <= 2; attempt++) {
                try {
                    Document candidate = HymnalNetExtractor.fetchDocument(url)
                    if (isExpectedPage(candidate, n)) {
                        doc = candidate
                        break
                    } else {
                        println "  WARNING attempt ${attempt}: decoy/unexpected page for ${id} (title='${candidate.title()}', canonical='${candidate.selectFirst("link[rel=canonical]")?.attr("href")}')"
                    }
                } catch (Exception e) {
                    println "  WARNING attempt ${attempt} failed for ${id}: ${e.message}"
                }
                if (attempt < 2) {
                    println "  Waiting ${PAUSE_MS / 1000}s before retry..."
                    sleep(PAUSE_MS)
                }
            }

            if (doc == null) {
                println "  FAILED ${id}: could not verify genuine page"
                failed.add(id)
            } else {
                try {
                    HymnsEntity hymn = HymnalNetExtractor.convertDocumentToHymn(doc, Constants.HYMNAL_NET_HYMNS, "" + n, "E", "" + n, false)
                    if (hymn.stanzas == null || hymn.stanzas.isEmpty() || hymn.firstStanzaLine == null || hymn.firstStanzaLine.trim().isEmpty()) {
                        println "  FAILED ${id}: empty stanzas or firstStanzaLine"
                        failed.add(id)
                    } else {
                        String dt = distinctTitle(doc, hymn.firstStanzaLine)
                        if (dt != null) {
                            hymn.setTitle(dt)
                            println "  Set distinct title: ${dt}"
                        }

                        String parentId = chineseParentOf(n)
                        if (parentId != null && dao.find(parentId) != null) {
                            hymn.setParentHymn(parentId)
                            Set<String> rel = hymn.getRelated() ?: new HashSet<String>()
                            rel.add(parentId)
                            hymn.setRelated(rel)
                            println "  Linked parent_hymn=${parentId}"
                        } else {
                            println "  Note: no Chinese parent in DB for ${id} (expected ${parentId}); saving standalone"
                        }

                        dao.save(hymn)
                        saved++
                    }
                } catch (Exception e) {
                    println "  FAILED ${id}: ${e.class.simpleName}: ${e.message}"
                    e.printStackTrace()
                    failed.add(id)
                }
            }

            if (i + 1 < pending.size()) {
                sleep(PAUSE_MS)
            }
        }

        println "=== DONE === Saved: ${saved}, Skipped: ${skipped}, Failed (${failed.size()}): ${failed}"
        if (!failed.isEmpty()) {
            System.exit(1)
        }
    }
}
