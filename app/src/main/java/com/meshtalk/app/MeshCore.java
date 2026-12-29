package com.meshtalk.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import com.google.android.gms.nearby.connection.Payload;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

/**
 * Lives as long as the app process, with or without a screen.
 * Routes messages over the mesh and runs voice calls. Main thread only.
 */
class MeshCore implements NearbyManager.Listener, NetClient.Listener {
    interface Ui {
        void deliver(String json);
    }

    private static final int MAX_HOPS = 10;
    private static final int MAX_RELAYS = 3;          // relay-only links
    private static final String RELAY_MARK = "\u0001R"; // after the advertised name
    private static final int MAX_HELD = 200;
    private static final long HOLD_MILLIS = 7 * 24 * 60 * 60 * 1000L;
    private static final long CYCLE_MILLIS = 3 * 60 * 1000L;
    private static final long RING_MILLIS = 30_000;

    private static MeshCore instance;

    static MeshCore get(Context context) {
        if (instance == null) instance = new MeshCore(context.getApplicationContext());
        return instance;
    }

    private static class Peer {
        String id;
        String name;
        String state = "found";
        String code = "";
        boolean quiet;      // this attempt was automatic
        boolean relay;      // carries messages only; not paired
        boolean offersRelay;
        int tries;          // failed automatic attempts
        boolean approved;   // the user pressed Accept for this connection
        byte[] nonce;       // challenge we sent
        byte[] myHalf;      // our half of a new pairing key
        byte[] theirHalf;
    }

    private final Context context;
    private final SharedPreferences prefs;
    private final NearbyManager nearby;
    private final Notifier notifier;
    private final NetClient net;
    private final Runnable stopRinging;
    private final VoiceCall voice;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<String, Peer> peers = new LinkedHashMap<>();
    private final LinkedHashSet<String> seen = new LinkedHashSet<>();
    // Messages kept until the receiver confirms them (store and forward).
    private final List<JSONObject> held = new ArrayList<>();

    private Ui ui;
    private boolean visible;
    private long askedAt = -60_000L;   // when the user last asked for a search
    private long quietUntil;           // no automatic searching before this
    private boolean ringing;   // the other phone says it is ringing

    private String callState = "idle"; // idle, outgoing, incoming, active
    private String callEndpoint;
    private boolean wideBand;   // the other phone can send and play 16 kHz sound
    private String callName = "";
    private long callSince;
    private boolean speaker;
    private String wantedId;      // the user is waiting for this phone to connect
    private boolean wantedVideo;
    private final Runnable giveUp = () -> {
        if (wantedId != null) onError("unreachable", null);
        wantedId = null;
    };
    private boolean outgoing;
    private String callPeerId = "";
    private boolean muted;
    private final CallDevices devices;
    private final Runnable cycle = new Runnable() {
        @Override
        public void run() {
            reconnect(30_000);
            handler.postDelayed(this, CYCLE_MILLIS);
        }
    };
    private final Runnable ringTimeout = () -> endCall(true);

    private MeshCore(Context context) {
        this.context = context;
        this.prefs = context.getSharedPreferences("mesh", Context.MODE_PRIVATE);
        this.nearby = new NearbyManager(context, this);
        this.notifier = new Notifier(context);
        this.net = new NetClient(this);
        this.stopRinging = notifier::clearCall;
        this.voice = new VoiceCall(context, nearby);
        this.devices = new CallDevices(context);
        try {
            JSONArray saved = new JSONArray(prefs.getString("held", "[]"));
            for (int i = 0; i < saved.length(); i++) held.add(saved.getJSONObject(i));
        } catch (JSONException ignored) {
        }
    }

    // ---- screen ----

    void attach(Ui screen) {
        ui = screen;
    }

    void detach(Ui screen) {
        if (ui == screen) ui = null;
    }

    void setVisible(boolean value) {
        visible = value;
        if (visible) notifier.clearMessages();
        else nearby.endSearch(); // no scanning in the background
        emitVisible();
    }

    private void emitVisible() {
        JSONObject event = json("visible");
        put(event, "on", visible);
        emit(event);
    }

    /** A message notification was tapped. */
    void openChat(String chatId) {
        notifier.clearChat(chatId);
        JSONObject event = json("openchat");
        put(event, "id", chatId);
        keepOrEmit(event);
    }

    /** An answer typed into a notification: the page encrypts and sends it. */
    void reply(String chatId, String text) {
        notifier.replied(chatId, text, bangla());
        JSONObject event = json("reply");
        put(event, "id", chatId);
        put(event, "text", text);
        keepOrEmit(event);
    }

