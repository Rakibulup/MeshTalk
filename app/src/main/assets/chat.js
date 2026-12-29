/* The conversation screen. */
(function () {
  'use strict';
  var App = window.App, t = App.t, el = App.el, add = App.add;
  var EMOJI = ('😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😜 🤪 🤗 🤭 🤔 🤐 😐 😏 😒 🙄 😬 😌 😔 😴 😷 🤒 🤢 🥵 🥶 😵 🤯 🥳 😎 🤓 ' +
    '😕 😟 🙁 😮 😲 😳 🥺 😨 😰 😢 😭 😱 😖 😞 😓 😩 😤 😡 😠 🤬 👍 👎 👌 ✌️ 🤞 🤟 🤙 👈 👉 👆 👇 ✋ 👋 👏 🙌 🤲 🤝 🙏 💪 ' +
    '❤️ 🧡 💛 💚 💙 💜 🖤 💔 💕 💯 🔥 ✨ ⭐ 🎉 🎊 🎂 🎁 🌹 🌺 🌸 🌞 🌙 ☔ ⚡ 🍎 🍌 🥭 🍚 🍛 🍔 🍕 ☕ 🍵 ⚽ 🏏 🎮 🎵 📷 📞 💻 🏠 🚗 ✈️ ✅ ❌ ❓').split(' ');
  var QUICK = ['❤️', '😂', '😮', '😢', '🙏', '👍'];

  var picked = null;   // message id -> true while several are being selected
  var replyTo = null, editing = null, emojiOpen = false, preset = null;
  var recording = null, player = null, playingId = null;
  var typers = {}, lastTyping = 0;
  var stick = true, jump = false, seen = 0;   // stick: the newest message is in view

  function reset() {
    picked = null;
    replyTo = editing = preset = null;
    emojiOpen = false;
    stick = true;
    jump = false;
    stopRecording(false);
    if (player) { player.pause(); player = null; playingId = null; }
  }

  function back() {
    if (closeViewer()) return true;
    if (App.openId() === null) return false;
    if (picked) { picked = null; App.render(); return true; }
    if (recording) { stopRecording(false); App.render(); return true; }
    if (emojiOpen || replyTo || editing) {
      if (editing) preset = '';
      emojiOpen = false;
      replyTo = editing = null;
      App.render();
      return true;
    }
    return false;
  }

  function call(id, video) {
    if (window.Manage.blocked(id)) { App.toast(t('youBlocked')); return; }
    var chat = App.chats()[id];
    var near = !!App.endpointOf(id);
    if (!video && near) App.native('call', id);
    else if (near || window.Net.ready()) window.Rtc.start(id, App.chatName(chat), video, near ? 'near' : 'net');
    else if (window.Android && window.Android.reach) window.Android.reach(id, video, false);   // find the phone first
    else App.toast(t('netOff'));
  }

  // ---- typing and recording indicators ----
  function typing(from, what) {
    if (what === 'stop') delete typers[from];
    else typers[from] = { what: what, until: Date.now() + 5000 };
    indicator();
    setTimeout(indicator, 5200);
  }
  function indicator() {
    var id = App.openId(), box = App.byId('typing');
    if (!id || !box || !App.byId('peerStatus')) return;
    var state = typers[id] && typers[id].until > Date.now() ? typers[id].what : null;
    var status = App.byId('peerStatus');
    status.textContent = state ? t(state === 'voice' ? 'isRecording' : 'isTyping') : status.getAttribute('data-normal');
    status.className = state ? 'muted live' : 'muted';
    box.className = state ? 'msg typing' : 'hidden';
    box.textContent = '';
    if (state === 'voice') box.appendChild(App.icon('mic'));
    if (state) add(box, el('i'), el('i'), el('i'));
    var list = box.parentNode;
    if (state && list && stick) list.scrollTop = list.scrollHeight;
  }

  // ---- voice recording ----
  function askToRecord(id) {
    if (!window.Android) { App.toast(t('noApp')); return; }
    recording = { to: id, waiting: true };
    window.Android.media(false);
  }
  function media(ok) {
    if (!recording || !recording.waiting) return false;
    if (!ok) { recording = null; App.toast(t('mic')); return true; }
    var session = recording;
    session.waiting = false;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (recording !== session) { stream.getTracks().forEach(function (x) { x.stop(); }); return; }
      var chunks = [];
      var recorder = new MediaRecorder(stream, { audioBitsPerSecond: 16000 });
      session.recorder = recorder;
      session.start = Date.now();
      recorder.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = function () {
        stream.getTracks().forEach(function (x) { x.stop(); });
        if (!session.send) return;
        var blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        var reader = new FileReader();
        reader.onload = function () {
          var url = reader.result, comma = url.indexOf(',', url.indexOf('base64'));
          window.Msg.sendVoice(session.to, { mime: blob.type, data: url.slice(comma + 1), seconds: session.seconds }, session.reply);
        };
        reader.readAsDataURL(blob);
      };
      recorder.start();
      session.timer = setInterval(function () {
        var seconds = Math.floor((Date.now() - session.start) / 1000);
        var label = App.byId('rectime');
        if (label) label.textContent = t('recording') + '  ' + App.duration(seconds);
        if (Date.now() - lastTyping > 2500) { lastTyping = Date.now(); window.Msg.typing(session.to, 'voice'); }
        if (seconds >= 60) { stopRecording(true); App.render(); }
      }, 500);
      window.Msg.typing(session.to, 'voice');
      App.render();
    }).catch(function () { recording = null; App.toast(t('voiceFail')); App.render(); });
    return true;
  }
  function stopRecording(send) {
    var session = recording;
    if (!session) return;
    recording = null;
    clearInterval(session.timer);
    if (!session.recorder) return;
    session.seconds = Math.max(1, Math.round((Date.now() - session.start) / 1000));
    session.send = send;
    session.reply = replyTo;
    if (send) replyTo = null;
    session.recorder.stop();
    window.Msg.typing(session.to, 'stop');
  }

  // ---- photos: made small on the phone, so they also travel between nearby phones ----
  var photos = {};     // id -> data address of photos already read from storage
  var LIMIT = 260000;  // base64 characters, about 190 KB

  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function () {
        var img = new Image();
        img.onerror = reject;
        img.onload = function () {
          var max = 1280, quality = 0.75, data, w, h;
          do {
            var scale = Math.min(1, max / Math.max(img.width, img.height));
            w = Math.max(1, Math.round(img.width * scale));
            h = Math.max(1, Math.round(img.height * scale));
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var paint = canvas.getContext('2d');
            paint.fillStyle = '#fff';
            paint.fillRect(0, 0, w, h);
            paint.drawImage(img, 0, 0, w, h);
            data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
            if (quality > 0.55) quality -= 0.1; else max = Math.round(max * 0.8);
          } while (data.length > LIMIT && max > 300);
          resolve({ mime: 'image/jpeg', data: data, w: w, h: h });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function pickPhoto(id) {
    if (!window.Android) { App.toast(t('noApp')); return; }
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.id = 'photofile';
    input.className = 'hidden';
    var old = App.byId('photofile');
    if (old) old.parentNode.removeChild(old);
    input.onchange = function () {
      var file = input.files && input.files[0];
      input.parentNode.removeChild(input);
      if (!file) return;
      var reply = replyTo;
      replyTo = null;
      shrink(file).then(function (photo) { return window.Msg.sendImage(id, photo, reply); })
        .catch(function () { App.toast(t('photoFail')); });
    };
    document.body.appendChild(input);
    input.click();
  }

  function source(id) {
    if (photos[id]) return Promise.resolve(photos[id]);
    return window.Msg.audio(id).then(function (clip) {
      if (!clip) return null;
      photos[id] = 'data:image/jpeg;base64,' + clip.data;
      return photos[id];
    });
  }

  function viewPhoto(m) {
    source(m.id).then(function (src) {
      if (!src) return;
      var screen = el('div', 'viewer'), img = el('img');
      screen.id = 'viewer';
      img.src = src;
      var close = App.iconButton('round plain', 'close', 'Close', closeViewer);
      var keep = App.button('btn', t('download'), function () {
        if (window.Android.saveImage) { window.Android.saveImage(src.split(',')[1]); return; }
        var link = document.createElement('a');
        link.href = src;
        link.download = 'meshtalk-' + m.time + '.jpg';
        document.body.appendChild(link);
        link.click();
        link.parentNode.removeChild(link);
      });
      add(screen, close, img, keep);
      closeViewer();
      document.body.appendChild(screen);
    });
  }
  function view(src) {
    var screen = el('div', 'viewer'), img = el('img', 'avatarfull');
    screen.id = 'viewer';
    img.src = src;
    add(screen, App.iconButton('round plain', 'close', 'Close', closeViewer), img);
    closeViewer();
    document.body.appendChild(screen);
  }
  function closeViewer() {
    var open = App.byId('viewer');
    if (open) open.parentNode.removeChild(open);
    return !!open;
  }

  var BARS = 32, waves = {}, frame = 0, total = 0;

  // The shape of a recording, read from its sound; an even pattern until that is done.
  function waveOf(m) {
    if (waves[m.id]) return waves[m.id];
    var item = waves[m.id] = { bars: [], seconds: m.audio.seconds };
    for (var i = 0; i < BARS; i++) item.bars.push(0.25 + (m.id.charCodeAt((i * 3) % m.id.length) * (i + 3) % 17) / 40);
    var Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Context) return item;
    window.Msg.audio(m.id).then(function (clip) {
      if (!clip) return;
      var bytes = atob(clip.data), data = new Uint8Array(bytes.length);
      for (var i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i);
      new Context(1, 1, 22050).decodeAudioData(data.buffer, function (sound) {
        var samples = sound.getChannelData(0), size = Math.floor(samples.length / BARS), peaks = [], top = 0.01;
        for (var b = 0; b < BARS; b++) {
          var sum = 0;
          for (var i = b * size; i < (b + 1) * size; i++) sum += samples[i] * samples[i];
          peaks.push(Math.sqrt(sum / size));
          top = Math.max(top, peaks[b]);
        }
        item.bars = peaks.map(function (v) { return Math.max(0.12, v / top); });
        item.seconds = sound.duration;
        var box = document.querySelector('[data-voice="' + m.id + '"]');
        if (box) paint(box, m.id, item);
      }, function () {});
    }).catch(function () {});
    return item;
  }

  // Heights, how far it has played, and the time still left.
  function paint(box, id, item) {
    var mine = playingId === id && player;
    var length = mine && isFinite(player.duration) && player.duration > 0 ? player.duration : item.seconds;
    var at = mine ? Math.min(player.currentTime, length) : 0;
    var bars = box.querySelectorAll('.wave i'), done = length ? at / length * bars.length : 0;
    for (var i = 0; i < bars.length; i++) {
      bars[i].style.height = Math.round(4 + item.bars[i] * 22) + 'px';
      bars[i].className = i < done ? 'done' : '';
    }
    box.querySelector('.left').textContent = App.duration(Math.max(0, Math.ceil(length - at - 0.05)));
  }
  function follow() {
    cancelAnimationFrame(frame);
    var box = document.querySelector('[data-voice="' + playingId + '"]');
    if (box && waves[playingId]) paint(box, playingId, waves[playingId]);
    if (player && !player.paused) frame = requestAnimationFrame(follow);
  }

  function voice(m) {
    var item = waveOf(m), playing = playingId === m.id && player && !player.paused;
    var wave = el('div', 'wave');
    for (var i = 0; i < BARS; i++) wave.appendChild(el('i'));
    wave.onclick = function (e) {   // jump to the touched place
      var edge = wave.getBoundingClientRect();
      play(m.id, Math.max(0, Math.min(1, (e.clientX - edge.left) / edge.width)));
    };
    var box = add(el('div', 'voice'), App.iconButton('playbtn', playing ? 'pause' : 'play', playing ? 'Pause' : 'Play', function () { play(m.id); }),
      add(el('div', 'track'), wave, el('span', 'left')));
    box.setAttribute('data-voice', m.id);
    paint(box, m.id, item);
    return box;
  }

  function play(id, from) {
    var length = waves[id] ? waves[id].seconds : 0;
    function seek() { if (from !== undefined && length) try { player.currentTime = from * length; } catch (e) {} }
    if (player && playingId === id) {
      if (from !== undefined) { seek(); if (player.paused) player.play(); }
      else if (player.paused) player.play();
      else player.pause();
      App.render();
      follow();
      return;
    }
    if (player) player.pause();
    window.Msg.audio(id).then(function (clip) {
      if (!clip) return;
      player = new Audio('data:' + clip.mime + ';base64,' + clip.data);
      playingId = id;
      player.onended = function () { player = null; playingId = null; App.render(); };
      player.onloadedmetadata = seek;
      player.play();
      App.render();
      follow();
    });
  }

  // ---- a look of its own for each chat (kept on this phone) ----
  var THEMES = ['teal', 'blue', 'violet', 'pink', 'orange', 'green', 'slate'];
  var walls = {};   // chat id -> picture address, '' when it has none

  function dress(id, chat, body, area, top) {
    var theme = chat.theme || {};
    var name = THEMES.indexOf(theme.c) >= 0 ? theme.c : 'teal';
    [body, area, top].forEach(function (part) { part.className += ' theme-' + name; });
    if (!theme.wall) return;
    var layer = el('div', 'wall');
    layer.style.opacity = (theme.clear || 45) / 100;
    body.insertBefore(layer, body.firstChild);
    function show() { if (walls[id]) layer.style.backgroundImage = 'url(' + walls[id] + ')'; }
    if (walls[id] !== undefined) show();
    else window.Msg.wall(id).then(function (data) { walls[id] = data || ''; show(); }).catch(function () {});
  }

  function pickWall(id, done) {
    if (!window.Android) { App.toast(t('noApp')); return; }
    var old = App.byId('wallfile');
    if (old) old.parentNode.removeChild(old);
    var input = el('input', 'hidden');
    input.type = 'file';
    input.accept = 'image/*';
    input.id = 'wallfile';
    input.onchange = function () {
      var file = input.files && input.files[0];
      input.parentNode.removeChild(input);
      if (!file) return;
      shrink(file).then(function (made) {
        return setWall(id, 'data:image/jpeg;base64,' + made.data).then(function () {
          done();
          return window.Msg.sendWall(id, { mime: 'image/jpeg', data: made.data });
        });
      }).catch(function () { App.toast(t('photoFail')); });
    };
    document.body.appendChild(input);
    input.click();
  }

  function setWall(id, data) {
    walls[id] = data;
    return window.Msg.setWall(id, data);
  }

  function themeSheet(id) {
    var chat = App.chats()[id];
    if (!chat) return;
    function keep(changes) {
      chat.theme = chat.theme || {};
      Object.keys(changes).forEach(function (k) { chat.theme[k] = changes[k]; });
      chat.theme.at = Date.now();
      App.saveChats();
      window.Msg.sendTheme(id);
      App.render();
    }
    App.sheet(function (panel, close) {
      var theme = chat.theme || {};
      var swatches = el('div', 'swatches');
      THEMES.forEach(function (name) {
        var choice = App.button('swatch theme-' + name + (name === (theme.c || 'teal') ? ' on' : ''), '', function () {
          keep({ c: name });
          themeSheet(id);
        });
        choice.setAttribute('aria-label', name);
        swatches.appendChild(choice);
      });
      add(panel, el('h2', '', t('chatTheme')), el('p', 'muted', t('themeLocal')), swatches, el('h3', '', t('wallpaper')),
        App.button('btn wide', t('chooseWall'), function () { pickWall(id, function () { keep({ wall: true, wallAt: Date.now() }); themeSheet(id); }); }));
      if (theme.wall) {
        var range = el('input', 'range');
        range.type = 'range';
        range.min = 15;
        range.max = 100;
        range.value = theme.clear || 45;
        range.setAttribute('aria-label', t('clarity'));
        range.oninput = function () {
          var layer = document.querySelector('.wall');
          if (layer) layer.style.opacity = range.value / 100;
        };
        range.onchange = function () { keep({ clear: Number(range.value) }); };
        add(panel, el('p', 'muted', t('clarity')), range, App.button('btn ghost wide', t('removeWall'), function () {
          setWall(id, '');
          keep({ wall: false, wallAt: Date.now() });
          themeSheet(id);
        }));
      }
      panel.appendChild(App.button('btn ghost wide', t('done'), close));
    });
  }

  // ---- actions on one message ----
  function startReply(m) {
    if (m.deleted) return;
    replyTo = m;
    editing = null;
    emojiOpen = false;
    App.render();
    var input = App.byId('input');
    if (input) input.focus();
  }
  function actions(id, m) {
    App.sheet(function (panel, close) {
      function item(iconName, label, cls, action) {
        var line = add(el('button', 'choice ' + cls), App.icon(iconName), el('span', '', label));
        line.onclick = function () { close(); action(); };
        panel.appendChild(line);
      }
      if (!m.deleted && !m.call) {
        var bar = el('div', 'reactbar');
        QUICK.concat(['+']).forEach(function (emoji) {
          var choice = App.button(m.reactions && m.reactions.me === emoji ? 'on' : '', emoji, function () {
            if (emoji !== '+') { close(); window.Msg.react(id, m, emoji); return; }
            var grid = el('div', 'emojis');
            EMOJI.forEach(function (e) { grid.appendChild(App.button('', e, function () { close(); window.Msg.react(id, m, e); })); });
            panel.textContent = '';
            panel.appendChild(grid);
          });
          if (emoji === '+') { choice.textContent = ''; choice.appendChild(App.icon('plus')); choice.setAttribute('aria-label', 'Emoji'); }
          bar.appendChild(choice);
        });
        panel.appendChild(bar);
      }
      if (!m.deleted) item('reply', t('reply'), '', function () { startReply(m); });
      item('check', t('select'), '', function () { picked = {}; picked[m.id] = true; emojiOpen = false; replyTo = editing = null; App.render(); });
      if (!m.deleted && !m.call) item('forward', t('forward'), '', function () { window.Manage.forward([m]); });
      var pinned = App.chats()[id].pin === m.id;
      if (!m.deleted && !m.call) item('pin', t(pinned ? 'unpin' : 'pin'), '', function () { window.Msg.pin(id, m, !pinned); });
      if (m.text) item('copy', t('copy'), '', function () { copy(m.text); });
      if (m.mine && m.text && !m.deleted && !m.call) item('edit', t('edit'), '', function () {
        editing = m;
        replyTo = null;
        preset = m.text;
        App.render();
        App.byId('input').focus();
      });
      if (m.mine && !m.deleted && !m.call) item('trash', t('delAll'), 'danger', function () { window.Msg.remove(id, m, true); });
      item('trash', t('delMe'), 'danger', function () { window.Msg.remove(id, m, false); });
    });
  }

  function copy(text) {
    var box = el('textarea');
    box.value = text;
    document.body.appendChild(box);
    box.select();
    document.execCommand('copy');
    document.body.removeChild(box);
    App.toast(t('copied'));
  }

  // ---- several messages at once ----
  function chosen(chat) { return chat.messages.filter(function (m) { return picked[m.id]; }); }
  function selectionBar(id, chat) {
    var list = chosen(chat);
    var words = list.filter(function (m) { return !m.deleted && m.text; });
    function done() { picked = null; App.render(); }
    function tool(iconName, label, action) { return App.iconButton('round plain', iconName, label, action); }
    function erase(everyone) {
      picked = null;
      list.forEach(function (m) { window.Msg.remove(id, m, everyone); });
      App.render();
    }
    return add(el('div', 'top selbar'), tool('close', t('reject'), done), el('h2', 'grow', String(list.length)),
      words.length ? tool('copy', t('copy'), function () { copy(words.map(function (m) { return m.text; }).join('\n')); done(); }) : null,
      tool('forward', t('forward'), function () { done(); window.Manage.forward(list); }),
      tool('trash', t('delMe'), function () {
        if (!list.length) return;
        var mine = list.every(function (m) { return m.mine && !m.call && !m.deleted; });
        App.sheet(function (panel, close) {
          function item(label, everyone) {
            var line = add(el('button', 'choice danger'), App.icon('trash'), el('span', '', label));
            line.onclick = function () { close(); erase(everyone); };
            panel.appendChild(line);
          }
          if (mine) item(t('delAll'), true);
          item(t('delMe'), false);
        });
      }));
  }

  // Words, with web addresses that can be touched.
  function linked(text) {
    var box = el('span', 'body-text');
    String(text).split(/(https?:\/\/[^\s<>"]+)/i).forEach(function (part, i) {
      if (!part) return;
      if (i % 2 === 0) { box.appendChild(document.createTextNode(part)); return; }
      var link = el('span', 'link', part);
      link.onclick = function () { window.Manage.openLink(part); };
      box.appendChild(link);
    });
    return box;
  }

  // Bring one message into view and light it up.
  function show(messageId) {
    var target = document.querySelector('[data-id="' + String(messageId).replace(/[^\w~-]/g, '') + '"]');
    if (!target) return;
    target.scrollIntoView({ block: 'center' });
    target.className = target.className.replace(' flash', '');
    void target.offsetWidth;
    target.className += ' flash';
  }

  // Swipe right to reply, press and hold for everything else.
  function gestures(bubble, id, m) {
    var x, y, dx, hold;
    bubble.addEventListener('touchstart', function (e) {
      x = e.touches[0].clientX;
      y = e.touches[0].clientY;
      dx = 0;
      hold = setTimeout(function () { hold = null; x = null; actions(id, m); }, 450);
    }, { passive: true });
    bubble.addEventListener('touchmove', function (e) {
      if (x === null) return;
      dx = e.touches[0].clientX - x;
      if (Math.abs(dx) > 10 || Math.abs(e.touches[0].clientY - y) > 10) { clearTimeout(hold); hold = null; }
      if (dx > 0 && Math.abs(e.touches[0].clientY - y) < 40) bubble.style.transform = 'translateX(' + Math.min(dx, 80) + 'px)';
    }, { passive: true });
    function finish() {
      clearTimeout(hold);
      bubble.style.transform = '';
      if (x !== null && dx > 60) startReply(m);
      x = null;
    }
    bubble.addEventListener('touchend', finish);
    bubble.addEventListener('touchcancel', function () { dx = 0; finish(); });
    bubble.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      if (App.byId('sheet').className === 'hidden') actions(id, m);
    });
  }

  function bubbleFor(id, chat, m) {
    var wrap = el('div', m.mine ? 'line me' : 'line'), words = null;
    var bubble = el('div', 'msg' + (m.call ? ' callmsg' : '') + (m.deleted ? ' gone' : ''));
    bubble.setAttribute('data-id', m.id);
    if (chat.group && !m.mine) {
      var writer = el('b', 'writer', window.Groups.nameOf(m.from, m.fromName)), hue = 0;
      for (var c = 0; c < m.from.length; c++) hue = (hue * 31 + m.from.charCodeAt(c)) % 360;
      writer.style.color = 'hsl(' + hue + ',60%,45%)';
      bubble.appendChild(writer);
    }
    if (m.reply) {
      // older messages kept a pictograph in front of the quoted words
      var quoted = String(m.reply.text).replace(/^(\uD83D\uDCF7|\uD83C\uDFA4) /, '');
      var kind = m.reply.kind || (quoted === m.reply.text ? '' : m.reply.text.charCodeAt(1) === 0xDCF7 ? 'image' : 'voice');
      var q = add(el('div', 'quote'), el('b', '', m.reply.fromMe ? t('you') : chat.group ? window.Groups.nameOf(m.reply.from, m.reply.fromName) : App.chatName(chat)), App.snippet('', quoted, kind));
      q.onclick = function () { show(m.reply.id); };
      bubble.appendChild(q);
    }
    if (m.image) {
      var picture = el('img', 'photo');
      picture.alt = t('photo');
      picture.width = m.image.w;
      picture.height = m.image.h;
      if (photos[m.id]) picture.src = photos[m.id];
      else source(m.id).then(function (src) { if (src) picture.src = src; });
      picture.onclick = function () { viewPhoto(m); };
      // a loading photo grows the list: stay at the newest message
      picture.onload = function () {
        var list = picture.parentNode && picture.parentNode.parentNode && picture.parentNode.parentNode.parentNode;
        if (list && stick) list.scrollTop = list.scrollHeight;
      };
      bubble.appendChild(picture);
    } else if (m.audio) {
      add(bubble, voice(m));
    } else if (m.call && !m.deleted) {
      var mark = el('span', 'callmark' + (!m.call.answered && !m.mine ? ' missed' : ''));
      mark.appendChild(App.icon(m.call.video ? 'video' : 'phone'));
      var words = el('div', 'callwords');
      words.appendChild(el('span', 'body-text', App.preview(m)));
      add(bubble, add(el('div', 'voice'), mark, words));
    } else {
      bubble.appendChild(m.deleted ? el('span', 'body-text', App.preview(m)) : linked(m.text));
    }
    bubble.className += m.image ? ' hasphoto' : m.audio ? ' hasvoice' : '';
    var meta = el('small', 'meta');
    meta.appendChild(document.createTextNode((m.edited && !m.deleted ? t('edited') + ' · ' : '') + App.clockText(m.time)));
    if (m.mine && !m.call && !m.deleted) meta.appendChild(App.ticks(m));
    (words || bubble).appendChild(meta);
    var r = m.reactions;
    var given = r ? Object.keys(r).map(function (k) { return r[k]; }) : [];
    if (given.length) {
      var kinds = given.filter(function (e, i) { return given.indexOf(e) === i; });
      var chip = el('div', 'reaction', kinds.join('') + (given.length > kinds.length ? ' ' + given.length : ''));
      chip.onclick = function () { actions(id, m); };
      bubble.appendChild(chip);
      wrap.className += ' reacted';
    }
    if (picked) {
      wrap.className += picked[m.id] ? ' selecting picked' : ' selecting';
      wrap.onclick = function () {
        if (picked[m.id]) delete picked[m.id]; else picked[m.id] = true;
        if (!Object.keys(picked).length) picked = null;
        App.render();
      };
    } else gestures(bubble, id, m);
    return add(wrap, bubble);
  }

  function composer(id) {
    var box = el('div', 'composer-area'), chat = App.chats()[id];
    if (chat.group && chat.group.left) {
      add(box, add(el('div', 'blockedbar'), el('div', 'muted', t('notMember'))));
      return box;
    }
    if (window.Manage.blocked(id)) {
      add(box, add(el('div', 'blockedbar'), el('div', 'muted', t('youBlocked')), App.button('btn', t('unblock'), function () { window.Manage.block([id], false); })));
      return box;
    }
    if (recording && recording.recorder) {
      var time = el('div', 'grow rectime', t('recording') + '  ' + App.duration(Math.floor((Date.now() - recording.start) / 1000)));
      time.id = 'rectime';
      add(box, add(el('div', 'composer'), App.iconButton('round plain danger', 'trash', t('reject'), function () { stopRecording(false); App.render(); }),
        el('i', 'recdot'), time, App.iconButton('round solid send', 'send', t('send'), function () { stopRecording(true); App.render(); })));
      return box;
    }
    var input = el('input');
    input.id = 'input';
    input.placeholder = t('write');
    input.maxLength = 2000;
    input.autocomplete = 'off';
    var send = App.iconButton('round solid send', 'send', t('send'), function () {
      var text = input.value.trim();
      if (!text) return;
      if (!window.Android) { App.toast(t('noApp')); return; }
      var target = editing, reply = replyTo;
      editing = replyTo = null;
      input.value = '';
      lastTyping = 0;
      window.Msg.typing(id, 'stop');
      if (target) { if (target.text !== text) window.Msg.edit(id, target, text); else App.render(); }
      else window.Msg.sendText(id, text, reply);
    });
    var mic = App.iconButton('round solid mic', 'mic', t('voice'), function () { askToRecord(id); });
    function swap() {
      var has = !!input.value.trim() || !!editing;
      send.style.display = has ? '' : 'none';
      mic.style.display = has ? 'none' : '';
    }
    input.oninput = function () {
      swap();
      if (input.value && Date.now() - lastTyping > 2500) { lastTyping = Date.now(); window.Msg.typing(id, 'text'); }
      if (!input.value) window.Msg.typing(id, 'stop');
    };
    input.onkeydown = function (e) { if (e.key === 'Enter') send.onclick(); };
    input.onfocus = function () { if (emojiOpen) { emojiOpen = false; App.render(); App.byId('input').focus(); } };

    if (replyTo || editing) {
      var target = editing || replyTo;
      add(box, add(el('div', 'replybar'), add(el('div', 'grow'), el('b', '', editing ? t('editing') : t('reply')), App.snippet('muted', App.preview(target), App.previewKind(target))),
        App.iconButton('round plain', 'close', t('reject'), back)));
    }
    var smile = App.iconButton('round plain smile' + (emojiOpen ? ' on' : ''), 'smile', 'Emoji', function () {
      emojiOpen = !emojiOpen;
      if (document.activeElement) document.activeElement.blur();
      App.render();
    });
    var attach = App.iconButton('round plain', 'image', t('photo'), function () { pickPhoto(id); });
    // keep the keyboard open while tapping send
    send.onmousedown = function (e) { e.preventDefault(); };
    add(box, add(el('div', 'composer'), add(el('div', 'field'), smile, input, attach), send, mic));
    if (emojiOpen) {
      var grid = el('div', 'emojis panel-emojis');
      EMOJI.forEach(function (emoji) {
        grid.appendChild(App.button('', emoji, function () {
          var field = App.byId('input');
          var at = field.selectionStart === null ? field.value.length : field.selectionStart;
          field.value = field.value.slice(0, at) + emoji + field.value.slice(at);
          field.setSelectionRange(at + emoji.length, at + emoji.length);
          field.oninput();
        }));
      });
      box.appendChild(grid);
    }
    box.afterAttach = swap;
    return box;
  }

  function render(view, id, draft, focused, oldScroll) {
    var chat = App.chats()[id];
    var online = !!App.endpointOf(id), active = App.isOnline(id);
    var reach = !chat.blocked && (online || window.Net.ready() || !!(window.Android && window.Android.reach));
    var normal = App.statusOf(id);
    var status = el('div', active ? 'muted now' : 'muted', normal);
    status.id = 'peerStatus';
    status.setAttribute('data-normal', normal);
    var who = add(el('div', 'who-row'), App.avatar(App.chatName(chat), active, chat.photo), add(el('div', 'grow'), el('div', 'title', App.chatName(chat)), status));
    who.onclick = function () { App.showProfile(id); };
    who.className += chat.group ? ' of-group' : '';
    var videoButton = App.iconButton('round', 'video', t('video'), function () { call(id, true); });
    var callButton = App.iconButton('round', 'phone', t('call'), function () { call(id, false); });
    videoButton.disabled = callButton.disabled = !reach;
    var top = add(el('div', 'top'), App.iconButton('round plain', 'back', 'Back', window.handleBack), who, chat.group ? null : videoButton, chat.group ? null : callButton);

    var list = el('div', 'msgs');
    var intro = App.avatar(App.chatName(chat), false, chat.photo);
    intro.className += ' huge';
    var about = add(el('div', 'intro'), intro, el('div', 'title', App.chatName(chat)), add(el('div', 'muted lockline'), App.icon('lock'), el('span', '', t('encrypted'))));
    about.onclick = who.onclick;
    list.appendChild(about);
    var day = '', mine = null;
    chat.messages.forEach(function (m) {
      var date = App.dayLabel(m.time);
      if (date !== day) { day = date; mine = null; list.appendChild(el('div', 'day', date)); }
      var line = bubbleFor(id, chat, m);
      if (mine !== m.mine) line.className += ' first';
      mine = m.mine;
      list.appendChild(line);
    });
    var dots = el('div', 'hidden');
    dots.id = 'typing';
    list.appendChild(dots);

    var down = App.iconButton('todown hidden', 'down', t('toBottom'), function () {
      if (list.scrollTo) list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
      else list.scrollTop = list.scrollHeight;
    });
    var badge = el('span', 'badge hidden');
    down.appendChild(badge);
    var incoming = chat.messages.filter(function (m) { return !m.mine; }).length;
    function place() {
      var away = list.scrollHeight - list.scrollTop - list.clientHeight;
      stick = away < 60;
      if (stick) seen = incoming;
      down.className = away > 160 ? 'todown' : 'todown hidden';
      badge.textContent = incoming - seen;
      badge.className = incoming > seen ? 'badge' : 'badge hidden';
    }
    list.onscroll = place;

    var area = composer(id);
    var body = add(el('div', 'chatbody'), list, down);
    dress(id, chat, body, area, top);
    var banner = null, held = chat.pin && chat.messages.filter(function (m) { return m.id === chat.pin && !m.deleted; })[0];
    if (held) {
      banner = add(el('div', 'pinbar theme-' + ((chat.theme || {}).c || 'teal').replace(/\W/g, '')), App.icon('pin'),
        add(el('div', 'grow'), el('b', '', t('pinned')), App.snippet('muted', App.preview(held), App.previewKind(held))),
        App.iconButton('round plain', 'close', t('unpin'), function (e) { e.stopPropagation(); window.Msg.pin(id, held, false); }));
      banner.onclick = function () { show(held.id); };
    }
    add(view, picked ? selectionBar(id, chat) : top, banner, body, picked ? null : area);
    if (picked) top = null;
    var input = App.byId('input');
    if (input) {
      input.value = preset !== null ? preset : draft || '';
      preset = null;
      if (area.afterAttach) area.afterAttach();
      if (focused) input.focus();
    }
    indicator();
    if (App.visible()) window.Msg.readUp(id);
    var keep = !jump && oldScroll && oldScroll.cls === 'msgs' && !oldScroll.end;
    jump = false;
    list.scrollTop = keep ? oldScroll.top : list.scrollHeight;
    place();
  }

  // the keyboard opening makes the list shorter
  window.addEventListener('resize', function () {
    var list = document.querySelector('.msgs');
    if (list && stick) list.scrollTop = list.scrollHeight;
  });

  window.Chat = { render: render, show: show, themeSheet: themeSheet, wall: setWall, view: view, bottom: function () { jump = true; }, reset: reset, back: back, typing: typing, media: media, call: call };
})();
