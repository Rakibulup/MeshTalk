package com.meshtalk.app;

import android.content.Context;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.PowerManager;

/** Ringback tone, and wake locks: screen off at the ear, CPU on during a call. */
class CallDevices {
    private final PowerManager power;
    private PowerManager.WakeLock cpu;
    private PowerManager.WakeLock proximity;
    private ToneGenerator tone;

    CallDevices(Context context) {
        power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
    }

    void ringback() {
        try {
            tone = new ToneGenerator(AudioManager.STREAM_VOICE_CALL, 100);
            tone.startTone(ToneGenerator.TONE_SUP_RINGTONE);
        } catch (RuntimeException e) {
            tone = null; // the call still works without the tone
        }
    }

    void stopRingback() {
        if (tone == null) return;
        tone.stopTone();
        tone.release();
        tone = null;
    }

    void begin() {
        cpu = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "meshtalk:call");
        cpu.acquire(2 * 60 * 60 * 1000L);
        setProximity(true);
    }

    void setProximity(boolean on) {
        if (on && proximity == null
                && power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) {
            proximity = power.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "meshtalk:ear");
            proximity.acquire(2 * 60 * 60 * 1000L);
        } else if (!on && proximity != null) {
            if (proximity.isHeld()) proximity.release();
            proximity = null;
        }
    }

    void end() {
        stopRingback();
        setProximity(false);
        if (cpu != null && cpu.isHeld()) cpu.release();
        cpu = null;
    }
}
