package io.github.ethanslsj.sujian;

import android.content.Intent;
import android.content.res.Configuration;
import android.inputmethodservice.InputMethodService;
import android.os.Build;
import android.text.InputType;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayDeque;

public final class KeyboardService extends InputMethodService {
    private static final int LIGHT_BG = 0xffe3e5ea, DARK_BG = 0xff1a1b1f;
    private static final int LIGHT_HINT = 0xff506078, DARK_HINT = 0xff9295a0;
    private FrameLayout rootView;
    private WebView web;
    private TextView loading;
    private boolean ready, visible, secret, numeric, privateField, latin, noSuggestions, voiceEligible, darkSurface;
    private int generation, action, anchor, focus;
    private int restoreAnchor = -1;
    private boolean restorePending;
    private String numberKeys, lastContext = "";
    private final ArrayDeque<Long> pendingPositions = new ArrayDeque<>();
    private VoiceInput voice;
    private ClipboardHistory clips;
    private boolean clipboardEligible, clipJsConfigured, clipJsAllowed, clipJsOpen, clipJsPause;
    private android.icu.text.BreakIterator wordBreak, charBreak;

    @Override public boolean onEvaluateFullscreenMode() { return false; }

    @Override public void onCreate() {
        super.onCreate();
        voice = new VoiceInput(this, this::showVoice);
        clips = new ClipboardHistory(this, data -> {
            if (visible && ready && clipboardEligible && web != null) LocalPage.showClips(web, generation, data);
        });
    }

    private boolean resolveDarkSurface() {
        android.content.SharedPreferences ui = getSharedPreferences("ui", MODE_PRIVATE);
        boolean systemDark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        return ui.getBoolean("dark", systemDark);
    }

    private void applySurfaceTheme(boolean dark) {
        darkSurface = dark;
        int bg = dark ? DARK_BG : LIGHT_BG;
        if (rootView != null) rootView.setBackgroundColor(bg);
        if (web != null) web.setBackgroundColor(bg);
        if (loading != null) loading.setTextColor(dark ? DARK_HINT : LIGHT_HINT);
    }

