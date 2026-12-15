package io.github.ethanslsj.sujian;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.UUID;

/** Both local pages share private storage. Only a visible, eligible page listens. */
final class ClipboardHistory {
    private static final int LIMIT = 50, PIN_LIMIT = 5, MAX_LENGTH = 4096;
    private static final long DAY = 24L * 60 * 60 * 1000;
    private final SharedPreferences store;
    private final ClipboardManager manager;
    private final Listener listener;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable expire = this::refresh;
    private final ClipboardManager.OnPrimaryClipChangedListener changed = () -> capture(true);
    private boolean active, restricted, opened, listening;
    private String notice = "";

    interface Listener { void update(JSONObject data); }

    ClipboardHistory(Context context, Listener listener) {
        store = context.getSharedPreferences("clipboard", Context.MODE_PRIVATE);
        manager = context.getSystemService(ClipboardManager.class);
        this.listener = listener;
    }

    private boolean enabled() { return store.getBoolean("enabled", false); }

    // A clip copied during private input must not be imported on the next ordinary field.
    private void skipPrivateCopies() {
        if (restricted) store.edit().putLong("ignoreThrough", System.currentTimeMillis()).apply();
    }

    void leave() {
        skipPrivateCopies();
        active = restricted = opened = false;
        notice = "";
        handler.removeCallbacks(expire);
        listen(false);
    }

    void configure(boolean allowed, boolean open) {
        configure(allowed, open, false);
    }

    void configure(boolean allowed, boolean open, boolean pauseCapture) {
        if (allowed && !pauseCapture) skipPrivateCopies();
        restricted = !allowed || pauseCapture;
        active = allowed;
        opened = allowed && open;
        handler.removeCallbacks(expire);
        listen(active && !restricted && enabled());
        if (listening) capture(false);
        refresh();
    }

    private void listen(boolean on) {
        if (manager == null || on == listening) return;
        try {
            if (on) manager.addPrimaryClipChangedListener(changed);
            else manager.removePrimaryClipChangedListener(changed);
            listening = on;
        } catch (RuntimeException unavailable) { notice = "系统剪贴板暂不可用"; }
    }

    private static boolean readable(ClipDescription description) {
        if (description == null) return false;
        PersistableBundle flags = description.getExtras();
        // ClipDescription.EXTRA_IS_SENSITIVE also works on older systems via its literal key.
        if (flags != null && flags.getBoolean("android.content.extra.IS_SENSITIVE", false)) return false;
        return description.hasMimeType(ClipDescription.MIMETYPE_TEXT_PLAIN)
            || description.hasMimeType(ClipDescription.MIMETYPE_TEXT_HTML);
    }

    private boolean fresh(ClipDescription description, boolean event) {
        if (!readable(description)) return false;
        long copied = description.getTimestamp();
        // On systems without timestamps, only accept a change witnessed in this session.
        return copied <= 0 ? event : copied > store.getLong("ignoreThrough", 0)
            && copied != store.getLong("seen", 0) && copied > System.currentTimeMillis() - DAY;
    }

    private void capture(boolean event) {
        if (!active || !listening || !enabled()) return;
        try {
            if (!fresh(manager.getPrimaryClipDescription(), event)) return;
            ClipData clip = manager.getPrimaryClip();
            if (clip == null || clip.getItemCount() != 1 || !fresh(clip.getDescription(), event)) return;
            ClipData.Item item = clip.getItemAt(0);
            if (item.getUri() != null || item.getIntent() != null) return;
            CharSequence value = item.getText(); // Never resolve URIs or coerce styled data.
            if (value == null) return;
            long stamp = clip.getDescription().getTimestamp();
            SharedPreferences.Editor edit = store.edit().putLong("seen", stamp);
            notice = "";
            if (value.length() > MAX_LENGTH) notice = "已跳过超过 4096 字符的内容";
            else if (value.toString().codePoints().anyMatch(c -> !Character.isWhitespace(c) && !Character.isSpaceChar(c))) {
                ArrayList<JSONObject> entries = read();
                String text = value.toString();
                JSONObject entry = null;
                for (JSONObject old : entries) if (old.optString("text").equals(text)) { entry = old; break; }
                if (entry != null) entries.remove(entry);
                else entry = new JSONObject().put("key", UUID.randomUUID().toString()).put("text", text).put("pinned", false);
                entry.put("time", stamp > 0 ? stamp : System.currentTimeMillis());
                entries.add(0, entry);
                save(entries, edit);
            }
            edit.apply();
        } catch (RuntimeException | JSONException unavailable) { notice = "系统剪贴板暂不可用"; }
        if (event) refresh();
    }

