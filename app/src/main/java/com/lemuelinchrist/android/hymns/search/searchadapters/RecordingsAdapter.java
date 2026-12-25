package com.lemuelinchrist.android.hymns.search.searchadapters;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.StyleSpan;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.ColorUtils;
import androidx.recyclerview.widget.RecyclerView;

import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudCatalog;
import com.lemuelinchrist.android.hymns.search.SearchText;
import com.lemuelinchrist.android.hymns.style.BookColors;
import com.lemuelinchrist.android.hymns.style.ScriptFont;
import com.lemuelinchrist.android.hymns.utils.Texts;

import java.util.ArrayList;
import java.util.List;

/**
 * RecyclerView adapter for the Recordings tab: displays section headers, SoundCloud albums, SoundCloud accounts,
 * and individual sung SoundCloud recordings (with book-coloured hymn pills).
 */
public class RecordingsAdapter extends RecyclerView.Adapter<RecyclerView.ViewHolder> {

    private static final int TYPE_SECTION = 0;
    private static final int TYPE_ALBUM = 1;
    private static final int TYPE_ACCOUNT = 2;
    private static final int TYPE_TRACK = 3;

    private static final int SOUNDCLOUD_ORANGE = 0xFFFF5500;

    public interface Listener {
        void onOpenAlbum(SoundCloudCatalog.Album album);

        void onPlayAlbum(SoundCloudCatalog.Album album);

        void onOpenAccount(SoundCloudCatalog.Account account);

        void onPlayAccount(SoundCloudCatalog.Account account);

        void onPlayTrack(SoundCloudCatalog.Entry entry);
    }

    public static final class Section {
        final String title;
        final int count;

        public Section(String title, int count) {
            this.title = title;
            this.count = count;
        }
    }

    public static final class TrackRow {
        final SoundCloudCatalog.Entry entry;
        @Nullable final String subtitle;

        public TrackRow(SoundCloudCatalog.Entry entry, @Nullable String subtitle) {
            this.entry = entry;
            this.subtitle = subtitle;
        }
    }

    private final Context context;
    private final Listener listener;
    private final List<Object> items = new ArrayList<>();
    private String[] queryTokens = new String[0];

    public RecordingsAdapter(Context context, Listener listener) {
        this.context = context;
        this.listener = listener;
    }

    public void setItems(List<Object> next, @Nullable String query) {
        items.clear();
        if (next != null) items.addAll(next);
        String norm = SearchText.norm(query);
        queryTokens = norm.isEmpty() ? new String[0] : norm.split(" ");
        notifyDataSetChanged();
    }

    @Override
    public int getItemViewType(int position) {
        Object o = items.get(position);
        if (o instanceof Section) return TYPE_SECTION;
        if (o instanceof SoundCloudCatalog.Album) return TYPE_ALBUM;
        if (o instanceof SoundCloudCatalog.Account) return TYPE_ACCOUNT;
        return TYPE_TRACK;
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    @NonNull
    @Override
    public RecyclerView.ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        LayoutInflater inflater = LayoutInflater.from(context);
        if (viewType == TYPE_SECTION) {
            return new SectionHolder(inflater.inflate(R.layout.recording_section_header, parent, false));
        }
        if (viewType == TYPE_TRACK) {
            return new TrackHolder(inflater.inflate(R.layout.recording_track_row, parent, false));
        }
        return new CollectionHolder(inflater.inflate(R.layout.recording_collection_row, parent, false));
    }

