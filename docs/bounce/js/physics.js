// Bounce Table Tennis - table tennis physics.
// Units: metres, seconds, radians. Axes: x across the table (player's right = +x),
// y along the table (player's end negative, opponent positive), z up (0 = table top).
// Ball spin is an angular-velocity vector w (rad/s). Topspin for a ball moving +y is w.x < 0.

export const BALL = { m: 0.0027, r: 0.02 };
BALL.I = (2 / 3) * BALL.m * BALL.r * BALL.r;           // hollow sphere
export const AIR = { rho: 1.2, cd: 0.45, spinDecay: 0.06 };
export const TABLE = { L: 2.74, W: 1.525, H: 0.76, netH: 0.1525, netHalf: 0.915, e: 0.89, mu: 0.25 };
export const HL = TABLE.L / 2, HW = TABLE.W / 2;

// Rubber models: e = normal restitution (sponge), mu = surface friction,
// et = tangential restitution (how much the sheet "throws" the ball back: spin catapult).
export const RUBBERS = {
  grip: { id: 'grip', name: 'Grip Max (tacky)', e: 0.80, mu: 1.1, et: 0.32 },
  tempo: { id: 'tempo', name: 'Tempo Smooth (tensor)', e: 0.86, mu: 0.9, et: 0.22 },
  soft: { id: 'soft', name: 'Control Soft', e: 0.74, mu: 0.75, et: 0.12 },
  pips: { id: 'pips', name: 'Long Pips (defensive)', e: 0.70, mu: 0.15, et: -0.25 }
};

const AREA = Math.PI * BALL.r * BALL.r;
const KD = 0.5 * AIR.rho * AIR.cd * AREA / BALL.m;   // drag: a = -KD |v| v
const KM = 0.5 * AIR.rho * AREA / BALL.m;            // magnus: a = KM Cl |v|^2 (w x v)^

// ---------- tiny vector helpers (objects {x,y,z}) ----------
export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul = (a, s) => v3(a.x * s, a.y * s, a.z * s);
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len = a => Math.hypot(a.x, a.y, a.z);
export const norm = a => { const l = len(a) || 1; return v3(a.x / l, a.y / l, a.z / l); };
export const copy = a => v3(a.x, a.y, a.z);

export function makeBall(p, v, w) {
  return { p: copy(p), v: copy(v), w: copy(w || v3()), under: false, netted: false };
}
export function cloneBall(b) {
  return { p: copy(b.p), v: copy(b.v), w: copy(b.w), under: b.under, netted: b.netted };
}

// Aerodynamic + gravity acceleration.
function accel(v, w) {
  const s = len(v);
  const a = v3(-KD * s * v.x, -KD * s * v.y, -9.81 - KD * s * v.z);
  const ws = len(w);
  if (s > 0.05 && ws > 0.5) {
    const S = BALL.r * ws / s;                       // spin parameter
    const cl = 1 / (2 + 1 / S);                      // lift coefficient (sports-ball fit)
    const c = cross(w, v), cl2 = len(c);
    if (cl2 > 1e-9) {
      const k = KM * cl * s * s / cl2;
      a.x += c.x * k; a.y += c.y * k; a.z += c.z * k;
    }
  }
  return a;
}

// Oblique impact of the ball on a surface with outward normal n, moving at velocity sv.
// e: normal restitution, mu: friction, et: tangential restitution (0 = roll off, >0 = grip throw).
// Hollow sphere: contact-point velocity changes by (5/2) * tangential impulse / m.
export function impact(b, n, sv, e, mu, et) {
  const vr = sub(b.v, sv);
  const vn = dot(vr, n);
  if (vn >= 0) return false;
  const rc = mul(n, -BALL.r);
  const vt = sub(vr, mul(n, vn));
  const u = add(vt, cross(b.w, rc));                // contact-point slip velocity
  const um = len(u);
  let jt = 0;
  if (um > 1e-6) jt = Math.min(0.4 * (1 + et) * um, mu * (1 + e) * Math.abs(vn));
  const uh = um > 1e-6 ? mul(u, 1 / um) : v3();
  const vNew = add(add(vt, mul(n, -e * vn)), mul(uh, -jt));
  b.v = add(sv, vNew);
  // dw = (rc x J)/I with J = -jt m uh  ->  (3 jt / 2r) (n x uh)
  b.w = add(b.w, mul(cross(n, uh), 1.5 * jt / BALL.r));
  return true;
}

const UP = v3(0, 0, 1);
// Advance one step. Returns events {bounce: -1|0|1, net, floor}.
export function step(b, dt) {
  const ev = { bounce: 0, net: false, floor: false, cord: false };
  const py = b.p.y;
  // midpoint (RK2)
  const a1 = accel(b.v, b.w);
  const vm = add(b.v, mul(a1, dt / 2));
  const a2 = accel(vm, b.w);
  b.p = add(b.p, mul(vm, dt));
  b.v = add(b.v, mul(a2, dt));
  const d = 1 - AIR.spinDecay * dt;
  b.w = mul(b.w, d);
  // net cord: the ball clips the top of the tape, loses pace and pops up (it may still go over)
  if (!b.netted && !b.corded && (py < 0) !== (b.p.y < 0) && Math.abs(b.p.x) < TABLE.netHalf && b.p.z >= TABLE.netH - BALL.r * 0.3 && b.p.z < TABLE.netH + BALL.r * 0.9) {
    ev.cord = true; b.corded = true;
    const k = 0.35 + 0.4 * Math.random();
    b.v = v3(b.v.x * 0.8, b.v.y * k, Math.abs(b.v.z) * 0.4 + 0.5 + Math.random() * 0.6);
    b.w = mul(b.w, 0.55);
  }
  // net
  if (!b.netted && (py < 0) !== (b.p.y < 0) && Math.abs(b.p.x) < TABLE.netHalf && b.p.z < TABLE.netH - BALL.r * 0.3 && b.p.z > -0.02) {
    ev.net = true; b.netted = true;
    b.p.y = py < 0 ? -0.025 : 0.025;
    b.v = v3(b.v.x * 0.3, -b.v.y * 0.12, Math.max(0, b.v.z) * 0.3);
    b.w = mul(b.w, 0.3);
  }
  // table (top surface at z = r for the ball centre)
  if (b.p.z <= BALL.r && b.v.z < 0 && !b.under) {
    if (Math.abs(b.p.x) <= HW && Math.abs(b.p.y) <= HL) {
      b.p.z = BALL.r;
      impact(b, UP, v3(), TABLE.e, TABLE.mu, 0);
      ev.bounce = b.p.y < 0 ? -1 : 1;
    } else if (b.p.z < -0.01) b.under = true;
  }
  if (b.p.z < -TABLE.H + BALL.r && b.v.z < 0) {
    b.p.z = -TABLE.H + BALL.r; ev.floor = true;
    impact(b, UP, v3(), 0.75, 0.4, 0);
  }
  return ev;
}

