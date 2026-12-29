/*
 * Message delivery. Everything is end-to-end encrypted here, then travels by the best route:
 * a directly connected phone, the internet server, or other phones (mesh).
 */
(function () {
  'use strict';
  var App = window.App, Net = window.Net, t = App.t;
  var CHUNK = 14000, outbox = App.load('outbox', []), inflight = {}, asked = {};
  var chain = Promise.resolve(), flushing = false, again = false, database = null, audioContext = null;

  function newId() { return App.me.id + '-' + Date.now() + '-' + Math.floor(Math.random() * 1e6).toString(36); }
  function save() { App.store('outbox', outbox); }

  // ---- voice recordings live in IndexedDB; localStorage is too small for them ----
  function db() {
    if (!database) {
      database = new Promise(function (resolve, reject) {
        var request = indexedDB.open('mesh', 1);
        request.onupgradeneeded = function () {
          request.result.createObjectStore('audio');
          request.result.createObjectStore('part');
        };
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error); };
      });
    }
    return database;
  }
  function idb(name, method) {
    var args = Array.prototype.slice.call(arguments, 2);
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var tx = d.transaction(name, method === 'get' ? 'readonly' : 'readwrite');
        var request = tx.objectStore(name)[method].apply(tx.objectStore(name), args);
        tx.oncomplete = function () { resolve(request.result); };
        tx.onerror = tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  function find(chatId, messageId) {
    var chat = App.chats()[chatId];
    if (!chat) return null;
    for (var i = chat.messages.length - 1; i >= 0; i--) if (chat.messages[i].id === messageId) return chat.messages[i];
    return null;
  }
  function changed() { App.saveChats(); App.render(); }

  // ---- sound ----
  function sound(kind) {
    if (!App.load('sound', true)) return;
    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') audioContext.resume();
      var notes = kind === 'out' ? [[520, 0], [780, 0.06]] : [[880, 0], [660, 0.1]];
      notes.forEach(function (note) {
        var tone = audioContext.createOscillator(), gain = audioContext.createGain(), at = audioContext.currentTime + note[1];
        tone.frequency.value = note[0];
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.18, at + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
        tone.connect(gain);
        gain.connect(audioContext.destination);
        tone.start(at);
        tone.stop(at + 0.12);
      });
    } catch (e) {}
  }

  // ---- sending ----
  function queue(to, data, options) {
    if (window.Manage.blocked(to)) return;
    options = options || {};
    outbox.push({ id: options.id || newId(), to: to, ref: options.ref || null, data: data || null,
      part: options.part, notify: !!options.notify });
    save();
  }

  function quote(reply) {
    return reply ? { id: reply.id, text: App.preview(reply).slice(0, 120), mine: reply.mine, kind: App.previewKind(reply) } : undefined;
  }

  // My picture goes to a contact when it changes, and again now and then in case it was missed.
  function sharePhoto(to) {
    var chat = App.chats()[to], at = App.me.photoAt;
    if (!chat || !at) return;
    var sent = chat.photoSent;
    if (sent && sent.v === at && Date.now() - sent.at < 3 * 86400000) return;
    chat.photoSent = { v: at, at: Date.now() };
    App.saveChats();
    outbox = outbox.filter(function (x) { return !(x.to === to && x.data && x.data.k === 'avatar'); });
    control(to, { k: 'avatar', v: at, d: App.me.photo || '' });
  }
  function contactPhoto(from, data) {
    var chat = App.chats()[from], v = Number(data.v) || 0;
    if (!chat || v <= (chat.photoAt || 0) || typeof data.d !== 'string' || data.d.length > 20000 || !/^[A-Za-z0-9+\/=]*$/.test(data.d)) return;
    chat.photoAt = v;
    if (data.d) chat.photo = data.d; else delete chat.photo;
    changed();
  }
  function push(chatId, message) {
    App.chats()[chatId].messages.push(message);
    sound('out');
    if (App.openId() === chatId) window.Chat.bottom();   // always show what was just sent
    changed();
    sharePhoto(chatId);
  }
  function mine(id, reply) {
    var message = { id: id, mine: true, time: Date.now(), status: 'sending', text: '' };
    if (reply) message.reply = { id: reply.id, text: App.preview(reply).slice(0, 120), fromMe: reply.mine, kind: App.previewKind(reply) };
    return message;
  }

  function sendText(to, text, reply) {
    var message = mine(newId(), reply);
    message.text = text;
    queue(to, { k: 'msg', id: message.id, text: text, reply: quote(reply), name: App.me.name }, { id: message.id, ref: message.id, notify: true });
    push(to, message);
    flush();
  }

  // Voice notes and photos travel the same way: cut into encrypted pieces.
  function sendVoice(to, clip, reply) {
    return sendBlob(to, clip, { audio: { seconds: clip.seconds } }, { seconds: clip.seconds }, reply, 'voiceFail');
  }
  function sendImage(to, photo, reply) {
    var size = { w: photo.w, h: photo.h };
    return sendBlob(to, photo, { image: size }, { kind: 'image', w: photo.w, h: photo.h }, reply, 'photoFail');
  }
  function sendBlob(to, clip, fields, meta, reply, failure) {
    var message = mine(newId(), reply);
    for (var key in fields) message[key] = fields[key];
    var quoted = quote(reply);
    return idb('audio', 'put', { mime: clip.mime, data: clip.data }, message.id).then(function () {
      var n = Math.ceil(clip.data.length / CHUNK);
      for (var i = 0; i < n; i++) {
        queue(to, null, { id: i === n - 1 ? message.id : message.id + '~' + i, ref: message.id, notify: i === n - 1,
          part: { i: i, n: n, seconds: meta.seconds, kind: meta.kind, w: meta.w, h: meta.h, mime: clip.mime, reply: quoted } });
      }
      push(to, message);
      flush();
    }).catch(function () { App.toast(t(failure)); });
  }

  function control(to, data) {
    queue(to, data);
    flush();
  }
  function edit(chatId, message, text) {
    message.text = text;
    message.edited = true;
    changed();
    control(chatId, { k: 'edit', id: message.id, text: text });
  }
  function wipe(message) {
    message.deleted = true;
    message.text = '';
    delete message.reply;
    delete message.reactions;
    if (message.audio || message.image) idb('audio', 'delete', message.id).catch(function () {});
    delete message.audio;
    delete message.image;
  }
  function remove(chatId, message, everyone) {
    outbox = outbox.filter(function (x) { return x.ref !== message.id; });   // stop anything still waiting
    save();
    if (everyone) {
      wipe(message);
      control(chatId, { k: 'del', id: message.id });
    } else {
      if (message.audio || message.image) idb('audio', 'delete', message.id).catch(function () {});
      var list = App.chats()[chatId].messages;
      list.splice(list.indexOf(message), 1);
    }
    changed();
  }
  function react(chatId, message, emoji) {
    message.reactions = message.reactions || {};
    if (message.reactions.me === emoji) emoji = '';
    if (emoji) message.reactions.me = emoji; else delete message.reactions.me;
    changed();
    control(chatId, { k: 'react', id: message.id, e: emoji });
  }

  // The data of a voice piece is read from storage only when it is about to leave.
  function contents(entry) {
    if (!entry.part) return Promise.resolve(entry.data);
    return idb('audio', 'get', entry.ref).then(function (clip) {
      if (!clip) return null;
      var p = entry.part;
      return { k: p.kind || 'voice', at: p.at, id: entry.ref, i: p.i, n: p.n, secs: p.seconds, w: p.w, h: p.h, mime: p.mime, reply: p.reply, name: App.me.name,
        d: clip.data.substr(p.i * CHUNK, CHUNK) };
    });
  }

  function drop(entry) {
    outbox = outbox.filter(function (x) { return x !== entry && x.id !== entry.id; });
    save();
    if (entry.part && entry.part.kind === 'wall' && !outbox.some(function (x) { return x.ref === entry.ref; })) {
      idb('audio', 'delete', entry.ref).catch(function () {});
    }
  }
  function markSent(to, ref) {
    if (!ref || outbox.some(function (x) { return x.ref === ref && !x.meshed; })) return;
    var message = find(to, ref);
    if (message && message.status !== 'delivered' && message.status !== 'seen') { message.status = 'sent'; changed(); }
  }

  function requestKey(to) {
    if (asked[to] && Date.now() - asked[to] < 20000) return;
    asked[to] = Date.now();
    if (window.WEB && !Net.ready()) return;
    Net.pub().then(function (pub) {
      if (!window.Android) return;
      if (App.endpointOf(to)) window.Android.rtcSend(to, JSON.stringify({ k: 'key', pub: pub, want: true }));
      else window.Android.send(to, newId(), 'kq.' + pub, false);
    });
    setTimeout(flush, 4000);
  }

  function deliver(entry) {
    if (inflight[entry.id] || outbox.indexOf(entry) < 0 || !window.Android) return Promise.resolve();
    var direct = !!App.endpointOf(entry.to);
    var viaNet = !direct && Net.ready();
    if (!viaNet && (entry.meshed || window.WEB)) return Promise.resolve();   // waiting for internet
    return contents(entry).then(function (data) {
      if (!data) { drop(entry); return; }
      return Net.seal(entry.to, data).then(function (body) {
        if (!body) {
          requestKey(entry.to);
          var waiting = find(entry.to, entry.ref);
          if (waiting && waiting.status === 'sending') { waiting.status = 'queued'; changed(); }
          return;
        }
        if (viaNet) {
          inflight[entry.id] = true;
          Net.raw({ t: 'send', to: entry.to, kind: entry.notify ? 'msg' : 'ctl', body: body, mid: entry.id });
          return;
        }
        window.Android.send(entry.to, entry.id, 'e1.' + body, entry.notify);
        if (!direct && Net.configured()) { entry.meshed = true; save(); }   // send by internet too, later
        else drop(entry);
        if (direct || !Net.configured()) { markSent(entry.to, entry.ref); return; }
        // Not known to have left yet: Java reports "sent" if a neighbour took it.
        var pending = find(entry.to, entry.ref);
        if (pending && pending.status === 'sending') { pending.status = 'queued'; changed(); }
      });
    });
  }

  function flush() {
    if (flushing) { again = true; return; }
    flushing = true;
    outbox.slice().reduce(function (before, entry) {
      return before.then(function () { return deliver(entry); });
    }, Promise.resolve()).catch(function () {}).then(function () {
      flushing = false;
      if (again) { again = false; flush(); }
    });
  }

  // The server has the message.
  function stored(mid) {
    delete inflight[mid];
    var entry = outbox.filter(function (x) { return x.id === mid; })[0];
    if (!entry) return;
    drop(entry);
    markSent(entry.to, entry.ref);
  }

  // Java reports on mesh delivery.
  function status(e) {
    Object.keys(App.chats()).forEach(function (chatId) {
      var m = find(chatId, e.id);
      if (!m || !m.mine || m.status === 'delivered' || m.status === 'seen' || (m.audio || m.image) && e.status !== 'delivered') return;
      if (m.status === 'sent' && e.status === 'queued') return;
      m.status = e.status;
      App.saveChats();
    });
  }

  // ---- receiving ----
  function announce(from, chat, message) {
    if (App.openId() !== from || !App.visible()) chat.unread++;
    if (App.openId() !== from && !chat.muted) App.toast(App.chatName(chat) + ': ' + App.preview(message).slice(0, 60));
    window.Chat.typing(from, 'stop');
    if (App.visible() && !chat.muted) sound('in');   // otherwise the notification makes the sound
    if (window.Android && !chat.muted) window.Android.notifyMessage(from, App.chatName(chat), App.preview(message), chat.photo || '');
    changed();
  }
  function arrived(from, data, extra) {
    var chat = App.chatFor({ id: from, name: String(data.name || from).slice(0, 30) });
    var message = { id: data.id, mine: false, time: Date.now(), status: 'sent', text: '', unseen: true };
    for (var key in extra) message[key] = extra[key];
    var r = data.reply;
    if (r && typeof r.text === 'string') message.reply = { id: String(r.id), text: r.text.slice(0, 120), fromMe: !r.mine,
      kind: /^(image|voice|call|video)$/.test(r.kind) ? r.kind : '' };
    chat.messages.push(message);
    announce(from, chat, message);
    control(from, { k: 'receipt', id: data.id });
    sharePhoto(from);
  }
  // Tell the sender which messages have now been in front of the user.
  function readUp(chatId) {
    var chat = App.chats()[chatId];
    if (!chat) return;
    var ids = [];
    chat.messages.forEach(function (m) { if (m.unseen) { delete m.unseen; ids.push(m.id); } });
    if (!ids.length) return;
    App.saveChats();
    for (var i = 0; i < ids.length; i += 100) control(chatId, { k: 'read', ids: ids.slice(i, i + 100) });
  }
  function wasRead(from, ids) {
    if (!Array.isArray(ids)) return;
    var any = false;
    ids.slice(0, 100).forEach(function (id) {
      var m = find(from, id);
      if (m && m.mine && m.status !== 'seen') { m.status = 'seen'; any = true; }
      outbox = outbox.filter(function (x) { return x.ref !== id; });
    });
    save();
    if (any) changed();
  }

  // ---- the look of a chat is the same on both phones; the newest change wins ----
  function when(value) { return Math.min(Number(value) || 0, Date.now() + 60000); }
  function sendTheme(to) {
    var look = (App.chats()[to] || {}).theme;
    if (!look) return;
    outbox = outbox.filter(function (x) { return !(x.to === to && x.data && x.data.k === 'theme'); });
    control(to, { k: 'theme', at: look.at, c: look.c || 'teal', clear: look.clear || 45, wall: look.wall ? look.wallAt || look.at : 0 });
  }
  function sendWall(to, picture) {   // picture: { mime, data }, cut into pieces like a photo
    var look = App.chats()[to].theme, id = newId();
    outbox = outbox.filter(function (x) { return !(x.to === to && x.part && x.part.kind === 'wall'); });
    return idb('audio', 'put', picture, id).then(function () {
      var n = Math.ceil(picture.data.length / CHUNK);
      for (var i = 0; i < n; i++) {
        queue(to, null, { id: i === n - 1 ? id : id + '~' + i, ref: id, part: { i: i, n: n, kind: 'wall', mime: picture.mime, at: look.wallAt } });
      }
      flush();
    });
  }
  function themeArrived(from, data) {
    var chat = App.chats()[from], at = when(data.at);
    if (!chat) return;
    var look = chat.theme = chat.theme || {};
    if (at <= (look.at || 0)) return;
    look.at = at;
    look.c = String(data.c).slice(0, 12);
    look.clear = Math.max(15, Math.min(Number(data.clear) || 45, 100));
    if (!data.wall && at > (look.wallAt || 0)) {
      look.wall = false;
      look.wallAt = at;
      window.Chat.wall(from, '');
    }
    App.toast(App.chatName(chat) + t('themeChanged'));
    changed();
  }
  function wallArrived(from, data, whole) {
    var chat = App.chatFor({ id: from, name: String(data.name || from).slice(0, 30) }), at = when(data.at);
    var look = chat.theme = chat.theme || {};
    if (at < (look.wallAt || 0) || !/^[A-Za-z0-9+\/=]+$/.test(whole)) return;
    look.wall = true;
    look.wallAt = at;
    window.Chat.wall(from, 'data:image/jpeg;base64,' + whole);
    changed();
  }

  function ownedBy(from, id) { return typeof id === 'string' && id.indexOf(from + '-') === 0; }

  function side(n) { return Math.max(1, Math.min(Number(n) || 1, 4000)); }
  function voicePiece(from, data) {
    if (find(from, data.id) || !(data.n > 0 && data.n <= 60 && data.i >= 0 && data.i < data.n) || typeof data.d !== 'string') return Promise.resolve();
    var key = from + '/' + data.id;
    return idb('part', 'get', key).then(function (part) {
      part = part || { got: {} };
      part.got[data.i] = data.d.slice(0, CHUNK);
      if (Object.keys(part.got).length < data.n) return idb('part', 'put', part, key);
      var whole = '';
      for (var i = 0; i < data.n; i++) whole += part.got[i];
      if (data.k === 'wall') return idb('part', 'delete', key).then(function () { wallArrived(from, data, whole); });
      var photo = data.k === 'image';
      if (photo && !/^[A-Za-z0-9+\/=]+$/.test(whole)) return idb('part', 'delete', key);
      var mime = photo ? 'image/jpeg' : /^audio\/[\w.+-]+(;\s*codecs=[\w.]+)?$/.test(data.mime) ? data.mime : 'audio/webm';
      var fields = photo ? { image: { w: side(data.w), h: side(data.h) } } : { audio: { seconds: Math.min(Number(data.secs) || 0, 600) } };
      return idb('audio', 'put', { mime: mime, data: whole }, data.id)
        .then(function () { return idb('part', 'delete', key); })
        .then(function () { arrived(from, data, fields); });
    });
  }

  function pin(chatId, message, on) {
    var chat = App.chats()[chatId];
    chat.pinAt = Date.now();
    if (on) chat.pin = message.id; else delete chat.pin;
    changed();
    control(chatId, { k: 'pin', id: message.id, on: on, at: chat.pinAt });
  }
  function pinArrived(from, data) {
    var chat = App.chats()[from], at = when(data.at);
    if (!chat || at <= (chat.pinAt || 0) || !find(from, data.id)) return;
    chat.pinAt = at;
    if (data.on) chat.pin = data.id; else if (chat.pin === data.id) delete chat.pin;
    changed();
  }

  function incoming(from, data, age) {
    if (window.Manage.blocked(from)) return Promise.resolve();
    if (data.k === 'msg') {
      if (ownedBy(from, data.id) && typeof data.text === 'string' && !find(from, data.id)) arrived(from, data, { text: data.text.slice(0, 2000) });
    } else if (data.k === 'read') {
      wasRead(from, data.ids);
    } else if (data.k === 'pin') {
      pinArrived(from, data);
    } else if (data.k === 'theme') {
      themeArrived(from, data);
    } else if (data.k === 'voice' || data.k === 'image' || data.k === 'wall') {
      if (ownedBy(from, data.id)) return voicePiece(from, data);
    } else if (data.k === 'call') {
      window.Rtc.signal(from, data, age, 'net');
    } else if (data.k === 'avatar') {
      contactPhoto(from, data);
    } else if (data.k === 'typing') {
      window.Chat.typing(from, data.what);
    } else {
      var message = find(from, data.id);
      if (data.k === 'receipt') {
        outbox = outbox.filter(function (x) { return x.ref !== data.id; });
        save();
        if (message && message.mine && message.status !== 'seen') { message.status = 'delivered'; changed(); }
      } else if (message && data.k === 'edit' && !message.mine && !message.deleted && !message.audio && !message.image && !message.call && typeof data.text === 'string') {
        message.text = data.text.slice(0, 2000);
        message.edited = true;
        changed();
      } else if (message && data.k === 'del' && !message.mine) {
        wipe(message);
        changed();
      } else if (message && data.k === 'react' && !message.deleted) {
        message.reactions = message.reactions || {};
        if (data.e) message.reactions.them = String(data.e).slice(0, 8); else delete message.reactions.them;
        sound('in');
        changed();
      }
    }
    return Promise.resolve();
  }

  function fromMesh(e) {
    var from = e.from, text = e.text;
    var kind = text.slice(0, 3);
    if (kind === 'kq.' || kind === 'kr.') {
      Net.learn({ id: from, pub: text.slice(3), name: e.fromName });
      if (kind === 'kq.') Net.pub().then(function (pub) { if (window.Android) window.Android.send(from, newId(), 'kr.' + pub, false); });
      flush();
    } else if (kind === 'e1.') {
      chain = chain.then(function () { return Net.open(from, text.slice(3)); })
        .then(function (data) { return incoming(from, data, 0); })
        .catch(function () { App.toast(t('unreadable')); });
    }
  }

  function clearChat(chat) {
    chat.messages.forEach(function (m) { if (m.audio || m.image) idb('audio', 'delete', m.id).catch(function () {}); });
      var id = Object.keys(App.chats()).filter(function (k) { return App.chats()[k] === chat; })[0];
      if (id) idb('audio', 'delete', 'wall:' + id).catch(function () {});
  }

  window.Msg = {
    sharePhoto: sharePhoto, sendText: sendText, sendVoice: sendVoice, sendImage: sendImage, edit: edit, remove: remove, react: react,
    incoming: incoming, readUp: readUp, pin: pin,
    // nothing more is to be sent to this person
    forget: function (to) { outbox = outbox.filter(function (x) { return x.to !== to; }); save(); }, sendTheme: sendTheme, sendWall: sendWall, fromMesh: fromMesh, flush: flush, stored: stored, status: status, clearChat: clearChat,
    netReset: function () { inflight = {}; },
    paired: function (id) { return !!Net.known(id); },
    audio: function (id) { return idb('audio', 'get', id); },
    wall: function (id) { return idb('audio', 'get', 'wall:' + id); },
    setWall: function (id, data) { return data ? idb('audio', 'put', data, 'wall:' + id) : idb('audio', 'delete', 'wall:' + id); },
    clearAll: function () {
      outbox = [];
      save();
      idb('audio', 'clear').catch(function () {});
      idb('part', 'clear').catch(function () {});
    },
    // Swap public keys with a phone that has just connected.
    hello: function (id) {
      Net.pub().then(function (pub) {
        [300, 2500].forEach(function (delay) {
          setTimeout(function () { if (window.Android && App.endpointOf(id)) window.Android.rtcSend(id, JSON.stringify({ k: 'key', pub: pub })); }, delay);
        });
        setTimeout(flush, 3000);
      });
      flush();
    },
    typing: function (to, what) {
      if (!window.Android || window.Manage.blocked(to)) return;
      if (App.endpointOf(to)) window.Android.rtcSend(to, JSON.stringify({ k: 'typing', what: what }));
      else if (Net.ready()) Net.send(to, 'live', { k: 'typing', what: what });
    }
  };
})();
