// TV renderer: arena, table, ball, athletes. Game coords (x, y, z-up) -> three (x, z, -y).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TABLE, HL, HW } from './physics.js';
import { makePaddle, newAnim, std, mesh } from './athlete.js';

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
  _lights() {
    const S = this.scene;
    S.add(new THREE.HemisphereLight(0xc8d8ff, 0x2a1410, 0.35));
    const key = new THREE.SpotLight(0xfff3e2, 140, 22, 0.55, 0.55, 2);
    key.position.set(0.9, 5.6, 1.2); key.target.position.set(0, 0, -0.2);
    key.castShadow = true; const ms = this.low ? 1024 : 2048; key.shadow.mapSize.set(ms, ms);
    key.shadow.bias = -0.0002; key.shadow.normalBias = 0.02; key.shadow.camera.near = 2; key.shadow.camera.far = 14; key.shadow.radius = 3;
    S.add(key, key.target);
    const fill = new THREE.SpotLight(0xdde7ff, 70, 22, 0.7, 0.8, 2);
    fill.position.set(-1.4, 5.4, -2.6); fill.target.position.set(0, -0.3, -1.2); S.add(fill, fill.target);
    const back = new THREE.SpotLight(0xffe6c8, 60, 22, 0.6, 0.8, 2);
    back.position.set(0.2, 5.4, 4.2); back.target.position.set(0, 0, 1.8); S.add(back, back.target);
    const rim = new THREE.DirectionalLight(0x8fb0ff, 0.5); rim.position.set(0, 3, -9); S.add(rim);
  }
  _arena() {
    const S = this.scene;
    const outer = mesh(new THREE.PlaneGeometry(70, 70), std(0x14151c, 0.92), false, true); outer.rotation.x = -Math.PI / 2; outer.position.y = -TH; S.add(outer);
    const ft = this.tex(512, 1024, (g, w, h) => { g.fillStyle = '#7a2a1f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 32000; i++) { g.fillStyle = ['#000', '#b65340', '#4a160f'][i % 3]; g.globalAlpha = Math.random() * 0.2; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } g.globalAlpha = 1; });
    const court = mesh(new THREE.PlaneGeometry(8.4, 14), std(0xffffff, 0.68, 0, { map: ft }), false, true); court.rotation.x = -Math.PI / 2; court.position.set(0, -TH + 0.002, -0.6); S.add(court);
    const labels = ['BOUNCE', 'TABLE TENNIS', 'ILEMBE OPEN', 'SPIN LAB', 'BOUNCE', 'MOTION PLAY'];
    const texs = labels.map((l, i) => this.tex(512, 160, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, i % 2 ? '#1c2c66' : '#13204a'); gr.addColorStop(1, '#0a1230'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = i % 3 === 0 ? '#ff7a1a' : '#ffffff'; g.font = '800 60px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(l, w / 2, h / 2 + 4); }));
    const bGeo = new THREE.BoxGeometry(2.05, 0.72, 0.05), edge = std(0x0a0f22, 0.6); let k = 0;
    const place = (x, z, ry) => { const t = texs[k++ % texs.length]; const face = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.45 }); const b = mesh(bGeo, [edge, edge, edge, edge, face, edge]); b.position.set(x, -TH + 0.36, z); b.rotation.y = ry; S.add(b); };
    for (let x = -3.1; x <= 3.2; x += 2.07) place(x, -7.55, 0);
    for (let z = -6.45; z <= 5.5; z += 2.07) { place(-4.15, z, Math.PI / 2); place(4.15, z, -Math.PI / 2); }
    const standMat = std(0x1b1e2c, 0.9), bodies = [], heads = [];
    const seat = (x, y, z, ry) => { if (Math.random() < 0.13) return; bodies.push([x, y + 0.3, z, ry]); heads.push([x, y + 0.67, z]); };
    for (let r = 0; r < 7; r++) { const z = -9.2 - r * 0.9, top = -TH + 0.45 * (r + 1); const st = mesh(new THREE.BoxGeometry(22, top + TH, 0.9), standMat, false, true); st.position.set(0, (top - TH) / 2, z); S.add(st); for (let i = 0; i < 48; i++) seat(-10.3 + i * 0.44 + rand(-0.06, 0.06), top, z + 0.05, 0); }
    for (const s of [-1, 1]) for (let r = 0; r < 5; r++) { const x = s * (6.2 + r * 0.9), top = -TH + 0.45 * (r + 1); const st = mesh(new THREE.BoxGeometry(0.9, top + TH, 16), standMat, false, true); st.position.set(x, (top - TH) / 2, -0.5); S.add(st); for (let i = 0; i < 34; i++) seat(x, top, -8 + i * 0.44 + rand(-0.06, 0.06), -s * Math.PI / 2); }
    const shirts = [0x3b4a7a, 0x8a2f4a, 0x2f6a6a, 0x9a6a2f, 0x5a3b8b, 0x2d4f7c, 0x7c2d2d, 0xd8d8d8, 0x2a2a2a, 0xe07b22], skins = [0xe2b48c, 0x8a5a3c, 0x5c3a24, 0xc9966a, 0xf0c8a0];
    const bI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.2, 0.6, 8), std(0xffffff, 0.9), bodies.length);
    const hI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 10, 8), std(0xffffff, 0.8), heads.length);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    bodies.forEach((p, i) => { m4.makeRotationY(p[3]); m4.setPosition(p[0], p[1], p[2]); bI.setMatrixAt(i, m4); bI.setColorAt(i, c.setHex(shirts[i % shirts.length])); });
    heads.forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); hI.setMatrixAt(i, m4); hI.setColorAt(i, c.setHex(skins[(i * 7) % skins.length])); });
    S.add(bI, hI);
    const wt = this.tex(1024, 256, (g, w, h) => { g.fillStyle = '#0b1026'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff7a1a'; g.font = '800 92px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('BOUNCE TABLE TENNIS', w / 2, h / 2); });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshStandardMaterial({ map: wt, emissiveMap: wt, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.8 })); wall.position.set(0, 4.6, -16.5); S.add(wall);
    const glow = this.tex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,248,230,1)'); gr.addColorStop(0.25, 'rgba(255,240,210,.45)'); gr.addColorStop(1, 'rgba(255,240,210,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
    const lamp = new THREE.MeshBasicMaterial({ color: 0xfff6e0 });
    for (const [x, z] of [[-1.6, -3.5], [1.6, -3.5], [-1.6, 0.5], [1.6, 0.5], [-1.6, -7], [1.6, -7], [-1.6, 4], [1.6, 4]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.35), lamp); l.position.set(x, 6.2, z); S.add(l);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 })); sp.scale.set(3, 1.6, 1); sp.position.set(x, 6.1, z); S.add(sp);
    }
  }
  _table() {
    const S = this.scene, g = new THREE.Group(); S.add(g);
    const topTex = this.tex(512, 1024, (c, w, h) => { c.fillStyle = '#17437f'; c.fillRect(0, 0, w, h); for (let i = 0; i < 12000; i++) { c.fillStyle = i % 2 ? '#000' : '#4a7ccc'; c.globalAlpha = Math.random() * 0.08; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } c.globalAlpha = 1; c.fillStyle = '#f6f6f2'; const b = Math.round(0.02 / (2 * HW) * w), bl = Math.round(0.02 / (2 * HL) * h); c.fillRect(0, 0, w, bl); c.fillRect(0, h - bl, w, bl); c.fillRect(0, 0, b, h); c.fillRect(w - b, 0, b, h); c.fillRect(w / 2 - 1, 0, 2, h); });
    const topMat = new THREE.MeshPhysicalMaterial({ map: topTex, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35 });
    const side = std(0x123667, 0.5);
    const top = mesh(new THREE.BoxGeometry(2 * HW, 0.025, 2 * HL), [side, side, topMat, side, side, side]); top.position.y = -0.0125; g.add(top);
    const metal = std(0x22252f, 0.35, 0.75), rub = std(0x111111, 0.8);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const leg = mesh(new THREE.BoxGeometry(0.045, TH - 0.08, 0.045), metal); leg.position.set(sx * 0.62, -TH / 2 - 0.04, sz * 1.05); g.add(leg); const wh = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16), rub); wh.rotation.z = Math.PI / 2; wh.position.set(sx * 0.62, -TH + 0.035, sz * 1.05); g.add(wh); }
    for (const sx of [-1, 1]) { const r = mesh(new THREE.BoxGeometry(0.035, 0.05, 2.3), metal); r.position.set(sx * 0.62, -0.08, 0); g.add(r); }
    const netTex = this.tex(512, 48, (c, w, h) => { c.clearRect(0, 0, w, h); c.strokeStyle = 'rgba(16,20,30,.95)'; c.lineWidth = 2; for (let x = 0; x <= w; x += 8) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } for (let y = 0; y <= h; y += 8) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } });
    const nh = NET_H - 0.016;
    const net = new THREE.Mesh(new THREE.PlaneGeometry(2 * NET_W, nh), new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false })); net.position.set(0, nh / 2, 0); g.add(net);
    const tape = mesh(new THREE.BoxGeometry(2 * NET_W, 0.016, 0.006), std(0xf4f4f4, 0.6)); tape.position.set(0, NET_H - 0.008, 0); g.add(tape);
    for (const sx of [-1, 1]) { const post = mesh(new THREE.BoxGeometry(0.02, NET_H + 0.035, 0.03), std(0x1a1c24, 0.4, 0.6)); post.position.set(sx * NET_W, (NET_H - 0.035) / 2, 0); g.add(post); }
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
    M.mePad = makePaddle(0xc8202a, 0x1d1d22); S.add(M.mePad.g);
    M.oppPad = makePaddle(opp.rubA, opp.rubB); M.oppPad.g.scale.setScalar(1.25); S.add(M.oppPad.g);
    this.oppId = opp.id; this.oppPos = new THREE.Vector3(0, 0.25, -(opp.depth + 0.1));
    if (!this.ribMe) { this.ribMe = this._ribbon(0xffa24a); this.ribOpp = this._ribbon(0x7fc8ff); }
  }
  setRubberColors(fhId, bhId) {
    const col = { grip: 0xc8202a, tempo: 0x1d1d22, soft: 0xb3262e, pips: 0x2b2b2b };
    this.M.mePad.ma.color.setHex(col[fhId] || 0xc8202a); this.M.mePad.mb.color.setHex(col[bhId] || 0x1d1d22);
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
