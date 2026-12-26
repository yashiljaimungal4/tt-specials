// Phone <-> TV link.
// 1) Direct WebRTC (PeerJS): fastest, best on the same Wi-Fi.
// 2) If a direct link can't be made within a few seconds (some routers, mobile data, some TV
//    browsers), both sides fall back to an internet relay (public MQTT over secure WebSocket).
//    The relay adds ~50-200 ms; the game's lag compensation absorbs that.
/* global Peer, mqtt */
export const PREFIX = 'bounce-tt-m1-';
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const Q = () => new URLSearchParams(location.search);

const ICE = [
  { urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443?transport=tcp'],
    username: 'openrelayproject', credential: 'openrelayproject' }
];
export function peerConfig() {
  const q = Q(), ps = q.get('peer');            // ?peer=host:port to use your own PeerJS server
  const base = { debug: 1, config: { iceServers: ICE } };
  if (ps) {
    const [host, port] = ps.split(':');
    return Object.assign(base, { host, port: +port || 9000, path: '/', secure: q.get('peersecure') === '1' });
  }
  return base;
}
// ?relay=wss://host:port/path to use your own MQTT broker; ?mode=relay forces the relay
const BROKERS = () => (Q().get('relay') ? [Q().get('relay')] : [
  'wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'
]);
export const forceRelay = () => Q().get('mode') === 'relay';
export function newCode() { let s = ''; for (let i = 0; i < 4; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return s; }

// Relay transport with the same shape as a PeerJS DataConnection (send / open / events).
// Uses every public broker it can reach at once and keeps whichever copy of a message arrives
// first, so the delay is that of the fastest route.
class Relay {
  constructor(code, me, other, onReady, onFail) {
    this.open = false; this.h = {}; this.buf = []; this.me = me; this.cls = []; this.seq = 0; this.seen = new Map();
    this.id = Math.random().toString(36).slice(2, 8);
    const root = 'bounce-tt/m1/' + code + '/';
    this.tx = root + other; const list = BROKERS(); let failed = 0;
    for (const url of list) {
      const cl = mqtt.connect(url, { clientId: 'cl' + me + Math.random().toString(16).slice(2, 10), clean: true, connectTimeout: 8000, reconnectPeriod: 3000, keepalive: 30 });
      cl.on('connect', () => cl.subscribe(root + me, { qos: 0 }, () => {
        if (!this.cls.includes(cl)) this.cls.push(cl);
        if (!this.open) { this.open = true; this._flush = setInterval(() => this._out(), 16); onReady && onReady(this); onReady = null; }
      }));
      cl.on('message', (_, m) => { let d; try { d = JSON.parse(m.toString()); } catch (e) { return; } this._in(d); });
      cl.on('close', () => { this.cls = this.cls.filter(c => c !== cl); });
      cl.on('error', () => { if (++failed >= list.length && !this.open) { onFail && onFail(); onFail = null; } });
    }
    setTimeout(() => { if (!this.open && onFail) { onFail(); onFail = null; } }, 15000);
  }
  on(ev, f) { this.h[ev] = f; return this; }
  _in(d) {
    if (d.q != null) {                                  // drop duplicates from the slower brokers
      const k = d.i + ':' + d.q;
      if (this.seen.has(k)) return;
      this.seen.set(k, 1); if (this.seen.size > 400) this.seen.delete(this.seen.keys().next().value);
    }
    if (d.t === 'B') { for (const x of d.a) this.h.data && this.h.data(x); return; }
    this.h.data && this.h.data(d);
  }
  _pub(m) { m.i = this.id; m.q = this.seq++; const s = JSON.stringify(m); for (const c of this.cls) c.publish(this.tx, s, { qos: 0 }); }
  send(m) {
    if (!this.open) return;
    if (m.t === 's') { this.buf.push(m); return; }       // motion samples: batched every 16 ms
    this._out(); this._pub(Object.assign({}, m));
  }
  _out() {
    if (!this.buf.length || !this.open) return;
    this._pub({ t: 'B', a: this.buf }); this.buf = [];
  }
  close() { this.open = false; clearInterval(this._flush); for (const c of this.cls) { try { c.end(true); } catch (e) { /* ignore */ } } }
}

export class TVLink {
  constructor({ onMsg, onStatus }) {
    this.onMsg = onMsg; this.onStatus = onStatus;
    this.conn = null; this.offset = 0; this.rtt = 0; this.clock = []; this.code = null; this.via = '';
  }
  start(code) {
    this.code = code || newCode();
    let shown = false; const ready = () => { if (!shown) { shown = true; this.onStatus('ready', this.code); } };
    if (!forceRelay()) {
      this.peer = new Peer(PREFIX + this.code, peerConfig());
      this.peer.on('open', ready);
      this.peer.on('connection', c => c.on('open', () => {
        // 'fast' = unordered channel just for motion samples: a lost or late packet never holds up newer ones
        if (c.label === 'fast') { this.fastConn = c; c.on('data', d => this._data(d)); return; }
        this._use(c, 'direct');
      }));
      this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch (e) { /* ignore */ } });
      this.peer.on('error', e => {
        if (e.type === 'unavailable-id') { this.peer.destroy(); if (this.relay) this.relay.close(); this.start(); }
        else console.warn('peer', e.type);
      });
    }
    // relay listener, always on: the phone uses it if the direct link fails
    this.relay = new Relay(this.code, 'tv', 'phone', r => {
      ready();
      r.on('data', d => {
        if (d.t === 'hello') { r.send({ t: 'welcome' }); if (!(this.conn && this.conn.open && this.via === 'direct')) this._use(r, 'relay'); return; }
        if (this.conn === r) this._data(d);
      });
    }, () => { if (!shown) this.onStatus('error', 'Could not reach the internet relay or PeerJS'); });
    setTimeout(() => { if (!shown) this.onStatus('error', 'Still waiting for the connection servers…'); }, 12000);
  }
  _use(c, via) {
    if (this.conn && this.conn !== c && this.conn.close && via === 'direct') { /* keep relay listener open */ }
    if (this.conn && this.conn !== c && this.via === 'direct') { try { this.conn.close(); } catch (e) { /* ignore */ } }
    this.conn = c; this.via = via; this.clock = [];
    if (via === 'direct') {
      c.on('data', d => this._data(d));
      c.on('close', () => { if (this.conn === c) { this.conn = null; clearInterval(this._ping); this.onStatus('phone-left'); } });
    }
    this.onStatus('phone', via);
    clearInterval(this._ping);
    this._ping = setInterval(() => this.send({ t: 'ping', a: performance.now() }), 350);
  }
  send(m) { if (this.conn && this.conn.open) this.conn.send(m); }
  _data(d) {
    if (!d || !d.t) return;
    if (d.t === 'pong') {
      const now = performance.now(), rtt = now - d.a;
      this.clock.push({ rtt, off: d.b - (d.a + now) / 2 });
      if (this.clock.length > 16) this.clock.shift();
      const best = this.clock.reduce((x, y) => (y.rtt < x.rtt ? y : x));
      this.offset = best.off; this.rtt = best.rtt;
      return;
    }
    if (d.t === 'hello') return;
    this.onMsg(d);
  }
  toTV(ms) { return (ms - this.offset) / 1000; }   // phone performance.now() (ms) -> TV seconds
}

