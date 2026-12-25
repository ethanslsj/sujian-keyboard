package io.github.ethanslsj.sujian;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ContextWrapper;
import android.os.Bundle;
import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;

public final class SpeechProbe extends Instrumentation {
    private boolean updates;
    @Override public void onCreate(Bundle options) {
        super.onCreate(options);
        updates = options != null && "true".equals(options.getString("updates"));
        start();
    }

    @Override public void onStart() {
        Bundle output = new Bundle();
        int code = Activity.RESULT_CANCELED;
        try {
            if (updates) {
                UpdateProbe.run();
                output.putString("updates", "ok");
                finish(Activity.RESULT_OK, output);
                return;
            }
            // Simulate interrupted installation without modifying the real model.
            File root = Files.createTempDirectory(getTargetContext().getCacheDir().toPath(), "probe-").toFile();
            ContextWrapper isolated = new ContextWrapper(getTargetContext()) {
                @Override public File getNoBackupFilesDir() { return root; }
            };
            File folder = new File(root, "vosk-model-small-cn-0.22");
            File stage = new File(root, folder.getName() + ".partial");
            try {
                if (!folder.mkdir() || !stage.mkdir() || !new File(stage, "stale").createNewFile()) throw new AssertionError("No test storage");
                try (OfflineSpeech speech = new OfflineSpeech(isolated);
                     InputStream audio = getContext().getAssets().open("probe.pcm")) {
                    String recognized = speech.recognize(audio::read, partial -> {});
                    output.putString("transcript", recognized);
                    if (stage.exists() || new File(folder, "stale").exists()) throw new AssertionError("Leftover files");
                    output.putString("recovery", "ok");
                    if (recognized.equals("今天天气很好")) code = Activity.RESULT_OK;
                }
            } finally { clean(root); }
        } catch (Throwable failure) {
            output.putString("error", failure.toString());
        }
        finish(code, output);
    }

    private static void clean(File file) throws java.io.IOException {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) clean(child);
        Files.deleteIfExists(file.toPath());
    }
}
