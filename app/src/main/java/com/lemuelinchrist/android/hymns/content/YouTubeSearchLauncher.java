package com.lemuelinchrist.android.hymns.content;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.util.Log;
import android.widget.Toast;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.entities.Hymn;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Created by lcantos on 5/8/2016.
 */
public class YouTubeSearchLauncher {

    Context context;
    public YouTubeSearchLauncher(Context context) {
        this.context=context;
    }


    public void launch(Hymn hymn) {
        launch(hymn, "https://www.youtube.com/results?search_query=", false);
    }

    /**
     * Searches SoundCloud for the hymn, with the same words as the YouTube search.
     * Opens directly in the user's browser so the SoundCloud Android app does not intercept
     * the App Link and drop the search query.
     */
    public void launchSoundCloud(Hymn hymn) {
        launch(hymn, "https://soundcloud.com/search/sounds?q=", true);
    }

    private void launch(Hymn hymn, String searchUrl, boolean preferBrowser) {
        String search = searchFor(hymn.getGroup(), hymn.getNo(), hymn.getFirstStanzaLine(), hymn.getFirstChorusLine());

        Log.i(this.getClass().getName(),"Searching for: " + search);
        String url = searchUrlFor(searchUrl, search);
        Log.i(this.getClass().getName(),"Converting search to URL: " + url);
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        String browserPkg = preferBrowser ? findBrowserPackage(context.getPackageManager()) : null;
        if (browserPkg != null) {
            i.setPackage(browserPkg);
        }
        try {
            context.startActivity(i);
        } catch (ActivityNotFoundException e) {
            if (browserPkg != null) {
                i.setPackage(null);
                try {
                    context.startActivity(i);
                    return;
                } catch (ActivityNotFoundException ignored) {
                }
            }
            Toast.makeText(context, context.getString(R.string.about_no_browser, url), Toast.LENGTH_LONG).show();
        }
    }

    static String searchUrlFor(String baseUrl, String search) {
        String cleaned = getOnlyStrings(search == null ? "" : search).trim().replaceAll("\\s+", " ");
        try {
            return baseUrl + URLEncoder.encode(cleaned, "UTF-8");
        } catch (UnsupportedEncodingException e) {
            return baseUrl + cleaned.replace(" ", "+");
        }
    }

    /** Resolves the user's web browser package so SoundCloud search URLs bypass App Link interception. */
    static String findBrowserPackage(PackageManager pm) {
        if (pm == null) return null;
        Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("https://"));
        probe.addCategory(Intent.CATEGORY_BROWSABLE);
        String pkg = packageOf(pm.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY));
        if (pkg != null) return pkg;
        Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_BROWSER);
        pkg = packageOf(pm.resolveActivity(main, PackageManager.MATCH_DEFAULT_ONLY));
        if (pkg != null) return pkg;
        List<ResolveInfo> browsers = pm.queryIntentActivities(main, 0);
        if (browsers != null) {
            for (ResolveInfo ri : browsers) {
                pkg = packageOf(ri);
                if (pkg != null) return pkg;
            }
        }
        return null;
    }

    private static String packageOf(ResolveInfo ri) {
        if (ri == null || ri.activityInfo == null) return null;
        String pkg = ri.activityInfo.packageName;
        if (pkg == null || pkg.isEmpty() || "android".equals(pkg)) return null;
        return pkg;
    }

    // The saints who post recordings put the number in the title ("Hymn 313", "NS 46") and other churches' hymnals
    // number differently, so the number finds our recordings best for English hymns and New Songs. Other books keep
    // the first line and first chorus line until their videos' titles are tested.
    static String searchFor(String group, String no, String firstStanzaLine, String firstChorusLine) {
        StringBuilder search=new StringBuilder();
        String g = group == null ? "" : group.trim().toUpperCase();
        String prefix = g.equals("E") ? "Hymn " : g.equals("NS") ? "NS " : null;
        if(prefix!=null && no!=null && !no.isEmpty()) {
            search.append(prefix).append(no).append(" ");
            if(firstStanzaLine!=null) search.append(firstStanzaLine);
            return search.toString();
        }
        if(firstStanzaLine!=null && !firstStanzaLine.isEmpty()) {
            search.append(firstStanzaLine);
            search.append(" ");
        }
        if(firstChorusLine!=null && !firstChorusLine.isEmpty()) {
            search.append(firstChorusLine);
        }
        return search.toString();
    }

    private void passDirectlyToYouTube(StringBuilder search) {
        Intent intent = new Intent(Intent.ACTION_SEARCH);
        intent.setPackage("com.google.android.youtube");
        intent.putExtra("query",search.toString());
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
    }

    private static String getOnlyStrings(String s) {
        // strip punctuation like tools/web/src/app.js searchWords (marks removed, e.g. heav'n -> heavn)
        Pattern pattern = Pattern.compile("[+.;!?\"':,\u2019\uff0c\uff1b\uff1f\uff01\u3002\uff0e\u3001\u300c\u300d\u300e\u300f\u3010\u3011\u300a\u300b]");
        Matcher matcher = pattern.matcher(s);
        return matcher.replaceAll("");
    }
}
