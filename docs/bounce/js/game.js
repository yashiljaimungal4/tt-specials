// Match logic: rules, scoring, AI, auto-positioning and lag-compensated bat contact.
import * as P from './physics.js';
import { strokeName } from './motion.js';
const { v3, HL, HW } = P;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const other = w => (w === 'p' ? 'o' : 'p');
const TAU = Math.PI * 2;

export const OPPS = {
  looper: { id: 'looper', name: 'Thabo Dlamini', short: 'Thabo', nick: 'The Looper', style: 'Attacks with heavy topspin and punishes anything high.',
    tip: 'Block his loops with a slightly closed bat, or push short and low.', skin: '#7a4a2c', shirt: '#f07b22', shirt2: '#ffffff', hair: '#141414', rubA: 0xc8202a, rubB: 0x1d1d22, depth: 1.95, crouch: 0.13 },
  chopper: { id: 'chopper', name: 'Mei Chen', short: 'Mei', nick: 'The Wall', style: 'Defends far back with heavy chops and sneaky no-spin floats.',
    tip: 'Loop her chops by brushing upward. A flat hit goes into the net.', skin: '#e2b48c', shirt: '#1fa37a', shirt2: '#ffffff', hair: '#2a1a12', longHair: true, rubA: 0x1d1d22, rubB: 0xc8202a, depth: 2.55, crouch: 0.17 }
};
export const DIFFS = {
  easy: { id: 'easy', name: 'Easy', ts: 0.55, assist: 0.88, serveAssist: 3, window: 0.14, aiErr: 0.2, aiPace: 0.82, power: 1.7, note: 'Slow ball, strong aim assist, wide timing window.' },
  club: { id: 'club', name: 'Club', ts: 0.7, assist: 0.62, serveAssist: 0.85, window: 0.1, aiErr: 0.11, aiPace: 0.95, power: 1.5, note: 'Faster ball, some aim assist.' },
  pro: { id: 'pro', name: 'Pro', ts: 0.85, assist: 0.2, serveAssist: 0.45, window: 0.07, aiErr: 0.05, aiPace: 1.1, power: 1.4, note: 'Near real speed. Your technique decides everything.' }
};

// ---------- bat samples from the phone (or mouse), in TV time (seconds) ----------
export class BatInput {
  constructor() { this.buf = []; this.connected = false; this.source = 'none'; }
  push(s) {   // samples can arrive out of order on the fast channel: keep the buffer sorted by time
    const B = this.buf; let i = B.length;
    while (i > 0 && B[i - 1].t > s.t) i--;
    if (i === B.length) B.push(s); else B.splice(i, 0, s);
    if (B.length > 240) B.shift();
  }
  latest() { return this.buf[this.buf.length - 1] || null; }
  latestTime() { const l = this.latest(); return l ? l.t : -1e9; }
  // the strongest bat movement within +-win of t (timing assist); falls back to the nearest sample
  best(t, win) {
    let best = null, near = null, nd = 1e9;
    for (const s of this.buf) {
      const d = Math.abs(s.t - t);
      if (d < nd) { nd = d; near = s; }
      if (d <= win) { const sp = Math.hypot(...s.v); if (!best || sp > best.sp) best = { s, sp }; }
    }
    if (best && best.sp > 0.8) return best.s;
    return nd < 0.5 ? near : null;
  }
}

export function spinVec(dx, dy, topRps, sideRps = 0) {
  const l = Math.hypot(dx, dy) || 1;
  const rx = dy / l, ry = -dx / l;   // horizontal axis to the right of travel
  return v3(-topRps * TAU * rx, -topRps * TAU * ry, sideRps * TAU);
}

