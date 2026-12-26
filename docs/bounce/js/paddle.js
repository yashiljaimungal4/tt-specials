// A realistic shakehand racket: 5-ply blade (plies visible at the edge), edge tape, rubbers with a
// sponge layer and a fine-grained topsheet, and a flared wooden handle.
// Origin = blade centre. +Y = towards the tip, +Z = forehand rubber side.
import * as THREE from 'three';

let woodTex = null, grainTex = null;
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function wood() {
  if (woodTex) return woodTex;
  woodTex = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#d8b07a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      const x = Math.random() * w, a = 0.05 + Math.random() * 0.12;
      g.strokeStyle = `rgba(${120 + Math.random() * 40},${70 + Math.random() * 30},30,${a})`; g.lineWidth = 0.5 + Math.random() * 2.5;
      g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= h; y += 16) g.lineTo(x + Math.sin(y / 60 + i) * 4, y); g.stroke();
    }
  });
  return woodTex;
}
// rubber topsheet: a fine honeycomb of dimples (bump map), as on a real inverted rubber
function grain() {
  if (grainTex) return grainTex;
  grainTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    const r = 5.2, dx = r * 2, dy = r * Math.sqrt(3);
    for (let row = -1; row * dy < h + dy; row++) for (let col = -1; col * dx < w + dx; col++) {
      const x = col * dx + (row % 2 ? r : 0), y = row * dy;
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 0.95); gr.addColorStop(0, '#5a5a5a'); gr.addColorStop(0.7, '#7c7c7c'); gr.addColorStop(1, '#8e8e8e');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 0.95, 0, 7); g.fill();
    }
  }, false);
  grainTex.repeat.set(9, 9);
  return grainTex;
}
// Head outline (rubber size): 150 mm wide, 158 mm tall. Round top, near-straight sides that taper
// a little, rounded bottom corners and a straight bottom edge where the rubber is cut at the throat.
function headShape(grow = 0) {
  // one smooth curve: a near-ellipse on top, a squarer superellipse below (straighter bottom,
  // rounded corners), narrowing gently towards the throat
  const s = new THREE.Shape(), A = 0.075 + grow, BT = 0.083 + grow, BB = 0.075 + grow * 0.3, N = 120;
  for (let i = 0; i <= N; i++) {
    const t = i / N * Math.PI * 2, c = Math.cos(t), si = Math.sin(t), up = si >= 0;
    const n = up ? 2.15 : 3.4;
    let x = Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * A;
    const y = Math.sign(si) * Math.pow(Math.abs(si), 2 / n) * (up ? BT : BB);
    if (!up) x *= 1 - 0.17 * Math.pow(-y / BB, 1.6);
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  s.closePath();
  return s;
}
// the bare wood "shoulders" below the rubber, curving in to the handle
function throatShape() {
  const s = new THREE.Shape();
  s.moveTo(-0.04, -0.074); s.lineTo(0.04, -0.074);
  s.bezierCurveTo(0.034, -0.086, 0.016, -0.09, 0.0118, -0.104);
  s.lineTo(-0.0118, -0.104);
  s.bezierCurveTo(-0.016, -0.09, -0.034, -0.086, -0.04, -0.074);
  return s;
}
const ext = (shape, depth, bevel = 0, bs = bevel) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bs, bevelSegments: 4, curveSegments: 48 });

export function makePaddle(rubberA, rubberB) {
  const g = new THREE.Group();
  const wt = wood();
  // carbon-type blade: dark outer veneers, lighter core visible only as thin lines at the edge
  const plyCols = [0x1d1c1f, 0x6b4527, 0xcaa271, 0x6b4527, 0x1d1c1f];
  const woodM = new THREE.MeshStandardMaterial({ color: 0x1d1c1f, map: wt, roughness: 0.5 });
  const T = 0.0058, n = plyCols.length, head = headShape(0.0004), throat = throatShape();
  for (let i = 0; i < n; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: plyCols[i], map: wt, roughness: 0.55 });
    for (const sh of [head, throat]) { const m = new THREE.Mesh(ext(sh, T / n), mat); m.position.z = -T / 2 + i * T / n; m.castShadow = true; g.add(m); }
  }
  // rubbers: 2 mm sponge + topsheet, cut exactly to the head
  const mk = (col, side) => {
    const rs = headShape(0);
    const sp = new THREE.Mesh(ext(rs, 0.0018), new THREE.MeshStandardMaterial({ color: 0xe9c75a, roughness: 0.92 }));
    const top = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.55, clearcoat: 0.15, clearcoatRoughness: 0.6, bumpMap: grain(), bumpScale: 0.35, sheen: 0.15, sheenColor: new THREE.Color(col).lerp(new THREE.Color(0xffffff), 0.3) });
    const ts = new THREE.Mesh(ext(rs, 0.0004, 0.00025), top);
    if (side > 0) { sp.position.z = T / 2; ts.position.z = T / 2 + 0.0018; }
    else { sp.position.z = -T / 2 - 0.0018; ts.position.z = -T / 2 - 0.0022; }
    sp.castShadow = ts.castShadow = true; g.add(sp, ts);
    return top;
  };
  const ma = mk(rubberA, 1), mb = mk(rubberB, -1);
  // flared handle: lathe profile (y from the throat down), squashed to an oval section:
  // thin where it grows out of the blade, 23 mm wide by the first finger, flaring to 26 mm, rounded butt
  const prof = [];
  const R = y => { if (y < 0.012) return 0.003 + 0.0085 * Math.sin(y / 0.012 * Math.PI / 2); return 0.0112 + 0.0026 * Math.pow((y - 0.012) / 0.093, 1.6); };
  for (let i = 0; i <= 30; i++) { const y = i / 30 * 0.105; prof.push(new THREE.Vector2(R(y), -y)); }
  for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; prof.push(new THREE.Vector2(0.0138 * Math.cos(t), -0.105 - 0.006 * Math.sin(t))); }
  const hg = new THREE.LatheGeometry(prof, 40); hg.scale(1, 1, 0.92);
  const hm = new THREE.MeshPhysicalMaterial({ color: 0x2b2a2e, map: wt, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35 });
  const handle = new THREE.Mesh(hg, hm);
  handle.position.y = -0.082; handle.castShadow = true; g.add(handle);
  // thin accent ring in the forehand colour
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.0121, 0.0008, 6, 40), new THREE.MeshStandardMaterial({ color: rubberA, roughness: 0.4 }));
  band.rotation.x = Math.PI / 2; band.scale.set(1, 0.92, 1); band.position.y = -0.082 - 0.06; g.add(band);
  return { g, woodM, ma, mb };
}