    /** The page has loaded: send it the current state and whatever arrived while it was away. */
    void ready() {
        try {
            JSONArray list = new JSONArray();
            for (Map.Entry<String, Peer> entry : peers.entrySet()) {
                Peer peer = entry.getValue();
                list.put(new JSONObject().put("endpoint", entry.getKey()).put("id", peer.id)
                        .put("name", peer.name).put("state", peer.state).put("code", peer.code));
            }
            JSONArray inbox = new JSONArray(prefs.getString("inbox", "[]"));
            prefs.edit().remove("inbox").apply();
            emit(json("state").put("searching", nearby.isSearching()).put("peers", list)
                    .put("auto", prefs.getBoolean("auto", false)).put("relay", relayOn()));
            emitVisible();
            for (int i = 0; i < inbox.length(); i++) emit(inbox.getJSONObject(i));
            emitCall(callState);
        } catch (JSONException ignored) {
        }
    }

    void setIdentity(String id, String name, String lang) {
        prefs.edit().putString("id", id).putString("name", name).putString("lang", lang).apply();
    }

    void setBlocked(String ids) {
        prefs.edit().putString("blocked", "," + ids + ",").apply();
    }

    private boolean isBlocked(String deviceId) {
        return prefs.getString("blocked", "").contains("," + deviceId + ",");
    }

    private String myId() {
        return prefs.getString("id", "");
    }

    private String myName() {
        return prefs.getString("name", "Kothajal");
    }

    // ---- connections ----

    /** The user pressed "find devices". */
    void start() {
        askedAt = SystemClock.elapsedRealtime();
        quietUntil = 0;
        prefs.edit().putBoolean("paused", false).apply();
        MeshService.start(context, false);
        nearby.advertise(advertisedName());
        nearby.discover(60_000);
        schedule();
    }

    /**
     * The user opened a chat (quiet) or pressed call for a paired phone that is not connected:
     * look for it now, and report "reached" when it is there.
     */
    void reach(String deviceId, boolean video, boolean quiet) {
        if (endpointOf(deviceId) != null) {
            if (!quiet) reached(deviceId, video);
            return;
        }
        // only opening a chat must not start a search, unless the user asked for that
        if (quiet && !prefs.getBoolean("auto", false) && !relayOn()) return;
        if (key(deviceId).length == 0) {
            if (!quiet) onError("notNearby", null);
            return;
        }
        if (!Radios.ready(context)) {
            if (!quiet) onError("bluetooth_off", null);
            return;
        }
        prefs.edit().putBoolean("paused", false).apply();
        MeshService.start(context, false);
        nearby.advertise(advertisedName());
        nearby.endSearch(); // a fresh search reports phones again
        nearby.discover(30_000);
        if (quiet) return;
        askedAt = SystemClock.elapsedRealtime();
        wantedId = deviceId;
        wantedVideo = video;
        handler.removeCallbacks(giveUp);
        handler.postDelayed(giveUp, 25_000);
        onError("reaching", null);
    }

    private void reached(String deviceId, boolean video) {
        JSONObject event = json("reached");
        put(event, "id", deviceId);
        put(event, "video", video);
        emit(event);
    }

    /** Something changed (screen unlocked, Bluetooth on, network back): try again now. */
    void wake() {
        net.retryNow();
        reconnect(30_000);
    }

    /** Reconnects to paired phones without any tap. */
    void reconnect(long millis) {
        if (prefs.getBoolean("paused", false) || !prefs.getBoolean("auto", false) && !relayOn()) return;
        if ((!hasPairs() && !relayOn()) || !Radios.ready(context)) return;
        if (SystemClock.elapsedRealtime() < quietUntil) return;
        MeshService.start(context, false);
        nearby.advertise(advertisedName());
        if (missingPair() || (relayOn() && relayCount() < MAX_RELAYS)) {
            // Restart an idle search, so phones that failed to connect are reported again.
            if (nearby.isSearching() && !connecting()) nearby.endSearch();
            nearby.discover(millis);
        }
    }

    private boolean connecting() {
        for (Peer peer : peers.values()) {
            if (peer.state.equals("connecting") || peer.state.equals("verify")) return true;
        }
        return false;
    }

    private void schedule() {
        handler.removeCallbacks(cycle);
        handler.postDelayed(cycle, CYCLE_MILLIS);
    }

    void startAuto() {
        if (!net.isStarted()) startNet();
        reconnect(60_000);
        schedule();
    }

    void setAuto(boolean on) {
        prefs.edit().putBoolean("auto", on).apply();
        if (on) {
            prefs.edit().putBoolean("paused", false).apply();
            startAuto();
        } else {
            nearby.endSearch();
            if (connectedCount() == 0) {
                nearby.stop();
                if (!isRunning()) MeshService.stop(context);
            }
        }
    }

    void endSearch() {
        nearby.endSearch();
    }

    /** Disconnects everything and stays off until the app is opened again. */
    void stop() {
        prefs.edit().putBoolean("paused", true).apply();
        handler.removeCallbacks(cycle);
        endCall(false);
        net.stop();
        nearby.stop();
        peers.clear();
        emit(json("stopped"));
        MeshService.stop(context);
    }

    /** The app was opened again after Stop. */
    void resume() {
        prefs.edit().putBoolean("paused", false).apply();
        startAuto();
    }

