package io.github.ethanslsj.sujian;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.text.Html;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Both local pages share private storage. Only a visible, eligible page listens. */
final class ClipboardHistory {
    private static final int LIMIT = 50, PIN_LIMIT = 5, MAX_LENGTH = 4096, MAX_CLIP_ITEMS = 32;
    private static final long DAY = 24L * 60 * 60 * 1000;
    private static final ExecutorService WRITER = Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "sujian-clipboard-io");
        thread.setDaemon(true);
        return thread;
    });
    private static final Object WRITE_LOCK = new Object();
    private static final Set<ClipboardHistory> RESTRICTED_INSTANCES = new HashSet<>();
    private static final Set<ClipboardHistory> ACTIVE_INSTANCES = new HashSet<>();
    private static ArrayList<JSONObject> cachedEntries;
    private static long cachedExpires = Long.MAX_VALUE;
    private static long cachedSeen = Long.MIN_VALUE;
    private static long cachedIgnoreThrough = Long.MIN_VALUE;
    private static long itemsWriteSeq;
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

    private long seenStamp() {
        if (cachedSeen == Long.MIN_VALUE) cachedSeen = store.getLong("seen", 0);
        return cachedSeen;
    }

    private long ignoreThrough() {
        if (cachedIgnoreThrough == Long.MIN_VALUE) cachedIgnoreThrough = store.getLong("ignoreThrough", 0);
        return cachedIgnoreThrough;
    }

    private void setRestricted(boolean value) {
        restricted = value;
        if (value) RESTRICTED_INSTANCES.add(this);
        else RESTRICTED_INSTANCES.remove(this);
    }

    // A clip copied during private input must not be imported on the next ordinary field.
    private void skipPrivateCopies() {
        if (!restricted) return;
        long now = Math.max(ignoreThrough(), System.currentTimeMillis());
        cachedIgnoreThrough = now;
        store.edit().putLong("ignoreThrough", now).apply();
    }

    /** Mark an active private input field (password, PIN, no-personalized-learning, or incognito). */
    void enterPrivate() {
        setRestricted(true);
        ACTIVE_INSTANCES.remove(this);
        active = false;
        opened = false;
        notice = "";
        handler.removeCallbacks(expire);
        listen(false);
    }

    /** Detach input view without dropping private-field restriction when the editor still holds focus. */
    void deactivateView(boolean keepRestricted) {
        skipPrivateCopies();
        setRestricted(keepRestricted);
        ACTIVE_INSTANCES.remove(this);
        active = opened = false;
        notice = "";
        handler.removeCallbacks(expire);
        listen(false);
    }

    void leave() {
        deactivateView(false);
    }

    void configure(boolean allowed, boolean open) {
        configure(allowed, open, false, !allowed);
    }

    void configure(boolean allowed, boolean open, boolean pauseCapture) {
        configure(allowed, open, pauseCapture, !allowed || pauseCapture);
    }

    void configure(boolean allowed, boolean open, boolean pauseCapture, boolean privateSession) {
        if (!privateSession) skipPrivateCopies();
        setRestricted(privateSession);
        active = allowed;
        opened = allowed && open;
        if (active) ACTIVE_INSTANCES.add(this);
        else ACTIVE_INSTANCES.remove(this);
        handler.removeCallbacks(expire);
        listen(active && !restricted && enabled());
        if (listening) capture(false);
        refresh();
    }

    /** Retry clipboard capture once window focus or IME visibility is settled (Android 10+). */
    void sync() {
        if (!active || restricted || !enabled()) return;
        listen(true);
        if (listening && capture(false)) refresh();
    }

    private void listen(boolean on) {
        if (manager == null || on == listening) return;
        try {
            if (on) manager.addPrimaryClipChangedListener(changed);
            else manager.removePrimaryClipChangedListener(changed);
            listening = on;
        } catch (RuntimeException unavailable) { notice = "系统剪贴板暂不可用"; }
    }

    private static boolean hasTextMime(ClipDescription description) {
        if (description.hasMimeType(ClipDescription.MIMETYPE_TEXT_PLAIN)
            || description.hasMimeType(ClipDescription.MIMETYPE_TEXT_HTML)) return true;
        int count = description.getMimeTypeCount();
        for (int i = 0; i < count; i++) {
            String mime = description.getMimeType(i);
            if (mime == null) continue;
            int semi = mime.indexOf(';');
            String base = (semi >= 0 ? mime.substring(0, semi) : mime).trim().toLowerCase(Locale.ROOT);
            if (ClipDescription.MIMETYPE_TEXT_PLAIN.equals(base) || ClipDescription.MIMETYPE_TEXT_HTML.equals(base)) return true;
        }
        return false;
    }

    private static boolean readable(ClipDescription description) {
        if (description == null) return false;
        PersistableBundle flags = description.getExtras();
        // ClipDescription.EXTRA_IS_SENSITIVE also works on older systems via its literal key.
        if (flags != null && flags.getBoolean("android.content.extra.IS_SENSITIVE", false)) return false;
        return hasTextMime(description);
    }

    private boolean fresh(ClipDescription description, boolean event) {
        if (!readable(description)) return false;
        long copied = description.getTimestamp();
        // On systems without timestamps, only accept a change witnessed in this session.
        if (copied <= 0) return event;
        if (copied <= ignoreThrough() || copied == seenStamp()) return false;
        return event || copied > System.currentTimeMillis() - DAY;
    }

    private static String extractText(ClipData clip) {
        int count = clip.getItemCount();
        if (count <= 0 || count > MAX_CLIP_ITEMS) return null;
        StringBuilder out = null;
        String single = null;
        for (int i = 0; i < count; i++) {
            ClipData.Item item = clip.getItemAt(i);
            // Never resolve URIs, intents, or call coerceToText(context).
            if (item == null || item.getUri() != null || item.getIntent() != null) return null;
            CharSequence value = item.getText();
            String part;
            if (value != null && value.length() > 0) {
                part = value.toString();
            } else {
                String html = item.getHtmlText();
                if (html == null || html.isEmpty()) continue;
                part = Html.fromHtml(html, Html.FROM_HTML_MODE_LEGACY, null, null).toString();
                if (part.isEmpty()) continue;
            }
            if (count == 1) return part;
            if (single == null && out == null) single = part;
            else {
                if (out == null) out = new StringBuilder(single);
                out.append('\n').append(part);
                if (out.length() > MAX_LENGTH + 1) return out.toString();
            }
        }
        return out != null ? out.toString() : single;
    }

    private boolean capture(boolean event) {
        if (!active || !listening || !enabled() || !RESTRICTED_INSTANCES.isEmpty()) return false;
        boolean changedState = false;
        try {
            if (!fresh(manager.getPrimaryClipDescription(), event)) return false;
            ClipData clip = manager.getPrimaryClip();
            if (clip == null || !fresh(clip.getDescription(), event)) return false;
            String text = extractText(clip);
            if (text == null) return false;
            long stamp = clip.getDescription().getTimestamp();
            long previousSeen = seenStamp();
            String prevNotice = notice;
            notice = "";
            if (text.length() > MAX_LENGTH) {
                notice = "已跳过超过 4096 字符的内容";
                cachedSeen = stamp;
                persistSeenOnly(stamp);
                changedState = !notice.equals(prevNotice);
            } else if (text.codePoints().anyMatch(c -> !Character.isWhitespace(c) && !Character.isSpaceChar(c))) {
                ArrayList<JSONObject> entries = read();
                if (event && stamp > 0 && stamp == previousSeen
                    && !entries.isEmpty() && entries.get(0).optString("text").equals(text)) {
                    return false;
                }
                JSONObject oldEntry = null;
                for (JSONObject old : entries) if (old.optString("text").equals(text)) { oldEntry = old; break; }
                boolean pinned = oldEntry != null && oldEntry.optBoolean("pinned");
                String key = oldEntry != null ? oldEntry.optString("key") : UUID.randomUUID().toString();
                if (oldEntry != null) entries.remove(oldEntry);
                JSONObject entry = new JSONObject().put("key", key).put("text", text).put("pinned", pinned)
                    .put("time", stamp > 0 ? stamp : System.currentTimeMillis());
                entries.add(0, entry);
                cachedSeen = stamp;
                save(entries, stamp);
                changedState = true;
            } else {
                cachedSeen = stamp;
                persistSeenOnly(stamp);
                changedState = !notice.equals(prevNotice);
            }
        } catch (RuntimeException | JSONException unavailable) {
            notice = "系统剪贴板暂不可用";
            changedState = true;
        }
        if (changedState) refreshOtherOpened();
        if (event) refresh();
        return changedState;
    }

    private void refreshOtherOpened() {
        for (ClipboardHistory peer : new ArrayList<>(ACTIVE_INSTANCES)) {
            if (peer != this && peer.opened) peer.refresh();
        }
    }

    private void persistSeenOnly(long stamp) {
        final long seq;
        synchronized (WRITE_LOCK) { seq = itemsWriteSeq; }
        WRITER.execute(() -> {
            synchronized (WRITE_LOCK) {
                if (seq != itemsWriteSeq) return;
                store.edit().putLong("seen", stamp).apply();
            }
        });
    }

    private ArrayList<JSONObject> read() {
        long cutoff = System.currentTimeMillis() - DAY;
        if (cachedEntries == null) {
            ArrayList<JSONObject> loaded = new ArrayList<>();
            try {
                JSONArray stored = new JSONArray(store.getString("items", "[]"));
                for (int i = 0; i < stored.length() && loaded.size() < LIMIT; i++) {
                    JSONObject entry = stored.optJSONObject(i);
                    if (entry != null && entry.has("key") && !entry.optString("text").isEmpty()
                        && entry.optString("text").length() <= MAX_LENGTH && (entry.optBoolean("pinned") || entry.optLong("time") > cutoff)) loaded.add(entry);
                }
                cachedEntries = loaded;
                cachedExpires = store.getLong("expires", Long.MAX_VALUE);
                if (loaded.size() != stored.length() || cachedExpires <= cutoff + DAY) {
                    save(loaded, null);
                }
            } catch (JSONException invalid) {
                cachedEntries = new ArrayList<>();
                cachedExpires = Long.MAX_VALUE;
                synchronized (WRITE_LOCK) { itemsWriteSeq++; }
                store.edit().remove("items").remove("expires").apply();
            }
            return cachedEntries;
        }
        int before = cachedEntries.size();
        cachedEntries.removeIf(entry -> !entry.optBoolean("pinned") && entry.optLong("time") <= cutoff);
        if (cachedEntries.size() != before || cachedExpires <= cutoff + DAY) {
            save(cachedEntries, null);
        }
        return cachedEntries;
    }

    private void save(ArrayList<JSONObject> entries, Long seenToCommit) {
        entries.sort((a, b) -> Boolean.compare(b.optBoolean("pinned"), a.optBoolean("pinned")));
        while (entries.size() > LIMIT) entries.remove(entries.size() - 1);
        long next = Long.MAX_VALUE;
        for (JSONObject item : entries) if (!item.optBoolean("pinned")) next = Math.min(next, item.optLong("time") + DAY);
        cachedEntries = entries;
        cachedExpires = next;
        final long expires = next;
        final ArrayList<JSONObject> snapshot = new ArrayList<>(entries);
        final long seq;
        synchronized (WRITE_LOCK) { seq = ++itemsWriteSeq; }
        WRITER.execute(() -> {
            String serialized = new JSONArray(snapshot).toString();
            synchronized (WRITE_LOCK) {
                if (seq != itemsWriteSeq) return;
                SharedPreferences.Editor editor = store.edit().putString("items", serialized).putLong("expires", expires);
                if (seenToCommit != null) editor.putLong("seen", seenToCommit);
                editor.apply();
            }
        });
    }

    void command(JSONObject request) throws JSONException {
        if (!active || !opened) return;
        String action = request.optString("action");
        notice = "";
        if (action.equals("enable")) {
            store.edit().putBoolean("enabled", true).apply();
            configure(true, true, restricted, restricted);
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
            long now = Math.max(ignoreThrough(), System.currentTimeMillis());
            cachedEntries = new ArrayList<>();
            cachedExpires = Long.MAX_VALUE;
            cachedIgnoreThrough = now;
            synchronized (WRITE_LOCK) { itemsWriteSeq++; }
            store.edit().remove("items").remove("expires").putBoolean("enabled", keep).putLong("ignoreThrough", now).apply();
            if (!keep) {
                listen(false);
                for (ClipboardHistory peer : new ArrayList<>(ACTIVE_INSTANCES)) peer.listen(false);
            }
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
                    JSONObject updated = new JSONObject()
                        .put("key", item.optString("key"))
                        .put("text", item.optString("text"))
                        .put("pinned", !item.optBoolean("pinned"))
                        .put("time", System.currentTimeMillis());
                    entries.remove(i);
                    entries.add(0, updated);
                }
                save(entries, null);
                break;
            }
        }
        refreshOtherOpened();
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
            long expires = cachedEntries != null ? cachedExpires : store.getLong("expires", Long.MAX_VALUE);
            if (opened || expires <= System.currentTimeMillis()) items = read();
            long next = cachedEntries != null ? cachedExpires : store.getLong("expires", Long.MAX_VALUE);
            if (next < Long.MAX_VALUE) handler.postDelayed(expire, Math.max(1, next - System.currentTimeMillis()));
        }
        if (!opened) return;
        try {
            listener.update(new JSONObject().put("enabled", enabled()).put("items", new JSONArray(items)).put("notice", notice));
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }
}
