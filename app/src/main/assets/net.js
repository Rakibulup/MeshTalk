/* Internet mode: end-to-end encrypted messages and call set-up through the user's own server. */
(function () {
  'use strict';
  var App = window.App, t = App.t;
  var config = App.load('net', { url: '', key: '' });
  var peers = App.load('peerKeys', {});      // deviceId -> {pub, name}
  // An empty address means the built-in server: this web site, or the one written into the app.
  function server() { return config.url || (window.WEB ? location.origin : window.MESHTALK_SERVER || ''); }
  var ready = false, ice = [], waiting = {}, chain = Promise.resolve(), seq = 0;

  function b64(buffer) {
    var bytes = new Uint8Array(buffer), s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function unb64(text) {
    var s = atob(text), bytes = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  }
  function utf8(text) { return new TextEncoder().encode(text); }
  var EC = { name: 'ECDH', namedCurve: 'P-256' };

  var identity = null;
  function loadIdentity() {
    if (identity) return identity;
    var saved = App.load('identity', null);
    identity = saved ? Promise.resolve(saved) :
      crypto.subtle.generateKey(EC, true, ['deriveKey']).then(function (pair) {
        return Promise.all([crypto.subtle.exportKey('jwk', pair.privateKey), crypto.subtle.exportKey('raw', pair.publicKey)]);
      }).then(function (out) {
        var token = Array.from(crypto.getRandomValues(new Uint8Array(32)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        var made = { priv: out[0], pub: b64(out[1]), token: token };
        App.store('identity', made);
        return made;
      });
    return identity;
  }

  var keys = {};
  function sharedKey(theirPub) {
    return keys[theirPub] || (keys[theirPub] = derive(theirPub).catch(function (e) { delete keys[theirPub]; throw e; }));
  }
  function derive(theirPub) {
    return loadIdentity().then(function (mine) {
      return Promise.all([
        crypto.subtle.importKey('jwk', mine.priv, EC, false, ['deriveKey']),
        crypto.subtle.importKey('raw', unb64(theirPub), EC, false, [])
      ]);
    }).then(function (keys) {
      return crypto.subtle.deriveKey({ name: 'ECDH', public: keys[1] }, keys[0], { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }

  function serverSend(object) { if (window.Android) window.Android.netSend(JSON.stringify(object)); }

  // Ask the server for a phone's public key. The first key seen is remembered.
  function lookup(id, refresh) {
    if (peers[id] && !refresh) return Promise.resolve(peers[id]);
    if (!ready) return Promise.resolve(peers[id] || null);
    return new Promise(function (resolve) {
      (waiting[id] = waiting[id] || []).push(resolve);
      serverSend({ t: 'who', id: id });
      setTimeout(function () { if (!doubted[id]) resolve(peers[id] || null); }, 8000);
    });
  }
  var doubted = {};   // id -> waiting for the user to decide about a changed key
  function answer(id) {
    (waiting[id] || []).forEach(function (resolve) { resolve(peers[id] || null); });
    delete waiting[id];
  }
  function keep(m) {
    peers[m.id] = { pub: m.pub, name: m.name || m.id };
    App.store('peerKeys', peers);
  }
  function learn(m) {
    var old = peers[m.id];
    if (doubted[m.id]) return;
    if (m.pub && old && old.pub !== m.pub) {
      doubted[m.id] = true;
      var name = m.name || m.id;
      if (window.Android && !App.visible()) window.Android.notifyMessage(m.id, name, t('keyChanged'), '');
      App.ask(name + ': ' + t('keyChanged'), t('trust')).then(function (yes) {
        delete doubted[m.id];
        if (yes) keep(m);
        answer(m.id);
        window.Msg.flush();
      });
      return;
    }
    if (m.pub) keep(m);
    answer(m.id);
  }

  function seal(to, object) {
    return lookup(to).then(function (peer) {
      if (!peer) return null;
      var iv = crypto.getRandomValues(new Uint8Array(12));
      return sharedKey(peer.pub).then(function (key) {
        return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: utf8(App.me.id + '|' + to) }, key, utf8(JSON.stringify(object)));
      }).then(function (data) { return b64(iv) + '.' + b64(data); });
    });
  }
  function open(from, body) {
    function attempt(peer) {
      if (!peer) return Promise.reject(new Error('unknown sender'));
      var parts = body.split('.');
      return sharedKey(peer.pub).then(function (key) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(parts[0]), additionalData: utf8(from + '|' + App.me.id) }, key, unb64(parts[1]));
      }).then(function (data) { return JSON.parse(new TextDecoder().decode(data)); });
    }
    return lookup(from).then(attempt).catch(function () { return lookup(from, true).then(attempt); });
  }

  // Resolves to false when the other phone has never used internet mode.
  function send(to, kind, object, mid) {
    return seal(to, object).then(function (body) {
      if (!body) return false;
      serverSend({ t: 'send', to: to, kind: kind, body: body, mid: mid || 's' + (++seq) });
      return true;
    });
  }

  function handle(m) {
    return open(m.from, m.body).then(function (data) {
      return window.Msg.incoming(m.from, data, m.age);
    }).catch(function () {
      App.toast(t('unreadable'));
    }).then(function () {
      serverSend({ t: 'ack', n: m.n });
    });
  }

  // Tell the server whether the app is open in front of the user, and ask who else is.
  var seen = {}, beats = 0, told = '';
  function announce() {
    if (ready) serverSend({ t: 'presence', on: App.visible(), hide: !App.load('showSeen', true), block: window.Manage.blockedIds() });
  }
  function ask() {
    var ids = Object.keys(App.chats()).filter(function (k) { return !App.chats()[k].blocked && !App.chats()[k].group; }).slice(0, 100);
    if (ready && ids.length && App.visible()) serverSend({ t: 'seen', ids: ids });
  }
  setInterval(function () {
    if (!App.visible()) return;
    if (++beats % 2 === 0) announce();   // every 30 s
    if (beats % 120 === 0) window.Net.askApp();
    ask();                               // every 15 s
  }, 15000);
  document.addEventListener('visibilitychange', function () { if (window.WEB) { announce(); ask(); } });
  function presence(list) {
    Object.keys(list).forEach(function (id) {
      var item = list[id] || {};
      seen[id] = item.on ? { on: true } : typeof item.ago === 'number' ? { at: Date.now() - item.ago } : null;
    });
    var now = JSON.stringify(Object.keys(list).map(App.statusOf));
    if (now !== told) { told = now; App.refresh(); }
  }

  function onServer(text) {
    var m;
    try { m = JSON.parse(text); } catch (e) { return; }
    if (m.t === 'ready') {
      ready = true;
      ice = m.ice || [];
      if (window.WEB && m.vapid) window.Android.push(m.vapid);
      window.Msg.netReset();
      window.Msg.flush();
      announce();
      ask();
      App.render();
      if (m.app) window.Manage.newest(m.app);
    } else if (m.t === 'denied') {
      ready = false;
      App.toast(t(m.reason === 'key' ? 'badKey' : m.reason === 'taken' ? 'idTaken' : 'netFailed'));
    } else if (m.t === 'peer') {
      learn(m);
    } else if (m.t === 'stored') {
      window.Msg.stored(m.mid);
    } else if (m.t === 'app') {
      if (m.app) window.Manage.newest(m.app);
    } else if (m.t === 'seen') {
      presence(m.list || {});
    } else if (m.t === 'ice') {
      ice = m.ice || [];
    } else if (m.t === 'full') {
      App.toast(t('netFailed'));
    } else if (m.t === 'deliver') {
      chain = chain.then(function () { return handle(m); });
    }
  }

  function connect() {
    if (!window.Android) return;
    if (!server()) { window.Android.netConfig('', ''); return; }
    var url = server().replace(/^http/, 'ws').replace(/\/+$/, '').replace(/\/ws$/, '') + '/ws';
    loadIdentity().then(function (mine) {
      window.Android.netConfig(url, JSON.stringify({ t: 'auth', id: App.me.id, token: mine.token, key: config.key, pub: mine.pub, name: App.me.name }));
    });
  }

  window.Net = {
    connect: connect,
    onServer: onServer,
    announce: announce,
    ask: ask,
    askApp: function () { if (ready && !window.WEB) serverSend({ t: 'app' }); },
    seen: function (id) { return ready ? seen[id] : null; },
    closed: function () { if (!ready) return; ready = false; window.Msg.netReset(); App.render(); },
    send: send,
    seal: seal,
    open: open,
    raw: serverSend,
    learn: learn,
    known: function (id) { return peers[id]; },
    pub: function () { return loadIdentity().then(function (mine) { return mine.pub; }); },
    ready: function () { return ready; },
    configured: function () { return !!server(); },
    server: server,
    ice: function () { return ice; },
    refreshIce: function () { if (ready) serverSend({ t: 'ice' }); },
    config: function () { return config; },
    configure: function (url, key) {
      url = url.trim();
      if (url && !/^(https|wss):\/\//.test(url)) url = /:\/\//.test(url) ? '' : 'https://' + url;
      config = { url: url, key: key.trim() };
      App.store('net', config);
      ready = false;
      connect();
    },
    // Both users see the same number when nobody sits between them.
    safetyCode: function (id) {
      return Promise.all([loadIdentity(), lookup(id)]).then(function (out) {
        if (!out[1]) return null;
        return crypto.subtle.digest('SHA-256', utf8([out[0].pub, out[1].pub].sort().join('|'))).then(function (hash) {
          return Array.from(new Uint8Array(hash).slice(0, 6), function (b) { return ('00' + b).slice(-3); }).join(' ');
        });
      });
    }
  };
})();
