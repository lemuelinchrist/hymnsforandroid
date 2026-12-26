package com.lemuelinchrist.android.hymns.content.soundcloud;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.Notification;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import androidx.test.core.app.ApplicationProvider;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowNetworkCapabilities;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** The notification of the SoundCloud recordings: its buttons, and Next. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class SoundCloudServiceTest {
    private SoundCloudPlayer player;
    private ServiceController<SoundCloudService> service;

    @Before
    public void play() {
        Context context = ApplicationProvider.getApplicationContext();
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        NetworkCapabilities online = ShadowNetworkCapabilities.newInstance();
        Shadows.shadowOf(online).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        Shadows.shadowOf(cm).setNetworkCapabilities(cm.getActiveNetwork(), online);
        player = SoundCloudPlayer.get(context);
        List<SoundCloudPlayer.Track> tracks = new ArrayList<>();
        for (int i = 1; i <= 2; i++) {
            tracks.add(new SoundCloudPlayer.Track("https://soundcloud.com/x/" + i, Collections.singletonList("E" + i), "Song " + i, "x"));
        }
        assertTrue(player.play(tracks, "Album", "x"));
        service = Robolectric.buildService(SoundCloudService.class).create().startCommand(0, 1);
    }

    @After
    public void close() {
        player.close();
        service.destroy();
    }

    private List<String> buttons() {
        List<String> titles = new ArrayList<>();
        for (Notification.Action a : Shadows.shadowOf(service.get()).getLastForegroundNotification().actions) titles.add(a.title.toString());
        return titles;
    }

    @Test
    public void nextPlaysTheNextAndIsGoneOnTheLast() {
        assertEquals(List.of("Pause", "Next", "Close the player"), buttons());
        service.get().onStartCommand(new Intent(SoundCloudService.ACTION_NEXT), 0, 2);
        assertEquals("Song 2", player.getTitle());
        assertTrue("it plays on", player.isSounding());
        assertEquals(List.of("Pause", "Close the player"), buttons());
        assertFalse(player.hasNext());
    }

    @Test
    public void nextWithNoNetworkDoesNotWaitForever() {
        assertTrue("the first one loads", player.isSounding());
        ConnectivityManager cm = (ConnectivityManager) ApplicationProvider.getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        Shadows.shadowOf(cm).setNetworkCapabilities(cm.getActiveNetwork(), ShadowNetworkCapabilities.newInstance());
        player.next();
        assertFalse("nothing is on its way", player.isSounding());
        assertEquals(List.of("Play", "Next", "Close the player"), buttons());
    }

    @Test
    public void nextAfterAPausePlays() {
        player.pause();
        assertEquals(List.of("Play", "Next", "Close the player"), buttons());
        service.get().onStartCommand(new Intent(SoundCloudService.ACTION_NEXT), 0, 2);
        assertEquals("Song 2", player.getTitle());
        assertTrue(player.isSounding());
    }
}
