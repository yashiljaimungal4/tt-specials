// TV side: shows the game, pairs with the phone, runs the match.
import { Renderer } from './render.js';
import { Match, BatInput, OPPS, DIFFS } from './game.js';
import * as P from './physics.js';
import { TVLink } from './net.js';
import { Sfx } from './sfx.js';

const $ = s => document.querySelector(s);
const ME = { id: 'me', skin: '#a8714a', shirt: '#2f6fe0', shirt2: '#f4f4f4', hair: '#121212' };
const params = new URLSearchParams(location.search);
// ?nogl=1 skips 3D drawing (automated tests on machines without a graphics card)
const R = params.get('nogl') ? { anim: { p: {}, o: {} }, setOpp() {}, setPlayers() {}, setRubberColors() {}, draw() {}, setView() {}, setQuality() {} } : new Renderer($('#c'), { quality: params.get('q') || 'auto' });
const bat = new BatInput();
let match = null, cfg = { opp: 'looper', diff: 'easy', fh: 'tempo', bh: 'tempo', boost: 1, hand: 'R', assist: 'std', speed: 'std', view: 'fp', quality: 'auto', trail: 'on', vol: 0.8, tvLag: 60, fhColor: 'red' }, screen = 'lobby';
let lastHitReal = -9, landing = null, spinTop = 0, mouseMode = false;
R.setOpp(OPPS.looper); R.setPlayers(OPPS.looper);

// ---------------- sound ----------------
const sfx = new Sfx();
function audio() { sfx.init(); sfx.setVolume(cfg.vol != null ? cfg.vol : 0.8); }
// sound for a game event, placed where the ball is and as loud as the impact
function playSound(k) {
  if (k === 'win' || k === 'lose') { sfx.applause(k === 'win' ? 0.8 : 0.35); return; }
  const b = match && match.ball;
  const pos = b ? b.p : { x: 0, y: -1.4, z: 0.2 }, sp = b ? Math.hypot(b.v.x, b.v.y, b.v.z) : 3;
  const pan = pos.x * 0.6, dist = Math.hypot(pos.x, pos.y + 2.3, pos.z - 0.6);
  if (k === 'bounce') sfx.play('table', Math.min(1, sp / 12), pan, dist);
  else if (k === 'floor') sfx.play('floor', Math.min(1, sp / 8) * 0.6, pan, dist);
  else if (k === 'net') sfx.play('net', 0.6, pan, dist);
  else if (k === 'cord') { sfx.play('net', 0.35, pan, dist); sfx.play('table', 0.15, pan, dist); }
  else if (k === 'toss') sfx.play('catch', 0.2, pan, 0.8);
  else if (k === 'hit') {
    const mine = b && b.hitter === 'p', ls = match.lastShot;
    const rub = mine && ls ? (ls.fh ? cfg.fh : cfg.bh) : 'tempo';
    const hard = mine && ls ? ls.batSpeed > 7 : sp > 11;
    sfx.play(rub === 'pips' ? 'pips' : hard ? 'batHard' : 'bat', Math.min(1, sp / 14), pan, dist);
  }
}
addEventListener('pointerdown', audio); addEventListener('keydown', audio);