// Bat hits ball. faceN: unit normal of the hitting face (pointing at the opponent side),
// batV: bat velocity at contact (m/s), rubber from RUBBERS.
export function batHit(b, faceN, batV, rubber) {
  const n = norm(faceN);
  // if the face points away from the incoming ball, the edge/back is hit: weak dead return
  if (!impact(b, n, batV, rubber.e, rubber.mu, rubber.et)) {
    b.v = add(batV, mul(n, 1.0));
  }
}

// Simulate a copy until `until(ball, t, ev)` is true or maxT passes. Returns {ball, t, ev}.
export function simulate(b0, maxT, until, dt = 1 / 240) {
  const b = cloneBall(b0);
  let t = 0, ev = null;
  while (t < maxT) {
    ev = step(b, dt); t += dt;
    if (until(b, t, ev)) return { ball: b, t, ev, done: true };
    if (ev.floor) return { ball: b, t, ev, done: false };
  }
  return { ball: b, t, ev, done: false };
}

// First landing of a free ball heading toward side `dir` (+1 opponent, -1 player).
export function predictLanding(b0, dir, maxT = 3) {
  let crossed = Math.sign(b0.p.y) === dir, netted = false;
  const r = simulate(b0, maxT, (b, t, ev) => {
    if (ev.net) netted = true;
    if (Math.sign(b.p.y) === dir) crossed = true;
    return ev.bounce !== 0;
  });
  return { x: r.ball.p.x, y: r.ball.p.y, t: r.t, side: r.ev ? r.ev.bounce : 0, netted, ok: r.done && r.ev.bounce === dir && !netted && crossed };
}

// Solve the launch velocity that lands a ball with spin w at target (tx, ty) on the far side,
// for a chosen horizontal speed. Clears the net by `margin`. Returns velocity or null.
export function solveShot(p, w, tx, ty, hSpeed, margin = 0.04) {
  const dir = Math.sign(ty - p.y) || 1;
  let h = hSpeed;
  for (let attempt = 0; attempt < 10; attempt++) {
    let aimX = tx, best = null;
    for (let it = 0; it < 3; it++) {           // lateral correction for sidespin / drag
      const dx = aimX - p.x, dy = ty - p.y, dh = Math.hypot(dx, dy);
      const hx = dx / dh * h, hy = dy / dh * h;
      let lo = -8, hi = 8, sol = null;
      for (let k = 0; k < 28; k++) {
        const vz = (lo + hi) / 2;
        const res = flyTo(p, v3(hx, hy, vz), w, dir, ty);
        if (res.landY === null || dir * res.landY < dir * ty) { lo = vz; } else { hi = vz; }
        sol = { v: v3(hx, hy, vz), res };
      }
      if (!sol || sol.res.landY === null) break;
      best = sol;
      aimX += tx - sol.res.landX;
    }
    if (best && best.res.netZ > TABLE.netH + margin && Math.abs(best.res.landY - ty) < 0.08 && dir * best.res.landY > 0 && Math.abs(best.res.landY) < HL) return best.v;
    h *= 0.88;
  }
  return null;
}
function flyTo(p, v, w, dir, ty0) {
  const b = makeBall(p, v, w);
  let netZ = 9, t = 0;
  while (t < 3) {
    const py = b.p.y;
    const ev = step(b, 1 / 240); t += 1 / 240;
    if ((py < 0) !== (b.p.y < 0)) netZ = b.p.z;
    if (ev.net) return { landY: null, landX: 0, netZ: 0 };
    if (ev.bounce) return { landY: b.p.y, landX: b.p.x, netZ, t };
    if (b.under || ev.floor) {
      // fell below the table: short if it never got past the target, long otherwise
      const short = dir * b.p.y < dir * ty0;
      return { landY: short ? -dir * 9 : dir * 9, landX: b.p.x, netZ: short ? 0 : netZ, t };
    }
  }
  return { landY: dir * 9, landX: b.p.x, netZ, t };
}

export const rps = w => len(w) / (2 * Math.PI);
// Spin description relative to travel direction: + topspin / - backspin, and sidespin.
export function spinParts(b) {
  const hv = norm(v3(b.v.x, b.v.y, 0));
  const side = v3(hv.y, -hv.x, 0);               // horizontal axis to the right of travel
  const top = -dot(b.w, side);                    // topspin: w along -right axis
  return { top: top / (2 * Math.PI), side: b.w.z / (2 * Math.PI) };
}