// Find a legal serve: first bounce on the server's half, second on the receiver's, near (tx, ty2).
export function solveServe(p, w, tx, ty2, hPref) {
  const dir = Math.sign(ty2) || 1;
  let best = null, bestErr = 1e9;
  for (let vz0 = -2.2; vz0 <= 0.6; vz0 += 0.2) {
    for (let h = 1.6; h <= 9; h += 0.25) {
      const b = P.makeBall(p, v3(0, dir * h, vz0), w);
      let n = 0, t = 0, y2 = null, bad = false;
      while (t < 2.5) {
        const ev = P.step(b, 1 / 240); t += 1 / 240;
        if (ev.net || ev.floor || b.under) { bad = true; break; }
        if (ev.bounce) { n++; if (n === 1 && ev.bounce !== -dir) { bad = true; break; } if (n === 2) { if (ev.bounce !== dir) bad = true; else y2 = b.p.y; break; } }
      }
      if (bad || y2 === null) continue;
      const err = Math.abs(y2 - ty2) + Math.abs(h - hPref) * 0.05;
      if (err < bestErr) { bestErr = err; best = { vz0, h, t }; }
    }
  }
  if (!best) return null;
  return v3((tx - p.x) / best.t, dir * best.h, best.vz0);
}

export class Match {
  constructor(cfg) {
    this.opp = cfg.opp; this.diff = cfg.diff; this.fh = cfg.fh; this.bh = cfg.bh;
    this.bat = cfg.bat; this.on = cfg.on || {}; this.hs = cfg.hand === 'L' ? -1 : 1;   // handedness sign
    this.time = 0; this.real = 0;
    this.player = { x: 0.15, y: -(HL + 0.42), side: 'fh' };
    this.ai = { x: 0, y: this.opp.depth + 0.3 };
    this.fx = []; this.drawOff = v3(0, 0, 0);
    this.newMatch();
  }
  emit(n, ...a) { if (this.on[n]) this.on[n](...a); }
  newMatch() {
    this.score = [0, 0]; this.first = Math.random() < 0.5 ? 'p' : 'o';
    this.stats = { winners: 0, net: 0, long: 0, wide: 0, miss: 0, faults: 0, longest: 0, fastest: 0, maxSpin: 0, shots: 0 };
    this.lastShot = null; this.startPoint();
    this.emit('toast', this.first === 'p' ? 'You serve first' : this.opp.short + ' serves first', '#fff', 1.6);
  }
  startPoint() {
    const sum = this.score[0] + this.score[1];
    const k = sum >= 20 ? sum : Math.floor(sum / 2);
    this.server = k % 2 === 0 ? this.first : other(this.first);
    this.phase = 'serve'; this.ball = null; this.pending = null; this.rally = 0;
    this.plan = { p: null, o: null };
    this.serveX = this.server === 'p' ? 0.25 : -0.25;
    this.timer = this.server === 'o' ? 1.4 : 0;
    this.emit('score');
  }
  depth(side) { return side < 0 ? HL + 0.2 : this.opp.depth; }
  ready(b, side, bounced) {
    if (!bounced) return false;
    if (side < 0) return b.v.z <= 0 || -b.p.y >= this.depth(-1) || (b.p.z < 0.14 && b.v.z < 0);
    if (this.opp.id === 'chopper') return b.p.y >= this.depth(1) || (b.p.z < 0.06 && b.v.z < 0);
    return b.v.z <= 0 || b.p.y >= this.depth(1) || (b.p.z < 0.12 && b.v.z < 0);
  }
  // where and when (game seconds from now) the receiver on `side` will meet the ball
  predictContact(side) {
    let bounced = this.ball.bounces >= 1 && Math.sign(this.ball.p.y) === side;
    const r = P.simulate(this.ball, 3, (b, t, ev) => {
      if (ev.net) return true;
      if (ev.bounce === side) bounced = true;
      return this.ready(b, side, bounced);
    });
    if (!r.done || r.ev.net) return null;
    return { p: r.ball.p, t: r.t, gameT: this.time + r.t };
  }

