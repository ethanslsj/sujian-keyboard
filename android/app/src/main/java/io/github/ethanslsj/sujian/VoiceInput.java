package io.github.ethanslsj.sujian;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class VoiceInput implements SensorEventListener, AutoCloseable {
    interface Listener { void show(String phase, String text); }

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
        volatile boolean stop;
        Capture(boolean automatic) { this.automatic = automatic; }
    }

    private final Context context;
    private final Listener listener;
    private final SensorManager sensors;
    private final Sensor proximity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Capture active;
    private final Runnable approach = () -> start(true);
    private final Runnable leave = () -> { if (active != null && active.automatic) finish(); };
    private final Runnable timeout = this::finish;
    private final Runnable unload = () -> worker.execute(this::releaseModel);
    private boolean allowed, registered, armed, near, preview;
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
            near = armed = false;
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
        boolean close = event.values[0] < Math.min(5f, proximity.getMaximumRange());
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
                listener.show("permission", "请先在键盘设置中允许使用麦克风");
            }
            return;
        }
        preview = false;
        main.removeCallbacks(unload);
        Capture current = new Capture(automatic);
        active = current;
        listener.show("preparing", "");
        worker.execute(() -> capture(current));
    }

    private void deliver(Capture current, String phase, String text) {
        main.post(() -> {
            if (active != current || !allowed) return;
            if (phase.equals("review") || phase.equals("error")) {
                active = null;
                preview = true;
                main.removeCallbacks(timeout);
                main.postDelayed(unload, 90000);
            } else if (current.stop) return;
            listener.show(phase, text);
        });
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
            if (recorder != null) recorder.release();
        }
    }

    void finish() {
        if (active == null || active.stop) return;
        active.stop = true;
        listener.show("finishing", "");
    }

    void cancel() {
        main.removeCallbacks(approach);
        main.removeCallbacks(leave);
        main.removeCallbacks(timeout);
        if (active == null && !preview) return;
        if (active != null) active.stop = true;
        active = null;
        preview = false;
        listener.show("idle", "");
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
