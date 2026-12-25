package io.github.ethanslsj.sujian;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;

/** Only the launcher calls this client. No WebView bridge or keyboard context. */
final class UpdateClient {
    static final String PAGE = "https://github.com/ethanslsj/sujian-keyboard/releases/";
    private static final String API = "https://api.github.com/repos/ethanslsj/sujian-keyboard/releases/latest";
    private static final long LIMIT = 150L * 1024 * 1024;
    final String version, name, digest;
    final long size;

    private UpdateClient(String version, String name, String digest, long size) {
        this.version = version; this.name = name; this.digest = digest; this.size = size;
    }

    static boolean newer(String remote, String local) {
        String pattern = "(0|[1-9][0-9]{0,5})(\\.(0|[1-9][0-9]{0,5})){2}";
        if (!remote.matches(pattern) || !local.matches(pattern)) throw new IllegalArgumentException();
        String[] a = remote.split("\\."), b = local.split("\\.");
        for (int i = 0; i < 3; i++) {
            int diff = Integer.parseInt(a[i]) - Integer.parseInt(b[i]);
            if (diff != 0) return diff > 0;
        }
        return false;
    }

    static UpdateClient select(JSONObject release, String local, String[] abis) throws Exception {
        String tag = release.getString("tag_name");
        if (release.getBoolean("draft") || release.getBoolean("prerelease") || !tag.startsWith("v")) throw new IOException();
        String version = tag.substring(1);
        if (!newer(version, local)) return null;
        JSONArray assets = release.getJSONArray("assets");
        // Prefer the device's native ABI, otherwise use the universal APK.
        for (String abi : new String[]{abis.length == 0 ? "universal" : abis[0], "universal"}) {
            String name = "Sujian-" + version + "-" + abi + ".apk";
            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.getJSONObject(i);
                if (!name.equals(asset.optString("name")) || !"uploaded".equals(asset.optString("state"))) continue;
                String digest = asset.optString("digest");
                long size = asset.optLong("size", -1);
                if (size > 0 && size <= LIMIT && digest.matches("sha256:[a-f0-9]{64}"))
                    return new UpdateClient(version, name, digest.substring(7), size);
            }
        }
        throw new IOException();
    }

    JSONObject save() throws Exception {
        JSONObject asset = new JSONObject().put("name", name).put("state", "uploaded").put("size", size).put("digest", "sha256:" + digest);
        return new JSONObject().put("tag_name", "v" + version).put("draft", false).put("prerelease", false).put("assets", new JSONArray().put(asset));
    }

    private static HttpsURLConnection open(String address) throws IOException {
        URL url = new URL(address);
        for (int hop = 0; hop < 5; hop++) {
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null || (url.getPort() != -1 && url.getPort() != 443)
                    || !(host.equals("api.github.com") || host.equals("github.com") || host.equals("release-assets.githubusercontent.com")
                    || host.equals("objects.githubusercontent.com"))) throw new IOException();
            HttpsURLConnection conn = (HttpsURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(10000); conn.setReadTimeout(25000);
            conn.setRequestProperty("User-Agent", "Sujian-Updater");
            conn.setRequestProperty("Accept-Encoding", "identity");
            try {
                int status = conn.getResponseCode();
                if (status == 200) return conn;
                String next = conn.getHeaderField("Location");
                if (status < 300 || status >= 400 || next == null) throw new IOException();
                url = new URL(url, next);
            } catch (IOException e) { conn.disconnect(); throw e; }
            conn.disconnect();
        }
        throw new IOException();
    }

    static UpdateClient check(String local) throws Exception {
        HttpsURLConnection conn = open(API);
        try (InputStream stream = conn.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = stream.read(buf)) != -1;) {
                if (out.size() + n > 1024 * 1024) throw new IOException();
                out.write(buf, 0, n);
            }
            return select(new JSONObject(out.toString(StandardCharsets.UTF_8.name())), local, Build.SUPPORTED_ABIS);
        } finally { conn.disconnect(); }
    }

    interface Progress { void show(int percent); }
    File file(Context context) { return new File(context.getCacheDir(), "update-" + digest + ".apk"); }

    void prepare(Context context, Progress progress) throws Exception {
        File apk = file(context);
        if (apk.isFile() && verify(context, apk)) return;
        HttpsURLConnection conn = open(PAGE + "download/v" + version + "/" + name);
        File temp = new File(context.getCacheDir(), "update-partial.apk");
        try {
            try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(temp)) {
                byte[] buf = new byte[65536]; long count = 0; int last = -1;
                for (int n; (n = in.read(buf)) != -1;) {
                    count += n;
                    if (count > size || Thread.currentThread().isInterrupted()) throw new IOException();
                    out.write(buf, 0, n);
                    int pct = (int)(count * 100 / size);
                    if (pct != last) progress.show(last = pct);
                }
            }
            if (!verify(context, temp) || !temp.renameTo(apk)) throw new IOException();
        } finally { conn.disconnect(); if (temp.exists()) temp.delete(); }
    }

    @SuppressWarnings("deprecation")
    boolean verify(Context context, File file) throws Exception {
        if (file.length() != size) return false;
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buf = new byte[65536];
            for (int n; (n = in.read(buf)) != -1;) sha.update(buf, 0, n);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : sha.digest()) hex.append(Integer.toHexString(256 + (b & 255)).substring(1));
        if (!digest.contentEquals(hex)) return false;
        PackageManager pm = context.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo current = pm.getPackageInfo(context.getPackageName(), flags);
        PackageInfo next = pm.getPackageArchiveInfo(file.getAbsolutePath(), flags);
        if (next == null || !current.packageName.equals(next.packageName) || !version.equals(next.versionName)
                || !newer(version, current.versionName) || next.versionCode <= current.versionCode) return false;
        Signature[] a = Build.VERSION.SDK_INT >= 28 ? current.signingInfo.getApkContentsSigners() : current.signatures;
        Signature[] b = Build.VERSION.SDK_INT >= 28 ? next.signingInfo.getApkContentsSigners() : next.signatures;
        return a != null && a.length > 0 && Arrays.equals(a, b);
    }
}
