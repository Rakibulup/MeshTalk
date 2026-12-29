/*
 * MeshTalk server. It passes encrypted envelopes between devices and keeps them in D1 until the
 * receiver confirms. It never has the keys to read them.
 *
 * Bindings: DB (D1), HUB (Durable Object, holds the live WebSockets), static files (the web app).
 * Optional secrets: FCM_SERVICE_ACCOUNT (Android push), ACCESS_KEY (makes the server private), TURN_KEY_ID and TURN_KEY_API_TOKEN (calls).
 */
import { DurableObject } from 'cloudflare:workers';

const MAX_BODY = 64 * 1024;
const MAX_QUEUED = 1000;                      // per receiver
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const CALL_KEEP_MS = 60 * 1000;              // an old call must not ring later
const PER_MINUTE = 900;                      // messages one device may send (a basic-quality call sends 240)
const PUSH_WAIT_MS = 5000;                   // unconfirmed for this long: push as well
const ACTIVE_MS = 75 * 1000;                 // an open app says so twice in this time
const ID = /^MT-[0-9A-F]{4,8}$/;
// Web push addresses must belong to a browser maker, so nobody can point the server elsewhere.
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/ws') return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    return env.HUB.get(env.HUB.idFromName('main')).fetch(request);
  }
};

async function sha256(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

function b64url(data) {
  let s = '';
  for (const b of new Uint8Array(data)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class Hub extends DurableObject {
  // Creates the tables on first use, so deploying needs no database commands.
  ready() {
    if (!this.schema) {
      const db = this.env.DB;
      this.schema = db.batch([
        db.prepare('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, token TEXT, pub TEXT, name TEXT)'),
        db.prepare('CREATE TABLE IF NOT EXISTS mail (seq INTEGER PRIMARY KEY AUTOINCREMENT, dst TEXT, src TEXT, kind TEXT, body TEXT, at INTEGER)'),
        db.prepare('CREATE INDEX IF NOT EXISTS mail_dst ON mail (dst)'),
        db.prepare('CREATE TABLE IF NOT EXISTS push (endpoint TEXT PRIMARY KEY, id TEXT)'),
        db.prepare('CREATE TABLE IF NOT EXISTS fcm (token TEXT PRIMARY KEY, id TEXT)'),
        db.prepare('CREATE TABLE IF NOT EXISTS config (name TEXT PRIMARY KEY, value TEXT)')
      ]).catch(e => { this.schema = null; throw e; });
    }
    return this.schema;
  }

  query(sql, ...params) { return this.env.DB.prepare(sql).bind(...params); }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_BODY + 2048) return ws.close(1009, 'too large');
    let m;
    try { m = JSON.parse(raw); } catch (e) { return ws.close(1007, 'bad json'); }
    if (!m || typeof m !== 'object') return;
    await this.ready();
    if (m.t === 'auth') return this.auth(ws, m);
    const state = ws.deserializeAttachment() || {};
    const me = state.id;
    if (!me) return ws.close(1008, 'not signed in');

    if (m.t === 'who' && ID.test(m.id)) {
      const user = await this.query('SELECT pub, name FROM users WHERE id = ?', m.id).first();
      this.reply(ws, { t: 'peer', id: m.id, pub: user ? user.pub : null, name: user ? user.name : null });
    } else if (m.t === 'send') {
      const minute = Math.floor(Date.now() / 60000);
      const count = state.minute === minute ? state.count + 1 : 1;
      ws.serializeAttachment({ ...state, minute, count });
      if (count > PER_MINUTE) return this.reply(ws, { t: 'full', mid: m.mid });
      await this.accept(ws, me, state.name, m);
    } else if (m.t === 'ack' && Number.isInteger(m.n)) {
      await this.query('DELETE FROM mail WHERE seq = ? AND dst = ?', m.n, me).run();
    } else if (m.t === 'push') {
      await this.subscribe(me, m.endpoint);
    } else if (m.t === 'fcm') {
      if (typeof m.token === 'string' && m.token.length > 20 && m.token.length < 4096) {
        await this.query('INSERT INTO fcm (token, id) VALUES (?, ?) ON CONFLICT(token) DO UPDATE SET id = excluded.id', m.token, me).run();
      }
    } else if (m.t === 'ice') {
      this.reply(ws, { t: 'ice', ice: await this.iceServers() });
    } else if (m.t === 'app') {
      this.reply(ws, { t: 'app', app: this.newest() });
    } else if (m.t === 'presence') {
      if (Array.isArray(m.block)) await this.ctx.storage.put('block:' + me, m.block.filter(id => ID.test(id)).slice(0, 200));
      await this.presence(ws, me, !!m.on, !!m.hide);
    } else if (m.t === 'seen' && Array.isArray(m.ids)) {
      const list = {};
      for (const id of m.ids.slice(0, 100)) if (typeof id === 'string' && ID.test(id)) list[id] = await this.lastSeen(id, me);
      this.reply(ws, { t: 'seen', list });
    }
  }

  newest() {
    if (!this.env.APP_BUILD) return undefined;
    let notes;
    try { notes = JSON.parse(this.env.APP_NOTES); } catch (e) { notes = undefined; }
    return { build: Number(this.env.APP_BUILD), version: this.env.APP_VERSION || '', notes };
  }

  // ---- "active now" and "last seen". Kept beside the sockets, not in the database. ----

  async presence(ws, id, on, hide) {
    const state = ws.deserializeAttachment() || {};
    const now = Date.now();
    ws.serializeAttachment({ ...state, active: on, at: on || state.active ? now : state.at });
    await this.ctx.storage.put('hide:' + id, hide);
    // written when the app is opened or closed, and now and then while it stays open
    if (on !== !!state.active || now - (state.wrote || 0) > 5 * 60000) {
      if (on || state.active) await this.ctx.storage.put('seen:' + id, now);
      ws.serializeAttachment({ ...ws.deserializeAttachment(), wrote: now });
    }
  }

  async lastSeen(id, by) {
    if (await this.ctx.storage.get('hide:' + id)) return {};
    if (((await this.ctx.storage.get('block:' + id)) || []).includes(by)) return {};
    let at = (await this.ctx.storage.get('seen:' + id)) || 0;
    for (const ws of this.socketsOf(id)) {
      const state = ws.deserializeAttachment();
      if (state.active && Date.now() - state.at < ACTIVE_MS) return { on: true };
      at = Math.max(at, state.at || 0);
    }
    return at ? { ago: Date.now() - at } : {};
  }

  async webSocketClose(ws) { await this.left(ws); }

  async webSocketError(ws) { await this.left(ws); }

  async left(ws) {
    const state = ws.deserializeAttachment() || {};
    if (!state.id || !state.active) return;
    ws.serializeAttachment({ ...state, active: false });
    await this.ctx.storage.put('seen:' + state.id, state.at);
  }

  async auth(ws, m) {
    if (this.env.ACCESS_KEY && m.key !== this.env.ACCESS_KEY) return this.deny(ws, 'key');
    if (!ID.test(m.id) || typeof m.token !== 'string' || m.token.length < 32 || m.token.length > 128 ||
        typeof m.pub !== 'string' || m.pub.length > 200) return this.deny(ws, 'bad');
    const token = await sha256(m.token);
    const name = String(m.name || '').slice(0, 30);
    // The first device to use an ID owns it.
    await this.query('INSERT OR IGNORE INTO users (id, token, pub, name) VALUES (?, ?, ?, ?)', m.id, token, m.pub, name).run();
    const user = await this.query('SELECT token, pub, name FROM users WHERE id = ?', m.id).first();
    if (user.token !== token) return this.deny(ws, 'taken');
    if (user.pub !== m.pub || user.name !== name) {
      await this.query('UPDATE users SET pub = ?, name = ? WHERE id = ?', m.pub, name, m.id).run();
    }

    for (const other of this.socketsOf(m.id)) if (other !== ws) other.close(4000, 'replaced');
    ws.serializeAttachment({ id: m.id, name });
    this.reply(ws, { t: 'ready', ice: await this.iceServers(), vapid: (await this.vapid()).pub, app: this.newest() });

    const now = Date.now();
    await this.query("DELETE FROM mail WHERE dst = ? AND (at < ? OR (kind IN ('offer', 'sig') AND at < ?))",
      m.id, now - KEEP_MS, now - CALL_KEEP_MS).run();
    const { results } = await this.query(
      'SELECT mail.*, users.name AS name FROM mail LEFT JOIN users ON users.id = mail.src WHERE dst = ? ORDER BY seq', m.id).all();
    for (const row of results) this.deliver(ws, row);
  }

  async accept(ws, me, name, m) {
    if (!ID.test(m.to) || !['msg', 'ctl', 'offer', 'sig', 'live'].includes(m.kind) ||
        typeof m.body !== 'string' || m.body.length > MAX_BODY) return;
    const at = Date.now();
    // "live" (typing) is only worth something right now, so it is never stored.
    if (m.kind === 'live') {
      for (const other of this.socketsOf(m.to)) this.deliver(other, { src: me, kind: m.kind, body: m.body, at, name });
      return;
    }
    const { n } = await this.query('SELECT COUNT(*) AS n FROM mail WHERE dst = ?', m.to).first();
    if (n >= MAX_QUEUED) return this.reply(ws, { t: 'full', mid: m.mid });
    const inserted = await this.query('INSERT INTO mail (dst, src, kind, body, at) VALUES (?, ?, ?, ?, ?) RETURNING seq',
      m.to, me, m.kind, m.body, at).first();
    this.reply(ws, { t: 'stored', mid: m.mid });
    const sockets = this.socketsOf(m.to);
    for (const other of sockets) this.deliver(other, { seq: inserted.seq, src: me, kind: m.kind, body: m.body, at, name });
    if (m.kind !== 'msg' && m.kind !== 'offer') return;
    if (!sockets.length) await this.wake(m.to, m.kind);
    await this.androidPush(m.to, m.kind, inserted.seq, name, sockets.length > 0);
  }

  deliver(ws, row) {
    this.reply(ws, { t: 'deliver', n: row.seq, from: row.src, name: row.name, kind: row.kind, body: row.body, at: row.at, age: Date.now() - row.at });
  }

  socketsOf(id) {
    return this.ctx.getWebSockets().filter(ws => (ws.deserializeAttachment() || {}).id === id);
  }

  reply(ws, object) {
    try { ws.send(JSON.stringify(object)); } catch (e) { /* the phone left; mail stays queued */ }
  }

  deny(ws, reason) {
    this.reply(ws, { t: 'denied', reason });
    ws.close(1008, reason);
  }

  // ---- web push: tells a closed browser that something is waiting. It carries no content. ----

  vapid() {
    if (!this.keys) {
      this.keys = (async () => {
        const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        const made = {
          jwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
          pub: b64url(await crypto.subtle.exportKey('raw', pair.publicKey))
        };
        await this.query("INSERT OR IGNORE INTO config (name, value) VALUES ('vapid', ?)", JSON.stringify(made)).run();
        return JSON.parse((await this.query("SELECT value FROM config WHERE name = 'vapid'").first()).value);
      })().catch(e => { this.keys = null; throw e; });
    }
    return this.keys;
  }

  async subscribe(id, endpoint) {
    if (typeof endpoint !== 'string' || endpoint.length > 1000) return;
    let url;
    try { url = new URL(endpoint); } catch (e) { return; }
    if (url.protocol !== 'https:' || !PUSH_HOSTS.test(url.hostname)) return;
    await this.query('INSERT INTO push (endpoint, id) VALUES (?, ?) ON CONFLICT(endpoint) DO UPDATE SET id = excluded.id',
      endpoint, id).run();
  }

  async wake(id, kind) {
    const { results } = await this.query('SELECT endpoint FROM push WHERE id = ? LIMIT 5', id).all();
    if (!results.length) return;
    const keys = await this.vapid();
    const key = await crypto.subtle.importKey('jwk', keys.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const text = value => b64url(new TextEncoder().encode(JSON.stringify(value)));
    await Promise.all(results.map(async ({ endpoint }) => {
      const unsigned = text({ typ: 'JWT', alg: 'ES256' }) + '.' + text({
        aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: 'mailto:admin@meshtalk.invalid'
      });
      const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `vapid t=${unsigned}.${b64url(signature)}, k=${keys.pub}`,
            TTL: kind === 'offer' ? '45' : '86400',
            Urgency: 'high'
          }
        });
        if (response.status === 404 || response.status === 410) await this.query('DELETE FROM push WHERE endpoint = ?', endpoint).run();
      } catch (e) { /* the message is still queued */ }
    }));
  }

  // ---- Firebase push for the Android app: wakes a phone that closed or lost its connection ----

  async androidPush(id, kind, seq, name, connected) {
    if (!this.env.FCM_SERVICE_ACCOUNT) return;
    const { results } = await this.query('SELECT token FROM fcm WHERE id = ? LIMIT 3', id).all();
    if (!results.length) return;
    // A connection can look open while the phone is asleep, so wait for its confirmation.
    if (connected) {
      await new Promise(done => setTimeout(done, Number(this.env.PUSH_WAIT_MS ?? PUSH_WAIT_MS)));
      if (!await this.query('SELECT seq FROM mail WHERE seq = ?', seq).first()) return;
    }
    try {
      const account = JSON.parse(this.env.FCM_SERVICE_ACCOUNT);
      const access = await this.googleToken(account);
      await Promise.all(results.map(async ({ token }) => {
        const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: {
            token,
            data: { kind, n: String(seq), name: name || '' },
            android: { priority: 'high', ttl: kind === 'offer' ? '45s' : '86400s' }
          } })
        });
        if (response.status === 404) await this.query('DELETE FROM fcm WHERE token = ?', token).run();
        else if (!response.ok) console.log('FCM refused', response.status, await response.text());
      }));
    } catch (e) {
      console.log('FCM failed', String(e));   // the message is still queued
    }
  }

  async googleToken(account) {
    const now = Math.floor(Date.now() / 1000);
    if (this.google && this.google.until > now + 60) return this.google.token;
    const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    const text = value => b64url(new TextEncoder().encode(JSON.stringify(value)));
    const unsigned = text({ alg: 'RS256', typ: 'JWT' }) + '.' + text({
      iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
    });
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + b64url(signature) })
    });
    if (!response.ok) throw new Error('Google sign-in ' + response.status);
    const result = await response.json();
    this.google = { token: result.access_token, until: now + result.expires_in };
    return this.google.token;
  }

  async iceServers() {
    const stun = [{ urls: ['stun:stun.cloudflare.com:3478'] }];
    const { TURN_KEY_ID: id, TURN_KEY_API_TOKEN: token } = this.env;
    if (!id || !token) return stun;
    try {
      const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 86400 })
      });
      if (!response.ok) return stun;
      return (await response.json()).iceServers;
    } catch (e) {
      return stun;
    }
  }
}
