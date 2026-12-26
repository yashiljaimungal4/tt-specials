// Procedural athletes with IK arms/legs. Game coords (x, y=along table, z=up) map to
// three.js as (x, z, -y). An athlete faces +Z (three) when facing the player, -Z when it is the player.
import * as THREE from 'three';

export const UP_A = 0.29, LOW_A = 0.27, THIGH = 0.45, SHIN = 0.44;
const DOWN = new THREE.Vector3(0, -1, 0);
const TH = 0.76;

export function std(color, rough = 0.6, metal = 0, extra = {}) {
  return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, extra));
}
export function mesh(geo, mat, cast = true, recv = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; return m; }
export function limb(len, r0, r1, mat) { const g = new THREE.CylinderGeometry(r0, r1, len, 16); g.translate(0, -len / 2, 0); return mesh(g, mat); }
const joint = (r, mat) => mesh(new THREE.SphereGeometry(r, 16, 12), mat);

export function makePaddle(rubberA, rubberB, wood = 0xd9b27a) {
  const g = new THREE.Group();
  const woodM = std(wood, 0.55);
  const blade = mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.007, 48).rotateX(Math.PI / 2), woodM); blade.scale.y = 1.06; g.add(blade);
  const ma = std(rubberA, 0.45, 0, { roughness: 0.42 }), mb = std(rubberB, 0.45);
  const rA = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.002, 48).rotateX(Math.PI / 2), ma); rA.scale.y = 1.06; rA.position.z = 0.0045; g.add(rA);
  const rB = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.002, 48).rotateX(Math.PI / 2), mb); rB.scale.y = 1.06; rB.position.z = -0.0045; g.add(rB);
  const handle = mesh(new THREE.BoxGeometry(0.028, 0.1, 0.024), woodM); handle.position.y = -0.125; g.add(handle);
  const flare = mesh(new THREE.BoxGeometry(0.036, 0.02, 0.026), woodM); flare.position.y = -0.18; g.add(flare);
  return { g, woodM, ma, mb };
}

