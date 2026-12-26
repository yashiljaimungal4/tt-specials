// Phone <-> TV link over WebRTC (PeerJS). The free PeerJS cloud server only introduces the
// two devices; after that, data flows directly between them (on the same Wi-Fi that is ~5-30 ms).
/* global Peer */
export const PREFIX = 'chopandloop-m1-';
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function peerConfig() {
  const q = new URLSearchParams(location.search);
  const ps = q.get('peer');                     // ?peer=host:port to use your own PeerJS server
  const base = { debug: 1, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] } };
  if (ps) {
    const [host, port] = ps.split(':');
    return Object.assign(base, { host, port: +port || 9000, path: '/', secure: q.get('peersecure') === '1' });
  }
  return base;
}
export function newCode() { let s = ''; for (let i = 0; i < 4; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return s; }

export class TVLink {
  constructor({ onMsg, onStatus }) {
    this.onMsg = onMsg; this.onStatus = onStatus;
    this.conn = null; this.offset = 0; this.rtt = 0; this.clock = []; this.code = null;
  }
  start(code) {
    this.code = code || newCode();
    this.peer = new Peer(PREFIX + this.code, peerConfig());
    this.peer.on('open', () => this.onStatus('ready', this.code));
    this.peer.on('connection', c => this._attach(c));
    this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch (e) { /* ignore */ } });
    this.peer.on('error', e => {
      if (e.type === 'unavailable-id') { this.peer.destroy(); this.start(); }
      else this.onStatus('error', e.type || String(e));
    });
  }
  _attach(c) {
    if (this.conn && this.conn !== c) { try { this.conn.close(); } catch (e) { /* ignore */ } }
    this.conn = c; this.clock = [];
    c.on('open', () => {
      this.onStatus('phone');
      clearInterval(this._ping);
      this._ping = setInterval(() => this.send({ t: 'ping', a: performance.now() }), 350);
    });
    c.on('data', d => this._data(d));
    c.on('close', () => { if (this.conn === c) { this.conn = null; clearInterval(this._ping); this.onStatus('phone-left'); } });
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
    this.onMsg(d);
  }
  // phone performance.now() (ms) -> TV seconds
  toTV(ms) { return (ms - this.offset) / 1000; }
}

export class PhoneLink {
  constructor(code, { onMsg, onStatus }) { this.code = code; this.onMsg = onMsg; this.onStatus = onStatus; this.conn = null; }
  connect() {
    this.onStatus('connecting');
    this.peer = new Peer(peerConfig());
    this.peer.on('open', () => {
      const c = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      this.conn = c;
      c.on('open', () => this.onStatus('connected'));
      c.on('data', d => {
        if (d && d.t === 'ping') { c.send({ t: 'pong', a: d.a, b: performance.now() }); return; }
        this.onMsg(d);
      });
      c.on('close', () => this.onStatus('closed'));
      c.on('error', () => this.onStatus('error'));
    });
    this.peer.on('error', e => this.onStatus(e.type === 'peer-unavailable' ? 'no-tv' : 'error', e.type));
  }
  send(m) { if (this.conn && this.conn.open) this.conn.send(m); }
}
