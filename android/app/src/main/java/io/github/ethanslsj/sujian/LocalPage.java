package io.github.ethanslsj.sujian;

import android.annotation.SuppressLint;
import android.content.Context;
import android.net.Uri;
import android.view.HapticFeedbackConstants;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;
import org.brotli.dec.BrotliInputStream;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

final class LocalPage {
    static final String ORIGIN = "https://sujian.local/";
    private static String mimeType(String name) {
        return switch (name) {
            case "index.html" -> "text/html";
            case "mark.svg" -> "image/svg+xml";
            case "sujian.webmanifest" -> "application/manifest+json";
            case "sujian-192.png", "sujian-512.png" -> "image/png";
            case "dictionaries/extended.pack" -> "application/octet-stream";
            default -> null;
        };
    }

    interface Listener { void handle(String message); }

    private static String quote(String text) {
        return JSONObject.quote(text).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    static void showClips(WebView view, int id, JSONObject data) {
        view.evaluateJavascript("window.sujianClips?.(" + id + ", JSON.parse(" + quote(data.toString()) + "))", null);
    }

    static void showClipCommit(WebView view, int id) {
        view.evaluateJavascript("window.sujianClipCommit?.(" + id + ")", null);
    }

    static void pasteClipInNote(WebView view, JSONObject data) {
        view.evaluateJavascript("window.sujianNotePaste?.(" + quote(data.optString("paste")) + ")", null);
    }

    static final class Host {
        final WebView view;
        final Listener listener;
        Host(WebView view, Listener listener) { this.view = view; this.listener = listener; }

        @JavascriptInterface public void post(String message) {
            if (message == null || message.length() > 7_000_000) return;
            if (message.length() > 2_000_000 && !message.startsWith("{\"type\":\"export\",")) return;
            view.post(() -> {
                if (message.equals("tap")) view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                else listener.handle(message);
            });
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    static WebView create(Context context, Listener listener) {
        WebView view = new WebView(context);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setTextZoom(100);
        view.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        view.setVerticalScrollBarEnabled(false);
        view.setHorizontalScrollBarEnabled(false);
        view.addJavascriptInterface(new Host(view, listener), "SujianHost");
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView web, WebResourceRequest request) { return true; }

            @Override public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if (request.getMethod().equals("GET") && uri.toString().startsWith(ORIGIN) && path != null && path.startsWith("/")) {
                    String name = path.substring(1);
                    String mime = mimeType(name);
                    if (mime != null) {
                        try {
                            java.io.InputStream body = context.getAssets().open(name);
                            if (name.endsWith(".pack")) body = new BrotliInputStream(body);
                            return new WebResourceResponse(mime, name.endsWith(".html") ? "UTF-8" : null, body);
                        } catch (IOException ignored) { }
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        });
        return view;
    }
}