export class PhoneLink {
  constructor(code, { onMsg, onStatus }) { this.code = code; this.onMsg = onMsg; this.onStatus = onStatus; this.conn = null; this.via = ''; }
  connect() {
    this.onStatus('connecting', 'Reaching the connection server…');
    this.done = false;
    const handle = c => c.on('data', d => {
      if (d && d.t === 'ping') { c.send({ t: 'pong', a: d.a, b: performance.now() }); return; }
      if (d && (d.t === 'welcome' || d.t === 'B')) { if (d.t === 'welcome' && c === this.relay) this._ok(c, 'relay'); return; }
      if (c === this.conn) this.onMsg(d);
    });
    const goRelay = why => {
      if (this.done || this.relay) return;
      this.onStatus('connecting', (why ? why + ' ' : '') + 'Trying the internet relay…');
      this.relay = new Relay(this.code, 'phone', 'tv', r => {
        handle(r);
        const hi = () => { if (!this.done) { r.send({ t: 'hello' }); setTimeout(hi, 1500); } };
        hi();
        setTimeout(() => { if (!this.done) this.onStatus('no-tv', 'relay'); }, 15000);
      }, () => { if (!this.done) this.onStatus('error', 'relay-unreachable'); });
    };
    if (forceRelay()) { goRelay(''); return; }
    this.peer = new Peer(peerConfig());
    this.peer.on('open', () => {
      this.onStatus('connecting', 'Found the server. Linking to your TV…');
      const c = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      handle(c);
      const f = this.peer.connect(PREFIX + this.code, { reliable: false, serialization: 'json', label: 'fast' });
      this.fast = f;
      c.on('open', () => this._ok(c, 'direct'));
      c.on('close', () => { if (this.conn === c) this.onStatus('closed'); });
      c.on('error', () => goRelay('Direct link failed.'));
    });
    this.peer.on('error', e => {
      if (e.type === 'peer-unavailable') goRelay('TV not found directly.');
      else goRelay('Direct link failed.');
    });
    setTimeout(() => goRelay('Direct link is slow.'), 6000);
  }
  _ok(c, via) {
    if (this.done) return;
    this.done = true; this.conn = c; this.via = via;
    if (via === 'direct' && this.relay) { this.relay.close(); this.relay = null; }
    if (via === 'relay' && this.peer) { try { this.peer.destroy(); } catch (e) { /* ignore */ } }
    this.onStatus('connected', via);
  }
  send(m) {
    if (m.t === 's' && this.via === 'direct' && this.fast && this.fast.open) { this.fast.send(m); return; }
    if (this.conn && this.conn.open) this.conn.send(m);
  }
}
