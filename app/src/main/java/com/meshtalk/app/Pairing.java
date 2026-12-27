package com.meshtalk.app;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Shared-key checks for phones that were paired by comparing the code. */
final class Pairing {
    private Pairing() {
    }

    static byte[] random() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return bytes;
    }

    /** Both phones get the same key whichever half is theirs. */
    static byte[] combine(byte[] a, byte[] b) {
        boolean aFirst = hex(a).compareTo(hex(b)) < 0;
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(aFirst ? a : b);
            digest.update(aFirst ? b : a);
            return digest.digest();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    static byte[] proof(byte[] key, byte[] nonce, String proverId) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            mac.update(nonce);
            return mac.doFinal(proverId.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    static boolean matches(byte[] a, byte[] b) {
        return MessageDigest.isEqual(a, b);
    }

    static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder();
        for (byte b : bytes) out.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        return out.toString();
    }

    static byte[] unhex(String text) {
        if (text.length() % 2 != 0) return new byte[0];
        byte[] bytes = new byte[text.length() / 2];
        for (int i = 0; i < bytes.length; i++) {
            int high = Character.digit(text.charAt(i * 2), 16);
            int low = Character.digit(text.charAt(i * 2 + 1), 16);
            if (high < 0 || low < 0) return new byte[0];
            bytes[i] = (byte) (high << 4 | low);
        }
        return bytes;
    }
}