    boolean isRunning() {
        return netEnabled() || nearby.isSearching() || connectedCount() > 0 || ((hasPairs() && prefs.getBoolean("auto", false) || relayOn()) && !prefs.getBoolean("paused", false));
    }

    void connect(String endpoint) {
        Peer peer = peers.get(endpoint);
        if (peer == null) return;
        peer.state = "connecting";
        peer.approved = false;
        peer.quiet = false;
        nearby.connect(endpoint);
    }

    void answer(String endpoint, boolean accept) {
        Peer peer = peers.get(endpoint);
        if (peer == null) return;
        if (peer.state.equals("verify")) {
            // Already connected: the user is confirming a new pairing.
            if (accept) {
                prefs.edit().remove(keyName(peer.id)).apply();
                peer.approved = true;
                sendPairHalf(endpoint, peer);
                finishPairing(endpoint, peer);
            } else {
                nearby.disconnect(endpoint);
                onDisconnected(endpoint);
            }
            return;
        }
        peer.approved = accept;
        nearby.answer(endpoint, accept);
    }

    /** Removes the pairing, so the next connection asks for the code again. */
    void forget(String deviceId) {
        String endpoint = endpointOf(deviceId);
        prefs.edit().remove(keyName(deviceId)).apply();
        if (endpoint != null) {
            JSONObject packet = json(null);
            put(packet, "k", "unpair");
            write(endpoint, packet);
            // give the notice a moment to leave before closing
            handler.postDelayed(() -> {
                nearby.disconnect(endpoint);
                onDisconnected(endpoint);
            }, 500);
        }
        Iterator<JSONObject> it = held.iterator();
        while (it.hasNext()) if (it.next().optString("dst").equals(deviceId)) it.remove();
        saveHeld();
    }

    // ---- relay mode: more phones carry messages, so they reach further ----

    private boolean relayOn() {
        return prefs.getBoolean("relay", false);
    }

    private String advertisedName() {
        return myId() + "|" + myName() + (relayOn() ? RELAY_MARK : "");
    }

    private int relayCount() {
        int count = 0;
        for (Peer peer : peers.values()) if (peer.relay) count++;
        return count;
    }

    void setRelay(boolean on) {
        prefs.edit().putBoolean("relay", on).apply();
        if (on) {
            prefs.edit().putBoolean("paused", false).apply();
            if (Radios.ready(context)) start();
            return;
        }
        List<String> drop = new ArrayList<>();
        for (Map.Entry<String, Peer> entry : peers.entrySet()) if (entry.getValue().relay) drop.add(entry.getKey());
        for (String endpoint : drop) {
            nearby.disconnect(endpoint);
            onDisconnected(endpoint);
        }
        if (Radios.ready(context) && isRunning()) nearby.advertise(advertisedName());
    }

    /** The user wants to pair with a phone that is so far only relaying. */
    void pair(String endpoint) {
        Peer peer = peers.get(endpoint);
        if (peer == null || !peer.relay) return;
        JSONObject packet = json(null);
        put(packet, "k", "pairreq");
        write(endpoint, packet);
        askToPairAgain(endpoint, peer);
    }

    private boolean linked(Peer peer) {
        return peer.state.equals("connected") || peer.relay;
    }

    // ---- internet ----

    private boolean netEnabled() {
        return !prefs.getString("netUrl", "").isEmpty() && !prefs.getBoolean("paused", false);
    }

    void netConfig(String url, String auth) {
        prefs.edit().putString("netUrl", url).putString("netAuth", auth).apply();
        if (url.isEmpty()) {
            net.stop();
            if (!isRunning()) MeshService.stop(context);
        } else {
            startNet();
        }
    }

    private void startNet() {
        if (!netEnabled()) return;
        MeshService.start(context, callState.equals("active"));
        net.start(prefs.getString("netUrl", ""), prefs.getString("netAuth", ""));
    }

    void netSend(String text) {
        net.send(text);
    }

    @Override
    public void onNetState(boolean open) {
        if (!open) emit(json("netclosed"));
    }

    /** A push arrived from the server: tell the user and connect to fetch the message or call. */
    void pushed(String kind, String name, long number) {
        if (!netEnabled() || kind == null) return;
        if (number > prefs.getLong("notified", 0) && !visible) {
            prefs.edit().putLong("notified", number).apply();
            String title = name == null || name.isEmpty() ? "Kothajal" : name;
            if (kind.equals("offer")) {
                if (callState.equals("idle")) ring(title);
            } else if (ui == null) { // with the page running, it shows the message itself
                notifier.message(title, bangla() ? "নতুন মেসেজ" : "New message");
            }
        }
        reconnectServer();
    }

    void reconnectServer() {
        if (!callState.equals("active")) startNet();
    }