  // ---------- serving ----------
  // vz: toss speed (m/s) from the phone's upward flick. ITTF: at least 16 cm, i.e. >= ~1.8 m/s.
  toss(atReal, vz) {
    if (this.phase !== 'serve' || this.server !== 'p') return;
    const up = clamp(vz || 2.5, 1.9, 5.2);
    this.ball = Object.assign(P.makeBall(v3(this.serveX, -(HL + 0.12), 0.12), v3(0, 0, up), v3()), { hitter: 'p', bounces: 0, serving: true, serveBounced: false, tossing: true });
    this.tossH = up * up / (2 * 9.81); this.tossCount = (this.tossCount || 0) + 1;
    this.phase = 'toss';
    this.emit('sound', 'toss');
    // the tap happened `late` seconds ago on the phone: start the toss where it would be by now
    const late = atReal != null ? clamp(this.real - atReal, 0, 0.4) : 0;
    if (late > 0) { const n = Math.ceil(late * this.diff.ts * 360), h = late * this.diff.ts / n; for (let i = 0; i < n && !this.pending; i++) this._step(h); }
  }
  _aiServe() {
    const r = Math.random();
    const kind = this.opp.id === 'chopper' ? (r < 0.6 ? 'back' : 'float') : (r < 0.45 ? 'top' : r < 0.8 ? 'back' : 'side');
    const top = { back: -38, float: -4, top: 30, side: 8 }[kind], sideS = kind === 'side' ? 35 : 0;
    const p = v3(this.serveX, HL + 0.12, 0.2);
    const ty2 = kind === 'top' || kind === 'side' ? -rand(0.95, 1.2) : -rand(0.35, 0.65);
    const tx = (Math.random() < 0.5 ? -1 : 1) * rand(0.15, 0.55);
    const w = spinVec(tx - p.x, -1, top, sideS);
    const v = solveServe(p, w, tx, ty2, kind === 'top' ? 5.5 : 3.2) || v3(0, -3.5, -0.5);
    this.ball = Object.assign(P.makeBall(p, v, w), { hitter: 'o', bounces: 0, serving: true, serveBounced: false });
    this.phase = 'rally'; this.rally = 0;
    this.aiKind = 'serve'; this.aiHitReal = this.real; this.aiHitP = P.copy(p);
    this.emit('aiHit', 'serve', P.spinParts(this.ball));
    this.emit('sound', 'hit');
    this.plan.p = this.predictContact(-1);
  }

  // ---------- per-frame ----------
  update(dtReal, nowReal) {
    this.real = nowReal;
    for (let i = this.fx.length - 1; i >= 0; i--) { this.fx[i].t += dtReal; if (this.fx[i].t > 0.45) this.fx.splice(i, 1); }
    if (this.phase === 'over') return;
    if (this.phase === 'serve' && this.server === 'o') { this.timer -= dtReal; if (this.timer <= 0) this._aiServe(); }
    if (this.phase === 'pointover') { this.timer -= dtReal; if (this.timer <= 0) this._nextPoint(); }
    // auto-positioning
    const latest = this.bat.latest();
    if (latest) this.player.side = latest.face[1] >= 0 ? 'fh' : 'bh';
    const pp = this.plan.p;
    const px = this.phase === 'serve' || this.phase === 'toss' || (this.pending && this.pending.serve) ? this.serveX - 0.38 * this.hs : pp ? pp.p.x - this.hs * (this.player.side === 'fh' ? 0.38 : -0.12) : 0.0;
    this.player.x += clamp(px - this.player.x, -3.5 * dtReal, 3.5 * dtReal);
    const ax = this.plan.o ? this.plan.o.p.x : 0;
    this.ai.x += clamp(ax - this.ai.x, -3.2 * dtReal * this.diff.aiPace, 3.2 * dtReal * this.diff.aiPace);
    // smooth out the small jump when a late-arriving hit is applied
    const k = Math.exp(-dtReal / 0.09); this.drawOff.x *= k; this.drawOff.y *= k; this.drawOff.z *= k;
    if (!this.ball) return;
    const dtG = dtReal * this.diff.ts * this._slow(dtReal);
    this.time += dtG;
    const n = Math.max(1, Math.ceil(dtG / (1 / 360))), h = dtG / n;
    if (this.pending) {
      // keep the ball moving (no freeze) while the swing data is on its way from the phone
      if (!this.freeze) for (let i = 0; i < n; i++) { P.step(this.ball, h); if (this.ball.p.z < -0.75) this.ball.p.z = -0.75; }
      this._tryResolve();
      return;
    }
    for (let i = 0; i < n && this.ball && !this.pending; i++) this._step(h);
  }

