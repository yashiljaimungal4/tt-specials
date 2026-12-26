// TV renderer: arena, table, ball, athletes. Game coords (x, y, z-up) -> three (x, z, -y).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TABLE, HL, HW } from './physics.js';
import { newAnim, std, mesh } from './athlete.js';
import { makePaddle } from './paddle.js';

const TH = TABLE.H, NET_H = TABLE.netH, NET_W = TABLE.netHalf;
export const G2T = (v, out = new THREE.Vector3()) => out.set(v.x, v.z, -v.y);
const A2T = (a, out = new THREE.Vector3()) => out.set(a[0], a[2], -a[1]);
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Renderer {
  constructor(canvas, { quality = 'auto' } = {}) {
    this.canvas = canvas;
    const lowEnd = quality === 'low' || (quality === 'auto' && (navigator.hardwareConcurrency || 4) <= 4);
    this.low = lowEnd;
    const R = this.R = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowEnd ? 1 : 1.5));
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.0;
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04060d);
    this.scene.fog = new THREE.Fog(0x04060d, 12, 30);
    const pm = new THREE.PMREMGenerator(R);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    this.cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 90);
    this.M = {};
    this.anim = { p: newAnim(), o: newAnim() };
    this.disp = new THREE.Vector3(); this.liveQ = new THREE.Quaternion(); this.camX = 0;
    this._lights(); this._arena(); this._table(); this._ball(); this._fx();
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  tex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.R.capabilities.getMaxAnisotropy(); return t;
  }
  // "lights down, table lit": a dark arena, the show table under a tight bank of lights
  _lights() {
    const S = this.scene;
    S.add(new THREE.HemisphereLight(0x9fb4ff, 0x140c10, 0.16));
    const key = new THREE.SpotLight(0xfff6ea, 220, 24, 0.42, 0.45, 2);
    key.position.set(0.6, 6.5, 0.8); key.target.position.set(0, 0, 0);
    key.castShadow = true; const ms = this.low ? 1024 : 2048; key.shadow.mapSize.set(ms, ms);
    key.shadow.bias = -0.0002; key.shadow.normalBias = 0.02; key.shadow.camera.near = 2; key.shadow.camera.far = 14; key.shadow.radius = 3;
    S.add(key, key.target);
    for (const [x, z] of [[-2.2, -3.2], [2.2, -3.2], [-2.2, 3.2], [2.2, 3.2]]) {
      const f = new THREE.SpotLight(0xeef2ff, 70, 22, 0.5, 0.7, 2); f.position.set(x, 6.2, z); f.target.position.set(x * 0.15, 0, z * 0.25); S.add(f, f.target);
    }
    const rim = new THREE.DirectionalLight(0x6f8cff, 0.35); rim.position.set(0, 3, -9); S.add(rim);
  }
  // Octagonal one-table show court with LED boards round the octagon, raked stands on four sides,
  // an overhead light ring and a dark bowl beyond.
  _arena() {
    const S = this.scene, FL = -TH;
    S.background = new THREE.Color(0x020309); S.fog = new THREE.Fog(0x020309, 14, 34);
    const outer = mesh(new THREE.PlaneGeometry(80, 80), std(0x07080d, 0.95), false, true); outer.rotation.x = -Math.PI / 2; outer.position.y = FL; S.add(outer);
    // court: regular octagon, glossy deep navy, with a fine white boundary line
    const R8 = 6.2, oct = new THREE.Shape();
    for (let i = 0; i <= 8; i++) { const t = Math.PI / 8 + i * Math.PI / 4, x = Math.cos(t) * R8, y = Math.sin(t) * R8; i ? oct.lineTo(x, y) : oct.moveTo(x, y); }
    const ft = this.tex(1024, 1024, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, '#16224a'); gr.addColorStop(1, '#0a1026'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.08)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h / 2, w * 0.36, 0, 7); g.stroke();
    });
    const cg = new THREE.ShapeGeometry(oct); cg.rotateX(-Math.PI / 2);
    const uv = cg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (2 * R8) + 0.5, uv.getY(i) / (2 * R8) + 0.5);
    const court = mesh(cg, new THREE.MeshPhysicalMaterial({ map: ft, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.25 }), false, true); court.position.y = FL + 0.003; S.add(court);
    const linePts = []; for (let i = 0; i <= 8; i++) { const t = Math.PI / 8 + i * Math.PI / 4; linePts.push(new THREE.Vector3(Math.cos(t) * (R8 - 0.15), FL + 0.006, Math.sin(t) * (R8 - 0.15))); }
    S.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePts), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })));
    // LED boards on all eight sides (animated in draw)
    this.leds = [];
    const labels = ['BOUNCE', 'TABLE TENNIS', 'SPIN · SPEED · CONTROL', 'BOUNCE', 'ILEMBE OPEN', 'MOTION PLAY', 'BOUNCE', 'TABLE TENNIS'];
    for (let i = 0; i < 8; i++) {
      const t0 = Math.PI / 8 + i * Math.PI / 4, t1 = t0 + Math.PI / 4, ax = Math.cos(t0) * R8, az = Math.sin(t0) * R8, bx = Math.cos(t1) * R8, bz = Math.sin(t1) * R8;
      const len = Math.hypot(bx - ax, bz - az) - 0.25;
      const c = document.createElement('canvas'); c.width = 1024; c.height = 96;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.25, roughness: 0.4 });
      const body = std(0x05060a, 0.5);
      const bd = mesh(new THREE.BoxGeometry(len, 0.52, 0.12), [body, body, body, body, face, body], false, false);
      bd.position.set((ax + bx) / 2, FL + 0.26, (az + bz) / 2);
      bd.lookAt(0, FL + 0.26, 0); S.add(bd);
      this.leds.push({ c, tex, label: labels[i], k: i });
    }
    this._drawLeds(0);
    // stands: raked rows on four sides beyond the octagon, crowd in the half-light
    const standMat = std(0x0d0f18, 0.9), bodies = [], heads = [];
    const seat = (x, y, z, ry) => { if (Math.random() < 0.08) return; bodies.push([x, y + 0.3, z, ry]); heads.push([x, y + 0.67, z]); };
    for (const side of [0, 1, 2, 3]) {
      const ry = side * Math.PI / 2;
      for (let r = 0; r < 9; r++) {
        const d = 7.2 + r * 0.85, top = FL + 0.42 * (r + 1), wdt = 9 + r * 1.2;
        const st = mesh(new THREE.BoxGeometry(wdt, top - FL, 0.85), standMat, false, true);
        st.position.set(Math.sin(ry) * d, (top + FL) / 2, Math.cos(ry) * d); st.rotation.y = ry; S.add(st);
        for (let i = 0; i < wdt / 0.46; i++) { const u = -wdt / 2 + 0.23 + i * 0.46 + rand(-0.05, 0.05); seat(Math.sin(ry) * d + Math.cos(ry) * u, top, Math.cos(ry) * d - Math.sin(ry) * u, ry + Math.PI); }
      }
    }
    const shirts = [0x3b4a7a, 0x8a2f4a, 0x2f6a6a, 0x9a6a2f, 0x5a3b8b, 0x2d4f7c, 0x7c2d2d, 0xd8d8d8, 0x2a2a2a, 0xe07b22], skins = [0xe2b48c, 0x8a5a3c, 0x5c3a24, 0xc9966a, 0xf0c8a0];
    const bI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.2, 0.6, 7), std(0xffffff, 0.95), bodies.length);
    const hI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), std(0xffffff, 0.9), heads.length);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    bodies.forEach((p, i) => { m4.makeRotationY(p[3]); m4.setPosition(p[0], p[1], p[2]); bI.setMatrixAt(i, m4); bI.setColorAt(i, c.setHex(shirts[i % shirts.length]).multiplyScalar(0.55)); });
    heads.forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); hI.setMatrixAt(i, m4); hI.setColorAt(i, c.setHex(skins[(i * 7) % skins.length]).multiplyScalar(0.6)); });
    S.add(bI, hI);
    // overhead octagonal light ring + glow
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xfff4e0 });
    for (let i = 0; i < 8; i++) {
      const t = Math.PI / 8 + i * Math.PI / 4, r = 3.3, l = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.05, 0.12), ringMat);
      l.position.set(Math.cos(t + Math.PI / 8) * r * 0.93, 6.6, Math.sin(t + Math.PI / 8) * r * 0.93); l.rotation.y = -(t + Math.PI / 8) + Math.PI / 2; S.add(l);
    }
    const truss = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.06, 6, 8), std(0x15171f, 0.4, 0.7)); truss.rotation.x = Math.PI / 2; truss.rotation.z = Math.PI / 8; truss.position.y = 6.7; S.add(truss);
    // soft light cone over the table (fake volumetric)
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6.5, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xbfd0ff, transparent: true, opacity: 0.035, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    cone.position.y = 3.25 - 0.4; S.add(cone);
    // big screen above the far stand
    const wt = this.tex(1024, 256, (g, w, h) => { g.fillStyle = '#05070f'; g.fillRect(0, 0, w, h); const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#ff7a1a'); gr.addColorStop(1, '#ffb347'); g.fillStyle = gr; g.font = '800 96px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('BOUNCE TABLE TENNIS', w / 2, h / 2); });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), new THREE.MeshBasicMaterial({ map: wt })); wall.position.set(0, 5.6, -15.2); S.add(wall);
  }
  // LED board animation: scrolling text, orange/blue sweep
  _drawLeds(t) {
    if (!this.leds) return;
    for (const L of this.leds) {
      const g = L.c.getContext('2d'), w = L.c.width, h = L.c.height;
      const gr = g.createLinearGradient(0, 0, w, 0), ph = (t * 0.15 + L.k * 0.13) % 1;
      gr.addColorStop(0, '#0a1440'); gr.addColorStop(Math.max(0, ph - 0.15), '#0a1440'); gr.addColorStop(ph, '#ff6a10'); gr.addColorStop(Math.min(1, ph + 0.15), '#0a1440'); gr.addColorStop(1, '#0a1440');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff'; g.font = '800 58px Arial, sans-serif'; g.textBaseline = 'middle';
      const txt = (L.label + '   •   ').repeat(4), tw = g.measureText(L.label + '   •   ').width, off = -((t * 120 + L.k * 90) % tw);
      g.fillText(txt, off, h / 2 + 3);
      L.tex.needsUpdate = true;
    }
  }
  // Black competition table, thick top with white lines, steel undercarriage, black net with white tape
  _table() {
    const S = this.scene, g = new THREE.Group(); S.add(g);
    const TT = 0.045;   // visible top thickness
    const topTex = this.tex(512, 1024, (c, w, h) => {
      c.fillStyle = '#121316'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 16000; i++) { c.fillStyle = i % 2 ? 'rgba(255,255,255,.025)' : 'rgba(0,0,0,.25)'; c.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
      c.fillStyle = '#f4f4f0'; const b = Math.round(0.02 / (2 * HW) * w), bl = Math.round(0.02 / (2 * HL) * h);
      c.fillRect(0, 0, w, bl); c.fillRect(0, h - bl, w, bl); c.fillRect(0, 0, b, h); c.fillRect(w - b, 0, b, h); c.fillRect(w / 2 - 1, 0, 3, h);
    });
    const topMat = new THREE.MeshPhysicalMaterial({ map: topTex, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 });
    const edge = new THREE.MeshPhysicalMaterial({ color: 0x0c0d10, roughness: 0.35, clearcoat: 0.5 });
    const top = mesh(new THREE.BoxGeometry(2 * HW, TT, 2 * HL), [edge, edge, topMat, edge, edge, edge]); top.position.y = -TT / 2; g.add(top);
    // thin bright trim line along the edges of the thick top
    const trim = std(0x2a2d36, 0.3, 0.8);
    for (const sx of [-1, 1]) { const t = mesh(new THREE.BoxGeometry(0.004, 0.006, 2 * HL), trim); t.position.set(sx * (HW + 0.001), -TT + 0.006, 0); g.add(t); }
    // undercarriage: two angled steel frames per half + a cross beam
    const steel = std(0x1b1d24, 0.3, 0.85);
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) {
        const leg = mesh(new THREE.BoxGeometry(0.07, TH - TT - 0.02, 0.07), steel); leg.position.set(sx * 0.58, -TT - (TH - TT) / 2, sz * 0.95); leg.rotation.z = sx * 0.12; g.add(leg);
        const foot = mesh(new THREE.BoxGeometry(0.26, 0.03, 0.12), steel); foot.position.set(sx * 0.66, -TH + 0.015, sz * 0.95); g.add(foot);
      }
      const beam = mesh(new THREE.BoxGeometry(1.2, 0.06, 0.05), steel); beam.position.set(0, -TT - 0.07, sz * 0.95); g.add(beam);
      const apron = mesh(new THREE.BoxGeometry(1.3, 0.12, 0.03), steel); apron.position.set(0, -TT - 0.08, sz * 0.25); g.add(apron);
    }
    const spine = mesh(new THREE.BoxGeometry(0.06, 0.06, 2.1), steel); spine.position.set(0, -TT - 0.09, 0); g.add(spine);
    const netTex = this.tex(512, 48, (c, w, h) => { c.clearRect(0, 0, w, h); c.strokeStyle = 'rgba(8,8,12,.95)'; c.lineWidth = 2; for (let x = 0; x <= w; x += 7) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } for (let y = 0; y <= h; y += 7) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } });
    const nh = NET_H - 0.016;
    const net = new THREE.Mesh(new THREE.PlaneGeometry(2 * NET_W, nh), new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false })); net.position.set(0, nh / 2, 0); g.add(net);
    const tape = mesh(new THREE.BoxGeometry(2 * NET_W, 0.016, 0.006), std(0xf6f6f6, 0.5)); tape.position.set(0, NET_H - 0.008, 0); g.add(tape);
    for (const sx of [-1, 1]) {
      const post = mesh(new THREE.BoxGeometry(0.018, NET_H + 0.04, 0.03), std(0x111216, 0.35, 0.6)); post.position.set(sx * NET_W, (NET_H - 0.04) / 2, 0); g.add(post);
      const clamp = mesh(new THREE.BoxGeometry(0.05, 0.05, 0.06), std(0x111216, 0.35, 0.6)); clamp.position.set(sx * (HW - 0.005), -0.035, 0); g.add(clamp);
    }
  }
  _ball() {
    const S = this.scene;
    const tex = this.tex(128, 64, (c, w, h) => { c.fillStyle = '#fbfaf5'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff7a1a'; c.fillRect(0, h * 0.4, w * 0.45, h * 0.2); c.fillStyle = '#d8d4c8'; c.fillRect(0, h * 0.5, w, 1); });
    const M = this.M;
    M.ball = mesh(new THREE.SphereGeometry(0.024, 28, 18), new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.32, clearcoat: 0.3 }), true, false); S.add(M.ball);
    const sh = this.tex(64, 64, (c) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); });
    M.shTex = sh;
    M.ballSh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false })); M.ballSh.rotation.x = -Math.PI / 2; S.add(M.ballSh);
    M.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false }), 14);
    M.trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 14; i++) M.trail.setColorAt(i, new THREE.Color(1, 1, 1)); M.trail.frustumCulled = false; S.add(M.trail);
    this.trail = [];
  }
  _fx() {
    const M = this.M, S = this.scene; M.rings = [];
    for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.042, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); r.rotation.x = -Math.PI / 2; r.position.y = 0.002; S.add(r); M.rings.push(r); }
    M.marker = new THREE.Mesh(new THREE.RingGeometry(0.055, 0.07, 40), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.85, depthWrite: false })); M.marker.rotation.x = -Math.PI / 2; M.marker.position.y = 0.003; S.add(M.marker);
  }
  setView(view, hand) { this.view = view || 'fp'; this.hand = hand || 'R'; }
  setQuality(q) {
    const R = this.R, dpr = window.devicePixelRatio || 1;
    if (q === 'low') { R.setPixelRatio(Math.min(dpr, 0.8)); R.shadowMap.enabled = false; }
    else if (q === 'high') { R.setPixelRatio(Math.min(dpr, 2)); R.shadowMap.enabled = true; }
    else { R.setPixelRatio(Math.min(dpr, this.low ? 1 : 1.5)); R.shadowMap.enabled = true; }
    this.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    this.resize();
  }
  // a fading ribbon that follows the blade: shows the path and speed of each swing
  _ribbon(color) {
    const N = 16, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const idx = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.frustumCulled = false; this.scene.add(m);
    return { m, N, pts: [], color: new THREE.Color(color) };
  }
  _ribbonUpdate(r, g, speed, on) {
    const a = new THREE.Vector3(0, 0.075, 0).applyQuaternion(g.quaternion).add(g.position);
    const b = new THREE.Vector3(0, -0.075, 0).applyQuaternion(g.quaternion).add(g.position);
    r.pts.push({ a, b, s: speed }); if (r.pts.length > r.N) r.pts.shift();
    const P = r.m.geometry.attributes.position.array, C = r.m.geometry.attributes.color.array;
    for (let i = 0; i < r.N; i++) {
      const q = r.pts[Math.max(0, r.pts.length - r.N + i)] || r.pts[0];
      const f = on ? Math.pow(i / (r.N - 1), 1.6) * Math.min(1, Math.max(0, (q.s - 1.5) / 6)) : 0;
      P.set([q.a.x, q.a.y, q.a.z, q.b.x, q.b.y, q.b.z], i * 6);
      C.set([r.color.r * f, r.color.g * f, r.color.b * f, r.color.r * f, r.color.g * f, r.color.b * f], i * 6);
    }
    r.m.geometry.attributes.position.needsUpdate = true; r.m.geometry.attributes.color.needsUpdate = true;
  }
  flash(gp, strength = 1) {
    const M = this.M;
    if (!M.flash) {
      const t = this.tex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,220,160,.6)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
      M.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); this.scene.add(M.flash);
    }
    G2T(gp, M.flash.position); this.flashT = 0; this.flashS = strength; this.shake = Math.max(this.shake || 0, 0.006 * strength);
  }
  // first-person: no bodies, just the two rackets
  setPlayers(opp) {
    const S = this.scene, M = this.M;
    for (const k of ['mePad', 'oppPad']) if (M[k]) S.remove(M[k].g);
    M.me = null; M.opp = null;
    M.mePad = makePaddle(0xc41a17, 0x18181b); S.add(M.mePad.g);
    M.oppPad = makePaddle(opp.rubA, opp.rubB); M.oppPad.g.scale.setScalar(1.25); S.add(M.oppPad.g);
    this.oppId = opp.id; this.oppPos = new THREE.Vector3(0, 0.25, -(opp.depth + 0.1));
    if (!this.ribMe) { this.ribMe = this._ribbon(0xffa24a); this.ribOpp = this._ribbon(0x7fc8ff); }
  }
  // rules: one side red, the other black. fhColor picks which colour is on the forehand.
  setRubberColors(fhColor) {
    const red = 0xc41a17, black = 0x18181b, fhRed = fhColor !== 'black';
    this.M.mePad.ma.color.setHex(fhRed ? red : black); this.M.mePad.mb.color.setHex(fhRed ? black : red);
    this.M.mePad.ma.sheenColor && this.M.mePad.ma.sheenColor.setHex(fhRed ? 0xff6a5a : 0x55555c);
    this.M.mePad.mb.sheenColor && this.M.mePad.mb.sheenColor.setHex(fhRed ? 0x55555c : 0xff6a5a);
    const st = this.M.mePad.stamps;   // stamp ink: dark on red, light on black
    if (st) { const ink = (m, red) => { m.material.color.setHex(red ? 0x000000 : 0xffffff); m.material.opacity = red ? 0.22 : 0.16; }; ink(st.sA, fhRed); ink(st.sB, !fhRed); }
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.R.setSize(w, h, false); this.cam.aspect = w / h;
    this.cam.fov = w >= h ? 60 : 80; this.cam.updateProjectionMatrix();
  }

  // ---------------- per frame ----------------
  // called when the TV is struggling: render fewer pixels, then drop soft shadows
  degrade() {
    this.level = (this.level || 0) + 1;
    const pr = this.R.getPixelRatio();
    if (pr > 0.55) { this.R.setPixelRatio(Math.max(0.5, pr * 0.75)); this.resize(); return true; }
    if (this.R.shadowMap.enabled) { this.R.shadowMap.enabled = false; this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); return true; }
    return false;
  }
  draw(match, bat, real, dt, opts = {}) {
    const M = this.M;
    const b = match ? match.ball : null;
    // ball
    let bp = null;
    if (b) { const o = match.drawOff || { x: 0, y: 0, z: 0 }; bp = { x: b.p.x + o.x, y: b.p.y + o.y, z: b.p.z + o.z }; }
    else if (match && match.phase === 'serve') bp = match.server === 'p' ? { x: match.serveX, y: -(HL + 0.12), z: 0.12 + Math.abs(Math.sin(real * 3)) * 0.06 } : { x: match.serveX, y: HL + 0.12, z: 0.18 + Math.abs(Math.sin(real * 3)) * 0.06 };
    M.ball.visible = M.ballSh.visible = !!bp;
    if (bp) {
      G2T(bp, M.ball.position);
      if (b) { M.ball.rotation.x += b.w.x * dt * 0.05; M.ball.rotation.z -= b.w.y * dt * 0.05; M.ball.rotation.y += b.w.z * dt * 0.05; }
      const over = Math.abs(bp.x) <= HW && Math.abs(bp.y) <= HL && bp.z >= 0;
      const sz = over ? 0 : -TH, hgt = bp.z - sz;
      M.ballSh.position.set(bp.x, sz + 0.003, -bp.y);
      const k = clamp(1 + hgt * 1.2, 1, 3); M.ballSh.scale.set(k, k, 1); M.ballSh.material.opacity = clamp(0.9 - hgt * 0.5, 0.15, 0.9);
    }
    // trail coloured by spin (topspin orange, backspin blue)
    if (b && opts.trail !== false) { this.trail.push({ x: bp.x, y: bp.y, z: bp.z }); if (this.trail.length > 14) this.trail.shift(); } else this.trail.length = 0;
    const col = new THREE.Color(1, 1, 1);
    if (b && opts.spinColors) { const sp = opts.spinTop || 0; if (sp > 8) col.setRGB(1, 0.5, 0.15); else if (sp < -8) col.setRGB(0.3, 0.7, 1); }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < 14; i++) {
      const p = this.trail[i];
      if (!p || i >= this.trail.length - 1) { m4.makeScale(0, 0, 0); M.trail.setMatrixAt(i, m4); continue; }
      const f = (i + 1) / this.trail.length;
      m4.compose(v.set(p.x, p.z, -p.y), q, s3.setScalar(0.3 + f * 0.8)); M.trail.setMatrixAt(i, m4); M.trail.setColorAt(i, col);
    }
    M.trail.instanceMatrix.needsUpdate = true; if (M.trail.instanceColor) M.trail.instanceColor.needsUpdate = true;
    // bounce rings + landing marker
    M.rings.forEach((r, i) => { const f = match && match.fx[i]; if (!f) { r.material.opacity = 0; return; } const k = f.t / 0.45; r.position.set(f.x, 0.002, -f.y); r.scale.setScalar(1 + k * 3); r.material.opacity = 0.7 * (1 - k); });
    M.marker.visible = false;
    if (opts.marker && match && match.plan.p && b && b.hitter === 'o') {
      // first bounce on your side
      M.marker.visible = !!opts.marker.landing;
      if (opts.marker.landing) { M.marker.position.set(opts.marker.landing.x, 0.003, -opts.marker.landing.y); M.marker.scale.setScalar(1 + Math.sin(real * 8) * 0.12); }
    }
    if (!this._ledT || real - this._ledT > 0.05) { this._ledT = real; this._drawLeds(real); }
    if (!match || !M.mePad) { this._camera(dt, null); this.R.render(this.scene, this.cam); return; }
    // ---------- your racket: orientation copies the phone (predicted ahead by the link delay) ----------
    const lat = bat.latest();
    const P = match.player;
    const fh = P.side === 'fh';
    const cz = match.plan.p ? clamp(match.plan.p.p.z, 0.05, 0.45) : 0.18;
    const hs = this.hand === 'L' ? -1 : 1;
    const home = G2T({ x: P.x + hs * (fh ? 0.38 : -0.12), y: -(HL + 0.22), z: cz }, new THREE.Vector3());
    if (lat) {
      const vv = A2T(lat.v);
      this.disp.addScaledVector(vv, dt * 0.55);
      this.disp.multiplyScalar(Math.exp(-dt / 0.22));
      this.disp.clampLength(0, 0.6);
      const up = A2T(lat.up).normalize(), face = A2T(lat.face);
      face.addScaledVector(up, -face.dot(up)).normalize();
      const x = new THREE.Vector3().crossVectors(up, face);
      m4.makeBasis(x, up, face); this.liveQ.setFromRotationMatrix(m4);
      // dead reckoning: rotate on by the measured spin rate for the time the data spent travelling
      const lead = clamp(real - lat.t, 0, 0.15);   // how old this phone reading is
      if (lat.w && lead > 0) {
        const w = A2T(lat.w), wl = w.length();
        if (wl > 0.5) { const dq = new THREE.Quaternion().setFromAxisAngle(w.divideScalar(wl), Math.min(1.2, wl * lead)); this.liveQ.premultiply(dq); }
      }
    } else { this.disp.multiplyScalar(0.9); this.liveQ.setFromEuler(new THREE.Euler(-0.2, 0, -0.35)); }
    const center = home.clone().add(this.disp);
    if (match.pending || (b && b.hitter === 'p' && opts.sinceHit < 0.12)) { if (b) center.lerp(G2T(b.p, new THREE.Vector3()), match.pending ? 0.85 : 0.45); }
    this.meQ = this.meQ || new THREE.Quaternion();
    this.meQ.slerp(this.liveQ, Math.min(1, dt * 40));
    M.mePad.g.position.copy(center); M.mePad.g.quaternion.copy(this.meQ);
    const mv = this.lastMe ? center.distanceTo(this.lastMe) / Math.max(dt, 1e-3) : 0; this.lastMe = center.clone();
    this._ribbonUpdate(this.ribMe, M.mePad.g, Math.max(mv, lat ? Math.hypot(...lat.v) : 0), opts.trail !== false);
    // ---------- opponent's racket ----------
    this._oppRacket(match, real, dt);
    const ov = this.lastOpp ? this.oppPos.distanceTo(this.lastOpp) / Math.max(dt, 1e-3) : 0; this.lastOpp = this.oppPos.clone();
    this._ribbonUpdate(this.ribOpp, M.oppPad.g, ov, opts.trail !== false);
    if (M.flash) { this.flashT += dt; const k = this.flashT / 0.16; M.flash.material.opacity = k < 1 ? (1 - k) * 0.9 : 0; M.flash.scale.setScalar(0.08 + 0.35 * Math.min(1, k) * this.flashS); }
    this._camera(dt, P);
    this.R.render(this.scene, this.cam);
  }
  _oppRacket(match, real, dt) {
    const M = this.M, O = this.opp(), A = match.ai, chop = O.id === 'chopper';
    const b = match.ball;
    let tgt = G2T({ x: A.x + 0.3, y: O.depth + 0.15, z: 0.25 }, new THREE.Vector3());
    let open = chop ? 0.5 : -0.2;
    const since = real - (match.aiHitReal || -9);
    const kind = match.aiKind || (chop ? 'chop' : 'loop');
    const loopish = kind === 'loop' || kind === 'drive' || kind === 'smash';
    if (since < 0.35 && match.aiHitP) {            // follow-through
      const f = since / 0.35, p = match.aiHitP;
      tgt = G2T(loopish ? { x: p.x - 0.15 * f, y: p.y - 0.25 * f, z: p.z + 0.35 * f } : { x: p.x, y: p.y - 0.25 * f, z: p.z - 0.18 * f }, new THREE.Vector3());
      open = kind === 'chop' ? 0.65 : kind === 'serve' ? 0.4 : -0.35;
    } else if (b && b.hitter === 'p' && match.plan.o) {   // backswing into the contact point
      const c = match.plan.o.p, tt = match.plan.o.gameT - match.time, s2 = clamp(tt / 0.45, 0, 1);
      tgt = G2T(chop ? { x: c.x + 0.05, y: c.y + 0.2 * s2, z: c.z + 0.32 * s2 } : { x: c.x + 0.12 * s2, y: c.y + 0.3 * s2, z: c.z - 0.2 * s2 }, new THREE.Vector3());
      open = chop ? 0.6 : -0.3;
    }
    const k = Math.min(1, dt * (since < 0.35 ? 30 : 14));
    this.oppPos.lerp(tgt, k);
    // face points at you (+z in three), tilted open (up) for chops, closed for loops
    const face = new THREE.Vector3(0, open, 1).normalize();
    const upv = new THREE.Vector3(-0.35, 1, 0); upv.addScaledVector(face, -upv.dot(face)).normalize();
    const x = new THREE.Vector3().crossVectors(upv, face);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, upv, face));
    this.oppQ = this.oppQ || q.clone(); this.oppQ.slerp(q, k);
    M.oppPad.g.position.copy(this.oppPos);
    M.oppPad.g.quaternion.copy(this.oppQ);
  }
  opp() { return this._opp; }
  setOpp(o) { this._opp = o; }
  // first person: your eyes, ~1.3 m above the floor, just behind your end line
  _camera(dt, P) {
    if (!P) {
      const t = performance.now() / 5000; this.cam.position.set(Math.sin(t) * 0.8, 2.15, 4.25); this.cam.lookAt(0, -0.05, -0.9); return;
    }
    const hs = this.hand === 'L' ? -1 : 1, v = this.view || 'fp';
    const tx = v === 'tv' ? P.x * 0.35 : P.x * 0.55 + (P.side === 'fh' ? 0.12 : 0) * hs;
    this.camX = lerp(this.camX, tx, Math.min(1, dt * 3));
    this.shake = (this.shake || 0) * Math.exp(-dt / 0.06);
    const sh = this.shake, jx = (Math.random() - 0.5) * sh, jy = (Math.random() - 0.5) * sh;
    if (v === 'tv') { this.cam.position.set(this.camX + jx, 2.15 + jy, 4.25); this.cam.lookAt(this.camX * 0.3, -0.05, -0.9); }
    else if (v === 'high') { this.cam.position.set(this.camX + jx, 1.05 + jy, HL + 1.45); this.cam.lookAt(this.camX * 0.35, -0.1, -0.7); }
    else { this.cam.position.set(this.camX + jx, 0.7 + jy, HL + 1.05); this.cam.lookAt(this.camX * 0.35, -0.05, -0.4); }
  }

}
