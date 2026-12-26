// Phone side: reads motion sensors, turns them into a bat, streams it to the TV.
import { PhoneLink } from './net.js';
import { quatFromEuler, batState, worldAccel, LinearVelocity, makeCal } from './motion.js';

const $ = s => document.querySelector(s);
const show = id => document.querySelectorAll('.scr').forEach(s => s.classList.toggle('hidden', s.id !== id));
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };

const st = {
  q: null, q0: null, rate: { alpha: 0, beta: 0, gamma: 0 }, lin: new LinearVelocity(), lastT: 0,
  cfg: Object.assign({ opp: 'looper', diff: 'easy', fh: 'tempo', bh: 'tempo', boost: 1, hand: 'R', assist: 'std', speed: 'std', view: 'fp', quality: 'auto', trail: 'on', vol: 0.8, tvLag: 60, fhColor: 'red' },
    (() => { try { return JSON.parse(store('bounce_cfg') || '{}'); } catch (e) { return {}; } })()),
  phase: 'idle', youServe: false, sending: false, wake: null
};

// ---------------- connection ----------------
let code = (location.hash || '').replace('#', '').toUpperCase().slice(0, 4);
let link = null;
function connect(c) {
  code = c; $('#codeLbl').textContent = c; $('#codeForm').classList.add('hidden');
  link = new PhoneLink(c, { onMsg, onStatus });
  link.connect();
}
function onStatus(s, info) {
  if (s === 'connecting') $('#connMsg').textContent = info || 'Connecting to your TV…';
  else if (s === 'connected') { $('#connMsg').textContent = 'Connected'; st.via = info; show(st.q0 ? 's-menu' : 's-perm'); if (st.q0) { renderMenu(); sendMenu(); } }
  else if (s === 'no-tv') { $('#connMsg').textContent = 'Can\'t find a TV with code ' + code + '. Make sure tv.html is open on the TV and the code matches, or type it below.'; $('#codeForm').classList.remove('hidden'); }
  else if (s === 'error' && info === 'relay-unreachable') { $('#connMsg').textContent = 'Can\'t reach the internet from this phone. Check Wi-Fi or data, then tap the code box to retry.'; $('#codeForm').classList.remove('hidden'); }
  else if (s === 'closed' || s === 'error') { show('s-connect'); $('#connMsg').textContent = 'Lost the TV. Reconnecting…'; setTimeout(() => connect(code), 1500); }
}
$('#codeForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#codeIn').value.trim().toUpperCase(); if (v.length === 4) { location.hash = v; connect(v); } });
if (code.length === 4) connect(code); else { $('#connMsg').textContent = 'Scan the QR code on the TV, or type its code.'; $('#codeForm').classList.remove('hidden'); }

// ---------------- sensors ----------------
async function enableMotion() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) {
      const r = await DeviceMotionEvent.requestPermission(); if (r !== 'granted') throw new Error('Motion permission was not granted');
    }
    if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
      const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') throw new Error('Orientation permission was not granted');
    }
  } catch (e) { $('#permNote').textContent = e.message + '. Allow motion access in your browser settings, then reload.'; return; }
  addEventListener('deviceorientation', onOrient);
  addEventListener('devicemotion', onMotion);
  try { st.wake = await navigator.wakeLock.request('screen'); } catch (e) { /* not supported */ }
  setTimeout(() => { if (!st.q) $('#permNote').textContent = 'No motion data yet. This needs a phone with a gyroscope, opened over https.'; }, 1500);
  show('s-calib');
}
$('#permBtn').addEventListener('click', enableMotion);
function onOrient(e) { if (e.alpha === null && e.beta === null) return; st.q = quatFromEuler(e.alpha, e.beta, e.gamma); }
function onMotion(e) {
  if (!st.q) return;
  const now = performance.now();
  const dt = st.lastT ? Math.min(0.05, (now - st.lastT) / 1000) : 1 / 60; st.lastT = now;
  const r = e.rotationRate || {};
  st.rate = { alpha: r.alpha || 0, beta: r.beta || 0, gamma: r.gamma || 0 };
  if (!st.q0) { const b0 = batState(st.q, makeCal(st.q), st.rate, null, null); liveMeter(b0, b0.v); return; }
  const a = e.acceleration ? [e.acceleration.x, e.acceleration.y, e.acceleration.z] : null;
  const ag = e.accelerationIncludingGravity ? [e.accelerationIncludingGravity.x, e.accelerationIncludingGravity.y, e.accelerationIncludingGravity.z] : null;
  const vLin = st.lin.update(worldAccel(st.q, st.q0, a, ag), dt);
  const b = batState(st.q, st.q0, st.rate, null, vLin);
  const k = st.cfg.boost;
  const v = [b.v[0] * k, b.v[1] * k, b.v[2] * k];
  if (link) link.send({ t: 's', ts: now, f: b.face.map(r3), u: b.up.map(r3), v: v.map(r3), w: b.w.map(r3) });
  liveMeter(b, v);
  tossDetect(vLin, now);
}
const r3 = x => Math.round(x * 1000) / 1000;
function liveMeter(b, v) {
  if (!b) return;
  const sp = Math.hypot(...v);
  $('#liveFace').textContent = b.face[1] >= 0 ? 'Forehand side' : 'Backhand side';
  const f = b.face[1] >= 0 ? b.face : b.face.map(c => -c);
  const open = Math.round(Math.asin(Math.max(-1, Math.min(1, f[2]))) * 180 / Math.PI);
  const lean = Math.round(Math.atan2(b.up[0], b.up[2]) * 180 / Math.PI);
  if ($('#liveTilt')) { $('#liveTilt').textContent = 'Lean ' + (lean > 0 ? lean + '° right' : -lean + '° left'); $('#liveAngle').textContent = open > 5 ? 'Face open ' + open + '°' : open < -5 ? 'Face closed ' + -open + '°' : 'Face square'; }
  $('#liveSpeed').textContent = sp.toFixed(1) + ' m/s';
}
function calibrate() {
  if (!st.q) { $('#permNote').textContent = 'Waiting for motion sensors…'; return; }
  st.q0 = makeCal(st.q); st.lin = new LinearVelocity();
  if (navigator.vibrate) navigator.vibrate(40);
  show('s-menu'); renderMenu(); sendMenu();
}
$('#calibBtn').addEventListener('click', calibrate);
$('#recalBtn1').addEventListener('click', () => show('s-calib'));
$('#recalBtn2').addEventListener('click', () => show('s-calib'));