  // Time-stretch the last instant before your contact (and while the hit is being confirmed)
  // so the swing data from the phone arrives "on time". Stronger for slower connections.
  _slow(dtReal) {
    const L = clamp(this.lag || 0, 0, 0.35);
    let target = 1;
    if (L > 0.02) {
      const k = clamp(1 - L * 1.9, 0.35, 1);
      if (this.pending) target = k;
      else if (this.ball && (this.phase === 'toss' || (this.plan.p && this.ball.hitter !== 'p'))) {
        const b = this.ball, dz = Math.max(0, b.p.z - 0.17);
        const tt = this.phase === 'toss' ? (b.v.z + Math.sqrt(b.v.z * b.v.z + 2 * 9.81 * dz)) / 9.81 : this.plan.p.gameT - this.time;
        if (tt < 0.2) target = k + (1 - k) * clamp(tt / 0.2, 0, 1);
      }
    }
    this.slowK = (this.slowK || 1) + (target - (this.slowK || 1)) * Math.min(1, dtReal * (target < (this.slowK || 1) ? 30 : 8));
    return this.slowK;
  }
  _step(h) {
    const b = this.ball;
    const ev = P.step(b, h);
    if (ev.floor && Math.abs(b.v.z) > 0.6) this.emit('sound', 'floor');
    if (this.phase === 'pointover' && ev.bounce) this.emit('sound', 'bounce');
    if (this.phase === 'toss') {
      if (b.v.z < 0 && b.p.z <= 0.17) { this._beginPending(true); return; }
      return;
    }
    if (this.phase !== 'rally') return;
    if (ev.cord) { this.emit('sound', 'cord'); if (b.serving) b.let = true; }
    if (ev.net) { this.emit('sound', 'net'); return this._point(other(b.hitter), 'net'); }
    if (ev.bounce) { this._onBounce(ev.bounce); if (this.phase !== 'rally') return; }
    if (ev.floor || Math.abs(b.p.y) > 6 || Math.abs(b.p.x) > 4) return this._onFloor();
    // contact
    if (b.bounces === 1 && !b.missed) {
      const side = b.hitter === 'o' ? -1 : 1;
      if (Math.sign(b.p.y) === side && this.ready(b, side, true)) {
        if (side < 0) this._beginPending(false);
        else this._aiHit();
      }
    }
  }

  _beginPending(serve) {
    // remember the exact contact moment; the ball keeps flying until we know how you swung
    const b = this.ball;
    this.pending = { real: this.real + (this.displayLag != null ? this.displayLag : 0.05), time: this.time, serve, p: P.copy(b.p), snap: Object.assign({}, b, P.cloneBall(b)) };
  }
  _tryResolve() {
    const pd = this.pending;
    const haveData = this.bat.latestTime() >= pd.real + Math.min(0.06, this.diff.window);
    if (!haveData && this.real - pd.real < (this.maxWait || 0.3)) return;   // wait for the phone (lag compensation)
    this.pending = null;
    // rewind to the contact moment, apply the swing there, then fast-forward to now
    const shown = P.copy(this.ball.p), elapsed = this.time - pd.time;
    this.ball = Object.assign({}, pd.snap, P.cloneBall(pd.snap));
    this._playerHit(pd);
    if (!this.ball) return;
    const n = Math.ceil(Math.max(0, elapsed) * 360), h = n ? elapsed / n : 0;
    for (let i = 0; i < n && this.ball && !this.pending && (this.phase === 'rally' || this.phase === 'toss'); i++) this._step(h);
    if (this.ball) this.drawOff = v3(shown.x - this.ball.p.x, shown.y - this.ball.p.y, shown.z - this.ball.p.z);
    if (this.lastShot && !this.lastShot.whiff) this.lastShot.lag = this.real - pd.real;
  }