    @Override
    public void onNetMessage(String text) {
        if (text.startsWith("{\"t\":\"ready\"")) Push.register(context, net);
        if (ui != null) {
            JSONObject event = json("net");
            put(event, "data", text);
            emit(event);
            return;
        }
        // No screen: leave the mail on the server (not confirmed) and tell the user.
        try {
            JSONObject message = new JSONObject(text);
            if (!message.optString("t").equals("deliver")) return;
            String kind = message.optString("kind");
            // The server repeats unconfirmed mail after every reconnect: notify only once.
            long number = message.optLong("n");
            if (number <= prefs.getLong("notified", 0)) return;
            String name = message.optString("name", "");
            if (name.isEmpty() || name.equals("null")) name = "Kothajal";
            if (kind.equals("msg")) {
                notifier.message(name, bangla() ? "নতুন মেসেজ" : "New message");
            } else if (kind.equals("offer") && message.optLong("age") < 45_000) {
                ring(name);
            } else {
                return;
            }
            prefs.edit().putLong("notified", number).apply();
        } catch (JSONException ignored) {
        }
    }

    // ---- video and internet calls run in the page; this handles the phone around them ----

    void ring(String name) {
        notifier.call(name, bangla() ? "কল আসছে" : "Incoming call");
        handler.removeCallbacks(stopRinging);
        handler.postDelayed(stopRinging, 40_000);
    }

    void notifyMessage(String chatId, String title, String text, String photo) {
        if (!visible) notifier.chat(chatId, title, text, photo, bangla());
    }

    void clearNotice(String chatId) {
        notifier.clearChat(chatId);
    }

    private boolean webBusy;   // a call that runs in the page
    private boolean webLoud;   // ...with the loudspeaker chosen
    private final Runnable reroute = this::routeAgain;

    private void routeAgain() {
        if (webBusy) voice.setSpeaker(webLoud);
        else if (!callState.equals("idle")) voice.setSpeaker(speaker);
    }

    /** The page's own audio can move the sound to another speaker while it starts: put it back. */
    private void reassert() {
        for (int delay : new int[] {400, 1500, 4000}) handler.postDelayed(reroute, delay);
    }

    /** Earpiece for a voice call, loudspeaker for video or when asked: from the first ring on. */
    private void aim() {
        webBusy = true;
        voice.route(true);
        voice.setSpeaker(webLoud);
        reassert();
    }

    void callSound(byte[] packed) {
        voice.playClip(packed);
    }

    void webCall(String state, boolean video) {
        if (state.equals("outgoing")) {
            webLoud = video;
            aim();
            devices.ringback();
        }
        if (state.equals("accepted")) {
            notifier.clearCall(); // stop ringing
            devices.stopRingback();
            if (!webBusy) webLoud = video;
            aim();
        }
        if (state.equals("active")) {
            if (!webBusy) webLoud = video;
            devices.stopRingback();
            devices.begin();
            if (video) devices.setProximity(false);
            MeshService.start(context, true);
            aim();
        }
        if (state.equals("idle")) {
            webBusy = false;
            handler.removeCallbacks(reroute);
            voice.endClips();
            devices.end();
            voice.route(false);
            notifier.clearCall();
            if (isRunning()) MeshService.start(context, false);
        }
    }

    void webSpeaker(boolean on, boolean video) {
        webLoud = on;
        voice.setSpeaker(on);
        if (!video) devices.setProximity(!on);
    }

    /** Call set-up data for a directly connected phone (video over the same Wi-Fi). */
    void sendRtc(String deviceId, String data) {
        String endpoint = endpointOf(deviceId);
        if (endpoint == null || data.length() > 30_000) return;
        JSONObject packet = json(null);
        put(packet, "k", "rtc");
        put(packet, "d", data);
        write(endpoint, packet);
    }

    // ---- pairing: a shared key lets known phones prove who they are ----

    private static String keyName(String id) {
        return "key." + id;
    }

    private byte[] key(String id) {
        return Pairing.unhex(prefs.getString(keyName(id), ""));
    }

    private boolean hasPairs() {
        for (String name : prefs.getAll().keySet()) if (name.startsWith("key.")) return true;
        return false;
    }

    private boolean missingPair() {
        for (String name : prefs.getAll().keySet()) {
            if (name.startsWith("key.") && endpointOf(name.substring(4)) == null) return true;
        }
        return false;
    }

    private void sendPairHalf(String endpoint, Peer peer) {
        if (peer.myHalf == null) peer.myHalf = Pairing.random();
        JSONObject packet = json(null);
        put(packet, "k", "pair");
        put(packet, "r", Pairing.hex(peer.myHalf));
        write(endpoint, packet);
    }

    private void finishPairing(String endpoint, Peer peer) {
        if (peer.myHalf == null || peer.theirHalf == null) return;
        prefs.edit().putString(keyName(peer.id), Pairing.hex(Pairing.combine(peer.myHalf, peer.theirHalf))).apply();
        verified(endpoint, peer);
    }