// ---------------- UI helpers ----------------
let toastT = 0;
function toast(t, c = '#fff', s = 1.6) { const el = $('#toast'); el.textContent = t; el.style.color = c; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), s * 1000); }
function setScreen(s) {
  screen = s;
  $('#lobby').classList.toggle('hidden', s !== 'lobby');
  $('#endbox').classList.toggle('hidden', s !== 'end');
  ['#hud', '#shotPanel'].forEach(q => $(q).classList.toggle('hidden', s !== 'play'));
  if (s !== 'play') { $('#spinTag').classList.add('hidden'); $('#hint').classList.add('hidden'); }
  pushState();
}
function hud() {
  if (!match) return;
  $('#s0').textContent = match.score[0]; $('#s1').textContent = match.score[1];
  const serving = match.phase === 'serve' || match.phase === 'toss' || match.phase === 'rally';
  $('#v0').classList.toggle('on', serving && match.server === 'p'); $('#v1').classList.toggle('on', serving && match.server === 'o');
  const [a, c] = match.score;
  $('#mid').textContent = a >= 10 && c >= 10 ? (a === c ? 'DEUCE' : 'ADVANTAGE') : (a === 10 || c === 10) ? 'GAME POINT' : 'FIRST TO 11';
  const h = $('#hint');
  if (match.phase === 'serve' && match.server === 'p') { h.textContent = mouseMode ? 'Your serve: press SPACE to toss, then swipe' : 'Your serve: flick the phone up to toss, then swing'; h.classList.remove('hidden'); }
  else h.classList.add('hidden');
  pushState();
}
function pushState() {
  link.send({ t: 'state', screen, score: match ? match.score : [0, 0], phase: match ? match.phase : 'idle', server: match ? match.server : 'p', won: match && match.score[0] > match.score[1] });
}
function cfgLine() {
  const O = OPPS[cfg.opp], D = DIFFS[cfg.diff];
  $('#cfgline').textContent = `${O.name} (${O.nick}) · ${D.name} · FH ${P.RUBBERS[cfg.fh].name.split(' (')[0]} · BH ${P.RUBBERS[cfg.bh].name.split(' (')[0]}`;
}

// ---------------- match ----------------
function startMatch() {
  const O = OPPS[cfg.opp], D = DIFFS[cfg.diff];
  R.setOpp(O); R.setPlayers(O); R.setRubberColors(cfg.fhColor);
  $('#oppNm').textContent = O.short;
  // apply the phone's settings
  const AS = { off: 0, low: 0.5, std: 1, high: 1.45 }[cfg.assist] ?? 1;
  const D2 = Object.assign({}, D, { assist: D.assist * AS, serveAssist: D.serveAssist * AS, ts: cfg.speed === 'slow' ? D.ts * 0.82 : cfg.speed === 'fast' ? 1 : D.ts });
  if (R.setView) R.setView(cfg.view, cfg.hand);
  if (R.setQuality) R.setQuality(cfg.quality);
  sfx.setVolume(cfg.vol != null ? cfg.vol : 0.8);
  match = new Match({
    opp: O, diff: D2, hand: cfg.hand, fh: P.RUBBERS[cfg.fh], bh: P.RUBBERS[cfg.bh], bat,
    on: {
      toast, score: hud,
      sound: playSound,
      shot: s => {
        lastHitReal = performance.now() / 1000;
        if (R.flash && match.ball) R.flash(match.ball.p, Math.min(1.4, 0.5 + s.speed / 15));
        $('#shotName').textContent = s.name;
        $('#shotInfo').textContent = `Ball ${(s.speed * 3.6).toFixed(0)} km/h · ${Math.abs(s.spin).toFixed(0)} rps ${s.spin >= 0 ? 'topspin' : 'backspin'} · bat ${s.batSpeed.toFixed(1)} m/s · ${s.timing > 0.03 ? 'early' : s.timing < -0.03 ? 'late' : 'on time'}`;
        link.send({ t: 'shot', name: s.name, speed: s.speed, spin: s.spin, timing: s.timing });
        const a = R.anim; a.o.otherHit = performance.now() / 1000; a.p.last = a.o.otherHit;
        planOpp(); $('#spinTag').classList.add('hidden'); landing = null;
      },
      aiHit: (kind, sp) => {
        const now = performance.now() / 1000, a = R.anim;
        if (R.flash && match.ball) R.flash(match.ball.p, 0.6);
        a.o.last = now; a.o.next = null; a.o.kind = kind === 'serve' ? 'serve' : kind; a.p.otherHit = now;
        spinTop = sp.top;
        if (D.id !== 'pro') { const tag = $('#spinTag'); const t = Math.abs(sp.top) < 8 ? 'NO SPIN' : sp.top > 0 ? (sp.top > 45 ? 'HEAVY TOPSPIN' : 'TOPSPIN') : (sp.top < -45 ? 'HEAVY BACKSPIN' : 'BACKSPIN'); tag.textContent = `INCOMING: ${t} · ${Math.abs(sp.top).toFixed(0)} rps`; tag.style.color = Math.abs(sp.top) < 8 ? '#eee' : sp.top > 0 ? '#ff9a3c' : '#4fb3ff'; tag.classList.remove('hidden'); }
        landing = D.id === 'easy' && cfg.trail !== 'off' ? P.predictLanding(match.ball, -1) : null;
        link.send({ t: 'buzz', ms: 8 });
      },
      over: () => {
        const won = match.score[0] > match.score[1], s = match.stats;
        $('#endRes').textContent = won ? 'YOU WIN ' + match.score.join('–') : 'YOU LOSE ' + match.score.join('–');
        $('#endRes').style.color = won ? '#ff7a1a' : '#a9b0c7';
        $('#endGrid').innerHTML = [[s.winners, 'Winners'], [s.longest, 'Longest rally'], [(s.fastest * 3.6).toFixed(0) + ' km/h', 'Fastest shot'], [s.maxSpin.toFixed(0) + ' rps', 'Most spin'], [s.net, 'Errors into the net'], [s.long + s.wide, 'Errors long or wide']].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
        $('#endTip').textContent = 'Coach: ' + match.coachTip();
        setTimeout(() => setScreen('end'), 700);
      }
    }
  });
  match.displayLag = (cfg.tvLag != null ? cfg.tvLag : 60) / 1000;
  setScreen('play'); hud();
}
function planOpp() {
  if (!match || !match.plan.o) return;
  const a = R.anim.o, pr = match.plan.o;
  a.next = performance.now() / 1000 + pr.t / match.diff.ts; a.contact = pr.p;
  a.side = pr.p.x < (match.opp.id === 'looper' ? 0.3 : 0.1) ? 'fh' : 'bh';
  a.kind = match.opp.id === 'looper' ? (pr.p.z > 0.33 ? 'smash' : 'loop') : (pr.p.z > 0.42 ? 'smash' : 'chop');
}