    @Override
    public void onBindViewHolder(@NonNull RecyclerView.ViewHolder holder, int position) {
        Object o = items.get(position);
        if (holder instanceof SectionHolder) {
            Section s = (Section) o;
            SectionHolder h = (SectionHolder) holder;
            h.title.setText(s.title);
            h.count.setText(String.valueOf(s.count));
        } else if (holder instanceof CollectionHolder) {
            CollectionHolder h = (CollectionHolder) holder;
            int teal = ContextCompat.getColor(context, R.color.choice_on);
            if (o instanceof SoundCloudCatalog.Album) {
                SoundCloudCatalog.Album album = (SoundCloudCatalog.Album) o;
                h.icon.setImageResource(R.drawable.ic_album_24dp);
                h.icon.setImageTintList(ColorStateList.valueOf(teal));
                h.iconBox.getBackground().mutate().setTint(ColorUtils.setAlphaComponent(teal, 30));
                h.title.setText(highlight(album.name));
                String songs = Texts.quantity(context, R.plurals.recordings_song_count, album.trackCount(), album.trackCount());
                String sub = album.displayArtist.isEmpty() ? songs
                        : context.getString(R.string.recordings_meta_pair, album.displayArtist, songs);
                h.subtitle.setText(highlight(sub));
                h.quickPlay.setImageTintList(ColorStateList.valueOf(teal));
                h.quickPlay.setContentDescription(context.getString(R.string.recordings_shuffle_album_desc, album.name));
                h.rowContent.setOnClickListener(v -> listener.onOpenAlbum(album));
                h.quickPlay.setOnClickListener(v -> listener.onPlayAlbum(album));
            } else {
                SoundCloudCatalog.Account account = (SoundCloudCatalog.Account) o;
                h.icon.setImageResource(R.drawable.ic_set_soundcloud);
                h.icon.setImageTintList(ColorStateList.valueOf(SOUNDCLOUD_ORANGE));
                h.iconBox.getBackground().mutate().setTint(ColorUtils.setAlphaComponent(SOUNDCLOUD_ORANGE, 28));
                h.title.setText(highlight(account.displayName()));
                String songs = Texts.quantity(context, R.plurals.recordings_song_count, account.trackCount(), account.trackCount());
                String sub;
                if (!account.albums.isEmpty()) {
                    String albumsText = Texts.quantity(context, R.plurals.recordings_album_count, account.albums.size(), account.albums.size());
                    sub = context.getString(R.string.recordings_meta_pair, albumsText, songs);
                } else {
                    sub = songs;
                }
                h.subtitle.setText(sub);
                h.quickPlay.setImageTintList(ColorStateList.valueOf(teal));
                h.quickPlay.setContentDescription(context.getString(R.string.recordings_shuffle_account_desc, account.displayName()));
                h.rowContent.setOnClickListener(v -> listener.onOpenAccount(account));
                h.quickPlay.setOnClickListener(v -> listener.onPlayAccount(account));
            }
        } else {
            TrackRow row = (TrackRow) o;
            SoundCloudCatalog.Entry entry = row.entry;
            TrackHolder h = (TrackHolder) holder;
            String hymnId = entry.firstHymn();
            h.pill.setText(hymnId);
            HymnGroup group = groupOf(hymnId);
            int pillColor = group != null ? BookColors.dayColor(context, group) : ContextCompat.getColor(context, R.color.choice_off);
            h.pill.getBackground().mutate().setTint(pillColor);
            h.title.setText(highlight(entry.title));
            ScriptFont.apply(h.title, hymnId);
            if (row.subtitle != null && !row.subtitle.isEmpty()) {
                h.subtitle.setText(highlight(row.subtitle));
                h.subtitle.setVisibility(View.VISIBLE);
            } else {
                h.subtitle.setVisibility(View.GONE);
            }
            h.itemView.setOnClickListener(v -> listener.onPlayTrack(entry));
        }
    }

    private CharSequence highlight(String text) {
        if (text == null || text.isEmpty() || queryTokens.length == 0) return text == null ? "" : text;
        String folded = SearchText.fold(text);
        SpannableStringBuilder sb = new SpannableStringBuilder(text);
        for (String token : queryTokens) {
            if (token.isEmpty()) continue;
            int idx = 0;
            while ((idx = folded.indexOf(token, idx)) >= 0) {
                int end = Math.min(text.length(), idx + token.length());
                sb.setSpan(new StyleSpan(Typeface.BOLD), idx, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                idx = end;
            }
        }
        return sb;
    }

    private static HymnGroup groupOf(String hymnId) {
        try {
            return HymnGroup.getHymnGroupFromID(hymnId);
        } catch (Exception e) {
            return null;
        }
    }

    static final class SectionHolder extends RecyclerView.ViewHolder {
        final TextView title, count;

        SectionHolder(View view) {
            super(view);
            title = view.findViewById(R.id.recordingSectionTitle);
            count = view.findViewById(R.id.recordingSectionCount);
        }
    }

    static final class CollectionHolder extends RecyclerView.ViewHolder {
        final View rowContent;
        final FrameLayout iconBox;
        final ImageView icon;
        final TextView title, subtitle;
        final ImageButton quickPlay;

        CollectionHolder(View view) {
            super(view);
            rowContent = view.findViewById(R.id.recordingRowContent);
            iconBox = view.findViewById(R.id.recordingIconBox);
            icon = view.findViewById(R.id.recordingIcon);
            title = view.findViewById(R.id.recordingTitle);
            subtitle = view.findViewById(R.id.recordingSubtitle);
            quickPlay = view.findViewById(R.id.recordingQuickPlay);
        }
    }

    static final class TrackHolder extends RecyclerView.ViewHolder {
        final TextView pill, title, subtitle;

        TrackHolder(View view) {
            super(view);
            pill = view.findViewById(R.id.recordingHymnPill);
            title = view.findViewById(R.id.recordingTrackTitle);
            subtitle = view.findViewById(R.id.recordingTrackSub);
        }
    }
}
