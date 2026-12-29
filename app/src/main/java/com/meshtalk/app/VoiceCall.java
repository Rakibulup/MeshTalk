package com.meshtalk.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.AudioEffect;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import android.os.Build;
import android.os.ParcelFileDescriptor;

import com.google.android.gms.nearby.connection.Payload;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Streams microphone audio both ways as mu-law, small enough for Bluetooth to carry:
 * 16 kHz when both phones know it, else 8 kHz as older versions expect.
 */
class VoiceCall {

    private final AudioManager audio;
    private final NearbyManager nearby;
    private volatile Session session;
    private volatile boolean muted;

    private static class Session {
        volatile boolean running = true;
        OutputStream out;
        InputStream in;
        int rate;
        int frame; // 20 ms
    }

    VoiceCall(Context context, NearbyManager nearby) {
        this.audio = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        this.nearby = nearby;
    }

    void start(String endpoint, boolean wide) {
        stop();
        final Session current = new Session();
        current.rate = wide ? 16000 : 8000;
        current.frame = current.rate / 50;
        session = current;
        audio.setMode(AudioManager.MODE_IN_COMMUNICATION);
        setSpeaker(false);
        try {
            ParcelFileDescriptor[] pipe = ParcelFileDescriptor.createPipe();
            current.out = new ParcelFileDescriptor.AutoCloseOutputStream(pipe[1]);
            nearby.send(endpoint, Payload.fromStream(pipe[0]));
        } catch (IOException e) {
            return;
        }
        new Thread(() -> record(current), "call-mic").start();
    }

    void play(InputStream stream) {
        final Session current = session;
        if (current == null) return;
        current.in = stream;
        new Thread(() -> playback(current), "call-speaker").start();
    }

    void stop() {
        Session current = session;
        if (current == null) return;
        session = null;
        current.running = false;
        muted = false;
        close(current.out);
        close(current.in);
        if (Build.VERSION.SDK_INT >= 31) audio.clearCommunicationDevice();
        audio.setMode(AudioManager.MODE_NORMAL);
    }

    /** Puts the phone into or out of call audio mode (used by calls that run in the page). */
    void route(boolean call) {
        if (!call && Build.VERSION.SDK_INT >= 31) audio.clearCommunicationDevice();
        audio.setMode(call ? AudioManager.MODE_IN_COMMUNICATION : AudioManager.MODE_NORMAL);
    }

    // ---- speech of a relayed call, handed over by the page in small pieces ----

    private final java.util.concurrent.ExecutorService clips = java.util.concurrent.Executors.newSingleThreadExecutor();
    private final java.util.concurrent.atomic.AtomicInteger waiting = new java.util.concurrent.atomic.AtomicInteger();
    private volatile int generation;
    private AudioTrack clipTrack; // used on the clips thread only

    void playClip(byte[] packed) {
        if (waiting.get() > 9600) return; // more than a second behind: drop, do not lag
        waiting.addAndGet(packed.length);
        final int mine = generation;
        clips.execute(() -> {
            try {
                if (mine != generation) return;
                if (clipTrack == null) {
                    clipTrack = speechTrack(8000, 4000);
                    clipTrack.play();
                }
                short[] pcm = new short[packed.length];
                for (int i = 0; i < packed.length; i++) pcm[i] = decode(packed[i]);
                clipTrack.write(pcm, 0, pcm.length);
            } catch (RuntimeException e) {
                // no speaker right now: the call goes on
            } finally {
                waiting.addAndGet(-packed.length);
            }
        });
    }

    void endClips() {
        generation++;
        clips.execute(() -> {
            if (clipTrack != null) clipTrack.release();
            clipTrack = null;
        });
    }