export function makeAthlete(scene, O, alpha = 1) {
  const skin = std(O.skin, 0.55), shirt = std(O.shirt, 0.78), trim = std(O.shirt2, 0.78), shorts = std(O.shorts || '#151a2a', 0.75);
  const shoe = std('#f4f4f4', 0.45), sole = std('#2a2e44', 0.6), hairM = std(O.hair, 0.85), dark = std('#141414', 0.3);
  const root = new THREE.Group(), hips = new THREE.Group(); root.add(hips);
  const pelvis = mesh(new THREE.CylinderGeometry(0.15, 0.165, 0.22, 22), shorts); pelvis.scale.z = 0.66; hips.add(pelvis);
  const legs = [];
  for (const s of [-1, 1]) {
    const thigh = new THREE.Group(); thigh.position.set(s * 0.095, -0.07, 0); hips.add(thigh);
    thigh.add(limb(THIGH, 0.078, 0.052, skin));
    const quad = mesh(new THREE.SphereGeometry(0.07, 14, 10), skin); quad.scale.set(0.95, 2.2, 1.0); quad.position.set(0, -0.24, 0.012); thigh.add(quad);
    thigh.add(limb(0.24, 0.094, 0.086, shorts));
    const knee = new THREE.Group(); knee.position.y = -THIGH; thigh.add(knee);
    knee.add(joint(0.052, skin));
    knee.add(limb(SHIN, 0.048, 0.032, skin));
    const calf = mesh(new THREE.SphereGeometry(0.056, 14, 10), skin); calf.scale.set(0.85, 2.0, 0.95); calf.position.set(0, -0.15, -0.014); knee.add(calf);
    const sock = limb(0.07, 0.036, 0.035, shoe); sock.position.y = -SHIN + 0.075; knee.add(sock);
    const foot = new THREE.Group(); root.add(foot);
    const up = mesh(new THREE.BoxGeometry(0.094, 0.07, 0.25), shoe); up.position.set(0, 0.046, 0.05); foot.add(up);
    const toe = mesh(new THREE.SphereGeometry(0.048, 12, 8), shoe); toe.scale.set(1, 0.72, 0.9); toe.position.set(0, 0.04, 0.16); foot.add(toe);
    const so = mesh(new THREE.BoxGeometry(0.1, 0.022, 0.28), sole); so.position.set(0, 0.011, 0.055); foot.add(so);
    legs.push({ thigh, knee, foot, s });
  }
  const torso = new THREE.Group(); torso.position.y = 0.07; hips.add(torso);
  const abs = mesh(new THREE.CylinderGeometry(0.15, 0.148, 0.26, 24).translate(0, 0.13, 0), shirt); abs.scale.z = 0.62; torso.add(abs);
  const chest = mesh(new THREE.CylinderGeometry(0.212, 0.152, 0.32, 26).translate(0, 0.41, 0), shirt); chest.scale.z = 0.6; torso.add(chest);
  const yoke = mesh(new THREE.SphereGeometry(0.212, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2), shirt); yoke.scale.set(1, 0.3, 0.6); yoke.position.y = 0.57; torso.add(yoke);
  const stripe = mesh(new THREE.CylinderGeometry(0.2, 0.196, 0.035, 26), trim); stripe.scale.z = 0.61; stripe.position.y = 0.47; torso.add(stripe);
  const neck = limb(0.1, 0.048, 0.054, skin); neck.position.y = 0.69; torso.add(neck);
  const head = new THREE.Group(); head.position.y = 0.77; torso.add(head);
  const skull = mesh(new THREE.SphereGeometry(0.098, 28, 20), skin); skull.scale.set(0.9, 1.06, 1.0); head.add(skull);
  const jaw = mesh(new THREE.SphereGeometry(0.08, 20, 14), skin); jaw.scale.set(0.86, 0.72, 0.92); jaw.position.set(0, -0.05, 0.022); head.add(jaw);
  if (alpha >= 1) { const nose = mesh(new THREE.SphereGeometry(0.016, 10, 8), skin); nose.scale.set(0.8, 1.2, 1); nose.position.set(0, -0.008, 0.098); head.add(nose); }
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.022, 10, 8), skin); ear.scale.set(0.45, 1, 0.75); ear.position.set(s * 0.09, 0, -0.005); head.add(ear);
    if (alpha >= 1) {
      const eye = mesh(new THREE.SphereGeometry(0.0115, 8, 6), dark, false, false); eye.position.set(s * 0.033, 0.014, 0.088); head.add(eye);
      const brow = mesh(new THREE.BoxGeometry(0.03, 0.006, 0.01), hairM, false, false); brow.position.set(s * 0.033, 0.035, 0.09); brow.rotation.z = -s * 0.12; head.add(brow);
    }
  }
  const hair = mesh(new THREE.SphereGeometry(0.105, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), hairM); hair.rotation.x = -0.55; hair.position.set(0, 0.006, -0.006); hair.scale.set(0.96, 1.05, 1.06); head.add(hair);
  if (O.longHair) {
    const back = mesh(new THREE.SphereGeometry(0.1, 18, 12), hairM); back.scale.set(1.0, 1.1, 0.7); back.position.set(0, -0.03, -0.055); head.add(back);
    const tail = mesh(new THREE.SphereGeometry(0.04, 12, 10), hairM); tail.scale.set(0.8, 1.6, 0.8); tail.position.set(0, -0.06, -0.12); head.add(tail);
  }
  const arms = {};
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.205, 0.54, 0); torso.add(sh);
    sh.add(joint(0.064, shirt));
    sh.add(limb(UP_A, 0.047, 0.037, skin));
    sh.add(limb(0.12, 0.066, 0.058, shirt));
    const bi = mesh(new THREE.SphereGeometry(0.044, 12, 10), skin); bi.scale.set(0.95, 1.8, 1.0); bi.position.set(0, -0.15, 0.008); sh.add(bi);
    const el = new THREE.Group(); el.position.y = -UP_A; sh.add(el);
    el.add(joint(0.038, skin));
    el.add(limb(LOW_A, 0.041, 0.029, skin));
    const fm = mesh(new THREE.SphereGeometry(0.038, 12, 10), skin); fm.scale.set(1, 1.9, 0.95); fm.position.y = -0.08; el.add(fm);
    const hand = mesh(new THREE.SphereGeometry(0.037, 12, 10), skin); hand.scale.set(0.8, 1.15, 0.6); hand.position.y = -LOW_A - 0.02; el.add(hand);
    arms[s] = { sh, el };
  }
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    if (alpha < 1) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = alpha; o.material.depthWrite = false; o.renderOrder = 2; }
  });
  scene.add(root);
  return { root, hips, torso, head, legs, arms, px: null, phase: 0, sideX: null, vx: 0 };
}