    private void verified(String endpoint, Peer peer) {
        peer.state = "connected";
        peer.relay = false;
        emitPeer("connected", endpoint);
        MeshService.start(context, callState.equals("active"));
        flushHeld(endpoint);
        peer.tries = 0;
        if (peer.id.equals(wantedId)) {
            wantedId = null;
            handler.removeCallbacks(giveUp);
            // give the other side a moment to finish its own check
            handler.postDelayed(() -> reached(peer.id, wantedVideo), 800);
        }
    }

    private void askToPairAgain(String endpoint, Peer peer) {
        if (peer.state.equals("verify")) return;
        peer.state = "verify";
        emitPeer("request", endpoint);
        if (!visible) notifier.message(peer.name, bangla() ? "আবার যাচাই দরকার" : "Please verify again");
    }

    private void onPairing(String endpoint, Peer peer, JSONObject packet) {
        String kind = packet.optString("k");
        byte[] key = key(peer.id);
        if (kind.equals("pair")) {
            byte[] half = Pairing.unhex(packet.optString("r"));
            if (half.length != 32) return;
            peer.theirHalf = half;
            // We still hold a key but the other phone lost it: never replace it silently.
            if (key.length > 0 && !peer.approved) askToPairAgain(endpoint, peer);
            else if (peer.approved) finishPairing(endpoint, peer);
        } else if (kind.equals("hello")) {
            byte[] nonce = Pairing.unhex(packet.optString("n"));
            if (key.length == 0 || nonce.length != 32) return;
            JSONObject proof = json(null);
            put(proof, "k", "proof");
            put(proof, "m", Pairing.hex(Pairing.proof(key, nonce, myId())));
            write(endpoint, proof);
        } else if (kind.equals("proof") && peer.nonce != null && key.length > 0) {
            if (Pairing.matches(Pairing.proof(key, peer.nonce, peer.id), Pairing.unhex(packet.optString("m")))) {
                verified(endpoint, peer);
            } else {
                onError("pair_mismatch", null);
                nearby.disconnect(endpoint);
                onDisconnected(endpoint);
            }
        }
    }

    private int connectedCount() {
        int count = 0;
        for (Peer peer : peers.values()) if (linked(peer)) count++;
        return count;
    }

    private String endpointOf(String deviceId) {
        for (Map.Entry<String, Peer> entry : peers.entrySet()) {
            Peer peer = entry.getValue();
            if (peer.id.equals(deviceId) && peer.state.equals("connected")) return entry.getKey();
        }
        return null;
    }