// ---------------- menu ----------------
function renderMenu() {
  document.querySelectorAll('.seg').forEach(seg => {
    const key = seg.dataset.key;
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === st.cfg[key]));
  });
  document.querySelectorAll('input[type=range][data-key]').forEach(r => { r.value = st.cfg[r.dataset.key]; });
  $('#tvLagOut').textContent = st.cfg.tvLag + ' ms';
}
const saveCfg = () => store('bounce_cfg', JSON.stringify(st.cfg));
document.querySelectorAll('.seg').forEach(seg => seg.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  st.cfg[seg.dataset.key] = b.dataset.v; saveCfg(); renderMenu(); sendMenu();
}));
document.querySelectorAll('input[type=range][data-key]').forEach(r => r.addEventListener('input', () => {
  st.cfg[r.dataset.key] = +r.value; saveCfg(); renderMenu(); sendMenu();
}));
function sendMenu() { if (link) link.send({ t: 'menu', cfg: st.cfg }); }
$('#startBtn').addEventListener('click', () => { if (link) link.send({ t: 'start', cfg: st.cfg }); show('s-play'); });
$('#menuBtn').addEventListener('click', () => { if (link) link.send({ t: 'menuReq' }); show('s-menu'); renderMenu(); });

// ---------------- motion toss ----------------
// When it's your serve, lift the phone sharply upward (like tossing the ball off your palm).
// The faster the lift, the higher the toss. Then swing to serve.
function tossDetect(vLin, now) {
  if (!st.armed) { st.tPeak = 0; return; }
  const vz = vLin[2], horiz = Math.hypot(vLin[0], vLin[1]);
  if (vz > 0.55 && vz > horiz * 1.2) { st.tPeak = Math.max(st.tPeak || 0, vz); st.tPeakT = st.tPeakT || now; return; }
  if (st.tPeak && vz < st.tPeak * 0.6) {           // the flick has peaked: release the ball
    const ball = 1.9 + (st.tPeak - 0.55) * 2.4;
    st.armed = false;
    if (link) link.send({ t: 'toss', ts: st.tPeakT, vz: Math.min(5.2, ball) });
    (window.__tossLog = window.__tossLog || []).push(Math.min(5.2, ball));
    if (navigator.vibrate) navigator.vibrate(15);
    $('#tapMsg').textContent = 'Swing!'; $('#tapMsg').className = 'tapMsg';
    st.tPeak = 0; st.tPeakT = 0;
  }
}

// ---------------- play ----------------
// backup: a tap tosses a normal-height ball
$('#tapArea').addEventListener('pointerdown', e => { e.preventDefault(); if (st.armed && link) { st.armed = false; link.send({ t: 'toss', ts: performance.now(), vz: 2.6 }); } });
function onMsg(d) {
  if (d.t === 'state') {
    $('#sc0').textContent = d.score[0]; $('#sc1').textContent = d.score[1];
    const tm = $('#tapMsg');
    st.armed = d.phase === 'serve' && d.server === 'p' && d.screen === 'play';
    if (st.armed) { tm.textContent = 'Your serve: flick the phone UP to toss the ball, then swing to serve'; tm.className = 'tapMsg go'; }
    else if (d.phase === 'over') { tm.textContent = d.won ? 'You won!' : 'Match over'; tm.className = 'tapMsg'; }
    else { tm.textContent = 'Play!'; tm.className = 'tapMsg'; }
    if (d.screen === 'menu') { show('s-menu'); renderMenu(); }
    if (d.screen === 'play' && st.q0) show('s-play');
  } else if (d.t === 'shot') {
    $('#shotName').textContent = d.name;
    $('#shotInfo').textContent = `${d.speed.toFixed(1)} m/s ball · ${Math.abs(d.spin).toFixed(0)} rps ${d.spin >= 0 ? 'topspin' : 'backspin'} · ${d.timing > 0.03 ? 'early' : d.timing < -0.03 ? 'late' : 'on time'}`;
    if (navigator.vibrate) navigator.vibrate(d.speed > 10 ? [30, 20, 40] : 28);
  } else if (d.t === 'buzz') { if (navigator.vibrate) navigator.vibrate(d.ms || 20); }
}
