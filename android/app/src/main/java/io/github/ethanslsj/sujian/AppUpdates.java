package io.github.ethanslsj.sujian;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.TextView;
import java.io.File;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import org.json.JSONObject;

final class AppUpdates {
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private final Activity activity;
    private final SharedPreferences prefs;
    private final TextView status, button, notice, recheck;
    private final String local;
    private UpdateClient available;
    private Future<?> task;
    private boolean resumed, waiting, closed, busy;

    AppUpdates(Activity activity, TextView status, TextView button, TextView notice, TextView recheck) {
        this.notice = notice; this.recheck = recheck;
        this.activity = activity; this.status = status; this.button = button;
        prefs = activity.getSharedPreferences("updates", 0);
        String version;
        try { version = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName; }
        catch (Exception ignored) { version = ""; }
        local = version;
        try { available = UpdateClient.select(new JSONObject(prefs.getString("release", "")), local, Build.SUPPORTED_ABIS); }
        catch (Exception ignored) { available = null; }
        String keep = available == null ? "" : available.file(activity).getName();
        IO.execute(() -> {
            File[] files = activity.getCacheDir().listFiles();
            if (files != null) for (File file : files) {
                if (file.getName().matches("update-([a-f0-9]{64}|partial)\\.apk") && !file.getName().equals(keep)) file.delete();
            }
        });
        render("");
        button.setOnClickListener(v -> { if (available == null) check(); else download(); });
    }

    boolean automatic() { return prefs.getBoolean("auto", false); }
    void automatic(boolean enabled) {
        prefs.edit().putBoolean("auto", enabled).apply();
        if (enabled) check();
    }
    void start() {
        long elapsed = System.currentTimeMillis() - prefs.getLong("checked", 0);
        if (automatic() && (elapsed < 0 || elapsed >= 86400000L)) check();
    }
    void resume() {
        resumed = true;
        if (waiting) {
            waiting = false;
            if (activity.getPackageManager().canRequestPackageInstalls()) download();
            else render("尚未允许安装，可稍后重试");
        }
    }
    void pause() { resumed = false; }
    void close() { closed = true; if (task != null) task.cancel(true); }
    private void ui(Runnable work) { activity.runOnUiThread(() -> { if (!closed) work.run(); }); }
    private void render(String message) {
        busy = false; button.setEnabled(true);
        String hint = available == null ? "" : "发现新版本 " + available.version;
        notice.setText(hint + "  ·  查看更新  ›");
        notice.setVisibility(available == null ? TextView.GONE : TextView.VISIBLE);
        recheck.setVisibility(notice.getVisibility());
        status.setText("当前版本 " + local + (message.isEmpty() && hint.isEmpty() ? "" : "  ·  " + (message.isEmpty() ? hint : message)));
        button.setText(available == null ? "检查更新" : (available.file(activity).exists() ? "安装 " : "下载并安装 ") + available.version
                + "  ·  " + Math.round(available.size / 1048576.0) + " MB");
    }
    void check() {
        if (busy || closed) return;
        busy = true; button.setEnabled(false); button.setText("正在检查更新…");
        task = IO.submit(() -> {
            try {
                UpdateClient found = UpdateClient.check(local);
                String saved = found == null ? "" : found.save().toString();
                ui(() -> {
                    available = found;
                    prefs.edit().putString("release", saved).putLong("checked", System.currentTimeMillis()).apply();
                    render(found == null ? "暂无更新" : "");
                });
            } catch (Exception failure) {
                ui(() -> {
                    prefs.edit().putLong("checked", System.currentTimeMillis()).apply();
                    render("检查失败，请重试或查看发布页");
                });
            }
        });
    }
    private void download() {
        if (busy || closed || available == null) return;
        UpdateClient release = available;
        busy = true; button.setEnabled(false); button.setText("准备更新…");
        task = IO.submit(() -> {
            try {
                release.prepare(activity, percent -> ui(() -> button.setText(percent == 100 ? "正在校验…" : "下载中  " + percent + "%")));
                ui(() -> {
                    render("已通过校验");
                    if (!resumed) return;
                    try {
                        if (!activity.getPackageManager().canRequestPackageInstalls()) {
                            waiting = true;
                            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName())));
                            return;
                        }
                        Uri apk = new Uri.Builder().scheme("content").authority(activity.getPackageName() + ".updates")
                                .appendPath(release.file(activity).getName()).build();
                        activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(apk, UpdateProvider.MIME)
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                    } catch (RuntimeException unavailable) { waiting = false; render("无法打开安装器，请查看发布页"); }
                });
            } catch (Exception failure) { ui(() -> render("下载或校验失败，未安装，请重试")); }
        });
    }
}
