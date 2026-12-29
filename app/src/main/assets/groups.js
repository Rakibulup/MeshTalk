/*
 * Group chats. There is no group on the server: each message is encrypted for every member
 * separately and sent the ordinary way, carrying the group's id and member list.
 */
(function () {
  'use strict';
  var App = window.App, t = App.t, el = App.el, add = App.add;
  var LIMIT = 16;   // people in one group, me included
  var GROUP = /^G-[0-9A-F]{8}$/, MEMBER = /^MT-[0-9A-F]{4,8}$/;

  function chats() { return App.chats(); }
  function is(id) { return !!(chats()[id] && chats()[id].group); }
  function includes(group, id) { return group.members.some(function (m) { return m.id === id; }); }
  function others(id) {
    return chats()[id].group.members.filter(function (m) { return m.id !== App.me.id; }).map(function (m) { return m.id; });
  }
  // The name I know someone by; else the name the group carries for them.
  function nameOf(id, fallback) {
    if (id === App.me.id) return t('you');
    var chat = chats()[id];
    return chat ? App.chatName(chat) : fallback || id;
  }
  function memberName(groupId, id) {
    var found = chats()[groupId].group.members.filter(function (m) { return m.id === id; })[0];
    return nameOf(id, found && found.name);
  }
  function summary(id) {
    var group = chats()[id].group;
    if (group.left) return t('notMember');
    return group.members.map(function (m) { return nameOf(m.id, m.name); }).join(', ');
  }
  function meta(id) {
    var chat = chats()[id], g = chat.group;
    return { id: id, name: chat.name, members: g.members, by: g.by, at: g.at };
  }
  function announce(id, extra) {
    var to = others(id).concat(extra || []);
    window.Msg.group(to, { k: 'group', group: meta(id) });
  }
  function changed() { App.saveChats(); App.render(); }

  // What another phone says the group is. Only its owner may change a group we already have.
  function learn(from, info) {
    if (!info || !GROUP.test(info.id) || !Array.isArray(info.members) || info.members.length > LIMIT) return;
    var seen = {};
    var members = info.members.filter(function (m) {
      if (!m || !MEMBER.test(m.id) || seen[m.id]) return false;
      return (seen[m.id] = true);
    }).map(function (m) { return { id: m.id, name: String(m.name || m.id).slice(0, 30) }; });
    var group = { members: members, by: String(info.by), at: Math.min(Number(info.at) || 0, Date.now() + 60000) };
    var name = String(info.name || t('group')).slice(0, 30);
    var chat = chats()[info.id], mine = includes(group, App.me.id);
    if (!chat) {
      if (!mine || !seen[from] || !seen[group.by]) return;
      chats()[info.id] = { name: name, unread: 0, messages: [], group: group };
    } else {
      if (!chat.group || from !== chat.group.by || group.at <= chat.group.at) return;
      chat.name = name;
      group.left = !mine;
      chat.group = group;
    }
    changed();
  }
  // Someone went out by their own choice.
  function left(from, id) {
    if (!is(id)) return;
    var group = chats()[id].group;
    if (!includes(group, from)) return;
    group.members = group.members.filter(function (m) { return m.id !== from; });
    if (group.by === from && group.members.length) group.by = group.members[0].id;
    changed();
  }
  // May this person put something into this group?
  function accepts(id, from) {
    return is(id) && !chats()[id].group.left && includes(chats()[id].group, from);
  }

  function people(panel, skip, chosen, room, onChange) {
    var ids = Object.keys(chats()).filter(function (k) { return MEMBER.test(k) && !chats()[k].blocked && skip.indexOf(k) < 0; })
      .sort(function (a, b) { return App.chatName(chats()[a]).localeCompare(App.chatName(chats()[b])); });
    var rows = el('div', 'pickrows');
    ids.forEach(function (k) {
      var check = el('span', 'checkmark');
      check.appendChild(App.icon('check'));
      var line = App.row(App.chatName(chats()[k]), k, check, function () {
        if (chosen[k]) delete chosen[k];
        else if (Object.keys(chosen).length < room) chosen[k] = true;
        else { App.toast(t('groupFull')); return; }
        line.className = chosen[k] ? 'item picked' : 'item';
        onChange();
      }, false, chats()[k].photo);
      rows.appendChild(line);
    });
    if (!ids.length) rows.appendChild(el('p', 'muted empty', t('noContacts')));
    panel.appendChild(rows);
  }

  function create() {
    App.sheet(function (panel, close) {
      var chosen = {};
      var name = el('input');
      name.placeholder = t('groupName');
      name.maxLength = 30;
      var make = App.button('btn wide', t('createGroup'), function () {
        var bytes = crypto.getRandomValues(new Uint8Array(4));
        var id = 'G-' + Array.from(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('').toUpperCase();
        var members = [{ id: App.me.id, name: App.me.name }].concat(Object.keys(chosen).map(function (k) {
          return { id: k, name: chats()[k].name };
        }));
        chats()[id] = { name: name.value.trim(), unread: 0, messages: [], group: { members: members, by: App.me.id, at: Date.now() } };
        App.saveChats();
        announce(id);
        close();
        App.openChat(id);
      });
      function ready() { make.disabled = !name.value.trim() || !Object.keys(chosen).length; }
      name.oninput = ready;
      ready();
      add(panel, el('h2', '', t('newGroup')), name, el('p', 'muted', t('pickMembers')));
      people(panel, [App.me.id], chosen, LIMIT - 1, ready);
      panel.appendChild(make);
    });
  }

  // Owner only: a new name or a new list of members, told to everyone concerned.
  function change(id, name, members, removed) {
    var chat = chats()[id];
    chat.name = name;
    chat.group.members = members;
    chat.group.at = Date.now();
    announce(id, removed);
    changed();
  }
  function addSheet(id) {
    var chat = chats()[id];
    App.sheet(function (panel, close) {
      var chosen = {};
      var done = App.button('btn wide', t('addMember'), function () {
        var more = Object.keys(chosen).map(function (k) { return { id: k, name: chats()[k].name }; });
        close();
        change(id, chat.name, chat.group.members.concat(more));
      });
      done.disabled = true;
      panel.appendChild(el('h2', '', t('addMember')));
      people(panel, chat.group.members.map(function (m) { return m.id; }), chosen, LIMIT - chat.group.members.length,
        function () { done.disabled = !Object.keys(chosen).length; });
      panel.appendChild(done);
    });
  }
  function rename(id) {
    var chat = chats()[id];
    App.sheet(function (panel, close) {
      var input = el('input');
      input.value = chat.name;
      input.maxLength = 30;
      add(panel, el('h2', '', t('groupName')), input, App.button('btn wide', t('save'), function () {
        var name = input.value.trim();
        if (!name) return;
        close();
        change(id, name, chat.group.members);
      }));
    });
  }
  function leave(id) {
    App.ask(t('confirmLeave'), t('leaveGroup'), true).then(function (sure) {
      if (!sure || !is(id)) return;
      window.Msg.group(others(id), { k: 'gleave', g: id });
      var group = chats()[id].group;
      group.members = group.members.filter(function (m) { return m.id !== App.me.id; });
      group.left = true;
      changed();
    });
  }

  // The group's own page, in place of a contact's profile.
  function profile(view, id) {
    var chat = chats()[id], group = chat.group, owner = !group.left && group.by === App.me.id;
    var big = App.avatar(chat.name, false);
    big.className += ' huge';
    var list = el('div', 'group members');
    group.members.forEach(function (m) {
      var other = chats()[m.id], side = null;
      if (m.id === group.by) side = el('span', 'vchip', t('admin'));
      else if (owner) side = App.iconButton('round plain', 'close', t('removeMember'), function (e) {
        e.stopPropagation();
        App.ask(nameOf(m.id, m.name) + ': ' + t('confirmRemove'), t('removeMember'), true).then(function (sure) {
          if (sure) change(id, chat.name, group.members.filter(function (x) { return x.id !== m.id; }), [m.id]);
        });
      });
      list.appendChild(App.row(nameOf(m.id, m.name), m.id, side, m.id === App.me.id ? null : function () {
        if (!other) chats()[m.id] = { name: m.name, unread: 0, messages: [], hidden: true };
        App.openChat(m.id);
      }, m.id !== App.me.id && App.isOnline(m.id), m.id === App.me.id ? App.me.photo : other && other.photo));
    });
    var ui = App.ui;
    var page = el('div', 'page');
    add(page, ui.header(add(el('div', 'headline'), App.iconButton('round plain', 'back', 'Back', window.handleBack), el('h2', '', t('groupInfo')))),
      add(el('div', 'body'),
        add(el('div', 'hero'), big, el('div', 'who', chat.name), el('div', 'muted', group.left ? t('notMember') : group.members.length + t('membersCount')),
          add(el('div', 'actions'), ui.action('chats', t('message'), function () { App.openChat(id); }),
            owner && ui.action('plus', t('addMember'), function () { addSheet(id); }),
            owner && ui.action('edit', t('groupName'), function () { rename(id); }))),
        add(el('div'), el('h3', '', t('members')), list),
        ui.group(t('searchChat'), [ui.setting('search', '#0a84ff', t('searchChat'), '', ui.chevron(), function () { window.Manage.search(id); })]),
        ui.group(t('chatTheme'), [ui.setting('moon', '#e0489a', t('chatTheme'), t('themeMine'), ui.chevron(), function () { window.Chat.themeSheet(id); })]),
        group.left ? null : App.button('btn danger wide', t('leaveGroup'), function () { leave(id); })));
    view.appendChild(page);
  }

  window.Groups = {
    is: is, others: others, meta: meta, learn: learn, left: left, accepts: accepts, create: create, profile: profile,
    nameOf: nameOf, memberName: memberName, summary: summary
  };
})();