  _playerHit(pd) {
    const b = this.ball, D = this.diff;
    const s = this.bat.best(pd.real, D.window);
    const incoming = P.spinParts(b);
    if (!s) return this._whiff(pd);
    let face = v3(...s.face);
    const fh = face.y >= 0;
    if (!fh) face = P.mul(face, -1);
    let bv = v3(s.v[0] * D.power, s.v[1] * D.power, s.v[2] * D.power);
    const speed = P.len(bv);
    if (face.y < 0.15 && speed < 2) return this._whiff(pd);
    // timing: swinging early meets the ball in front (pulls it across), late pushes it the other way
    const early = clamp(pd.real - s.t, -0.15, 0.15);
    const yaw = early * 2.6 * (fh ? 1 : -1) * this.hs;
    const rz = v => v3(v.x * Math.cos(yaw) - v.y * Math.sin(yaw), v.x * Math.sin(yaw) + v.y * Math.cos(yaw), v.z);
    face = rz(face); bv = rz(bv);
    const rubber = fh ? this.fh : this.bh;
    P.batHit(b, face, bv, rubber);
    if (pd.serve) {
      b.tossing = false; this.phase = 'rally';
      this._serveAssist(b);
    } else this._assist(b);
    b.hitter = 'p'; b.bounces = 0; b.missed = false; b.corded = false; if (!pd.serve) b.serving = false;
    const out = P.spinParts(b);
    const name = strokeName(fh, [bv.x, bv.y, bv.z], [face.x, face.y, face.z], pd.p.z, pd.serve);
    this.lastShot = { name, fh, incoming, speed: P.len(b.v), spin: out.top, early, serve: pd.serve, batSpeed: speed };
    this.rally++; this.stats.shots++;
    this.stats.fastest = Math.max(this.stats.fastest, P.len(b.v));
    this.stats.maxSpin = Math.max(this.stats.maxSpin, Math.abs(out.top));
    this.emit('shot', { who: 'p', name, speed: P.len(b.v), spin: out.top, side: out.side, timing: early, batSpeed: speed });
    this.emit('sound', 'hit');
    this.plan.o = this.predictContact(1);
    this.plan.p = null;
  }
  _whiff(pd) {
    if (pd.serve) { this.ball = null; this.phase = 'serve'; this.emit('toast', 'Swing as the ball drops back down', '#ffd34d', 1.6); return; }
    this.ball.missed = true;
    this.lastShot = { name: 'miss', whiff: true };
  }
  _assist(b) {
    const a = this.diff.assist;
    if (a <= 0) return;
    const L = P.predictLanding(b, 1);
    if (L.ok && Math.abs(L.x) < HW - 0.02) return;
    const h = clamp(Math.hypot(b.v.x, b.v.y), 2.5, 16);
    const ty = L.ok || (L.y > 0 && L.y < 3) ? clamp(L.y, 0.45, 1.15) : 0.85;
    const tx = clamp(L.x, -0.6, 0.6);
    const sol = P.solveShot(b.p, b.w, tx, ty, h);
    if (!sol) return;
    this._steer(b, sol, a * 2.6);
  }
  // Correct the launch toward a shot that lands: fully if the needed change is within the
  // tolerance (m/s, grows a little with ball speed), otherwise only by the tolerance.
  _steer(b, sol, tol) {
    const d = P.len(P.sub(sol, b.v));
    const t = tol * (1 + 0.1 * P.len(b.v));
    const k = d <= t ? 1 : t / d;
    b.v = v3(b.v.x + (sol.x - b.v.x) * k, b.v.y + (sol.y - b.v.y) * k, b.v.z + (sol.z - b.v.z) * k);
  }
  _serveAssist(b) {
    const a = this.diff.serveAssist;
    if (a <= 0) return;
    const sol = solveServe(b.p, b.w, clamp(b.p.x + b.v.x * 0.5, -0.6, 0.6), b.v.z < -0.5 || P.spinParts(b).top > 10 ? 1.0 : 0.55, clamp(Math.hypot(b.v.x, b.v.y), 2, 7));
    if (!sol) return;
    this._steer(b, sol, a * 3.2);
  }

