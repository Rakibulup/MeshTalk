/*
 * The browser version. The Android app gets window.Android from Java; on the web this file
 * provides the parts a browser can do: the server connection, ringing and notifications.
 */
(function () {
  'use strict';
  if (window.Android || !/^https?:$/.test(location.protocol)) return;
  window.WEB = true;
  var socket = null, url = '', auth = '', delay = 2000, timer = null;
  var audio = null, ringer = null, worker = null, pushKey = '';

  function emit(event) { if (window.onNative) window.onNative(event); }
  function later(action) { setTimeout(action, 0); }

  // ---- server connection ----
  function open() {
    clearTimeout(timer);
    if (!url) return;
    var ws = socket = new WebSocket(url);
    ws.onopen = function () { if (ws === socket) { delay = 2000; ws.send(auth); } };
    ws.onmessage = function (e) { if (ws === socket) emit({ type: 'net', data: e.data }); };
    ws.onclose = function (e) {
      if (ws !== socket) return;
      socket = null;
      emit({ type: 'netclosed' });
      // 1008: refused by the server, 4000: opened in another tab
      if (e.code === 1008 || e.code === 4000) return;
      timer = setTimeout(open, delay);
      delay = Math.min(delay * 2, 30000);
    };
  }
  function close() {
    clearTimeout(timer);
    var old = socket;
    socket = null;
    if (old) old.close();
  }
  function wake() { if (url && !socket) open(); }
  window.addEventListener('online', wake);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });

  // ---- sound ----
  function context() {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    return audio;
  }
  function beep(frequency, length) {
    try {
      var c = context(), tone = c.createOscillator(), gain = c.createGain();
      tone.frequency.value = frequency;
      gain.gain.value = 0.15;
      tone.connect(gain);
      gain.connect(c.destination);
      tone.start();
      tone.stop(c.currentTime + length);
    } catch (e) {}
  }
  function stopRing() { clearInterval(ringer); ringer = null; }
  function ringWith(frequency, every) {
    stopRing();
    var once = function () { beep(frequency, 0.8); };
    once();
    ringer = setInterval(once, every);
  }

  // ---- notifications ----
  function notify(title, body, chat) {
    if (!document.hidden || !window.Notification || Notification.permission !== 'granted' || !worker) return;
    worker.showNotification(title, { body: body, icon: 'icon-192.png', tag: chat ? 'meshtalk-' + chat : 'meshtalk',
      renotify: true, data: { chat: chat || null } });
  }
  function subscribe() {
    if (!pushKey || !worker || !worker.pushManager || !window.Notification || Notification.permission !== 'granted') return;
    var raw = atob(pushKey.replace(/-/g, '+').replace(/_/g, '/')), key = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) key[i] = raw.charCodeAt(i);
    worker.pushManager.getSubscription().then(function (old) {
      return old || worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    }).then(function (sub) {
      if (socket && socket.readyState === 1) socket.send(JSON.stringify({ t: 'push', endpoint: sub.endpoint }));
    }).catch(function () {});
  }
  if (navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.chat) emit({ type: 'openchat', id: e.data.chat });
    });
    navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; })
      .then(function (registration) { worker = registration; subscribe(); }).catch(function () {});
  }
  // Browsers only allow the question after a tap.
  document.addEventListener('click', function ask() {
    document.removeEventListener('click', ask);
    context();
    if (window.Notification && Notification.permission === 'default') {
      var answer = Notification.requestPermission(subscribe);
      if (answer) answer.then(subscribe);
    }
  });

  window.Android = {
    ready: function () {
      later(function () {
        emit({ type: 'state', searching: false, peers: [], auto: false, relay: false });
        var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
        if (!dark) return;
        emit({ type: 'night', on: dark.matches });
        if (dark.addEventListener) dark.addEventListener('change', function (e) { emit({ type: 'night', on: e.matches }); });
      });
    },
    identity: function () {},
    netConfig: function (address, message) {
      close();
      url = address;
      auth = message;
      delay = 2000;
      open();
    },
    netSend: function (text) { if (socket && socket.readyState === 1) socket.send(text); },
    push: function (key) { pushKey = key; subscribe(); },
    media: function (video) {
      var done = function (ok) { emit({ type: 'media', ok: ok }); };
      if (!navigator.mediaDevices) { later(function () { done(false); }); return; }
      navigator.mediaDevices.getUserMedia({ audio: true, video: !!video }).then(function (stream) {
        stream.getTracks().forEach(function (track) { track.stop(); });
        done(true);
      }).catch(function () { done(false); });
    },
    ring: function (name) {
      ringWith(700, 1800);
      notify(name, 'কল আসছে · Incoming call');
    },
    webCall: function (state) {
      if (state === 'outgoing') ringWith(440, 3000);
      else stopRing();
    },
    notifyMessage: function (chat, title, text) { notify(title, text, chat); },
    share: function (text) {
      if (navigator.share) navigator.share({ text: text }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { window.App.toast(text); });
      else window.App.ask(text, null, false, null);
    },
    theme: function (dark) {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = dark ? '#101819' : '#ffffff';
    },
    webSpeaker: function () {}, callScreen: function () {}, rtcSend: function () {}, send: function () {}
  };
})();
