package io.github.ethanslsj.sujian;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public final class NotebookActivity extends Activity {
    private static final int LIGHT_BG = 0xffefefe9, DARK_BG = 0xff121316;
    private FrameLayout rootView;
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private byte[] exportData;
    private boolean pendingAutomatic;
    private ClipboardHistory clips;
    private boolean resumed, windowFocused, historyConfigured, historyAllowed, historyOpen;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        pendingAutomatic = saved != null && saved.getBoolean("pendingAutomatic");
        FrameLayout root = new FrameLayout(this);
        rootView = root;
        boolean systemDark = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        boolean dark = getSharedPreferences("ui", MODE_PRIVATE).getBoolean("dark", systemDark);
        int bg = dark ? DARK_BG : LIGHT_BG;
        root.setBackgroundColor(bg);
        root.setFitsSystemWindows(true);
        web = LocalPage.create(this, this::message);
        web.setBackgroundColor(bg);
        clips = new ClipboardHistory(this, data -> {
            if (!resumed || !historyAllowed || !historyOpen) return;
            if (data.has("paste")) LocalPage.pasteClipInNote(web, data);
            else LocalPage.showClips(web, 0, data);
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = result;
                Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                open.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/json", "text/plain", "application/octet-stream" });
                try { startActivityForResult(open, 41); }
                catch (RuntimeException unavailable) { picker = null; result.onReceiveValue(null); }
                return true;
            }
        });
        root.addView(web);
        setContentView(root);
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        web.loadUrl(LocalPage.ORIGIN + "index.html" + (getIntent().getBooleanExtra("settings", false) ? "#settings" : "#notes"));
        if (saved == null && getIntent().getBooleanExtra("microphone", false) && !VoiceInput.granted(this)) {
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, 43);
        }
    }

    private void message(String raw) {
        try {
            JSONObject request = new JSONObject(raw);
            switch (request.optString("type")) {
                case "theme" -> {
                    boolean dark = request.optBoolean("dark");
                    getSharedPreferences("ui", MODE_PRIVATE).edit().putBoolean("dark", dark).apply();
                    int bg = dark ? DARK_BG : LIGHT_BG;
                    if (rootView != null) rootView.setBackgroundColor(bg);
                    if (web != null) web.setBackgroundColor(bg);
                }
                case "clipConfig" -> {
                    historyConfigured = true;
                    historyAllowed = request.optBoolean("allowed");
                    historyOpen = request.optBoolean("open");
                    windowFocused = hasWindowFocus();
                    syncClips();
                }
                case "clipAction" -> {
                    if (resumed && historyAllowed) {
                        if (!windowFocused && hasWindowFocus()) {
                            windowFocused = true;
                            syncClips();
                        }
                        clips.command(request);
                    }
                }
                case "voiceStatus" -> voiceStatus();
                case "voicePermission" -> {
                    pendingAutomatic = request.optBoolean("automatic") && VoiceInput.sensor(this) != null;
                    if (VoiceInput.granted(this)) setAutomatic(pendingAutomatic);
                    else requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, 43);
                }
                case "voiceDisable" -> setAutomatic(false);
                case "voiceSystem" -> startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
                case "export" -> {
                    exportData = request.getString("data").getBytes(StandardCharsets.UTF_8);
                    Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, "sujian-words.json");
                    startActivityForResult(save, 42);
                }
                case "source" -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/iDvel/rime-ice")));
            }
        } catch (Exception error) { Toast.makeText(this, "没有找到可处理此操作的应用", Toast.LENGTH_SHORT).show(); }
    }

    private void setAutomatic(boolean enabled) {
        VoiceInput.options(this).edit().putBoolean("automatic", enabled).apply();
        pendingAutomatic = false;
        voiceStatus();
    }

    private void voiceStatus() {
        if (web == null) return;
        boolean granted = VoiceInput.granted(this);
        boolean sensor = VoiceInput.sensor(this) != null;
        boolean automatic = granted && sensor && VoiceInput.options(this).getBoolean("automatic", false);
        web.evaluateJavascript("window.sujianVoiceOptions?.({granted:" + granted + ", sensor:" + sensor + ", automatic:" + automatic + "})", null);
    }

    private void syncClips() {
        if (!resumed || !historyConfigured) return;
        if (!historyAllowed) {
            clips.enterPrivate();
            return;
        }
        if (windowFocused) {
            clips.configure(true, historyOpen, false, false);
            clips.sync();
        } else {
            clips.leave();
        }
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        windowFocused = hasWindowFocus();
        syncClips();
        voiceStatus();
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        windowFocused = hasFocus;
        syncClips();
    }

    @Override protected void onPause() {
        resumed = false;
        windowFocused = false;
        clips.leave();
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        state.putBoolean("pendingAutomatic", pendingAutomatic);
        super.onSaveInstanceState(state);
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request == 43) {
            setAutomatic(pendingAutomatic && VoiceInput.granted(this));
            if (!VoiceInput.granted(this)) Toast.makeText(this, "未获得麦克风权限，仍可正常打字", Toast.LENGTH_SHORT).show();
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == 41 && picker != null) {
            picker.onReceiveValue(uri == null ? null : new Uri[] {uri});
            picker = null;
        } else if (request == 42 && exportData != null) {
            if (uri != null) {
                try (OutputStream output = getContentResolver().openOutputStream(uri)) {
                    if (output == null) throw new java.io.IOException();
                    output.write(exportData);
                    Toast.makeText(this, "词库已导出", Toast.LENGTH_SHORT).show();
                } catch (Exception error) { Toast.makeText(this, "未能保存词库", Toast.LENGTH_SHORT).show(); }
            }
            exportData = null;
        }
    }

    @Override public boolean onKeyUp(int keyCode, android.view.KeyEvent event) {
        if (android.os.Build.VERSION.SDK_INT < 33 && keyCode == android.view.KeyEvent.KEYCODE_BACK && !event.isCanceled()) {
            goBack();
            return true;
        }
        return super.onKeyUp(keyCode, event);
    }

    private void goBack() {
        web.evaluateJavascript("(() => {const dialog=document.querySelector('dialog[open]');const back=dialog?(dialog.querySelector('.back') || dialog.querySelector('.close')):document.querySelector('.clip-back');if(!back)return false;back.click();return true})()", closed -> {
            if (!"true".equals(closed)) finish();
        });
    }

    @Override protected void onDestroy() {
        clips.leave();
        if (picker != null) picker.onReceiveValue(null);
        web.destroy();
        super.onDestroy();
    }
}
