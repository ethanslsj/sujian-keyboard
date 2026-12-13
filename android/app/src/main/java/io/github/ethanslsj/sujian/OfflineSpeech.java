package io.github.ethanslsj.sujian;

import android.content.Context;

import org.json.JSONException;
import org.json.JSONObject;
import org.vosk.LibVosk;
import org.vosk.Model;
import org.vosk.Recognizer;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

final class OfflineSpeech implements AutoCloseable {
    static final int RATE = 16000;
    private static final String VERSION = "vosk-model-small-cn-0.22";
    private static final String[] REQUIRED = {
        "am/final.mdl", "conf/model.conf", "conf/mfcc.conf", "graph/Gr.fst", "graph/HCLr.fst",
        "graph/disambig_tid.int", "graph/phones/word_boundary.int", "ivector/final.ie",
        "ivector/final.mat", "ivector/final.dubm", "ivector/splice.conf", "ivector/global_cmvn.stats"
    };
    private final Model model;

    OfflineSpeech(Context context) throws IOException {
        LibVosk.vosk_set_log_level(-1);
        model = new Model(prepare(context).getAbsolutePath());
    }

    private static boolean complete(File folder) {
        for (String name : REQUIRED) {
            File part = new File(folder, name);
            if (!part.isFile() || part.length() == 0) return false;
        }
        return true;
    }

    private static void discard(File file) throws IOException {
        if (!Files.isSymbolicLink(file.toPath()) && file.isDirectory()) {
            File[] contents = file.listFiles();
            if (contents == null) throw new IOException("Cannot read model folder");
            for (File child : contents) discard(child);
        }
        Files.deleteIfExists(file.toPath());
    }

    private static synchronized File prepare(Context context) throws IOException {
        File root = context.getNoBackupFilesDir();
        File installed = new File(root, VERSION);
        if (complete(installed)) return installed;
        File stage = new File(root, VERSION + ".partial");
        discard(stage);
        discard(installed);
        try {
            extract(context, stage);
            if (!complete(stage)) throw new IOException("Incomplete model");
            Files.move(stage.toPath(), installed.toPath(), java.nio.file.StandardCopyOption.ATOMIC_MOVE);
            return installed;
        } finally {
            if (stage.exists()) discard(stage);
        }
    }

    private static void extract(Context context, File stage) throws IOException {
        String prefix = stage.getCanonicalPath() + File.separator;
        byte[] buffer = new byte[65536];
        try (ZipInputStream source = new ZipInputStream(new BufferedInputStream(context.getAssets().open("mandarin.pack")))) {
            ZipEntry entry;
            while ((entry = source.getNextEntry()) != null) {
                if (entry.isDirectory()) continue;
                if (!entry.getName().startsWith(VERSION + "/")) throw new IOException("Unexpected model layout");
                File target = new File(stage, entry.getName().substring(VERSION.length() + 1));
                if (!target.getCanonicalPath().startsWith(prefix)) throw new IOException("Invalid model path");
                File parent = target.getParentFile();
                if (parent == null || (!parent.mkdirs() && !parent.isDirectory())) throw new IOException("No model storage");
                try (FileOutputStream output = new FileOutputStream(target)) {
                    int size;
                    while ((size = source.read(buffer)) != -1) output.write(buffer, 0, size);
                }
            }
        }
    }

    static String text(String json, String field) throws JSONException {
        return new JSONObject(json).optString(field, "").replaceAll("\\s+", "");
    }

    interface Audio { int read(byte[] buffer) throws IOException; }
    interface Preview { void update(String text); }

    String recognize(Audio audio, Preview preview) throws IOException, JSONException {
        try (Recognizer recognizer = new Recognizer(model, RATE)) {
            byte[] buffer = new byte[3200];
            StringBuilder phrase = new StringBuilder();
            String last = "";
            int size, received = 0;
            while (received < RATE * 2 * 45 && (size = audio.read(buffer)) > 0) {
                received += size;
                if (recognizer.acceptWaveForm(buffer, size)) {
                    phrase.append(text(recognizer.getResult(), "text"));
                    if (phrase.length() > 0) break;
                } else {
                    String partial = text(recognizer.getPartialResult(), "partial");
                    if (!last.equals(partial)) {
                        last = partial;
                        preview.update(partial);
                    }
                }
                if (received >= RATE * 2 * 8 && last.isEmpty()) break;
            }
            return phrase.append(text(recognizer.getFinalResult(), "text")).toString();
        }
    }

    @Override public void close() { model.close(); }
}
