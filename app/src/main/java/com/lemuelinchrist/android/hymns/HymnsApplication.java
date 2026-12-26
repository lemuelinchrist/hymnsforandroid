package com.lemuelinchrist.android.hymns;

import android.app.Activity;
import android.app.Application;
import android.os.Bundle;
import androidx.preference.PreferenceManager;
import com.lemuelinchrist.android.hymns.content.YoutubeButton;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudPlayer;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudService;
import com.lemuelinchrist.android.hymns.style.Theme;

/**
 * Sets the night mode from the Theme setting before any screen opens, including the ones opened from outside the app
 * (a favorites backup file), and brings an old YouTube Button setting up to date. When no screen of the app is seen any
 * more (the app went to the background), a SoundCloud recording plays on through {@link SoundCloudService}, and pauses
 * only when that service could not start.
 */
public class HymnsApplication extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        YoutubeButton.migrateSetting(PreferenceManager.getDefaultSharedPreferences(this));
        CodeMigration.run(this, PreferenceManager.getDefaultSharedPreferences(this));
        Theme.apply(this);
        registerActivityLifecycleCallbacks(new ActivityLifecycleCallbacks() {
            private int started;   // the app's screens that are seen

            @Override
            public void onActivityStarted(Activity activity) {
                started++;
            }

            @Override
            public void onActivityStopped(Activity activity) {
                started--;
                // a screen that is only made again (a turn, a theme) is no going away
                // with its service SoundCloud plays on; without it (it could not start) Android would cut it off
                if (started <= 0 && !activity.isChangingConfigurations() && !SoundCloudService.isRunning()) SoundCloudPlayer.pauseIfActive();
            }

            @Override public void onActivityCreated(Activity activity, Bundle state) { }
            @Override public void onActivityResumed(Activity activity) { }
            @Override public void onActivityPaused(Activity activity) { }
            @Override public void onActivitySaveInstanceState(Activity activity, Bundle state) { }
            @Override public void onActivityDestroyed(Activity activity) { }
        });
    }
}
