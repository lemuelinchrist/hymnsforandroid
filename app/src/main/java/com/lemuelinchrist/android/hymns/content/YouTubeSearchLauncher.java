package com.lemuelinchrist.android.hymns.content;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Log;
import android.widget.Toast;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.entities.Hymn;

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
        launch(hymn, "https://www.youtube.com/results?search_query=");
    }

    /** Searches SoundCloud for the hymn, with the same words as the YouTube search. */
    public void launchSoundCloud(Hymn hymn) {
        launch(hymn, "https://soundcloud.com/search/sounds?q=");
    }

    private void launch(Hymn hymn, String searchUrl) {
        String search = searchFor(hymn.getGroup(), hymn.getNo(), hymn.getFirstStanzaLine(), hymn.getFirstChorusLine());

        Log.i(this.getClass().getName(),"Searching for: " + search);
        String url = searchUrl + getOnlyStrings(search).trim().replaceAll(" ","+");
        Log.i(this.getClass().getName(),"Converting search to URL: " + url);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setData(Uri.parse(url));
        try {
            context.startActivity(i);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(context, context.getString(R.string.about_no_browser, url), Toast.LENGTH_LONG).show();
        }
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
        // letters only: [^a-z A-Z]
        Pattern pattern = Pattern.compile("[\\+\\.;!\"\':,]");
        Matcher matcher = pattern.matcher(s);
        String number = matcher.replaceAll("");
        return number;
    }
}