    private ArrayList<JSONObject> read() {
        ArrayList<JSONObject> entries = new ArrayList<>();
        try {
            JSONArray stored = new JSONArray(store.getString("items", "[]"));
            long cutoff = System.currentTimeMillis() - DAY;
            for (int i = 0; i < stored.length() && entries.size() < LIMIT; i++) {
                JSONObject entry = stored.optJSONObject(i);
                if (entry != null && entry.has("key") && !entry.optString("text").isEmpty()
                    && entry.optString("text").length() <= MAX_LENGTH && (entry.optBoolean("pinned") || entry.optLong("time") > cutoff)) entries.add(entry);
            }
            if (entries.size() != stored.length() || store.getLong("expires", Long.MAX_VALUE) <= cutoff + DAY) {
                save(entries, store.edit()).apply();
            }
        } catch (JSONException invalid) { store.edit().remove("items").remove("expires").apply(); }
        return entries;
    }

    private SharedPreferences.Editor save(ArrayList<JSONObject> entries, SharedPreferences.Editor edit) {
        entries.sort((a, b) -> Boolean.compare(b.optBoolean("pinned"), a.optBoolean("pinned")));
        while (entries.size() > LIMIT) entries.remove(entries.size() - 1);
        long next = Long.MAX_VALUE;
        for (JSONObject item : entries) if (!item.optBoolean("pinned")) next = Math.min(next, item.optLong("time") + DAY);
        return edit.putLong("expires", next).putString("items", new JSONArray(entries).toString());
    }

    void command(JSONObject request) throws JSONException {
        if (!active || !opened) return;
        String action = request.optString("action");
        notice = "";
        if (action.equals("enable")) {
            store.edit().putBoolean("enabled", true).apply();
            configure(true, true, restricted);
            return;
        }
        if (!enabled()) return;
        if (action.equals("paste")) {
            String key = request.optString("key");
            for (JSONObject item : read()) if (item.optString("key").equals(key)) {
                listener.update(new JSONObject().put("paste", item.getString("text")));
                return;
            }
        } else if (action.equals("clear") || action.equals("disable")) {
            boolean keep = action.equals("clear");
            store.edit().remove("items").remove("expires").putBoolean("enabled", keep).putLong("ignoreThrough", System.currentTimeMillis()).apply();
            if (!keep) listen(false);
        } else if (action.equals("delete") || action.equals("pin")) {
            ArrayList<JSONObject> entries = read();
            int pinned = 0;
            for (JSONObject item : entries) if (item.optBoolean("pinned")) pinned++;
            for (int i = 0; i < entries.size(); i++) {
                JSONObject item = entries.get(i);
                if (!item.optString("key").equals(request.optString("key"))) continue;
                if (action.equals("delete")) entries.remove(i);
                else if (!item.optBoolean("pinned") && pinned >= PIN_LIMIT) notice = "最多固定 5 条";
                else {
                    item.put("pinned", !item.optBoolean("pinned")).put("time", System.currentTimeMillis());
                    entries.remove(i);
                    entries.add(0, item);
                }
                save(entries, store.edit()).apply();
                break;
            }
        }
        refresh();
    }

    String text(String key) {
        if (!active || !opened || !enabled()) return null;
        for (JSONObject item : read()) if (item.optString("key").equals(key)) return item.optString("text");
        return null;
    }

    private void refresh() {
        if (!active) return;
        handler.removeCallbacks(expire);
        // Purge on the next eligible session even when the sheet stays closed.
        // For normal keystrokes there is no need to deserialize the history.
        ArrayList<JSONObject> items = new ArrayList<>();
        if (enabled()) {
            if (opened || store.getLong("expires", Long.MAX_VALUE) <= System.currentTimeMillis()) items = read();
            long next = store.getLong("expires", Long.MAX_VALUE);
            if (next < Long.MAX_VALUE) handler.postDelayed(expire, Math.max(1, next - System.currentTimeMillis()));
        }
        if (!opened) return;
        try {
            listener.update(new JSONObject().put("enabled", enabled()).put("items", new JSONArray(items)).put("notice", notice));
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }
}