    private static AudioTrack speechTrack(int rate, int atLeast) {
        int size = Math.max(AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_MONO,
                AudioFormat.ENCODING_PCM_16BIT), atLeast);
        return new AudioTrack(
                new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build(),
                new AudioFormat.Builder()
                        .setSampleRate(rate)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                size, AudioTrack.MODE_STREAM, AudioManager.AUDIO_SESSION_ID_GENERATE);
    }

    void setMuted(boolean on) {
        muted = on;
    }

    void setSpeaker(boolean on) {
        if (Build.VERSION.SDK_INT >= 31) {
            // a headset, if one is connected, comes before the earpiece
            if (!on) {
                for (AudioDeviceInfo device : audio.getAvailableCommunicationDevices()) {
                    int type = device.getType();
                    if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                            || type == AudioDeviceInfo.TYPE_USB_HEADSET || type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
                        audio.setCommunicationDevice(device);
                        return;
                    }
                }
            }
            int wanted = on ? AudioDeviceInfo.TYPE_BUILTIN_SPEAKER : AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;
            for (AudioDeviceInfo device : audio.getAvailableCommunicationDevices()) {
                if (device.getType() == wanted) {
                    audio.setCommunicationDevice(device);
                    return;
                }
            }
        } else {
            audio.setSpeakerphoneOn(on);
        }
    }

    private void record(Session current) {
        AudioRecord recorder = null;
        AudioEffect[] effects = new AudioEffect[3];
        final int RATE = current.rate, FRAME = current.frame;
        try {
            int size = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT), FRAME * 8);
            recorder = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size);
            // the phone's own echo and noise removal, where it has them
            int id = recorder.getAudioSessionId();
            if (AcousticEchoCanceler.isAvailable()) effects[0] = AcousticEchoCanceler.create(id);
            if (NoiseSuppressor.isAvailable()) effects[1] = NoiseSuppressor.create(id);
            if (AutomaticGainControl.isAvailable()) effects[2] = AutomaticGainControl.create(id);
            for (AudioEffect effect : effects) if (effect != null) effect.setEnabled(true);
            recorder.startRecording();
            short[] pcm = new short[FRAME];
            byte[] packed = new byte[FRAME];
            while (current.running) {
                int count = recorder.read(pcm, 0, FRAME);
                if (count < 0) break;
                for (int i = 0; i < count; i++) packed[i] = encode(muted ? (short) 0 : pcm[i]);
                current.out.write(packed, 0, count);
            }
        } catch (IOException | RuntimeException e) {
            // The call ended or the microphone is unavailable.
        } finally {
            for (AudioEffect effect : effects) if (effect != null) effect.release();
            if (recorder != null) recorder.release();
        }
    }

    private void playback(Session current) {
        AudioTrack track = null;
        final int RATE = current.rate, FRAME = current.frame;
        try {
            track = speechTrack(RATE, FRAME * 8);
            track.play();
            byte[] packed = new byte[FRAME];
            short[] pcm = new short[FRAME];
            while (current.running) {
                int count = current.in.read(packed);
                if (count < 0) break;
                // Drop old sound if more than half a second has piled up.
                if (current.in.available() > RATE / 2) continue;
                for (int i = 0; i < count; i++) pcm[i] = decode(packed[i]);
                track.write(pcm, 0, count);
            }
        } catch (IOException | RuntimeException e) {
            // The call ended.
        } finally {
            if (track != null) track.release();
        }
    }

    // G.711 mu-law
    static byte encode(short sample) {
        int value = sample;
        int sign = 0;
        if (value < 0) {
            value = -value;
            sign = 0x80;
        }
        value = Math.min(value, 32635) + 132;
        int exponent = 7;
        for (int mask = 0x4000; (value & mask) == 0 && exponent > 0; mask >>= 1) exponent--;
        int mantissa = (value >> (exponent + 3)) & 0x0F;
        return (byte) ~(sign | (exponent << 4) | mantissa);
    }

    static short decode(byte packed) {
        int value = ~packed & 0xFF;
        int exponent = (value >> 4) & 0x07;
        int sample = ((((value & 0x0F) << 3) + 132) << exponent) - 132;
        return (short) ((value & 0x80) != 0 ? -sample : sample);
    }

    private static void close(java.io.Closeable stream) {
        if (stream == null) return;
        try {
            stream.close();
        } catch (IOException ignored) {
        }
    }
}
