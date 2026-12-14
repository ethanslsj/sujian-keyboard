package dev.sujian.testeditor;

import android.content.Intent;
import android.content.ContextParams;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.RemoteException;
import android.speech.RecognitionService;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Log;

import java.util.ArrayList;
import java.util.Arrays;

/**
 * Test-only recognition service for emulators that have no speech engine.
 *
 * Select it with:
 *   adb -s emulator-5554 shell settings put secure voice_recognition_service dev.sujian.testeditor/.TestSpeechService
 *
 * A request emits one partial result after DELAY_MS, then the final results
 * shortly after. stopListening() emits the final results immediately. Only the
 * language tag and the number of biasing strings are logged (tag SujianTestSpeech).
 */
public class TestSpeechService extends RecognitionService {
    private static final String TAG = "SujianTestSpeech";
    static final long DELAY_MS = 1500;
    static final long FINAL_GAP_MS = 250;
    // Literal key of RecognizerIntent.EXTRA_BIASING_STRINGS (API 33), usable on older SDKs too.
    private static final String EXTRA_BIASING = "android.speech.extra.BIASING_STRINGS";

    private final Handler main = new Handler(Looper.getMainLooper());
    private Session session;

    private static final class Session {
        final Callback callback;
        final String[] candidates;
        final String partial;
        boolean finished;
        Runnable partialTask, finalTask;
        Session(Callback callback, String[] candidates, String partial) {
            this.callback = callback; this.candidates = candidates; this.partial = partial;
        }
    }

    @Override
    protected void onStartListening(Intent intent, Callback callback) {
        // Register the caller's attribution chain like a service using AudioRecord.
        // This fixture emits synthetic results only and never opens the mic.
        if (Build.VERSION.SDK_INT >= 31) {
            createContext(new ContextParams.Builder()
                .setNextAttributionSource(callback.getCallingAttributionSource()).build());
        }
        if (session != null && !session.finished) {
            cancelTimers(session);
            try { session.callback.error(SpeechRecognizer.ERROR_RECOGNIZER_BUSY); } catch (RemoteException ignored) {}
        }
        String language = intent.getStringExtra(RecognizerIntent.EXTRA_LANGUAGE);
        boolean english = language != null && language.toLowerCase(java.util.Locale.ROOT).startsWith("en");
        ArrayList<String> bias = intent.getStringArrayListExtra(EXTRA_BIASING);
        Log.i(TAG, "start lang=" + (language == null ? "default" : language) + " bias=" + (bias == null ? 0 : bias.size()));

        final Session s = english
            ? new Session(callback, new String[] { "hello world", "hello word" }, "hello")
            : new Session(callback, new String[] { "线性空见", "线性空间" }, "线性空");
        session = s;
        try { callback.readyForSpeech(new Bundle()); callback.beginningOfSpeech(); } catch (RemoteException ignored) {}
        s.partialTask = () -> {
            if (s.finished) return;
            try { callback.partialResults(results(new String[] { s.partial }, false)); Log.i(TAG, "partial"); } catch (RemoteException ignored) {}
            s.finalTask = () -> finish(s);
            main.postDelayed(s.finalTask, FINAL_GAP_MS);
        };
        main.postDelayed(s.partialTask, DELAY_MS);
    }

    @Override
    protected void onStopListening(Callback callback) {
        Session s = session;
        if (s == null || s.finished || s.callback != callback) return;
        Log.i(TAG, "stop");
        cancelTimers(s);
        finish(s);
    }

    @Override
    protected void onCancel(Callback callback) {
        Session s = session;
        if (s == null || s.callback != callback) return;
        Log.i(TAG, "cancel");
        cancelTimers(s);
        s.finished = true;
        session = null;
    }

    @Override
    public void onDestroy() {
        if (session != null) cancelTimers(session);
        session = null;
        super.onDestroy();
    }

    private void finish(Session s) {
        if (s.finished) return;
        s.finished = true;
        try {
            s.callback.endOfSpeech();
            s.callback.results(results(s.candidates, true));
            Log.i(TAG, "final count=" + s.candidates.length);
        } catch (RemoteException ignored) {}
        if (session == s) session = null;
    }

    private void cancelTimers(Session s) {
        if (s.partialTask != null) main.removeCallbacks(s.partialTask);
        if (s.finalTask != null) main.removeCallbacks(s.finalTask);
    }

    private static Bundle results(String[] values, boolean withConfidence) {
        Bundle b = new Bundle();
        b.putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, new ArrayList<>(Arrays.asList(values)));
        if (withConfidence) {
            float[] scores = new float[values.length];
            for (int i = 0; i < scores.length; i++) scores[i] = i == 0 ? 0.6f : 0.4f;
            b.putFloatArray(SpeechRecognizer.CONFIDENCE_SCORES, scores);
        }
        return b;
    }
}
