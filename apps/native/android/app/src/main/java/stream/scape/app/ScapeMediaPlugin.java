package stream.scape.app;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/**
 * Bridges Scape's web player to an Android foreground media service so audio
 * keeps playing with the screen off, and exposes the lock-screen / notification
 * transport controls.
 *
 * JS: Capacitor.Plugins.ScapeMedia.start({ title, artist, album, playing })
 *     Capacitor.Plugins.ScapeMedia.update({ title, artist, album, playing })
 *     Capacitor.Plugins.ScapeMedia.stop()
 *     Capacitor.Plugins.ScapeMedia.addListener('action', ({ action }) => …)
 *     // action ∈ "play" | "pause" | "next" | "previous" | "stop"
 */
@CapacitorPlugin(
    name = "ScapeMedia",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class ScapeMediaPlugin extends Plugin {
    static final String ACTION_BROADCAST = "stream.scape.app.MEDIA_ACTION";
    static final String EXTRA_ACTION = "action";

    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            JSObject data = new JSObject();
            data.put("action", intent.getStringExtra(EXTRA_ACTION));
            notifyListeners("action", data);
        }
    };

    @Override
    public void load() {
        ContextCompat.registerReceiver(getContext(), receiver, new IntentFilter(ACTION_BROADCAST), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void handleOnDestroy() {
        try {
            getContext().unregisterReceiver(receiver);
        } catch (IllegalArgumentException ignored) {
            // not registered
        }
    }

    @PluginMethod
    public void start(PluginCall call) {
        send(call, MediaPlaybackService.CMD_START);
    }

    @PluginMethod
    public void update(PluginCall call) {
        send(call, MediaPlaybackService.CMD_UPDATE);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent i = new Intent(getContext(), MediaPlaybackService.class);
        i.setAction(MediaPlaybackService.CMD_STOP);
        getContext().startService(i);
        call.resolve();
    }

    private void send(PluginCall call, String command) {
        Intent i = new Intent(getContext(), MediaPlaybackService.class);
        i.setAction(command);
        i.putExtra("title", call.getString("title", "Scape"));
        i.putExtra("artist", call.getString("artist", ""));
        i.putExtra("album", call.getString("album", ""));
        i.putExtra("playing", call.getBoolean("playing", true));
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) getContext().startForegroundService(i);
            else getContext().startService(i);
            call.resolve();
        } catch (Exception e) {
            // Android 12+ refuses foreground starts from the background.
            call.reject("Could not start media service: " + e.getMessage());
        }
    }
}