    @Override public View onCreateInputView() {
        voice.enable(false);
        clips.deactivateView(privateField);
        darkSurface = resolveDarkSurface();
        int surfaceBg = darkSurface ? DARK_BG : LIGHT_BG;
        FrameLayout root = new FrameLayout(this);
        rootView = root;
        root.setBackgroundColor(surfaceBg);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.navigationBars());
                view.setPadding(bars.left, 0, bars.right, bars.bottom);
                return insets;
            });
        }
        boolean landscape = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        float density = getResources().getDisplayMetrics().density;
        int screenHeight = getResources().getConfiguration().screenHeightDp;
        int height = landscape ? Math.min(226, Math.max(182, Math.round(screenHeight * .57f))) : Math.min(326, Math.max(244, Math.round(screenHeight * .414f)));
        boolean created = web == null;
        if (created) {
            web = LocalPage.create(this, this::message);
            web.setFocusable(false);
            web.setFocusableInTouchMode(false);
        } else if (web.getParent() instanceof ViewGroup parent) {
            parent.removeView(web);
        }
        web.setBackgroundColor(surfaceBg);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.round(height * density)));
        if (!ready) {
            loading = new TextView(this);
            loading.setGravity(android.view.Gravity.CENTER);
            loading.setTextColor(darkSurface ? DARK_HINT : LIGHT_HINT);
            loading.setText("素键  ·  正在准备键盘…");
            loading.setOnClickListener(view -> getSystemService(InputMethodManager.class).showInputMethodPicker());
            TextView indicator = loading;
            loading.postDelayed(() -> {
                if (!ready && loading == indicator) indicator.setText("键盘尚未就绪，请更新 Android System WebView\n点击这里切换输入法");
            }, 7000);
            root.addView(loading, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        } else {
            loading = null;
        }
        if (created) web.loadUrl(LocalPage.ORIGIN + "index.html#ime");
        return root;
    }

    private void applyClipConfig() {
        if (privateField) {
            clips.enterPrivate();
            return;
        }
        if (!visible || !clipboardEligible) return;
        if (clipJsConfigured) clips.configure(clipJsAllowed, clipJsOpen, clipJsPause, !clipJsAllowed || clipJsPause);
        else clips.configure(true, false, false, false);
    }

    @Override public void onStartInput(EditorInfo info, boolean restarting) {
        super.onStartInput(info, restarting);
        voice.enable(false);
        clips.leave();
        clipJsConfigured = clipJsAllowed = clipJsOpen = clipJsPause = false;
        generation++;
        pendingPositions.clear();
        restoreAnchor = -1;
        restorePending = false;
        lastContext = "";
        anchor = Math.min(info.initialSelStart, info.initialSelEnd);
        focus = Math.max(info.initialSelStart, info.initialSelEnd);
        int category = info.inputType & InputType.TYPE_MASK_CLASS;
        int variant = info.inputType & InputType.TYPE_MASK_VARIATION;
        boolean text = category == InputType.TYPE_CLASS_TEXT;
        numeric = category == InputType.TYPE_CLASS_NUMBER || category == InputType.TYPE_CLASS_PHONE || category == InputType.TYPE_CLASS_DATETIME;
        numberKeys = switch (category) {
            case InputType.TYPE_CLASS_PHONE -> "+*#";
            case InputType.TYPE_CLASS_DATETIME -> "/-:";
            case InputType.TYPE_CLASS_NUMBER -> ((info.inputType & InputType.TYPE_NUMBER_FLAG_SIGNED) != 0 ? "-" : "")
                + ((info.inputType & InputType.TYPE_NUMBER_FLAG_DECIMAL) != 0 ? "." : "");
            default -> "";
        };
        secret = (text && (variant == InputType.TYPE_TEXT_VARIATION_PASSWORD || variant == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD || variant == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD))
            || (category == InputType.TYPE_CLASS_NUMBER && variant == InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        latin = secret || numeric || (text && (variant == InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS || variant == InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS || variant == InputType.TYPE_TEXT_VARIATION_URI));
        // Web editors often disable spell checking without requesting a private session.
        noSuggestions = text && (info.inputType & InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS) != 0;
        privateField = secret || (info.imeOptions & EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING) != 0;
        voiceEligible = text && !privateField;
        clipboardEligible = text && !privateField;
        // Only private fields advance ignoreThrough on leave; TYPE_NULL and ordinary numeric fields must not drop user copies.
        if (privateField) clips.enterPrivate();
        action = (info.imeOptions & EditorInfo.IME_FLAG_NO_ENTER_ACTION) != 0 ? EditorInfo.IME_ACTION_NONE : info.imeOptions & EditorInfo.IME_MASK_ACTION;
        if (visible) {
            applyClipConfig();
            sendSession();
        }
    }

    @Override public void onStartInputView(EditorInfo info, boolean restarting) {
        super.onStartInputView(info, restarting);
        visible = true;
        applyClipConfig();
        sendSession();
    }

    @Override public void onWindowShown() {
        super.onWindowShown();
        if (visible && clipboardEligible && !privateField) {
            applyClipConfig();
            clips.sync();
        }
    }

    @Override public void onFinishInputView(boolean finishing) {
        visible = false;
        clips.deactivateView(privateField);
        clipJsConfigured = clipJsAllowed = clipJsOpen = clipJsPause = false;
        voice.enable(false);
        generation++;
        pendingPositions.clear();
        if (ready && web != null) web.evaluateJavascript("window.sujianSession(null)", null);
        super.onFinishInputView(finishing);
    }

    @Override public void onFinishInput() {
        voiceEligible = false;
        clipboardEligible = false;
        privateField = false;
        clipJsConfigured = clipJsAllowed = clipJsOpen = clipJsPause = false;
        clips.leave();
        voice.enable(false);
        super.onFinishInput();
    }

    @Override public void onWindowHidden() {
        visible = false;
        clips.deactivateView(privateField);
        clipJsConfigured = clipJsAllowed = clipJsOpen = clipJsPause = false;
        voice.enable(false);
        generation++;
        pendingPositions.clear();
        if (ready && web != null) web.evaluateJavascript("window.sujianSession(null)", null);
        super.onWindowHidden();
    }

    private void showVoice(String phase, String text, String engine, java.util.ArrayList<String> candidates) {
        if (!visible || !ready || web == null || !voiceEligible) return;
        try {
            JSONObject data = new JSONObject().put("id", generation).put("phase", phase).put("text", text).put("engine", engine);
            if (candidates != null && !candidates.isEmpty()) data.put("candidates", new org.json.JSONArray(candidates));
            web.evaluateJavascript("window.sujianVoice?.(" + data + ")", null);
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }

    private String actionLabel() {
        return switch (action) {
            case EditorInfo.IME_ACTION_GO -> "前往";
            case EditorInfo.IME_ACTION_SEND -> "发送";
            case EditorInfo.IME_ACTION_SEARCH -> "搜索";
            case EditorInfo.IME_ACTION_NEXT -> "下一项";
            case EditorInfo.IME_ACTION_DONE -> "完成";
            case EditorInfo.IME_ACTION_PREVIOUS -> "上一项";
            default -> "换行";
        };
    }

    private void sendSession() {
        if (!ready || !visible || web == null) return;
        sendSession(contextSubject());
    }

    private void sendSession(String context) {
        if (!ready || !visible || web == null) return;
        lastContext = context;
        try {
            JSONObject data = new JSONObject().put("id", generation).put("secret", secret).put("privateField", privateField)
                .put("numeric", numeric).put("numberKeys", numberKeys).put("latin", latin).put("action", actionLabel()).put("voiceEligible", voiceEligible)
                .put("noSuggestions", noSuggestions).put("clipboardEligible", clipboardEligible);
            if (!context.isEmpty()) data.put("context", context);
            web.evaluateJavascript("window.sujianSession(" + data + ")", null);
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }

    private String contextSubject() {
        if (secret || privateField || numeric || !voiceEligible) return "";
        InputConnection connection = getCurrentInputConnection();
        if (connection == null) return "";
        CharSequence before = connection.getTextBeforeCursor(96, 0);
        if (before == null) return "";
        String text = before.toString();
        if (text.matches("(?s).*(物理|力学|电磁|热学|量子|波动|能量|速度|电路).*")) return "物理";
        if (text.matches("(?s).*(代数|矩阵|线性|向量|空间|映射|特征).*")) return "高等代数";
        if (text.matches("(?s).*(数学|微积分|导数|积分|级数|极限).*")) return "微积分";
        return "";
    }

    private static long position(int start, int end) { return ((long) start << 32) | (end & 0xffffffffL); }

    private void expect(int start, int end) {
        anchor = start;
        focus = end;
        if (pendingPositions.size() >= 24) pendingPositions.removeFirst();
        pendingPositions.addLast(position(start, end));
    }

    @Override public void onUpdateSelection(int oldStart, int oldEnd, int newStart, int newEnd, int candidateStart, int candidateEnd) {
        super.onUpdateSelection(oldStart, oldEnd, newStart, newEnd, candidateStart, candidateEnd);
        int left = Math.min(newStart, newEnd), right = Math.max(newStart, newEnd);
        long target = position(left, right);
        if (pendingPositions.contains(target)) {
            while (!pendingPositions.isEmpty() && pendingPositions.removeFirst() != target) { }
            return;
        }
        if (anchor == left && focus == right) return;
        anchor = left;
        focus = right;
        restoreAnchor = -1;
        restorePending = false;
        pendingPositions.clear();
        voice.cancel();
        if (visible && ready && web != null) {
            if (!secret) web.evaluateJavascript("window.sujianCursor?.(" + generation + ")", null);
            String nextContext = contextSubject();
            if (!nextContext.equals(lastContext)) sendSession(nextContext);
        }
    }

    private void message(String raw) {
        if (raw.equals("ready")) {
            ready = true;
            if (loading != null) loading.setVisibility(View.GONE);
            sendSession();
            return;
        }
        try {
            JSONObject request = new JSONObject(raw);
            String type = request.getString("type");
            if (type.equals("theme")) {
                boolean dark = request.optBoolean("dark");
                getSharedPreferences("ui", MODE_PRIVATE).edit().putBoolean("dark", dark).apply();
                applySurfaceTheme(dark);
                return;
            }
            if (!visible || !ready) return;
            if (request.optInt("id", -1) != generation) return;
            if (type.equals("hide")) {
                voice.enable(false);
                clips.deactivateView(privateField);
            } else if (type.equals("settings")) {
                voice.enable(false);
                clips.leave();
            } else if (type.equals("picker")) {
                voice.enable(false);
            }
            switch (type) {
                case "clipConfig" -> {
                    clipJsConfigured = true;
                    clipJsAllowed = request.optBoolean("allowed");
                    clipJsOpen = request.optBoolean("open");
                    clipJsPause = request.optBoolean("pauseCapture");
                    applyClipConfig();
                    return;
                }
                case "clipAction" -> { if (clipboardEligible) clips.command(request); return; }
                case "clipPaste" -> {
                    restoreAnchor = -1;
                    restorePending = false;
                    if (!clipboardEligible || !request.has("key")) return;
                    String value = clips.text(request.getString("key"));
                    if (value == null) return;
                    InputConnection target = getCurrentInputConnection();
                    if (target == null) return;
                    int start = anchor < 0 || focus < 0 ? -1 : Math.min(anchor, focus);
                    target.beginBatchEdit();
                    try {
                        if (target.commitText(value, 1)) {
                            if (start >= 0) expect(start + value.length(), start + value.length());
                            LocalPage.showClipCommit(web, generation);
                        }
                    } finally { target.endBatchEdit(); }
                    return;
                }
                case "voiceConfig" -> {
                    org.json.JSONArray rawBias = request.optJSONArray("bias");
                    java.util.ArrayList<String> bias = new java.util.ArrayList<>();
                    if (rawBias != null) for (int i = 0; i < Math.min(64, rawBias.length()); i++) {
                        String term = rawBias.optString(i);
                        if (!term.isEmpty() && term.length() <= 48) bias.add(term);
                    }
                    voice.configure(request.optBoolean("system"), request.optString("language", "zh-CN"), bias);
                    voice.enable(voiceEligible && request.optBoolean("enabled"));
                    return;
                }
                case "voiceStart" -> { if (voiceEligible) voice.start(false); return; }
                case "voiceStop" -> { voice.finish(); return; }
                case "voiceCancel" -> { voice.cancel(); return; }
                case "hide" -> { requestHideSelf(0); return; }
                case "picker" -> { getSystemService(InputMethodManager.class).showInputMethodPicker(); return; }
                case "settings" -> {
                    startActivity(new Intent(this, NotebookActivity.class).putExtra("settings", true)
                        .putExtra("microphone", voiceEligible && request.optBoolean("microphone"))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    return;
                }
            }
            InputConnection connection = getCurrentInputConnection();
            boolean canRestore = restorePending;
            int committedAt = restoreAnchor;
            restorePending = false;
            restoreAnchor = -1;
            if (type.equals("restore")) {
                int serial = request.getInt("request");
                // Moving the cursor to an identical word must invalidate the original commit.
                boolean anchorMatches = committedAt >= 0 ? committedAt == anchor : anchor < 0;
                boolean restored = connection != null && canRestore && anchorMatches
                        && restore(connection, request.getString("expected"), request.getString("text"));
                web.evaluateJavascript("window.sujianRestored?.(" + generation + "," + serial + "," + restored + ")", null);
                return;
            }
            if (connection == null) return;
            switch (type) {
                case "action" -> {
                    if (action < EditorInfo.IME_ACTION_GO || action > EditorInfo.IME_ACTION_PREVIOUS || !connection.performEditorAction(action)) sendDownUpKeyEvents(KeyEvent.KEYCODE_ENTER);
                }
                case "delete" -> erase(connection, request.optBoolean("word"));
                case "move" -> {
                    int shift = request.optInt("by");
                    for (int step = 0; step < Math.min(24, Math.abs(shift)); step++) sendDownUpKeyEvents(shift < 0 ? KeyEvent.KEYCODE_DPAD_LEFT : KeyEvent.KEYCODE_DPAD_RIGHT);
                }
                case "select" -> {
                    if (anchor >= 0 && !secret) {
                        int start = Math.max(0, anchor + request.getInt("start"));
                        int end = Math.max(start, anchor + request.getInt("end"));
                        if (connection.setSelection(start, end)) expect(start, end);
                    }
                }
                case "text" -> {
                    String text = request.getString("text");
                    if (text.length() <= 256) {
                        int start = anchor < 0 || focus < 0 ? -1 : Math.min(anchor, focus);
                        if (connection.commitText(text, 1) && start >= 0) expect(start + text.length(), start + text.length());
                    }
                }
                case "edit" -> { if (!secret) edit(connection, request); }
            }
        } catch (JSONException ignored) { }
    }

    private void erase(InputConnection connection, boolean word) {
        if (secret || anchor != focus) { sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL); return; }
        CharSequence chunk = connection.getTextBeforeCursor(128, 0);
        if (chunk == null || chunk.length() == 0) { sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL); return; }
        String text = chunk.toString();
        android.icu.text.BreakIterator iterator;
        if (word) {
            if (wordBreak == null) wordBreak = android.icu.text.BreakIterator.getWordInstance(java.util.Locale.CHINESE);
            iterator = wordBreak;
        } else {
            if (charBreak == null) charBreak = android.icu.text.BreakIterator.getCharacterInstance();
            iterator = charBreak;
        }
        iterator.setText(text);
        int split = iterator.preceding(text.length());
        if (word && split > 0 && text.substring(split).trim().isEmpty()) split = iterator.preceding(split);
        int count = text.length() - Math.max(0, split);
        if (anchor >= count) expect(anchor - count, anchor - count);
        connection.deleteSurroundingText(count, 0);
    }

    private boolean restore(InputConnection connection, String expected, String replacement) {
        if (privateField || numeric || anchor != focus || expected.isEmpty() || expected.length() > 4096
                || replacement.length() > 4096 || (anchor >= 0 && anchor < expected.length())) return false;
        connection.beginBatchEdit();
        try {
            // An app may reformat the word without reporting a change in cursor position.
            if (!android.text.TextUtils.equals(expected, connection.getTextBeforeCursor(expected.length(), 0))) return false;
            int start = anchor >= 0 ? anchor - expected.length() : -1;
            if (replacement.isEmpty()) {
                if (!connection.deleteSurroundingText(expected.length(), 0)) return false;
            } else if (start >= 0) {
                if (!connection.setSelection(start, anchor)) return false;
                if (!connection.commitText(replacement, 1)) {
                    connection.setSelection(anchor, anchor);
                    return false;
                }
            } else {
                if (!connection.deleteSurroundingText(expected.length(), 0)) return false;
                if (!connection.commitText(replacement, 1)) return false;
            }
            if (start >= 0) {
                int cursor = start + replacement.length();
                expect(cursor, cursor);
            }
            return true;
        } finally { connection.endBatchEdit(); }
    }

    private void edit(InputConnection connection, JSONObject data) throws JSONException {
        int left = data.getInt("left"), right = data.getInt("right");
        int start = data.getInt("start"), end = data.getInt("end");
        String text = data.getString("text");
        if (left < 0 || right < 0 || left > 4096 || right > 4096 || text.length() > 4096) return;
        int cursor = anchor < 0 ? -1 : Math.max(0, anchor - left) + text.length();
        connection.beginBatchEdit();
        try {
            if ((left > 0 || right > 0) && !connection.deleteSurroundingText(left, right)) {
                web.evaluateJavascript("window.sujianCursor?.(" + generation + ")", null);
                return;
            }
            if ((!text.isEmpty() || anchor != focus) && !connection.commitText(text, 1)) {
                web.evaluateJavascript("window.sujianCursor?.(" + generation + ")", null);
                return;
            }
            if (cursor >= 0) {
                int newStart = Math.max(0, cursor + start), newEnd = Math.max(newStart, cursor + end);
                if (start != 0 || end != 0) connection.setSelection(newStart, newEnd);
                else if (!text.isEmpty()) {
                    restoreAnchor = cursor;
                    restorePending = true;
                }
                expect(newStart, newEnd);
            } else if (start == 0 && end == 0 && !text.isEmpty()) {
                restorePending = true;
            }
        } finally { connection.endBatchEdit(); }
    }

    private void releaseWeb() {
        ready = false;
        rootView = null;
        loading = null;
        if (web == null) return;
        if (web.getParent() instanceof ViewGroup parent) parent.removeView(web);
        web.destroy();
        web = null;
    }

    @Override public void onDestroy() {
        clips.leave();
        voice.close();
        releaseWeb();
        super.onDestroy();
    }
}
