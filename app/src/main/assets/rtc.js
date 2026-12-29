/* Video calls, and voice calls over the internet (WebRTC). Nearby voice calls are handled in Java. */
(function () {
  'use strict';
  var App = window.App, t = App.t, Net = window.Net;
  var call = null, mediaWaiter = null, ended = [];

  function android() { return window.Android; }

  function askPermission(video) {
    return new Promise(function (resolve, reject) {
      mediaWaiter = function (ok) { if (ok) resolve(); else reject(new Error('permission')); };
      android().media(video);
    });
  }

  function send(c, data) {
    data.k = 'call';
    data.cid = c.cid;
    data.name = App.me.name;
    var path = c.path;
    // the nearby link can drop during a call: carry on by internet
    if (path === 'near' && !App.endpointOf(c.peer) && Net.ready()) path = 'net';
    if (path === 'net') Net.send(c.peer, data.c === 'offer' ? 'offer' : data.c === 'm' ? 'live' : 'sig', data);
    else android().rtcSend(c.peer, JSON.stringify(data));
  }

  // Wait until the addresses are in the description, so one message is enough.
  function gathered(pc) {
    return new Promise(function (resolve) {
      if (pc.iceGatheringState === 'complete') return resolve();
      var soon = null;
      pc.addEventListener('icegatheringstatechange', function () { if (pc.iceGatheringState === 'complete') resolve(); });
      // an address that works across the internet is enough: do not wait for the rest
      pc.addEventListener('icecandidate', function (e) {
        if (e.candidate && !soon && / typ (srflx|relay)/.test(e.candidate.candidate)) soon = setTimeout(resolve, 200);
      });
      setTimeout(resolve, 1800);
    });
  }

  function newCall(peer, name, video, path, cid) {
    return { peer: peer, name: name, video: video, path: path, cid: cid, state: 'idle', speaker: video, muted: false, camOff: false,
      facing: 'user', since: 0, timers: [], local: null, pc: null, localView: null, remoteView: null };
  }

  function view(stream, cls, silent) {
    var v = document.createElement('video');
    v.className = cls;
    v.autoplay = true;
    v.setAttribute('playsinline', '');
    v.muted = silent;
    v.srcObject = stream;
    return v;
  }

  function later(c, ms, action) { c.timers.push(setTimeout(function () { if (call === c) action(); }, ms)); }

  // Ask for better speech: a higher bit rate, and repair of lost packets.
  function clearer(sdp) {
    var opus = /a=rtpmap:(\d+) opus\//i.exec(sdp);
    if (!opus) return sdp;
    return sdp.replace(new RegExp('a=fmtp:' + opus[1] + ' ([^\r\n]*)'), function (line, params) {
      if (/maxaveragebitrate/.test(params)) return line;
      return line + ';maxaveragebitrate=48000' + (/useinbandfec/.test(params) ? '' : ';useinbandfec=1');
    });
  }

  // The direct connection could not be made: carry the call ourselves (see lite.js).
  function lite(c, tell) {
    if (call !== c || c.lite || !c.local) return;
    if (tell) send(c, { c: 'lite' });
    App.store('lite:' + c.peer, Date.now());
    var pc = c.pc;
    c.remoteView = null;
    if (c.video) {
      c.remoteView = document.createElement('img');
      c.remoteView.className = 'remote';
      c.remoteView.alt = '';
    }
    try {
      c.lite = window.Lite.start({
        stream: c.local, video: c.video,
        self: function () { return c.localView; },
        muted: function () { return c.muted; },
        camOff: function () { return c.camOff; },
        send: function (packet) { if (call === c) send(c, packet); },
        picture: function (src) {
          if (!c.remoteView) return;
          if (src) c.remoteView.src = src; else c.remoteView.removeAttribute('src');
        },
        lost: function () { if (call === c) end(true, 'netCallFailed'); }
      });
    } catch (e) { end(true, 'netCallFailed'); return; }
    if (pc) pc.close();
    if (c.state !== 'active') {
      c.state = 'active';
      c.since = Date.now();
      android().webCall('active', c.video);
    }
    show();
  }

  function connectMedia(c) {
    return askPermission(c.video).then(function () {
      return navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        video: c.video ? { facingMode: c.facing, width: { ideal: 640 }, height: { ideal: 480 } } : false
      });
    }).then(function (stream) {
      if (call !== c) { stream.getTracks().forEach(function (x) { x.stop(); }); throw new Error('ended'); }
      c.local = stream;
      c.localView = view(stream, 'local', true);
      var pc = c.pc = new RTCPeerConnection({ iceServers: Net.ready() ? Net.ice() : [] });
      stream.getTracks().forEach(function (track) { pc.addTrack(track, stream); });
      pc.ontrack = function (e) {
        if (!c.remoteView) c.remoteView = view(e.streams[0], 'remote', false);
        else c.remoteView.srcObject = e.streams[0];
        show();
      };
      pc.oniceconnectionstatechange = function () {
        if (c.lite) return;
        var s = pc.iceConnectionState;
        if ((s === 'connected' || s === 'completed') && c.state !== 'active') {
          c.state = 'active';
          c.since = Date.now();
          App.store('lite:' + c.peer, 0);
          android().webCall('active', c.video);
          show();
        } else if (s === 'failed' && c.answered) {
          lite(c, true);
        } else if (s === 'disconnected') {
          later(c, 8000, function () { if (pc.iceConnectionState === 'disconnected') lite(c, true); });
        }
      };
      return pc;
    });
  }

  // How long a direct connection is given. Shorter when the last call with them could not make one.
  function patience(c, usual) {
    return Date.now() - App.load('lite:' + c.peer, 0) < 3600000 ? 1500 : usual;
  }

  function fail(c, error) {
    if (call !== c) return;
    end(true, error && error.message === 'permission' ? 'camMic' : 'netCallFailed');
  }

  function start(peer, name, video, path) {
    if (call || !android()) return;
    var c = call = newCall(peer, name, video, path, App.me.id + '-' + Date.now());
    c.state = 'outgoing';
    c.outgoing = true;
    android().callScreen(true);
    show();
    connectMedia(c).then(function (pc) {
      android().webCall('outgoing', video);
      show();
      return pc.createOffer().then(function (offer) { return pc.setLocalDescription({ type: offer.type, sdp: clearer(offer.sdp) }); })
        .then(function () { return gathered(pc); });
    }).then(function () {
      if (call !== c) return;
      send(c, { c: 'offer', video: video, sdp: c.pc.localDescription.sdp });
      later(c, 45000, function () { if (c.state === 'outgoing') end(true, 'noAnswer'); });
    }).catch(function (e) { fail(c, e); });
  }

  function accept() {
    var c = call;
    if (!c || c.state !== 'incoming') return;
    c.state = 'connecting';
    send(c, { c: 'accepted' });   // the caller hears of it at once, before anything is set up
    android().webCall('accepted', c.video);
    show();
    connectMedia(c).then(function (pc) {
      return pc.setRemoteDescription({ type: 'offer', sdp: c.offer })
        .then(function () { return pc.createAnswer(); })
        .then(function (answer) { return pc.setLocalDescription({ type: answer.type, sdp: clearer(answer.sdp) }); })
        .then(function () { return gathered(pc); });
    }).then(function () {
      if (call !== c) return;
      if (c.lite) return;
      c.answered = true;
      send(c, { c: 'answer', sdp: c.pc.localDescription.sdp });
      later(c, patience(c, 6000), function () { if (c.state !== 'active') lite(c, true); });
    }).catch(function (e) { fail(c, e); });
  }

  function log(peer, name, mine, seconds, answered, video) {
    App.logCall({ peer: peer, name: name, mine: mine, seconds: seconds, answered: answered, video: video, at: Date.now() });
  }

  function end(tell, reason) {
    var c = call;
    if (!c) return;
    call = null;
    ended.push(c.cid);
    if (ended.length > 20) ended.shift();
    if (tell) send(c, { c: 'end' });
    if (c.lite) c.lite.stop();
    c.timers.forEach(clearTimeout);
    if (c.local) c.local.getTracks().forEach(function (x) { x.stop(); });
    if (c.pc) c.pc.close();
    android().webCall('idle', c.video);
    android().callScreen(false);
    log(c.peer, c.name, !!c.outgoing, c.since ? Math.floor((Date.now() - c.since) / 1000) : 0, !!c.since, c.video);
    show();
    if (reason) App.toast(t(reason));
  }

  function signal(from, data, age, path) {
    var name = String(data.name || from).slice(0, 30);
    if (data.c === 'offer' && (call && call.cid === data.cid || ended.indexOf(data.cid) >= 0)) return;   // delivered again
    if (data.c === 'offer') {
      if (age > 45000) { log(from, name, false, 0, false, !!data.video); return; }
      if (call || App.nativeBusy()) { send({ peer: from, cid: data.cid, path: path }, { c: 'end', busy: true }); return; }
      var c = call = newCall(from, name, !!data.video, path, data.cid);
      c.state = 'incoming';
      c.offer = data.sdp;
      Net.refreshIce();
      android().callScreen(true);
      android().ring(name);
      later(c, 40000, function () { if (c.state === 'incoming') end(false); });
      send(c, { c: 'ringing' });
      show();
    } else if (call && call.cid === data.cid && call.peer === from) {
      var current = call;
      if (data.c === 'ringing' && current.state === 'outgoing') {
        current.ringing = true;
        show();
      } else if (data.c === 'accepted' && current.state === 'outgoing') {
        current.state = 'connecting';
        android().webCall('accepted', current.video);
        later(current, 25000, function () { if (current.state !== 'active') end(true, 'netCallFailed'); });
        show();
      } else if (data.c === 'answer' && current.outgoing && !current.described && current.state !== 'active') {
        current.described = true;
        if (current.state === 'outgoing') android().webCall('accepted', current.video);
        current.state = 'connecting';
        show();
        current.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp }).then(function () {
          current.answered = true;
          later(current, patience(current, 5000), function () { if (current.state !== 'active') lite(current, true); });
        }).catch(function (e) { if (!current.lite) fail(current, e); });
      } else if (data.c === 'lite' && current.state !== 'incoming') {
        lite(current, false);
      } else if (data.c === 'm') {
        if (current.lite) current.lite.receive(data);
      } else if (data.c === 'end') {
        end(false, data.busy ? 'busy' : undefined);
      }
    }
  }

  function switchCamera() {
    var c = call;
    if (!c || !c.local || !c.video) return;
    var next = c.facing === 'user' ? 'environment' : 'user';
    c.local.getVideoTracks().forEach(function (x) { x.stop(); });   // some phones allow one camera at a time
    navigator.mediaDevices.getUserMedia({ video: { facingMode: next } }).then(function (stream) {
      if (call !== c) { stream.getTracks().forEach(function (x) { x.stop(); }); return; }
      c.facing = next;
      var track = stream.getVideoTracks()[0];
      track.enabled = !c.camOff;
      c.local.getVideoTracks().forEach(function (x) { c.local.removeTrack(x); });
      c.local.addTrack(track);
      if (!c.lite) c.pc.getSenders().forEach(function (s) { if (s.track && s.track.kind === 'video') s.replaceTrack(track); });
      c.localView.srcObject = c.local;
      show();
    }).catch(function () { App.toast(t('camMic')); });
  }

  var clock;
  function show() {
    clearInterval(clock);
    var screen = App.byId('call'), c = call;
    screen.textContent = '';
    if (!c) { screen.className = 'hidden'; return; }
    var video = c.video && c.remoteView && c.state === 'active';
    screen.className = c.state + (video ? ' video' : '');
    var label = c.state === 'incoming' ? t(c.video ? 'incomingVideo' : 'incoming') : c.state === 'outgoing' ? t(c.ringing ? 'ringing' : 'calling') : t('connecting');
    var status = App.el('div', 'status', label);
    var controls = App.el('div', 'controls');
    function control(icon, text, cls, action) {
      controls.appendChild(App.add(App.el('div', 'control'), App.iconButton('big ' + cls, icon, text, action), App.el('div', '', text)));
    }
    var hangUp = function () { end(true); };
    if (c.state === 'incoming') {
      controls.className += ' swipes';
      controls.appendChild(App.swiper('phone', t('reject'), 'red down', hangUp));
      controls.appendChild(App.swiper(c.video ? 'video' : 'phone', t('accept'), 'green', accept));
    } else {
      if (c.local) {
        control(c.muted ? 'micOff' : 'mic', t(c.muted ? 'muted' : 'mute'), c.muted ? 'active' : '', function () {
          c.muted = !c.muted;
          c.local.getAudioTracks().forEach(function (x) { x.enabled = !c.muted; });
          show();
        });
        if (c.video) {
          control('video', t('camera'), c.camOff ? 'active' : '', function () {
            c.camOff = !c.camOff;
            c.local.getVideoTracks().forEach(function (x) { x.enabled = !c.camOff; });
            show();
          });
          control('flip', t('flip'), '', switchCamera);
        }
        control('speaker', t('speaker'), c.speaker ? 'active' : '', function () {
          c.speaker = !c.speaker;
          android().webSpeaker(c.speaker, c.video);
          show();
        });
      }
      control('phone', t('end'), 'red down', hangUp);
    }
    if (c.remoteView) screen.appendChild(c.remoteView);       // also plays the sound in voice calls
    if (c.localView && c.video) screen.appendChild(c.localView);
    App.add(screen, App.el('div', 'brand', App.t('appName')), App.add(App.el('div', 'face'), App.avatar(c.name)),
      App.el('div', 'who', c.name), status, controls);
    [c.remoteView, c.localView].forEach(function (v) { if (v && v.play && v.parentNode) { var p = v.play(); if (p) p.catch(function () {}); } });
    if (c.state === 'active') {
      var tick = function () { status.textContent = App.duration(Math.floor((Date.now() - c.since) / 1000)) + (c.lite ? ' · ' + t('lite') : ''); };
      tick();
      clock = setInterval(tick, 1000);
    }
  }

  window.Rtc = {
    start: start,
    signal: signal,
    busy: function () { return !!call; },
    media: function (ok) { if (mediaWaiter) mediaWaiter(ok); mediaWaiter = null; }
  };
})();
