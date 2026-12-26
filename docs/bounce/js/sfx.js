// Table tennis sounds, modelled rather than beeped: each impact is a handful of damped resonances
// (the ball shell, the table top or the blade) plus a short contact click, rendered once into
// several slightly different buffers so no two hits sound identical. Played through a small
// arena reverb, panned by where the ball is, and louder for harder hits.
export class Sfx {
  constructor() { this.ctx = null; this.vol = 0.8; this.bank = {}; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC({ latencyHint: 'interactive' });
    this.out = c.createGain(); this.out.gain.value = this.vol; this.out.connect(c.destination);
    this.rev = c.createConvolver(); this.rev.buffer = this._ir(0.9); const wet = c.createGain(); wet.gain.value = 0.22;
    this.rev.connect(wet); wet.connect(this.out);
    const R = this.rnd = (a, b) => a + Math.random() * (b - a);
    // modes: [freq Hz, decay s, amp]
    this.bank.table = this._variants(6, () => ({
      click: [0.0009, 0.9], modes: [[R(2350, 2600), 0.011, 1], [R(3800, 4200), 0.008, 0.7], [R(5500, 6100), 0.006, 0.45], [R(7300, 8000), 0.004, 0.25], [R(190, 230), 0.035, 0.45], [R(340, 380), 0.025, 0.3]] }));
    this.bank.bat = this._variants(6, () => ({        // inverted rubber on wood: a rounder "pok"
      click: [0.0015, 0.6], modes: [[R(1050, 1250), 0.016, 1], [R(1700, 1900), 0.011, 0.6], [R(2600, 2900), 0.007, 0.4], [R(4100, 4500), 0.004, 0.25], [R(480, 560), 0.03, 0.35]] }));
    this.bank.batHard = this._variants(5, () => ({    // fast swing: brighter crack
      click: [0.0008, 1], modes: [[R(1200, 1400), 0.014, 1], [R(2100, 2400), 0.01, 0.8], [R(3500, 3900), 0.007, 0.6], [R(5200, 5800), 0.005, 0.4], [R(520, 600), 0.025, 0.3]] }));
    this.bank.pips = this._variants(4, () => ({ click: [0.0006, 1], modes: [[R(1800, 2100), 0.007, 1], [R(3200, 3500), 0.005, 0.7], [R(600, 700), 0.02, 0.3]] }));
    this.bank.net = this._variants(4, () => ({ click: [0.004, 0.5, 900], modes: [[R(420, 520), 0.03, 0.5], [R(900, 1100), 0.02, 0.4], [R(2400, 2700), 0.006, 0.3]] }));
    this.bank.floor = this._variants(4, () => ({ click: [0.0008, 0.8], modes: [[R(1900, 2200), 0.009, 0.9], [R(3100, 3400), 0.006, 0.5], [R(120, 160), 0.05, 0.4]] }));
    this.bank.catch = this._variants(3, () => ({ click: [0.003, 0.4, 1200], modes: [[R(700, 800), 0.02, 0.6], [R(1500, 1700), 0.01, 0.3]] }));
  }
  setVolume(v) { this.vol = v; if (this.out) this.out.gain.value = v; }
  _ir(sec) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < 400 ? i / 400 : 1); } }
    return b;
  }
  _variants(n, spec) { const out = []; for (let i = 0; i < n; i++) out.push(this._render(spec())); return out; }
  _render({ click, modes }) {
    const c = this.ctx, sr = c.sampleRate, len = Math.floor(sr * 0.12), b = c.createBuffer(1, len, sr), d = b.getChannelData(0);
    for (const [f, dec, amp] of modes) {
      const ph = Math.random() * 6.28, w = 2 * Math.PI * f / sr;
      for (let i = 0; i < len; i++) { const e = Math.exp(-i / (dec * sr)); if (e < 1e-4) break; d[i] += amp * e * Math.sin(w * i + ph) * (i < 12 ? i / 12 : 1); }
    }
    // contact click: band-limited noise burst
    const [cl, ca, lp] = click, nC = Math.floor(cl * sr); let y = 0; const a = lp ? Math.exp(-2 * Math.PI * lp / sr) : 0;
    for (let i = 0; i < nC * 4 && i < len; i++) { const x = (Math.random() * 2 - 1) * Math.exp(-i / nC); y = lp ? y * a + x * (1 - a) : x; d[i] += ca * y; }
    let m = 0; for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(d[i]));
    for (let i = 0; i < len; i++) d[i] /= m || 1;
    return b;
  }
  // kind: table | bat | batHard | pips | net | floor | catch ; strength 0..1 ; pan -1..1 ; dist (m from you)
  play(kind, strength = 0.6, pan = 0, dist = 1) {
    if (!this.ctx || !this.bank[kind]) return;
    const c = this.ctx, list = this.bank[kind];
    const src = c.createBufferSource(); src.buffer = list[(Math.random() * list.length) | 0];
    src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.06;
    const g = c.createGain(); g.gain.value = Math.min(1.2, (0.25 + 0.85 * strength) / Math.max(0.7, 0.45 + dist * 0.28));
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    src.connect(g); let node = g;
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
    node.connect(this.out); node.connect(this.rev);
    src.start();
  }
  // crowd applause after a point (filtered noise made of many claps)
  applause(level = 0.5) {
    if (!this.ctx) return;
    const c = this.ctx, sr = c.sampleRate, dur = 1.6 + level, n = Math.floor(sr * dur), b = c.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      const claps = Math.floor(120 * dur * (0.4 + level));
      for (let k = 0; k < claps; k++) {
        const t0 = Math.floor(Math.pow(Math.random(), 0.7) * n * 0.85), L = Math.floor(sr * 0.012), a = 0.25 + Math.random() * 0.5;
        for (let i = 0; i < L && t0 + i < n; i++) d[t0 + i] += a * (Math.random() * 2 - 1) * Math.exp(-i / (L * 0.25));
      }
      for (let i = 0; i < n; i++) d[i] *= Math.min(1, i / (sr * 0.15)) * Math.min(1, (n - i) / (sr * 0.6)) * 0.35;
    }
    const src = c.createBufferSource(); src.buffer = b;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.6;
    const g = c.createGain(); g.gain.value = 0.3 + level * 0.4;
    src.connect(f); f.connect(g); g.connect(this.out); g.connect(this.rev); src.start();
  }
}