// ---------------- phone link ----------------
const link = new TVLink({
  onStatus: (s, code) => {
    if (s === 'ready') {
      const base = location.href.replace(/tv\.html.*$/, '').replace(/[#?].*$/, '');
      const q = params.get('peer') ? `?peer=${params.get('peer')}${params.get('peersecure') ? '&peersecure=1' : ''}` : '';
      const url = `${base}racket.html${q}#${code}`;
      $('#codeBig').textContent = code; $('#url').textContent = url;
      try { const qr = qrcode(0, 'M'); qr.addData(url); qr.make(); $('#qr').innerHTML = qr.createImgTag(8, 8); } catch (e) { $('#qr').textContent = url; }
      $('#status').textContent = 'Waiting for your phone…'; $('#status').className = 'status';
    } else if (s === 'phone') { $('#status').textContent = 'Phone connected' + (code === 'relay' ? ' (via internet relay)' : '') + '. Calibrate on the phone.'; $('#status').className = 'status ok'; bat.connected = true; bat.source = 'phone'; pushState(); }
    else if (s === 'phone-left') { $('#status').textContent = 'Phone disconnected. Scan again to reconnect.'; $('#status').className = 'status'; bat.connected = false; }
    else if (s === 'error') { $('#status').textContent = '' + code + ' Check the TV\'s internet, then reload.'; }
  },
  onMsg: d => {
    const lag = +params.get('lag') || 0;              // test hook: simulate a slow network
    if (lag && !d.__late) { setTimeout(() => link.onMsg(Object.assign(d, { __late: 1 })), lag); return; }
    if (d.t === 's') bat.push({ t: link.toTV(d.ts), face: d.f, up: d.u, v: d.v, w: d.w || [0, 0, 0] });
    else if (d.t === 'toss') { audio(); if (match && screen === 'play') match.toss(d.ts != null ? link.toTV(d.ts) : undefined, d.vz); }
    else if (d.t === 'menu') { cfg = Object.assign(cfg, d.cfg); cfgLine(); $('#status').textContent = 'Ready. Press Start on your phone.'; }
    else if (d.t === 'start') { cfg = Object.assign(cfg, d.cfg); audio(); startMatch(); }
    else if (d.t === 'menuReq') { match = null; setScreen('lobby'); }
  }
});
link.start(params.get('code') || undefined);
cfgLine();

// ---------------- mouse / touch fallback (laptops, testing) ----------------
let mx = null, my = null, mt = 0;
function mouseSample(e) {
  if (!mouseMode) return;
  const now = performance.now() / 1000;
  const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
  let vx = 0, vz = 0;
  if (mx !== null && now > mt) { const dt = Math.max(0.008, now - mt); vx = (x - mx) / dt * 2.2; vz = -(y - my) / dt * 3.2; }
  mx = x; my = y; mt = now;
  const sp = Math.hypot(vx, vz);
  const fh = x > 0.42;
  const close = vz > 2 ? 0.35 : vz < -2 ? -0.75 : 0.15;       // brushing up closes the face, chopping down opens it
  const face = [0, Math.cos(close), -Math.sin(close)];
  // backhand: the back of the 'phone' hits, so the screen normal points backwards
  bat.push({ t: now, face: fh ? face : [0, -face[1], -face[2]], up: [0, 0, 1], v: [vx * 0.6, Math.min(8, sp * 0.55 + 0.3), vz * 0.75] });
}
addEventListener('pointermove', mouseSample);
setInterval(() => { if (mouseMode && bat.latest() && performance.now() / 1000 - bat.latestTime() > 0.05) { const l = bat.latest(); bat.push({ t: performance.now() / 1000, face: l.face, up: l.up, v: [0, 0, 0] }); } }, 50);
$('#mouseBtn').addEventListener('click', () => { mouseMode = true; bat.source = 'mouse'; audio(); startMatch(); });
addEventListener('keydown', e => {
  if (e.code === 'Space' && match) { e.preventDefault(); match.toss(); }
  if (e.code === 'Enter' && screen !== 'play') { audio(); startMatch(); }
  if (e.code === 'Escape') { match = null; setScreen('lobby'); }
});

// ---------------- performance + link info ----------------
let fAcc = 0, fN = 0, fT = 0, slow = 0, lastInfo = 0;
function perf(dt, now) {
  fAcc += dt; fN++;
  if (now - fT < 1000) return;
  const fps = fN / fAcc; fAcc = 0; fN = 0; fT = now;
  if (screen === 'play' && fps < 45) { if (++slow >= 2) { slow = 0; R.degrade && R.degrade(); } } else slow = 0;
  if (now - lastInfo > 1000) {
    lastInfo = now;
    const el = $('#netInfo'); if (!el) return;
    const ms = Math.round(link.rtt / 2);
    el.textContent = (bat.connected ? (link.via === 'relay' ? 'Relay' : 'Direct') + ' link · ' + ms + ' ms · ' : '') + Math.round(fps) + ' fps';
    el.className = 'netInfo' + (bat.connected && ms > 80 ? ' bad' : '');
  }
}

// ---------------- loop ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  perf(dt, now);
  const real = now / 1000;
  if (match && screen !== 'lobby') {
    const prevPhase = match.phase;
    match.lag = bat.source === 'phone' ? link.rtt / 2000 + 0.02 : 0; match.maxWait = Math.min(0.9, Math.max(0.25, link.rtt / 1000 * 0.75 + 0.12)); match.update(dt, real);
    if (match.phase !== prevPhase) hud();
  }
  R.draw(screen === 'lobby' ? null : match, bat, real, dt, { lead: bat.source === 'phone' ? link.rtt / 2000 : 0, trail: cfg.trail !== 'off', spinColors: cfg.trail !== 'off' && match && match.diff.id !== 'pro', spinTop, sinceHit: real - lastHitReal, marker: { landing } });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__CL = { get match() { return match; }, bat, link, R, startMatch, setCfg: c => Object.assign(cfg, c) };
