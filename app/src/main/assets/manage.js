/* Looking after chats: pin, mute, archive, delete, block; forwarding and searching; the update notice. */
(function () {
  'use strict';
  var App = window.App, t = App.t, el = App.el, add = App.add;
  var picked = null;             // chat id -> true while chats are being selected
  var archived = false, unreadOnly = false;
  var latest = null, put = false;  // the newest app the server knows of; "later" was pressed

  function chats() { return App.chats(); }
  function chosen() { return picked ? Object.keys(picked) : []; }
  function lastTime(chat) {
    var m = chat.messages[chat.messages.length - 1];
    return m ? m.time : 0;
  }
  function listed(k) { var c = chats()[k]; return !c.hidden || c.messages.length > 0; }
  function mark(name, cls) {
    var i = App.icon(name);
    i.setAttribute('class', 'ic i-' + name + ' ' + cls);
    return i;
  }

  // ---- the list of chats ----
  function hold(node, action) {
    var timer = null, x, y;
    node.addEventListener('touchstart', function (e) {
      x = e.touches[0].clientX; y = e.touches[0].clientY;
      timer = setTimeout(function () { timer = null; action(); }, 450);
    }, { passive: true });
    node.addEventListener('touchmove', function (e) {
      if (Math.abs(e.touches[0].clientX - x) > 10 || Math.abs(e.touches[0].clientY - y) > 10) clearTimeout(timer);
    }, { passive: true });
    ['touchend', 'touchcancel'].forEach(function (name) { node.addEventListener(name, function () { clearTimeout(timer); }); });
    node.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      clearTimeout(timer);
      action();
    });
  }

  function entry(k) {
    var c = chats()[k], last = c.messages[c.messages.length - 1];
    var side = el('div', 'side');
    if (last) side.appendChild(el('div', 'muted', App.listTime(last.time)));
    var marks = add(el('div', 'marks'), c.muted && mark('bellOff', 'mini'), c.pinned && mark('pin', 'mini'));
    if (c.unread) marks.appendChild(el('span', 'badge', c.unread));
    else if (c.marked) marks.appendChild(el('span', 'badge', ' '));
    side.appendChild(marks);
    var sub = c.blocked ? el('div', 'muted', t('blockedTag'))
      : last ? App.snippet('muted', App.preview(last), App.previewKind(last)) : c.group ? el('div', 'muted', window.Groups.summary(k)) : (App.endpointOf(k) ? t('online') : k);
    var item = App.row(App.chatName(c), sub, side, function () {
      if (!picked) { App.openChat(k); return; }
      if (picked[k]) delete picked[k]; else picked[k] = true;
      if (!chosen().length) picked = null;
      App.render();
    }, !c.blocked && App.isOnline(k), c.photo);
    if (!c.blocked && last && last.mine && !last.call && !last.deleted) {
      var line = item.querySelector('.grow').lastChild;
      line.insertBefore(App.ticks(last), line.firstChild);
    }
    if (c.unread || c.marked) item.className += ' unread';
    if (picked && picked[k]) item.className += ' picked';
    hold(item, function () {
      if (picked && picked[k]) return;
      picked = picked || {};
      picked[k] = true;
      App.render();
    });
    return item;
  }

  function row(iconName, label, action) {
    var line = add(el('div', 'srow archive'), mark(iconName, 'lead'), el('div', 'grow stitle', label));
    line.onclick = action;
    return line;
  }

  // filter: typed words; full: the chats tab, which also has the archive and the unread view
  function list(filter, full) {
    var box = el('div', 'list'), all = chats();
    var inArchive = full && archived;
    var ids = Object.keys(all).filter(listed)
      .filter(function (k) { return App.chatName(all[k]).toLowerCase().indexOf(filter) >= 0; })
      .filter(function (k) { return filter || !!all[k].archived === inArchive; })
      .filter(function (k) { return !full || !unreadOnly || all[k].unread || all[k].marked; })
      .sort(function (a, b) { return (all[b].pinned || 0) - (all[a].pinned || 0) || lastTime(all[b]) - lastTime(all[a]); });
    var stored = Object.keys(all).filter(function (k) { return all[k].archived && listed(k); }).length;
    if (inArchive) box.appendChild(row('back', t('archivedTitle'), function () { archived = false; picked = null; App.render(); }));
    else if (full && !filter && stored) box.appendChild(row('archive', t('archivedTitle') + ' (' + stored + ')', function () { archived = true; picked = null; App.render(); }));
    ids.forEach(function (k) { box.appendChild(entry(k)); });
    if (!ids.length) box.appendChild(el('p', 'muted empty', t('empty')));
    return box;
  }

  function chips() {
    var box = el('div', 'chips');
    [[false, t('allChats')], [true, t('unreadChats')]].forEach(function (o) {
      box.appendChild(App.button(unreadOnly === o[0] ? 'chip on' : 'chip', o[1], function () { unreadOnly = o[0]; App.render(); }));
    });
    return box;
  }

  // ---- what can be done with the selected chats ----
  function each(change) {
    chosen().forEach(function (k) { if (chats()[k]) change(chats()[k], k); });
    picked = null;
    App.saveChats();
    App.render();
  }
  function every(field) { return chosen().every(function (k) { return chats()[k] && chats()[k][field]; }); }

  function clearChats(ids) {
    return App.ask(t('confirmDelete'), t('yesDelete'), true).then(function (sure) {
      if (!sure) return;
      ids.forEach(function (k) {
        var c = chats()[k];
        if (!c) return;
        window.Msg.clearChat(c);
        c.messages = [];
        c.hidden = true;
        c.archived = false;
        c.pinned = 0;
        c.unread = 0;
        delete c.marked;
        delete c.pin;
        if (c.theme) c.theme.wall = false;
        window.Chat.wall(k, '');
      });
      picked = null;
      App.saveChats();
      App.render();
    });
  }

  function syncBlocked() {
    var ids = Object.keys(chats()).filter(function (k) { return chats()[k].blocked; });
    if (window.Android && window.Android.blocked) window.Android.blocked(ids.join(','));
    window.Net.announce();
    return ids;
  }
  function setBlocked(ids, on) {
    ids.forEach(function (k) {
      if (!chats()[k]) return;
      chats()[k].blocked = on;
      if (on) window.Msg.forget(k);
    });
    App.saveChats();
    syncBlocked();
    App.render();
  }
  function block(ids, on) {
    if (!on) { setBlocked(ids, false); return; }
    App.ask(t('confirmBlock'), t('block'), true).then(function (sure) {
      if (!sure) return;
      picked = null;
      setBlocked(ids, true);
    });
  }

  function choice(panel, close, iconName, label, cls, action) {
    var line = add(el('button', 'choice ' + cls), App.icon(iconName), el('span', '', label));
    line.onclick = function () { close(); action(); };
    panel.appendChild(line);
  }

  function bar() {
    var ids = chosen();
    var pin = every('pinned'), mute = every('muted'), store = every('archived'), blocked = every('blocked');
    function tool(iconName, label, action) { return App.iconButton('round plain', iconName, label, action); }
    return add(el('div', 'header selbar'),
      tool('close', t('reject'), function () { picked = null; App.render(); }),
      el('h2', 'grow', String(ids.length)),
      tool('pin', t(pin ? 'unpin' : 'pin'), function () { var at = Date.now(); each(function (c) { c.pinned = pin ? 0 : at; }); }),
      tool(mute ? 'bell' : 'bellOff', t(mute ? 'unmute' : 'mute'), function () { each(function (c) { c.muted = !mute; }); }),
      tool('archive', t(store ? 'unarchive' : 'archive'), function () { each(function (c) { c.archived = !store; c.pinned = 0; }); }),
      tool('trash', t('deleteChat'), function () { clearChats(chosen()); }),
      tool('more', t('more'), function () {
        App.sheet(function (panel, close) {
          var unread = chosen().some(function (k) { return chats()[k].unread || chats()[k].marked; });
          choice(panel, close, 'chats', t(unread ? 'markRead' : 'markUnread'), '', function () {
            each(function (c) { if (unread) { c.unread = 0; delete c.marked; } else c.marked = true; });
          });
          if (chosen().length === 1) choice(panel, close, 'user', t('profile'), '', function () {
            var k = chosen()[0];
            picked = null;
            App.showProfile(k);
          });
          choice(panel, close, 'checks', t('selectAll'), '', function () {
            Object.keys(chats()).filter(listed).forEach(function (k) { if (!!chats()[k].archived === archived) picked[k] = true; });
            App.render();
          });
          if (!chosen().some(window.Groups.is)) choice(panel, close, 'block', t(blocked ? 'unblock' : 'block'), 'danger', function () { block(chosen(), !blocked); });
        });
      }));
  }

  function blockedSheet() {
    App.sheet(function (panel, close) {
      var ids = Object.keys(chats()).filter(function (k) { return chats()[k].blocked; });
      panel.appendChild(el('h2', '', t('blockedList')));
      if (!ids.length) panel.appendChild(el('p', 'muted', t('noneBlocked')));
      ids.forEach(function (k) {
        var c = chats()[k];
        panel.appendChild(App.row(App.chatName(c), k, App.button('btn ghost', t('unblock'), function () {
          setBlocked([k], false);
          blockedSheet();
        }), null, false, c.photo));
      });
      panel.appendChild(App.button('btn ghost wide', t('done'), close));
    });
  }

  // ---- send messages on to other people ----
  function forward(messages) {
    var useful = messages.filter(function (m) { return !m.deleted && !m.call; });
    if (!useful.length) return;
    App.sheet(function (panel, close) {
      var to = {};
      var send = App.button('btn wide', t('send'), function () {
        var targets = Object.keys(to);
        close();
        targets.reduce(function (before, k) {
          return useful.reduce(function (queue, m) {
            return queue.then(function () {
              if (!m.image && !m.audio) { window.Msg.sendText(k, m.text); return; }
              return window.Msg.audio(m.id).then(function (clip) {
                if (!clip) return;
                if (m.image) return window.Msg.sendImage(k, { mime: clip.mime, data: clip.data, w: m.image.w, h: m.image.h });
                return window.Msg.sendVoice(k, { mime: clip.mime, data: clip.data, seconds: m.audio.seconds });
              });
            });
          }, before);
        }, Promise.resolve()).then(function () { App.toast(t('forwarded')); });
      });
      send.disabled = true;
      var rows = el('div', 'pickrows');
      Object.keys(chats()).filter(function (k) { return !chats()[k].blocked && !(chats()[k].group && chats()[k].group.left); })
        .sort(function (a, b) { return lastTime(chats()[b]) - lastTime(chats()[a]); })
        .forEach(function (k) {
          var c = chats()[k];
          var line = App.row(App.chatName(c), c.group ? window.Groups.summary(k) : k, null, function () {
            if (to[k]) delete to[k]; else if (Object.keys(to).length < 5) to[k] = true;
            line.className = to[k] ? 'item picked' : 'item';
            send.disabled = !Object.keys(to).length;
          }, false, c.photo);
          rows.appendChild(line);
        });
      add(panel, el('h2', '', t('forward')), rows, send);
    });
  }

  // ---- find words inside one chat ----
  function search(id) {
    var chat = chats()[id];
    if (!chat) return;
    App.sheet(function (panel, close) {
      var input = el('input');
      input.placeholder = t('searchChat');
      var found = el('div', 'pickrows');
      input.oninput = function () {
        var words = input.value.trim().toLowerCase();
        found.textContent = '';
        if (!words) return;
        chat.messages.filter(function (m) { return !m.deleted && m.text && m.text.toLowerCase().indexOf(words) >= 0; })
          .slice(-50).reverse().forEach(function (m) {
            var line = add(el('div', 'found'), el('div', 'muted', (m.mine ? t('you') : chat.group ? window.Groups.nameOf(m.from, m.fromName) : App.chatName(chat)) + ' · ' + App.dateText(m.time)), el('div', '', m.text.slice(0, 140)));
            line.onclick = function () {
              close();
              App.openChat(id);
              window.Chat.show(m.id);
            };
            found.appendChild(line);
          });
        if (!found.firstChild) found.appendChild(el('p', 'muted empty', t('noResult')));
      };
      add(panel, el('h2', '', t('searchChat')), input, found);
      setTimeout(function () { input.focus(); }, 50);
    });
  }

  function openLink(url) {
    if (!/^https?:\/\//i.test(url)) return;
    if (window.Android && window.Android.openUrl) window.Android.openUrl(url);
    else window.open(url, '_blank', 'noopener');
  }

  // ---- "a new version is ready" (the Android app only; the web page is always new) ----
  var popup = null;
  function closeNotice() {
    if (!popup) return false;
    popup.parentNode.removeChild(popup);
    popup = null;
    return true;
  }
  function notice() {
    if (!latest || put || popup || window.WEB || !App.visible() || latest.build <= (window.APP_BUILD || 0)) return;
    if (App.nativeBusy() || window.Rtc.busy()) return;
    put = true;   // once each time the app is opened
    var notes = latest.notes && latest.notes[App.me.lang === 'en' ? 'en' : 'bn'];
    var news = el('ul', 'news');
    (Array.isArray(notes) ? notes : []).slice(0, 8).forEach(function (line) { news.appendChild(el('li', '', String(line).slice(0, 140))); });
    var head = add(el('div', 'uphead'), App.logo(), App.appWord());
    var card = add(el('div', 'card box update'), head, el('h2', '', t('updateTitle')),
      el('span', 'vchip', t('version') + ' ' + String(latest.version).slice(0, 12)),
      news.firstChild ? el('b', 'newhead', t('whatsNew')) : null, news.firstChild ? news : null,
      el('p', 'muted', t('updateText')),
      App.button('btn wide', t('updateNow'), function () {
        closeNotice();
        var site = String(window.MESHTALK_SERVER || window.Net.server()).replace(/\/+$/, '');
        openLink(site + '/Kothajal.apk');
      }),
      App.button('btn ghost wide', t('later'), closeNotice),
      el('small', 'muted', t('madeBy')));
    popup = add(el('div', 'overlay confirm'), card);
    document.body.appendChild(popup);
  }

  function calls() {
    var all = [];
    Object.keys(chats()).forEach(function (k) {
      chats()[k].messages.forEach(function (m) { if (m.call && !m.deleted) all.push({ id: k, m: m }); });
    });
    all.sort(function (a, b) { return b.m.time - a.m.time; });
    var box = el('div', 'list');
    all.slice(0, 100).forEach(function (x) {
      var c = chats()[x.id], m = x.m, missed = !m.mine && !m.call.answered;
      var words = (missed ? t('missed') : t(m.mine ? 'outCall' : 'inCall')) + ' · ' + App.dayLabel(m.time, true) + ', ' + App.clockText(m.time);
      var back = App.iconButton('round', m.call.video ? 'video' : 'phone', t(m.call.video ? 'video' : 'call'), function (e) {
        e.stopPropagation();
        window.Chat.call(x.id, !!m.call.video);
      });
      var item = App.row(App.chatName(c), words, back, function () { App.openChat(x.id); }, false, c.photo);
      if (missed) item.className += ' missedcall';
      box.appendChild(item);
    });
    if (!all.length) box.appendChild(el('p', 'muted empty', t('noCalls')));
    return box;
  }

  window.Manage = {
    calls: calls, list: list, chips: chips, bar: bar, selecting: function () { return !!picked; },
    back: function () {
      if (picked) { picked = null; App.render(); return true; }
      if (archived) { archived = false; App.render(); return true; }
      return false;
    },
    reset: function () { picked = null; },
    block: block, blockedSheet: blockedSheet, syncBlocked: syncBlocked,
    blocked: function (id) { return !!(chats()[id] && chats()[id].blocked); },
    blockedIds: function () { return Object.keys(chats()).filter(function (k) { return chats()[k].blocked; }); },
    forward: forward, search: search, openLink: openLink, clearChats: clearChats,
    newest: function (app) { latest = app; notice(); },
    closeNotice: closeNotice,
    visible: function (on) {
      if (on) { notice(); window.Net.askApp(); return; }
      put = false;
      closeNotice();
    }
  };
})();