  _aiHit() {
    const b = this.ball, O = this.opp, D = this.diff;
    const inc = P.spinParts(b), z = b.p.z, sp = P.len(b.v);
    let kind, top, h, side = 0;
    if (O.id === 'looper') {
      if (z > 0.33 && Math.random() < 0.7) { kind = 'smash'; top = 12; h = 15; }
      else if (inc.top < -12) { kind = 'loop'; top = 55; h = 8.5; }
      else if (Math.random() < 0.8) { kind = 'loop'; top = 62; h = 11; side = rand(-8, 8); }
      else { kind = 'drive'; top = 18; h = 13; }
    } else {
      if (z > 0.42 && Math.random() < 0.4) { kind = 'smash'; top = 12; h = 13; }
      else if (inc.top < -20 && Math.random() < 0.2) { kind = 'loop'; top = 50; h = 8.5; }
      else if (Math.random() < 0.25) { kind = 'chop'; top = -6; h = 7; }      // no-spin float
      else { kind = 'chop'; top = -rand(40, 70); h = rand(6.5, 8); }
    }
    const ty = -rand(0.75, 1.2);
    const px = this.player.x + 0.38 * this.hs;
    const tx = Math.random() < 0.55 ? clamp(-Math.sign(px || 1) * rand(0.3, 0.62), -0.62, 0.62) : rand(-0.6, 0.6);
    const w = spinVec(tx - b.p.x, ty - b.p.y, top, side);
    let v = P.solveShot(b.p, w, tx, ty, h * D.aiPace) || P.solveShot(b.p, w, tx, ty, h * D.aiPace * 0.7);
    if (!v) v = v3((tx - b.p.x) * 1.5, -6, 1.5);
    const err = D.aiErr + 0.25 * Math.max(0, Math.abs(inc.top) - 45) / 100 + (sp > 10 ? 0.06 : 0) + (kind === 'smash' ? 0.06 : 0);
    if (Math.random() < err) { const sg = inc.top < -15 ? -1 : inc.top > 15 ? 1 : (Math.random() < 0.5 ? -1 : 1); v = v3(v.x * rand(0.9, 1.3), v.y, v.z + sg * rand(0.7, 1.3)); }
    b.v = v; b.w = w; b.hitter = 'o'; b.bounces = 0; b.serving = false; b.missed = false; b.corded = false;
    this.aiKind = kind; this.aiHitReal = this.real; this.aiHitP = P.copy(b.p);
    this.rally++;
    this.emit('aiHit', kind, P.spinParts(b));
    this.emit('sound', 'hit');
    this.plan.p = this.predictContact(-1);
    this.plan.o = null;
  }

