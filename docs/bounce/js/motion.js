// Turns phone sensor readings into a table tennis bat in the game world.
// Hold the phone like a bat (shakehand grip): bottom edge = handle, top edge = blade tip,
// screen = forehand rubber, back of the phone = backhand rubber. Tilt and lean it like a racket.

// ---------- quaternions [x, y, z, w] ----------
export function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
}
export const qconj = q => [-q[0], -q[1], -q[2], q[3]];
export function qrot(q, v) {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2];
  const iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
export function qnorm(q) { const l = Math.hypot(...q) || 1; return q.map(c => c / l); }
const DEG = Math.PI / 180;
function axisQ(ax, ang) { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; }
// W3C DeviceOrientation: R = Rz(alpha) * Rx(beta) * Ry(gamma); maps device coords -> earth coords
export function quatFromEuler(alpha, beta, gamma) {
  return qmul(qmul(axisQ([0, 0, 1], (alpha || 0) * DEG), axisQ([1, 0, 0], (beta || 0) * DEG)), axisQ([0, 1, 0], (gamma || 0) * DEG));
}
// inverse of the above (used by tests to synthesise sensor events)
export function eulerFromQuat(q) {
  const [x, y, z, w] = q;
  // rotation matrix
  const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w);
  const m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w);
  const m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y);
  // R = Rz(a) Rx(b) Ry(g):  m21 = sin b ; m01 = -cos b sin a ; m11 = cos b cos a ; m20 = -cos b sin g ; m22 = cos b cos g
  const beta = Math.asin(Math.max(-1, Math.min(1, m21)));
  const alpha = Math.atan2(-m01, m11), gamma = Math.atan2(-m20, m22);
  void m00; void m02; void m10; void m12;
  return { alpha: ((alpha / DEG) + 360) % 360, beta: beta / DEG, gamma: gamma / DEG };
}

// ---------- calibration ----------
// Only the direction of the TV is calibrated. "Up" always comes from gravity, so you can hold the
// phone at any angle, the way you really hold a racket (tilted, leaning, closed or open).
// Calibrate by pointing the screen (forehand rubber) roughly toward the TV, in any grip.
// Game world: x right, y toward the opponent, z up.  Earth: x east, y north, z up.
export function makeCal(q) {
  let n = qrot(q, [0, 0, 1]);                      // screen normal in earth coords
  if (Math.hypot(n[0], n[1]) < 0.35) n = qrot(q, [0, 1, 0]);   // screen facing the ceiling: use the phone's top
  const l = Math.hypot(n[0], n[1]) || 1;
  return { h: [n[0] / l, n[1] / l] };
}
export function earthToGame(cal, e) {
  const [hx, hy] = cal.h;
  return [e[0] * hy - e[1] * hx, e[0] * hx + e[1] * hy, e[2]];
}
// old-style helper kept for the tests: a calibration made with the phone upright, screen to the TV
export const PIVOT = 0.16;   // wrist-to-blade-centre lever (wrist snap adds this on top of arm speed)

// q: device->earth quaternion now, cal: from makeCal, rate: rotationRate (deg/s),
// linVel: arm velocity in the world (from LinearVelocity). Returns world bat state:
// face = normal of the screen (forehand) side, up = blade tip direction (top of the phone),
// w = angular velocity, v = blade velocity.
export function batState(q, cal, rate, acc, linVel) {
  const toW = v => earthToGame(cal, qrot(q, v));
  const face = toW([0, 0, 1]), up = toW([0, 1, 0]);
  const wDev = [(rate.beta || 0) * DEG, (rate.gamma || 0) * DEG, (rate.alpha || 0) * DEG];
  const w = toW(wDev);
  const r = [up[0] * PIVOT, up[1] * PIVOT, up[2] * PIVOT];
  const vRot = [w[1] * r[2] - w[2] * r[1], w[2] * r[0] - w[0] * r[2], w[0] * r[1] - w[1] * r[0]];
  const vLin = linVel || [0, 0, 0];
  return { face, up, w, v: [vRot[0] + vLin[0], vRot[1] + vLin[1], vRot[2] + vLin[2]] };
}

// Linear acceleration of the phone in the game world (gravity removed).
export function worldAccel(q, cal, acc, accG) {
  if (acc && !acc.some(c => c == null || Number.isNaN(c))) return earthToGame(cal, qrot(q, acc));
  if (!accG) return [0, 0, 0];
  const e = qrot(q, accG);
  return earthToGame(cal, [e[0], e[1], e[2] - 9.81]);
}
// Leaky integration of linear acceleration (world frame) for arm translation.
export class LinearVelocity {
  constructor() { this.v = [0, 0, 0]; }
  update(accWorld, dt) {
    const k = Math.exp(-dt / 0.18);       // forget drift quickly; keeps the burst of a swing
    for (let i = 0; i < 3; i++) this.v[i] = (this.v[i] + accWorld[i] * dt) * k;
    return this.v;
  }
}

// Name a stroke from the bat state at contact (face is the hitting face, toward the opponent).
export function strokeName(fh, v, face, ballZ, serve) {
  const s = Math.hypot(v[0], v[1], v[2]);
  const up = s > 0.01 ? v[2] / s : 0;
  const side = fh ? 'Forehand' : 'Backhand';
  if (serve) return side + (face[2] > 0.25 ? ' backspin serve' : up > 0.3 ? ' topspin serve' : ' serve');
  if (s < 1.2) return side + ' block';
  if (s > 8.5 && ballZ > 0.33) return side + ' smash';
  if (up > 0.45 && face[2] < 0.35) return side + ' topspin';
  if (up < -0.25 && face[2] > 0.15) return side + (s > 3.5 ? ' chop' : ' push');
  if (face[2] > 0.3 && s < 4.5) return side + ' push';
  return side + ' drive';
}
