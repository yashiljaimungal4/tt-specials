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
// rubber topsheet: fine dimpled grain as a bump map
function grain() {
  if (grainTex) return grainTex;
  grainTex = canvasTex(256, 256, (g, w, h) => {
    const d = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 128 + (Math.random() - 0.5) * 70; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; }
    g.putImageData(d, 0, 0);
  }, false);
  grainTex.repeat.set(6, 6);
  return grainTex;
}
// blade outline: ITTF-typical shape, 150 x 157 mm, slightly fuller at the top
function bladeShape(sx = 0.075, sy = 0.0785, inset = 0) {
  const s = new THREE.Shape(), N = 64;
  for (let i = 0; i <= N; i++) {
    const t = i / N * Math.PI * 2, c = Math.cos(t), si = Math.sin(t);
    const k = 2.3;   // superellipse: squarer shoulders
    let x = Math.sign(c) * Math.pow(Math.abs(c), 2 / k) * (sx - inset), y = Math.sign(si) * Math.pow(Math.abs(si), 2 / k) * (sy - inset);
    if (y < 0) x *= 1 - 0.14 * Math.pow(-y / sy, 2);   // narrows into the throat
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  return s;
}
const ext = (shape, depth, bevel = 0) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 48 });

export function makePaddle(rubberA, rubberB) {
  const g = new THREE.Group();
  const wt = wood();
  const plyCols = [0xdcb682, 0x8a5a32, 0xe8c999, 0x8a5a32, 0xdcb682];   // outer/inner veneers + core
  const woodM = new THREE.MeshStandardMaterial({ color: 0xffffff, map: wt, roughness: 0.6 });
  const T = 0.0058, n = plyCols.length, shape = bladeShape();
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(ext(shape, T / n), new THREE.MeshStandardMaterial({ color: plyCols[i], map: wt, roughness: 0.65 }));
    m.position.z = -T / 2 + i * T / n; m.castShadow = true; g.add(m);
  }
  // rubbers: 2 mm sponge + 0.4 mm topsheet each side
  const spongeCol = 0xf0d260;
  const mk = (col, side) => {
    const sp = new THREE.Mesh(ext(bladeShape(0.075, 0.0785, 0.0006), 0.0019), new THREE.MeshStandardMaterial({ color: spongeCol, roughness: 0.9 }));
    const top = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.5, bumpMap: grain(), bumpScale: 0.6, sheen: 0.3 });
    const ts = new THREE.Mesh(ext(bladeShape(0.075, 0.0785, 0.0006), 0.0005), top);
    if (side > 0) { sp.position.z = T / 2; ts.position.z = T / 2 + 0.0019; }
    else { sp.position.z = -T / 2 - 0.0019; ts.position.z = -T / 2 - 0.0024; }
    sp.castShadow = ts.castShadow = true; g.add(sp, ts);
    return top;
  };
  const ma = mk(rubberA, 1), mb = mk(rubberB, -1);
  // edge tape around the rim
  const pts = bladeShape(0.0755, 0.079).getSpacedPoints(96).map(p => new THREE.Vector3(p.x, p.y, 0));
  const tape = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 160, 0.0042, 6, true), new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.5, metalness: 0.2 }));
  tape.scale.z = 1.05; g.add(tape);
  // flared handle (FL): 100 mm long, 25 mm at the throat to 34 mm at the butt, 24 mm thick
  const hs = new THREE.Shape();
  hs.moveTo(-0.0125, 0); hs.bezierCurveTo(-0.013, -0.04, -0.0145, -0.075, -0.017, -0.098);
  hs.quadraticCurveTo(-0.0175, -0.104, -0.01, -0.105); hs.lineTo(0.01, -0.105); hs.quadraticCurveTo(0.0175, -0.104, 0.017, -0.098);
  hs.bezierCurveTo(0.0145, -0.075, 0.013, -0.04, 0.0125, 0); hs.lineTo(-0.0125, 0);
  const hg = ext(hs, 0.016, 0.004); hg.translate(0, 0, -0.008);
  const handle = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ color: 0xc89a62, map: wt, roughness: 0.45 }));
  handle.position.y = -0.068; handle.castShadow = true; g.add(handle);
  // dark inlay stripe down the handle
  const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.07, 0.0242), new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.5 }));
  inlay.position.y = -0.112; g.add(inlay);
  return { g, woodM, ma, mb };
}