  _onBounce(side) {
    const b = this.ball;
    this.fx.push({ x: b.p.x, y: b.p.y, t: 0 });
    this.emit('sound', 'bounce');
    const own = b.hitter === 'p' ? -1 : 1;
    if (b.serving && !b.serveBounced) { if (side === own) { b.serveBounced = true; return; } return this._point(other(b.hitter), 'fault'); }
    if (side === own) return this._point(other(b.hitter), b.serving ? 'fault' : 'net');
    if (b.bounces >= 1) return this._point(b.hitter, 'double');
    if (b.serving && b.let) return this._let();     // serve touched the net and landed in: replay it
    b.bounces = 1; b.serving = false;
  }
  _onFloor() {
    const b = this.ball;
    if (b.bounces === 0) {
      const wide = Math.abs(b.p.x) > HW && Math.abs(b.p.y) < HL;
      return this._point(other(b.hitter), b.serving && !b.serveBounced ? 'fault' : wide ? 'wide' : 'out');
    }
    return this._point(b.hitter, 'miss');
  }

  _coach(reason) {
    const ls = this.lastShot;
    if (reason === 'fault') { this.stats.faults++; return 'Fault: the serve must bounce on your side first. Hit down and forward.'; }
    if (!ls || ls.whiff) { this.stats.miss++; return 'Missed: swing as the ball reaches you.'; }
    const back = ls.incoming.top < -10, topIn = ls.incoming.top > 10, n = ls.name;
    if (reason === 'net') {
      this.stats.net++;
      if (back && !/topspin|push|chop/.test(n)) return 'Net: backspin pulls a flat bat down. Brush upward (topspin) or open the bat (push).';
      if (back) return 'Net: lift more. Against backspin swing more upward.';
      return 'Net: open the bat face a little or swing more upward.';
    }
    if (reason === 'out' || reason === 'wide') {
      if (reason === 'wide') { this.stats.wide++; return ls.early > 0.03 ? 'Wide: you swung early and pulled it. Wait for the ball.' : ls.early < -0.03 ? 'Wide: late swing pushed it. Swing a touch earlier.' : 'Wide: aim more to the middle.'; }
      this.stats.long++;
      if (topIn && /push|drive/.test(n)) return 'Long: topspin kicked off your bat. Close the face (tilt it forward) or block.';
      return 'Long: close the bat face a little or swing less hard.';
    }
    return '';
  }
  _let() {
    this.phase = 'pointover'; this.timer = 1.6;
    this.emit('toast', 'Let: the serve clipped the net. Serve again', '#ffd34d', 1.6);
  }
  _point(w, reason) {
    if (this.phase !== 'rally') return;
    this.phase = 'pointover'; this.timer = 2.2;
    this.score[w === 'p' ? 0 : 1]++;
    this.stats.longest = Math.max(this.stats.longest, this.rally);
    let msg, col;
    const theirs = this.ball.hitter === 'o';
    if (w === 'p') {
      col = '#7dffb0';
      if (theirs && reason === 'net') msg = 'Their return hit the net';
      else if (theirs && (reason === 'out' || reason === 'wide')) msg = 'Their return missed the table';
      else if (reason === 'fault') msg = 'Service fault: your point';
      else { msg = 'Winner!'; this.stats.winners++; }
    } else { col = '#ff8a7a'; msg = this._coach(reason) || 'Point to ' + this.opp.short; }
    this.emit('toast', msg, col, 2.1);
    this.emit('sound', w === 'p' ? 'win' : 'lose');
    this.emit('point', w, reason);
    this.emit('score');
  }
  _nextPoint() {
    const [a, c] = this.score;
    if ((a >= 11 || c >= 11) && Math.abs(a - c) >= 2) { this.phase = 'over'; this.emit('over'); return; }
    this.startPoint();
  }
  coachTip() {
    const s = this.stats;
    if (s.net > s.long + 2) return 'Most errors went into the net: against backspin, brush up through the ball or push with an open bat.';
    if (s.long > s.net + 2) return 'Most errors went long: against topspin, close the bat face and shorten the swing.';
    if (s.miss > 3) return 'Several misses: start your swing as the ball bounces on your side.';
    return this.opp.tip;
  }
}