    private Peer remember(String endpoint, String raw) {
        int cut = raw.indexOf('|');
        String id = cut < 0 ? raw : raw.substring(0, cut);
        // The same phone may return under a new endpoint id.
        Iterator<Map.Entry<String, Peer>> it = peers.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, Peer> entry = it.next();
            if (!entry.getKey().equals(endpoint) && entry.getValue().id.equals(id)
                    && entry.getValue().state.equals("found")) it.remove();
        }
        Peer peer = peers.get(endpoint);
        if (peer == null) {
            peer = new Peer();
            peers.put(endpoint, peer);
        }
        peer.id = id;
        String name = cut < 0 ? raw : raw.substring(cut + 1);
        peer.offersRelay = name.endsWith(RELAY_MARK);
        peer.name = peer.offersRelay ? name.substring(0, name.length() - RELAY_MARK.length()) : name;
        return peer;
    }

    private void emitPeer(String type, String endpoint) {
        Peer peer = peers.get(endpoint);
        JSONObject event = json(type);
        put(event, "endpoint", endpoint);
        if (peer != null) {
            put(event, "id", peer.id);
            put(event, "name", peer.name);
            put(event, "code", peer.code);
        }
        emit(event);
    }

    @Override
    public void onSearchStarted() {
        emit(json("started"));
    }

    @Override
    public void onSearchEnded() {
        Iterator<Peer> it = peers.values().iterator();
        while (it.hasNext()) if (it.next().state.equals("found")) it.remove();
        emit(json("searchEnded"));
        if (!isRunning()) MeshService.stop(context);
    }

    @Override
    public void onError(String code, String detail) {
        if (code.equals("start_failed")) {
            boolean refused = detail != null && detail.contains("MISSING_PERMISSION");
            // do not try again on our own for a while
            if (refused) quietUntil = SystemClock.elapsedRealtime() + 10 * 60_000L;
            // say so only to someone who has just asked for a search
            if (SystemClock.elapsedRealtime() - askedAt > 20_000L) return;
            askedAt = 0;
            if (refused) code = "permission";
            detail = null;
        }
        JSONObject event = json("error");
        put(event, "code", code);
        put(event, "detail", detail);
        emit(event);
    }

    @Override
    public void onFound(String endpoint, String name) {
        Peer peer = remember(endpoint, name);
        emitPeer("found", endpoint);
        boolean wanted = key(peer.id).length > 0 || (relayOn() && peer.offersRelay && relayCount() < MAX_RELAYS);
        if (peer.state.equals("found") && wanted && endpointOf(peer.id) == null) {
            // Random delay so two phones rarely call each other at the same moment.
            handler.postDelayed(() -> {
                Peer now = peers.get(endpoint);
                if (now != null && now.state.equals("found") && endpointOf(now.id) == null) {
                    connect(endpoint);
                    now.quiet = true;
                }
            }, (long) (Math.random() * 2000));
        }
    }

    @Override
    public void onLost(String endpoint) {
        Peer peer = peers.get(endpoint);
        if (peer != null && peer.state.equals("found")) {
            peers.remove(endpoint);
            emitPeer("lost", endpoint);
        }
    }

    @Override
    public void onRequest(String endpoint, String name, String code) {
        Peer peer = remember(endpoint, name);
        peer.state = "connecting";
        peer.code = code;
        peer.approved = false;
        peer.relay = false;
        peer.myHalf = null;
        peer.theirHalf = null;
        if (key(peer.id).length > 0) {
            nearby.answer(endpoint, true); // known phone: verified by key after connecting
            return;
        }
        if (relayOn() && peer.offersRelay && relayCount() < MAX_RELAYS) {
            peer.relay = true; // may only carry sealed messages
            nearby.answer(endpoint, true);
            return;
        }
        emitPeer("request", endpoint);
        if (!visible) notifier.message(peer.name, bangla() ? "সংযোগের অনুরোধ" : "Connection request");
    }

    @Override
    public void onConnected(String endpoint) {
        Peer peer = peers.get(endpoint);
        if (peer == null) return;
        if (key(peer.id).length > 0) {
            peer.nonce = Pairing.random();
            JSONObject hello = json(null);
            put(hello, "k", "hello");
            put(hello, "n", Pairing.hex(peer.nonce));
            write(endpoint, hello);
        } else if (peer.approved) {
            sendPairHalf(endpoint, peer);
            finishPairing(endpoint, peer);
        } else if (peer.relay) {
            peer.state = "relay";
            emitPeer("relay", endpoint);
            MeshService.start(context, false);
            flushHeld(endpoint);
        } else {
            nearby.disconnect(endpoint);
            onDisconnected(endpoint);
        }
    }

    @Override
    public void onConnectFailed(String endpoint) {
        Peer peer = peers.get(endpoint);
        if (peer == null || peer.state.equals("connected") || peer.state.equals("verify")) return;
        peer.state = "found";
        JSONObject event = json("connectFailed");
        put(event, "endpoint", endpoint);
        put(event, "quiet", peer.quiet);
        emit(event);
        // A known phone: try again a few times. Both sides calling at once often fails the first try.
        if (peer.quiet && key(peer.id).length > 0 && peer.tries++ < 3) {
            handler.postDelayed(() -> {
                Peer now = peers.get(endpoint);
                if (now != null && now.state.equals("found") && endpointOf(now.id) == null) {
                    connect(endpoint);
                    now.quiet = true;
                }
            }, 2000 + (long) (Math.random() * 4000));
        }
    }

    @Override
    public void onDisconnected(String endpoint) {
        if (endpoint.equals(callEndpoint)) endCall(false);
        if (!peers.containsKey(endpoint)) return;
        emitPeer("disconnected", endpoint);
        peers.remove(endpoint);
        reconnect(30_000); // try once right away
    }

    // ---- messages ----

    void sendMessage(String to, String messageId, String text, boolean notify) {
        JSONObject packet = json(null);
        put(packet, "k", "msg");
        put(packet, "id", messageId);
        put(packet, "src", myId());
        put(packet, "srcName", myName());
        put(packet, "dst", to);
        put(packet, "ttl", MAX_HOPS);
        put(packet, "text", text);
        put(packet, "n", notify);
        put(packet, "at", System.currentTimeMillis());
        markSeen(messageId);
        hold(packet);
        status(messageId, forward(packet, null) ? "sent" : "queued");
    }

    /** Sends to the destination if it is a neighbour, otherwise to every neighbour. */
    private boolean forward(JSONObject packet, String except) {
        String direct = endpointOf(packet.optString("dst"));
        if (direct != null) {
            write(direct, packet);
            return true;
        }
        boolean sent = false;
        for (Map.Entry<String, Peer> entry : peers.entrySet()) {
            if (entry.getKey().equals(except) || !linked(entry.getValue())) continue;
            write(entry.getKey(), packet);
            sent = true;
        }
        return sent;
    }

    private void write(String endpoint, JSONObject packet) {
        nearby.send(endpoint, Payload.fromBytes(packet.toString().getBytes(StandardCharsets.UTF_8)));
    }

    private void markSeen(String id) {
        seen.add(id);
        if (seen.size() > 1000) {
            Iterator<String> it = seen.iterator();
            it.next();
            it.remove();
        }
    }

    private void hold(JSONObject packet) {
        held.add(packet);
        if (held.size() > MAX_HELD) held.remove(0);
        saveHeld();
    }

    private void release(String messageId) {
        Iterator<JSONObject> it = held.iterator();
        while (it.hasNext()) if (it.next().optString("id").equals(messageId)) it.remove();
        saveHeld();
    }

    private void saveHeld() {
        prefs.edit().putString("held", new JSONArray(held).toString()).apply();
    }

    private void flushHeld(String endpoint) {
        long oldest = System.currentTimeMillis() - HOLD_MILLIS;
        Iterator<JSONObject> it = held.iterator();
        while (it.hasNext()) if (it.next().optLong("at") < oldest) it.remove();
        saveHeld();
        for (JSONObject packet : held) {
            write(endpoint, packet);
            if (packet.optString("src").equals(myId())) status(packet.optString("id"), "sent");
        }
    }

    @Override
    public void onBytes(String endpoint, byte[] bytes) {
        JSONObject packet;
        try {
            packet = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
        } catch (JSONException e) {
            return;
        }
        String kind = packet.optString("k");
        Peer sender = peers.get(endpoint);
        if (sender == null) return;
        if (kind.equals("pair") || kind.equals("hello") || kind.equals("proof")) {
            onPairing(endpoint, sender, packet);
            return;
        }
        if (kind.equals("pairreq")) {
            if (sender.relay) askToPairAgain(endpoint, sender);
            return;
        }
        boolean verified = sender.state.equals("connected");
        // before verification a relay link may only pass messages along
        if (!verified && !(sender.relay && (kind.equals("msg") || kind.equals("ack")))) return;
        if (kind.equals("unpair")) {
            prefs.edit().remove(keyName(sender.id)).apply();
            nearby.disconnect(endpoint);
            onDisconnected(endpoint);
            return;
        }
        if (kind.equals("rtc")) {
            JSONObject event = json("rtc");
            put(event, "from", sender.id);
            put(event, "name", sender.name);
            put(event, "data", packet.optString("d"));
            emit(event);
            return;
        }
        if (kind.equals("call")) {
            if (!packet.optString("a").equals("end") && callState.equals("idle")) wideBand = packet.optBoolean("hd");
            else if (packet.optString("a").equals("accept") && endpoint.equals(callEndpoint)) wideBand = packet.optBoolean("hd");
            onCallSignal(endpoint, packet.optString("a"));
            return;
        }
        String id = packet.optString("id");
        String destination = packet.optString("dst");
        String source = packet.optString("src");
        if (id.isEmpty() || destination.isEmpty() || source.isEmpty()) return;
        boolean fresh = !seen.contains(id);
        markSeen(id);

        if (kind.equals("ack")) {
            if (!fresh) return;
            release(packet.optString("ref"));
            if (destination.equals(myId())) status(packet.optString("ref"), "delivered");
            else relay(packet, endpoint);
        } else if (kind.equals("msg")) {
            if (destination.equals(myId())) {
                if (fresh) receive(packet);
                acknowledge(id, source, endpoint);
            } else if (fresh) {
                if (relay(packet, endpoint)) hold(packet);
            }
        }
    }

    private boolean relay(JSONObject packet, String from) {
        int hops = Math.min(packet.optInt("ttl"), MAX_HOPS);
        if (hops <= 0) return false;
        put(packet, "ttl", hops - 1);
        forward(packet, from);
        return true;
    }

    private void acknowledge(String messageId, String to, String via) {
        JSONObject ack = json(null);
        String ackId = "ack-" + messageId + "-" + System.currentTimeMillis();
        put(ack, "k", "ack");
        put(ack, "id", ackId);
        put(ack, "ref", messageId);
        put(ack, "src", myId());
        put(ack, "dst", to);
        put(ack, "ttl", MAX_HOPS);
        markSeen(ackId);
        write(via, ack);
    }

    private void receive(JSONObject packet) {
        String text = packet.optString("text");
        if (text.length() > 30_000) return;
        String name = packet.optString("srcName", packet.optString("src"));
        JSONObject event = json("message");
        put(event, "id", packet.optString("id"));
        put(event, "from", packet.optString("src"));
        put(event, "fromName", name);
        put(event, "text", text);
        put(event, "at", System.currentTimeMillis());
        keepOrEmit(event);
        // The page notifies with the readable text. Without a page only "new message" can be shown.
        if (ui == null && packet.optBoolean("n") && !isBlocked(packet.optString("src"))) notifier.message(name, bangla() ? "নতুন মেসেজ" : "New message");
    }

    private void status(String messageId, String value) {
        JSONObject event = json("status");
        put(event, "id", messageId);
        put(event, "status", value);
        keepOrEmit(event);
    }

    // ---- voice call (directly connected phones only) ----

    void startCall(String deviceId) {
        String endpoint = endpointOf(deviceId);
        if (endpoint == null || !callState.equals("idle")) return;
        callEndpoint = endpoint;
        callName = peers.get(endpoint).name;
        callPeerId = deviceId;
        outgoing = true;
        signal(endpoint, "invite");
        speaker = false;
        ringing = false;
        voice.route(true);
        voice.setSpeaker(false);
        devices.ringback();
        reassert();
        handler.postDelayed(ringTimeout, RING_MILLIS);
        emitCall("outgoing");
    }

    void acceptCall() {
        if (!callState.equals("incoming")) return;
        handler.removeCallbacks(ringTimeout);
        notifier.clearCall();
        signal(callEndpoint, "accept");
        openAudio();
    }

    void endCall(boolean timedOut) {
        if (callState.equals("idle")) return;
        boolean missed = callState.equals("incoming") && timedOut;
        signal(callEndpoint, "end");
        closeCall();
        if (missed) notifier.message(callName, bangla() ? "মিসড কল" : "Missed call");
    }

    void setMuted(boolean on) {
        muted = on;
        voice.setMuted(on);
        emitCall(callState);
    }

    void setSpeaker(boolean on) {
        speaker = on;
        voice.setSpeaker(on);
        if (callState.equals("active")) devices.setProximity(!on);
        emitCall(callState);
    }

    private void onCallSignal(String endpoint, String action) {
        Peer peer = peers.get(endpoint);
        if (peer == null) return;
        if (action.equals("invite")) {
            if (!callState.equals("idle") || isBlocked(peer.id)) {
                signal(endpoint, "end");
                return;
            }
            callEndpoint = endpoint;
            callName = peer.name;
            callPeerId = peer.id;
            outgoing = false;
            handler.postDelayed(ringTimeout, RING_MILLIS);
            signal(endpoint, "ringing");
            emitCall("incoming");
            notifier.call(peer.name, bangla() ? "ভয়েস কল আসছে" : "Incoming voice call");
        } else if (endpoint.equals(callEndpoint)) {
            if (action.equals("ringing") && callState.equals("outgoing")) {
                ringing = true;
                emitCall("outgoing");
            } else if (action.equals("accept") && callState.equals("outgoing")) {
                handler.removeCallbacks(ringTimeout);
                openAudio();
            } else if (action.equals("end")) {
                closeCall();
            }
        }
    }

    private void openAudio() {
        callSince = System.currentTimeMillis();
        devices.stopRingback();
        devices.begin();
        emitCall("active");
        MeshService.start(context, true);
        voice.start(callEndpoint, wideBand);
        voice.setSpeaker(speaker);
        reassert();
    }

    private void closeCall() {
        handler.removeCallbacks(ringTimeout);
        notifier.clearCall();
        boolean wasActive = callState.equals("active");
        logCall(wasActive);
        voice.stop();
        voice.route(false);
        handler.removeCallbacks(reroute);
        speaker = false;
        ringing = false;
        devices.end();
        muted = false;
        emitCall("idle");
        callEndpoint = null;
        if (wasActive) MeshService.start(context, false);
    }

    @Override
    public void onStream(String endpoint, Payload payload) {
        if (endpoint.equals(callEndpoint) && payload.asStream() != null) {
            voice.play(payload.asStream().asInputStream());
        }
    }

    private void signal(String endpoint, String action) {
        JSONObject packet = json(null);
        put(packet, "k", "call");
        put(packet, "a", action);
        put(packet, "hd", true);
        write(endpoint, packet);
    }

    private void emitCall(String state) {
        callState = state;
        JSONObject event = json("call");
        put(event, "state", state);
        put(event, "ringing", ringing);
        put(event, "name", callName);
        put(event, "id", callPeerId);
        put(event, "since", state.equals("active") ? callSince : 0);
        put(event, "muted", muted);
        put(event, "speaker", speaker);
        if (state.equals("idle")) speaker = false;
        emit(event);
    }

    /** Adds the finished call to the chat history. */
    private void logCall(boolean answered) {
        JSONObject event = json("calllog");
        put(event, "peer", callPeerId);
        put(event, "name", callName);
        put(event, "mine", outgoing);
        put(event, "answered", answered);
        put(event, "seconds", answered ? (System.currentTimeMillis() - callSince) / 1000 : 0);
        put(event, "at", System.currentTimeMillis());
        keepOrEmit(event);
    }

    // ---- events ----

    private boolean bangla() {
        return prefs.getString("lang", "bn").equals("bn");
    }

    private static JSONObject json(String type) {
        JSONObject object = new JSONObject();
        if (type != null) put(object, "type", type);
        return object;
    }

    private static void put(JSONObject object, String key, Object value) {
        try {
            object.put(key, value);
        } catch (JSONException ignored) {
        }
    }

    private void emit(JSONObject event) {
        if (ui != null) ui.deliver(event.toString().replace("\u2028", " ").replace("\u2029", " "));
    }

    /** Messages must not be lost when there is no screen. */
    private void keepOrEmit(JSONObject event) {
        if (ui != null) {
            emit(event);
            return;
        }
        try {
            JSONArray inbox = new JSONArray(prefs.getString("inbox", "[]"));
            inbox.put(event);
            prefs.edit().putString("inbox", inbox.toString()).apply();
        } catch (JSONException ignored) {
        }
    }
}