// ---------------- animation data ----------------
export const PATHS = {
  fh: {
    loop: [[0.5, -0.04, -0.12], [0.42, 0.3, 0.38], [0.0, 0.64, 0.28]],
    drive: [[0.52, 0.22, -0.08], [0.4, 0.3, 0.42], [0.02, 0.46, 0.34]],
    smash: [[0.46, 0.74, -0.12], [0.38, 0.56, 0.42], [-0.06, 0.12, 0.34]],
    chop: [[0.42, 0.64, 0.06], [0.38, 0.06, 0.42], [0.26, -0.14, 0.5]],
    push: [[0.3, 0.2, 0.22], [0.3, 0.15, 0.48], [0.28, 0.15, 0.58]],
    block: [[0.34, 0.3, 0.28], [0.32, 0.32, 0.42], [0.3, 0.33, 0.47]],
    serve: [[0.36, 0.1, 0.1], [0.36, 0.05, 0.44], [0.2, 0.0, 0.52]]
  },
  bh: {
    loop: [[-0.04, 0.04, 0.12], [-0.1, 0.32, 0.42], [0.26, 0.56, 0.34]],
    drive: [[-0.1, 0.24, 0.18], [-0.12, 0.3, 0.42], [0.16, 0.38, 0.4]],
    smash: [[-0.1, 0.3, 0.16], [-0.12, 0.34, 0.44], [0.18, 0.34, 0.4]],
    chop: [[-0.26, 0.58, 0.12], [-0.25, 0.06, 0.42], [-0.1, -0.12, 0.46]],
    push: [[-0.05, 0.2, 0.24], [-0.12, 0.15, 0.48], [-0.12, 0.15, 0.56]],
    block: [[-0.1, 0.27, 0.22], [-0.12, 0.3, 0.42], [-0.1, 0.31, 0.46]],
    serve: [[-0.1, 0.1, 0.2], [-0.12, 0.05, 0.44], [0.05, 0.0, 0.5]]
  }
};
const READY = [0.27, 0.27, 0.3];
const FACE = { loop: [0.55, 0.65, 1.0], drive: [0.25, 0.3, 0.45], smash: [0.5, 0.6, 0.9], chop: [-0.5, -1.0, -1.1], push: [-0.7, -0.85, -0.9], block: [0.35, 0.35, 0.4], serve: [-0.6, -0.8, -0.9] };
const LEAN = { loop: [0.14, 0, -0.14], smash: [-0.12, 0, 0.14], chop: [-0.06, 0.1, 0.14], drive: [0.05, 0, -0.04], push: [0.02, 0.04, 0.06], block: [0.02, 0.02, 0.02], serve: [0.08, 0.06, 0.04] };
const HIPY = { loop: [-0.07, 0, 0.05], smash: [0, 0.03, -0.04], chop: [0.02, -0.04, -0.06], drive: [-0.03, 0, 0.02], push: [-0.02, -0.03, -0.03], block: [-0.01, 0, 0], serve: [-0.02, -0.02, 0] };
export const KT = [-0.5, -0.16, 0, 0.16, 0.55];
const smooth = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function newAnim() { return { side: 'fh', kind: 'loop', next: null, last: -9, contact: null, otherHit: -9 }; }

