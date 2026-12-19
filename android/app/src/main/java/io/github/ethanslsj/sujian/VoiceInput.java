package io.github.ethanslsj.sujian;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import java.io.IOException;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class VoiceInput implements SensorEventListener, AutoCloseable {
    interface Listener { void show(String phase, String text, String engine, ArrayList<String> candidates); }

    static SharedPreferences options(Context context) {
        return context.getSharedPreferences("voice", Context.MODE_PRIVATE);
    }

    static boolean granted(Context context) {
        return context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    static Sensor sensor(Context context) {
        SensorManager manager = context.getSystemService(SensorManager.class);
        return manager == null ? null : manager.getDefaultSensor(Sensor.TYPE_PROXIMITY);
    }

    private static final class Capture {
        final boolean automatic;
        volatile boolean system;
        final String language;
        final ArrayList<String> bias;
        volatile boolean stop;
        Capture(boolean automatic, boolean system, String language, ArrayList<String> bias) {
            this.automatic = automatic;
            this.system = system;
            this.language = language;
            this.bias = bias;
        }
    }

    private final Context context;
    private final Listener listener;
    private final SensorManager sensors;
    private final Sensor proximity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Capture active;
    private android.speech.SpeechRecognizer recognizer;
    private final Runnable approach = () -> start(true);
    private final Runnable leave = () -> { if (active != null && active.automatic) finish(); };
    private final Runnable timeout = this::onTimeout;
    private final Runnable unload = () -> worker.execute(this::releaseModel);
    private boolean allowed, registered, armed, near, preview, preferSystem;
    private String language = "zh-CN";
    private ArrayList<String> bias = new ArrayList<>();
    private OfflineSpeech speech;

    VoiceInput(Context context, Listener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
        sensors = context.getSystemService(SensorManager.class);
        proximity = sensor(context);
    }

    void enable(boolean value) {
        allowed = value;
        if (!value) cancel();
        boolean watch = value && proximity != null && granted(context) && options(context).getBoolean("automatic", false);
        if (watch && !registered) {
            near = false;
            armed = true;
            registered = sensors.registerListener(this, proximity, SensorManager.SENSOR_DELAY_NORMAL);
        } else if (!watch && registered) {
            sensors.unregisterListener(this);
            registered = near = armed = false;
            main.removeCallbacks(approach);
            main.removeCallbacks(leave);
        }
    }

    @Override public void onSensorChanged(SensorEvent event) {
        if (!registered || !allowed) return;
        float maximum = proximity.getMaximumRange();
        boolean close = maximum > 0 ? event.values[0] < maximum * .5f : event.values[0] <= .5f;
        if (close == near && (armed || near)) return;
        near = close;
        main.removeCallbacks(approach);
        main.removeCallbacks(leave);
        if (!near) {
            armed = true;
            main.postDelayed(leave, 240);
        } else if (armed) {
            armed = false;
            if (active == null && !preview) main.postDelayed(approach, 320);
        }
    }

    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) { }

    void start(boolean automatic) {
        if (!allowed || active != null || (automatic && (!registered || !near || preview))) return;
        if (!granted(context)) {
            if (!automatic) {
                preview = true;
                listener.show("permission", "请先在键盘设置中允许使用麦克风", "offline", null);
            }
            return;
        }
        preview = false;
        main.removeCallbacks(unload);
        Capture current = new Capture(automatic, preferSystem, language, new ArrayList<>(bias));
        active = current;
        listener.show("preparing", "", current.system ? "system" : "offline", null);
        if (current.system) startSystem(current);
        else worker.execute(() -> capture(current));
    }

    void configure(boolean system, String language, ArrayList<String> bias) {
        this.preferSystem = system;
        this.language = language != null && language.equals("en-US") ? "en-US" : "zh-CN";
        this.bias = bias == null ? new ArrayList<>() : new ArrayList<>(bias.subList(0, Math.min(64, bias.size())));
    }

    private void startSystem(Capture current) {
        try {
            // A device recognizer may have only one language pack. Let the user's
            // default service choose its engine for the requested language.
            if (android.speech.SpeechRecognizer.isRecognitionAvailable(context)) {
                recognizer = android.speech.SpeechRecognizer.createSpeechRecognizer(context);
            } else if (Build.VERSION.SDK_INT >= 31 && android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
                recognizer = android.speech.SpeechRecognizer.createOnDeviceSpeechRecognizer(context);
            } else {
                fallbackOrFail(current);
                return;
            }
            final android.speech.SpeechRecognizer source = recognizer;
            recognizer.setRecognitionListener(new android.speech.RecognitionListener() {
                @Override public void onReadyForSpeech(android.os.Bundle params) { if (source == recognizer) deliver(current, "listening", ""); }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float rmsdB) { }
                @Override public void onBufferReceived(byte[] buffer) { }
                @Override public void onEndOfSpeech() { if (source == recognizer) deliver(current, "finishing", ""); }
                @Override public void onError(int error) {
                    if (active != current || source != recognizer) return;
                    destroyRecognizer();
                    if (error == android.speech.SpeechRecognizer.ERROR_NO_MATCH || error == android.speech.SpeechRecognizer.ERROR_SPEECH_TIMEOUT)
                        deliver(current, "error", "没有听清，请再说一次");
                    else if (current.stop) deliver(current, "error", "听写已结束，请重试");
                    else fallbackOrFail(current);
                }
                @Override public void onResults(android.os.Bundle results) {
                    if (active != current || source != recognizer) return;
                    ArrayList<String> matches = results == null ? null : results.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION);
                    ArrayList<String> candidates = distinct(matches);
                    rank(candidates, current.bias);
                    destroyRecognizer();
                    if (candidates.isEmpty()) deliver(current, "error", "没有听清，请再说一次");
                    else deliver(current, "review", candidates.get(0), candidates);
                }
                @Override public void onPartialResults(android.os.Bundle partial) {
                    if (active != current || source != recognizer) return;
                    ArrayList<String> matches = partial == null ? null : partial.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION);
                    if (matches != null && !matches.isEmpty() && matches.get(0) != null) deliver(current, "listening", matches.get(0));
                }
                @Override public void onEvent(int eventType, android.os.Bundle params) { }
            });
            Intent request = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, current.language)
                .putExtra(android.speech.RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 5);
            if (Build.VERSION.SDK_INT >= 33 && !current.bias.isEmpty()) {
                request.putStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_BIASING_STRINGS, current.bias);
            }
            main.postDelayed(timeout, 45000);
            recognizer.startListening(request);
        } catch (RuntimeException | LinkageError unavailable) {
            destroyRecognizer();
            fallbackOrFail(current);
        }
    }

    private void fallbackOrFail(Capture current) {
        if (active != current) return;
        main.removeCallbacks(timeout);
        if (current.language.equals("zh-CN")) {
            current.system = false;
            listener.show("preparing", "系统识别不可用，切换到本机普通话识别", "offline", null);
            worker.execute(() -> capture(current));
        } else deliver(current, "error", "系统英文识别不可用，请安装或启用英文语音服务");
    }

    private void destroyRecognizer() {
        if (recognizer == null) return;
        android.speech.SpeechRecognizer old = recognizer;
        recognizer = null;
        try { old.cancel(); } catch (RuntimeException ignored) { }
        try { old.destroy(); } catch (RuntimeException ignored) { }
    }

    private void deliver(Capture current, String phase, String text) {
        deliver(current, phase, text, null);
    }

    private void deliver(Capture current, String phase, String text, ArrayList<String> candidates) {
        main.post(() -> {
            if (active != current || !allowed) return;
            if (phase.equals("review") || phase.equals("error")) {
                active = null;
                preview = true;
                main.removeCallbacks(timeout);
                main.postDelayed(unload, 90000);
            } else if (current.stop) return;
            listener.show(phase, text, current.system ? "system" : "offline", candidates);
        });
    }

    private static ArrayList<String> distinct(ArrayList<String> values) {
        ArrayList<String> result = new ArrayList<>();
        if (values == null) return result;
        for (String value : values) if (value != null && !value.trim().isEmpty() && !result.contains(value.trim())) result.add(value.trim());
        return result;
    }

    private static void rank(ArrayList<String> values, ArrayList<String> bias) {
        if (values == null || bias.isEmpty()) return;
        values.sort((left, right) -> Integer.compare(biasScore(right, bias), biasScore(left, bias)));
    }

    private static int biasScore(String candidate, ArrayList<String> bias) {
        int score = 0;
        for (String term : bias) if (candidate.contains(term)) score += term.length();
        return score;
    }

    private void onTimeout() {
        Capture current = active;
        if (current == null) return;
        if (recognizer != null) {
            destroyRecognizer();
            deliver(current, "error", "系统语音服务响应超时，请重试");
        } else finish();
    }

    private void capture(Capture current) {
        if (current.stop) {
            deliver(current, "error", "听写已结束，请重试");
            return;
        }
        try {
            if (speech == null) speech = new OfflineSpeech(context);
        } catch (IOException | RuntimeException | LinkageError failure) {
            deliver(current, "error", "无法载入离线语音包，请检查可用存储空间");
            return;
        }
        if (current.stop) {
            deliver(current, "error", "听写已结束，请重试");
            return;
        }
        AudioRecord recorder = null;
        try {
            if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) throw new SecurityException();
            int size = AudioRecord.getMinBufferSize(OfflineSpeech.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (size <= 0) throw new IOException();
            recorder = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, OfflineSpeech.RATE,
                AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(size * 2, 64000));
            AudioRecord source = recorder;
            if (current.stop) throw new IOException();
            source.startRecording();
            if (source.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IOException();
            main.post(() -> {
                if (current == active && !current.stop) main.postDelayed(timeout, 45000);
            });
            deliver(current, "listening", "");
            long started = SystemClock.elapsedRealtime();
            String result = speech.recognize(buffer -> {
                if (current.stop || SystemClock.elapsedRealtime() - started >= 45000) return -1;
                int count = source.read(buffer, 0, buffer.length);
                if (count < 0) throw new IOException();
                return count;
            }, partial -> deliver(current, "listening", partial));
            if (result.isEmpty()) deliver(current, "error", "没有听清，请靠近麦克风再说一次");
            else deliver(current, "review", result);
        } catch (SecurityException denied) {
            deliver(current, "error", "请在系统设置中允许素键使用麦克风");
        } catch (Exception | LinkageError failure) {
            deliver(current, "error", "听写未完成，请检查麦克风后重试");
        } finally {
            if (recorder != null) {
                if (recorder.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) {
                    try { recorder.stop(); } catch (IllegalStateException ignored) { }
                }
                recorder.release();
            }
        }
    }

    void finish() {
        if (active == null || active.stop) return;
        active.stop = true;
        listener.show("finishing", "", active.system ? "system" : "offline", null);
        if (recognizer != null) {
            Capture current = active;
            main.removeCallbacks(timeout);
            main.postDelayed(timeout, 8000);
            try { recognizer.stopListening(); } catch (RuntimeException unavailable) {
                destroyRecognizer();
                deliver(current, "error", "系统语音服务未完成本次听写");
            }
            return;
        }
    }

    void cancel() {
        main.removeCallbacks(approach);
        main.removeCallbacks(leave);
        main.removeCallbacks(timeout);
        if (active == null && !preview) return;
        if (active != null) active.stop = true;
        active = null;
        destroyRecognizer();
        preview = false;
        listener.show("idle", "", "offline", null);
        main.removeCallbacks(unload);
        main.postDelayed(unload, 90000);
    }

    private void releaseModel() {
        if (speech != null) speech.close();
        speech = null;
    }

    @Override public void close() {
        enable(false);
        main.removeCallbacksAndMessages(null);
        worker.execute(this::releaseModel);
        worker.shutdown();
    }
}
