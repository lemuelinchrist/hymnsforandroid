package com.lemuelinchrist.android.hymns.content.sheetmusic;

import com.lemuelinchrist.android.hymns.R;
import android.content.Intent;
import android.view.View;
import android.widget.ImageButton;
import android.widget.Toast;
import androidx.fragment.app.Fragment;
import com.lemuelinchrist.android.hymns.content.ContentComponent;
import com.lemuelinchrist.android.hymns.entities.Hymn;
import com.lemuelinchrist.android.hymns.entities.HymnTune;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.List;

/**
 * @author Lemuel Cantos
 * @since 22/2/2020
 */
public class SheetMusicButton extends ContentComponent<ImageButton> {
    private final String sheetMusicId;

    public SheetMusicButton(final Hymn hymn, Fragment parentFragment, ImageButton imageButton) {
        super(hymn,parentFragment,imageButton);
        String root = getRootMusicSheet();
        if (root == null) {
            List<HymnTune> all = hymn.getAllTunes();
            if (!all.isEmpty()) root = all.get(0).sheet;
        }
        sheetMusicId = root;
        if (sheetMusicId == null) {
            imageButton.setVisibility(View.GONE);
        }
        imageButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                logToHistory();
                launchSheetMusic();
            }
        });
    }

    public void launchSheetMusic() {
        launchSheetMusic(null);
    }

    public void launchSheetMusic(String initialSheetId) {
        String target = (initialSheetId != null && hymn.hasSheetMusic(initialSheetId)) ? initialSheetId : sheetMusicId;
        if (target != null) {
            Intent intent = new Intent(context, SheetMusicActivity.class);
            intent.putExtra("selectedHymnId", target);
            intent.putExtra("lyricsHymnId", hymn.getHymnId());   // a translation borrows its parent's sheet but may have its own lyrics
            List<HymnTune> allTunes = hymn.getAllTunes();
            if (allTunes.size() > 1) {
                intent.putExtra("tunesJson", serializeTunes(allTunes));
            }
            context.startActivity(intent);
        } else {
            Toast.makeText(context, R.string.sorry_sheet_music_not_available, Toast.LENGTH_SHORT).show();
        }
    }

    private static String serializeTunes(List<HymnTune> tunes) {
        JSONArray arr = new JSONArray();
        for (HymnTune t : tunes) {
            try {
                JSONObject o = new JSONObject();
                o.put("sheet", t.sheet);
                o.put("kind", t.kind);
                o.put("ord", t.ord);
                if (t.tune != null) o.put("tune", t.tune);
                if (t.name != null) o.put("name", t.name);
                arr.put(o);
            } catch (JSONException ignored) {
            }
        }
        return arr.toString();
    }


    private String getRootMusicSheet() {
        return hymn.getRootSheetId();
    }
}
