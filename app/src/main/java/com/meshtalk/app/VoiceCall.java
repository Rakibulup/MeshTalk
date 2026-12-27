package com.meshtalk.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.ParcelFileDescriptor;

import com.google.android.gms.nearby.connection.Payload;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Streams microphone audio both ways. 8 kHz mu-law (64 kbit/s) so Bluetooth can carry it. */
class VoiceCall {
    private static final int RATE = 8000;
    private static final int FRAME = 160; // 20 ms

    private final AudioManager audio;
    private final NearbyManager nearby;
    private volatile Session session;
    private volatile boolean muted;

    private static class Session {
        volatile boolean running = true;
        OutputStream out;
        InputStream in;
    }

    VoiceCall(Context context, NearbyManager nearby) {
        this.audio = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        this.nearby = nearby;
    }

    void start(String endpoint) {
        stop();
        final Session current = new Session();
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

    void setMuted(boolean on) {
        muted = on;
    }

    void setSpeaker(boolean on) {
        if (Build.VERSION.SDK_INT >= 31) {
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
        try {
            int size = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT), FRAME * 8);
            recorder = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size);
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
            if (recorder != null) recorder.release();
        }
    }

    private void playback(Session current) {
        AudioTrack track = null;
        try {
            int size = Math.max(AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO,
                    AudioFormat.ENCODING_PCM_16BIT), FRAME * 8);
            track = new AudioTrack(
                    new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build(),
                    new AudioFormat.Builder()
                            .setSampleRate(RATE)
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build(),
                    size, AudioTrack.MODE_STREAM, AudioManager.AUDIO_SESSION_ID_GENERATE);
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
