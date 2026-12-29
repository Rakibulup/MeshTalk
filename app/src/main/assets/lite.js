/*
 * The fallback for calls whose direct (WebRTC) connection cannot be made: mobile networks often block it,
 * and two nearby phones without a shared Wi-Fi have no path for it at all. Sound and small pictures are
 * then carried, end-to-end encrypted, the same way messages travel. Lower quality, but it connects.
 */
(function () {
  'use strict';
  var RATE = 8000, EVERY = 250, SIDE = 256;

  // G.711 mu-law: one byte per sample, made for speech
  function encode(x) {
    var s = Math.max(-1, Math.min(1, x)) * 32767, sign = 0;
    if (s < 0) { s = -s; sign = 0x80; }
    s = Math.min(s, 32635) + 132;
    var exponent = 7;
    for (var mask = 0x4000; !(s & mask) && exponent > 0; mask >>= 1) exponent--;
    return ~(sign | (exponent << 4) | ((s >> (exponent + 3)) & 15)) & 255;
  }
  function decode(b) {
    var v = ~b & 255, e = (v >> 4) & 7, s = ((((v & 15) << 3) + 132) << e) - 132;
    return (v & 128 ? -s : s) / 32768;
  }

  // options: stream, video, self(), muted(), camOff(), send(packet), picture(address or ''), lost()
  function start(o) {
    var Context = window.AudioContext || window.webkitAudioContext;
    var mic = new Context(), out = new Context();
    var samples = [], position = 0, seq = 0, got = 0, acked = 0, playAt = 0, heard = Date.now();
    var source = mic.createMediaStreamSource(o.stream), tap = mic.createScriptProcessor(2048, 1, 1);
    var step = mic.sampleRate / RATE;
    tap.onaudioprocess = function (e) {
      var input = e.inputBuffer.getChannelData(0);
      e.outputBuffer.getChannelData(0).fill(0);
      for (; position < input.length; position += step) {
        // the average of the samples this one replaces, so high sounds do not turn into noise
        var from = Math.floor(position), to = Math.min(input.length, Math.floor(position + step) || from + 1), sum = 0;
        for (var i = from; i < to; i++) sum += input[i];
        samples.push(sum / Math.max(1, to - from));
      }
      position -= input.length;
      if (samples.length > RATE) samples.splice(0, samples.length - RATE / 2);
    };
    source.connect(tap);
    tap.connect(mic.destination);
    if (mic.state === 'suspended') mic.resume();
    if (out.state === 'suspended') out.resume();

    var canvas = document.createElement('canvas');
    function frame() {
      var v = o.self();
      if (!v || !v.videoWidth || o.camOff()) return '';
      if (v.paused) { var p = v.play(); if (p) p.catch(function () {}); }
      var scale = SIDE / Math.max(v.videoWidth, v.videoHeight);
      canvas.width = Math.round(v.videoWidth * scale);
      canvas.height = Math.round(v.videoHeight * scale);
      canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.45).split(',')[1];
    }

    var timer = setInterval(function () {
      if (Date.now() - heard > 15000) { o.lost(); return; }
      var take = samples.splice(0, samples.length), sound = '';
      if (!o.muted()) for (var i = 0; i < take.length; i++) sound += String.fromCharCode(encode(take[i]));
      var packet = { c: 'm', s: ++seq, r: got, a: btoa(sound) };
      // pictures wait when the other side is falling behind; speech does not
      if (o.video) {
        if (o.camOff()) packet.off = true;
        else if (seq - acked < 8 || seq % 8 === 0) { var picture = frame(); if (picture && picture.length < 16000) packet.v = picture; }
      }
      o.send(packet);
    }, EVERY);

    return {
      receive: function (d) {
        heard = Date.now();
        got = Math.max(got, Number(d.s) || 0);
        acked = Math.max(acked, Number(d.r) || 0);
        var app = window.Android;
        if (typeof d.a === 'string' && d.a && d.a.length < 12000 && app && app.callSound) app.callSound(d.a);
        else if (typeof d.a === 'string' && d.a && d.a.length < 12000) {
          var bytes;
          try { bytes = atob(d.a); } catch (e) { return; }
          var buffer = out.createBuffer(1, bytes.length, RATE), data = buffer.getChannelData(0);
          for (var i = 0; i < bytes.length; i++) data[i] = decode(bytes.charCodeAt(i));
          var now = out.currentTime;
          if (playAt < now || playAt - now > 1.2) playAt = now + 0.12;   // start over rather than lag
          var play = out.createBufferSource();
          play.buffer = buffer;
          play.connect(out.destination);
          play.start(playAt);
          playAt += buffer.duration;
        }
        if (d.off) o.picture('');
        else if (typeof d.v === 'string' && d.v.length < 16000 && /^[A-Za-z0-9+\/=]+$/.test(d.v)) o.picture('data:image/jpeg;base64,' + d.v);
      },
      stop: function () {
        clearInterval(timer);
        tap.onaudioprocess = null;
        source.disconnect();
        tap.disconnect();
        mic.close();
        out.close();
      }
    };
  }

  window.Lite = { start: start, encode: encode, decode: decode };
})();