function strokeSeg(tau) {
  if (tau === null || tau <= KT[0] || tau >= KT[4]) return null;
  for (let i = 0; i < 4; i++) if (tau <= KT[i + 1]) {
    const f = (tau - KT[i]) / (KT[i + 1] - KT[i]);
    return [i, i === 1 ? f * f : i === 2 ? 1 - (1 - f) * (1 - f) : smooth(f)];
  }
  return null;
}
function along(seg, r, b, c, f) { if (!seg) return r; const k = [r, b, c, f, r], [i, t] = seg; return lerp(k[i], k[i + 1], t); }
function alongV(seg, r, b, c, f, out) { for (let j = 0; j < 3; j++) out[j] = along(seg, r[j], b[j], c[j], f[j]); return out; }
export function tauOf(a, time) {
  if (time - a.last < KT[4]) return time - a.last;
  if (a.next !== null) { const d = time - a.next; if (d > -0.5 && d < 0) return d; if (d >= 0 && d < 0.15) return 0; }
  return null;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _e = new THREE.Vector3(), _p = new THREE.Vector3(), _t = new THREE.Vector3(), _tq = new THREE.Quaternion(), _eu = new THREE.Euler();
export function ik2(sh, el, a, b, target, pole) {
  sh.getWorldPosition(_a);
  _b.copy(target).sub(_a);
  const d = clamp(_b.length(), 0.08, (a + b) * 0.995);
  _b.normalize();
  _p.copy(pole).sub(_a); _p.addScaledVector(_b, -_p.dot(_b)).normalize();
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  _e.copy(_a).addScaledVector(_b, x).addScaledVector(_p, h);
  _t.copy(_a).addScaledVector(_b, d);
  sh.parent.getWorldQuaternion(_tq).invert();
  sh.quaternion.setFromUnitVectors(DOWN, _p.copy(_e).sub(_a).normalize().applyQuaternion(_tq));
  sh.updateMatrixWorld(true);
  sh.getWorldQuaternion(_tq).invert();
  el.quaternion.setFromUnitVectors(DOWN, _p.copy(_t).sub(_e).normalize().applyQuaternion(_tq));
  el.updateMatrixWorld(true);
}

const _hand = [0, 0, 0], _hw = new THREE.Vector3(), _pc = new THREE.Vector3(), _corr = new THREE.Vector3(), _pole = new THREE.Vector3(), _up = new THREE.Vector3(), _fw = new THREE.Vector3(), _bw = new THREE.Vector3(), _q2 = new THREE.Quaternion();

/**
 * Pose an athlete for this frame.
 * opts: { a (anim state), paddle, rootX, rootZ (three coords), facing (+1 faces +Z), crouch, dt, time,
 *         anchor (THREE.Vector3 | null), look (THREE.Vector3 | null),
 *         live: null | { center: THREE.Vector3 (paddle centre), quat: THREE.Quaternion, side: 'fh'|'bh', swing: 0..1 } }
 */
export function poseAthlete(h, o) {
  const s = -1;
  const a = o.a, dt = o.dt;
  const tau = o.live ? null : tauOf(a, o.time), seg = strokeSeg(tau);
  const side = o.live ? o.live.side : a.side;
  const kind = PATHS[side][a.kind] ? a.kind : 'drive';
  const P = PATHS[side][kind];
  const sideTarget = side === 'fh' ? 0.42 : -0.11;
  if (h.sideX === null) h.sideX = sideTarget;
  h.sideX = lerp(h.sideX, sideTarget, clamp(dt * 9, 0, 1));
  const rx = o.rootX + (o.facing > 0 ? -1 : 1) * s * h.sideX;
  if (h.px === null) h.px = rx;
  const vx = (rx - h.px) / Math.max(dt, 1e-3); h.px = rx; h.vx = lerp(h.vx, vx, 0.25);
  const moving = clamp(Math.abs(h.vx) / 1.4, 0, 1);
  h.phase += dt * 21 * moving;
  h.root.position.set(rx, -TH, o.rootZ);
  h.root.rotation.y = o.facing > 0 ? 0 : Math.PI;
  const sinceOther = o.time - a.otherHit;
  const hop = sinceOther > 0 && sinceOther < 0.28 ? Math.sin(sinceOther / 0.28 * Math.PI) * 0.035 : 0;
  const crouch = o.crouch;
  // live swing: drive body motion from how far the swing has progressed
  const liveSwing = o.live ? o.live.swing : 0;
  const hipY = 0.95 - crouch + hop + along(seg, 0, ...HIPY[kind]) + Math.sin(o.time * 6) * 0.004 - liveSwing * 0.03;
  const load = seg ? along(seg, 0, 1, 0.3, -0.6) : liveSwing;
  h.hips.position.set(s * 0.05 * load * (side === 'fh' ? 1 : -1), hipY, 0);
  let twist = along(seg, 0, side === 'fh' ? s * 0.65 : -s * 0.45, side === 'fh' ? s * 0.1 : -s * 0.05, side === 'fh' ? -s * 0.5 : s * 0.3);
  if (o.live) twist = o.live.twist || 0;
  h.hips.rotation.y = twist * 0.45;
  h.torso.rotation.set(0.38 + crouch * 0.6 + along(seg, 0, ...LEAN[kind]), twist * 0.6, clamp(-h.vx * 0.05 * o.facing, -0.12, 0.12));
  h.root.updateMatrixWorld(true);

  if (o.live) {
    // the paddle copies the phone; the hand holds the handle
    o.paddle.quaternion.copy(o.live.quat);
    o.paddle.position.copy(o.live.center);
    _up.set(0, 1, 0).applyQuaternion(o.paddle.quaternion);
    _hw.copy(o.live.center).addScaledVector(_up, -0.14);
  } else {
    alongV(seg, [READY[0] * s, READY[1], READY[2]], [P[0][0] * s, P[0][1], P[0][2]], [P[1][0] * s, P[1][1], P[1][2]], [P[2][0] * s, P[2][1], P[2][2]], _hand);
    if (side === 'bh' && !seg) { _hand[0] = -s * 0.02; _hand[1] = 0.27; _hand[2] = 0.34; }
    _hw.set(_hand[0], _hand[1], _hand[2]); h.torso.localToWorld(_hw);
    const F = FACE[kind] || FACE.drive;
    const tilt = along(seg, 0.2, F[0], F[1], F[2]);
    const rz = side === 'fh' ? along(seg, -s * 0.45, -s * 0.85, -s * 0.35, -s * 0.05) : along(seg, s * 1.25, s * 1.55, s * 1.2, s * 0.9);
    h.torso.getWorldQuaternion(_tq);
    o.paddle.quaternion.copy(_tq).multiply(_q2.setFromEuler(_eu.set(tilt, 0, rz)));
    _up.set(0, 1, 0).applyQuaternion(o.paddle.quaternion);
    _pc.copy(_hw).addScaledVector(_up, 0.14);
    if (o.anchor && tau !== null) {
      const w = Math.exp(-(tau / 0.14) * (tau / 0.14));
      _corr.copy(o.anchor).sub(_pc).multiplyScalar(w);
      if (_corr.length() > 0.6) _corr.setLength(0.6);
      _pc.add(_corr); _hw.add(_corr);
    }
    o.paddle.position.copy(_pc);
  }
  // arms
  const R = h.arms[s];
  _pole.set(side === 'fh' ? s * 0.5 : s * 0.05, side === 'fh' ? -0.5 : -0.1, side === 'fh' ? -0.35 : 0.6); h.torso.localToWorld(_pole);
  ik2(R.sh, R.el, UP_A, LOW_A + 0.02, _hw, _pole);
  const L = h.arms[-s];
  const fr = seg ? along(seg, 0, 1, 0.3, -0.5) : liveSwing;
  _fw.set(-s * (0.3 + fr * 0.08), 0.3 + fr * 0.06, 0.26 - fr * 0.12); h.torso.localToWorld(_fw);
  _pole.set(-s * 0.5, -0.45, -0.3); h.torso.localToWorld(_pole);
  ik2(L.sh, L.el, UP_A, LOW_A + 0.02, _fw, _pole);
  // legs
  h.legs.forEach(l => {
    const step = Math.sin(h.phase + (l.s > 0 ? 0 : Math.PI));
    const lift = Math.max(0, step) * 0.09 * moving;
    const back = l.s === s ? -0.1 : 0.07;
    _fw.set(l.s * 0.27 + step * 0.05 * moving, lift, back + (l.s === s ? -0.05 * load : 0.04 * load));
    l.foot.position.copy(_fw);
    l.foot.rotation.set(0, l.s * 0.25, 0);
    _bw.copy(_fw).add(_e.set(0, 0.07, -0.02)); h.root.localToWorld(_bw);
    _pole.set(l.s * 0.12, 0.5, 0.9); h.root.localToWorld(_pole);
    ik2(l.thigh, l.knee, THIGH, SHIN, _bw, _pole);
  });
  if (o.look) h.head.lookAt(o.look);
  else h.head.lookAt(_e.set(h.root.position.x, 0.4, o.facing > 0 ? 6 : -6));
  h.head.rotation.x = clamp(h.head.rotation.x, -0.9, 0.5); h.head.rotation.y = clamp(h.head.rotation.y, -0.9, 0.9);
}
