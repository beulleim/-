import * as THREE from 'three';
import { GB, G, M, mat, dirMat, hash2, noise2, clamp } from './util.js';
import { TEX } from './gfx.js';
const _sc = new THREE.Color();
const shade = (hex, k) => _sc.set(hex).multiplyScalar(k).getHex();

const PI = Math.PI, H = PI / 2;
const part = (gb, role, p = [0, 0, 0], m = M.litDS, extra = {}) => ({ geo: gb.build(), m, p, role, ...extra });

// ---------- 몸 형태별 빌더 (길이 1 기준, 머리는 +Z) ----------
// ---------- 유선형 몸통 / 피부 / 헤엄 셰이더 ----------
const _a = new THREE.Color(), _b = new THREE.Color();
export function tube(f, n = 26, m = 16) {
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, [w, hu, hd, yc] = f(t), z = 0.5 - t;
    for (let j = 0; j < m; j++) { const a = (j / m) * PI * 2, ca = Math.cos(a); pos.push(Math.sin(a) * w, (yc || 0) + ca * (ca > 0 ? hu : hd), z); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m), c = a + m, d = b + m; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// 등은 어둡고 배는 밝은 역그늘색 + 얼룩
export function skin(c, belly, pat, mott = 0.22) {
  return (v, n) => {
    _a.set(pat ? (pat(v, n) ?? c) : c);
    if (belly !== undefined) { let k = clamp((0.2 - n.y) / 0.7, 0, 1); k = k * k * (3 - 2 * k); _a.lerp(_b.set(belly), k); }
    else _a.multiplyScalar(0.8 + clamp(n.y, -1, 1) * 0.2);
    _a.multiplyScalar(1 - mott / 2 + noise2(v.x * 38 + v.y * 17, v.z * 38 - v.y * 13, 5) * mott);
    return _a.getHex();
  };
}
const SWM = { swim: {}, swimV: { v: 1 }, swimS: { scaly: 1 }, flap: { mode: 'flap' }, snake: { mode: 'snake', scaly: 1 }, snakeG: { mode: 'snake', basic: 1 } };
export function swimMat(q = {}) {
  const m = q.basic ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshPhongMaterial({ map: q.map || null, vertexColors: true, shininess: q.scaly ? 90 : 60, specular: q.scaly ? 0x778890 : 0x445058, side: THREE.DoubleSide, normalMap: q.scaly ? TEX.scales : TEX.skinN, normalScale: new THREE.Vector2(q.scaly ? 0.55 : 0.3, q.scaly ? 0.55 : 0.3) });
  if (q.basic) m.defines = { NO_CAUSTIC: 1 };
  const u = (m.userData.u = { uPh: { value: 0 }, uAmp: { value: q.amp ?? (q.v ? 0.03 : 0.045) } });
  const body = q.mode === 'flap' ? 'transformed.y += sin(ph_ - abs(position.x) * 5.0) * uAmp * abs(position.x) * 5.0;'
    : q.mode === 'snake' ? 'transformed.x += sin(ph_ + position.z * 11.0) * uAmp * clamp((0.5 - position.z) * 3.0, 0.0, 1.0);'
    : `float wg_ = smoothstep(0.35, -0.5, position.z); transformed.${q.v ? 'y' : 'x'} += sin(ph_ + position.z * 5.0) * uAmp * (0.12 + wg_ * 1.2);`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uPh = u.uPh; s.uniforms.uAmp = u.uAmp;
    s.vertexShader = 'uniform float uPh;uniform float uAmp;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 float ph_ = uPh${q.inst ? ' + instanceMatrix[3].x*2.3 + instanceMatrix[3].z*3.1 + instanceMatrix[3].y*1.7' : ''};
 ${body}`);
  };
  m.customProgramCacheKey = () => 'sw' + (q.mode || '') + (q.v || 0) + (q.inst || 0) + (q.scaly || 0) + (q.basic || 0) + (q.map ? 'm' : '');
  return m;
}
// ---------- 옆모습 그림을 몸통에 입히는 방식 (텍스처 투영) ----------
const hx = (n) => '#' + n.toString(16).padStart(6, '0');
function sideUV(geo, bb) {
  const P = geo.attributes.position, uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) { uv[i * 2] = (P.getZ(i) - bb.z0) / (bb.z1 - bb.z0); uv[i * 2 + 1] = (P.getY(i) - bb.y0) / (bb.y1 - bb.y0); }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
function paintTex(bb, o) {
  const W = 768, Hh = 384, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const x = cv.getContext('2d');
  const X = (z) => (z - bb.z0) / (bb.z1 - bb.z0) * W, Y = (y) => (1 - (y - bb.y0) / (bb.y1 - bb.y0)) * Hh, SX = W / (bb.z1 - bb.z0), SY = Hh / (bb.y1 - bb.y0);
  let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  x.fillStyle = hx(o.top); x.fillRect(0, 0, W, Hh);
  const line = o.line ?? 0;
  if (o.strokeTop) { const g = x.createLinearGradient(0, Y(line + 0.14), 0, Y(line)); g.addColorStop(0, 'rgba(0,0,0,.38)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W, Hh); }
  if (o.bars) { x.fillStyle = hx(o.bars.col); for (let i = 0; i < o.bars.n; i++) { const u = (i + 0.5 + (R() - 0.5) * 0.5) / o.bars.n * W, w = o.bars.w * SX * (0.6 + R() * 0.8), len = Hh * (0.35 + R() * 0.25); x.globalAlpha = 0.75; x.beginPath(); x.moveTo(u - w, 0); x.quadraticCurveTo(u + (R() - 0.5) * 20, len * 0.6, u + (R() - 0.5) * 14, Y(line) + len * 0.15 - Hh * 0.1); x.quadraticCurveTo(u + w * 1.4, len * 0.5, u + w, 0); x.fill(); } x.globalAlpha = 1; }
  if (o.spots) for (let i = 0; i < o.spots.n; i++) { x.fillStyle = hx(o.spots.col); x.globalAlpha = 0.55 + R() * 0.4; x.beginPath(); x.ellipse(R() * W, R() * Y(line - 0.01), (o.spots.r0 + R() * (o.spots.r1 - o.spots.r0)) * SX, (o.spots.r0 + R() * (o.spots.r1 - o.spots.r0)) * SX * 0.8, R() * 3, 0, 7); x.fill(); } x.globalAlpha = 1;
  if (o.grid) { x.strokeStyle = 'rgba(235,245,250,.5)'; x.lineWidth = 2; for (let u = 12; u < W; u += 26) { x.beginPath(); x.moveTo(u, 0); x.lineTo(u + 4, Y(line)); x.stroke(); } x.fillStyle = 'rgba(240,248,252,.95)'; for (let u = 6; u < W; u += 13) for (let v = 8; v < Y(line) - 4; v += 13) { x.beginPath(); x.arc(u + (R() - 0.5) * 5, v + (R() - 0.5) * 5, 2.2 + R() * 2, 0, 7); x.fill(); } }
  if (o.fur) { for (let i = 0; i < 2600; i++) { const u = R() * W, v = R() * Hh, l = 8 + R() * 22; x.strokeStyle = R() < 0.5 ? `rgba(20,10,4,${0.2 + R() * 0.3})` : `rgba(190,140,90,${0.12 + R() * 0.2})`; x.lineWidth = 1 + R() * 1.6; x.beginPath(); x.moveTo(u, v); x.lineTo(u + (R() - 0.5) * 6, v + l); x.stroke(); } }
  if (o.belly !== undefined) {
    x.fillStyle = hx(o.belly); x.shadowColor = hx(o.belly); x.shadowBlur = o.soft ?? 9; x.beginPath(); x.moveTo(0, Hh + 20);
    for (let i = 0; i <= 96; i++) { const u = i / 96, zz = bb.z0 + u * (bb.z1 - bb.z0); x.lineTo(u * W, Y(line + (o.lineF ? o.lineF(zz) : 0)) + Math.sin(u * 37) * (o.rag ?? 3) + (R() - 0.5) * (o.rag ?? 3)); }
    x.lineTo(W, Hh + 20); x.closePath(); x.fill(); x.shadowBlur = 0;
  }
  if (o.grooves) { const q = o.grooves; x.strokeStyle = hx(q.col); x.lineWidth = 2; for (let i = 0; i < q.n; i++) { const yy = Y(q.y0 + (q.y1 - q.y0) * i / (q.n - 1)); x.beginPath(); x.moveTo(X(q.z0), yy + 3); x.quadraticCurveTo(X((q.z0 + q.z1) / 2), yy - 2, X(q.z1), yy + 4); x.stroke(); } }
  for (const p of o.patches || []) { x.fillStyle = hx(p.col); x.beginPath(); x.ellipse(X(p.z), Y(p.y), p.rz * SX, p.ry * SY, p.rot || 0, 0, 7); x.fill(); }
  for (const b of o.bands || []) { const u = X(b.z), w = b.w * SX; x.fillStyle = hx(o.edge ?? 0x111111); x.beginPath(); x.moveTo(u - w - 5, 0); x.quadraticCurveTo(u - w - 12, Hh / 2, u - w - 5, Hh); x.lineTo(u + w + 5, Hh); x.quadraticCurveTo(u + w + 12, Hh / 2, u + w + 5, 0); x.fill(); x.fillStyle = hx(o.bandCol ?? 0xffffff); x.beginPath(); x.moveTo(u - w, 0); x.quadraticCurveTo(u - w - 7, Hh / 2, u - w, Hh); x.lineTo(u + w, Hh); x.quadraticCurveTo(u + w + 7, Hh / 2, u + w, 0); x.fill(); }
  if (o.gills) { const q = o.gills; x.strokeStyle = 'rgba(10,14,18,.75)'; x.lineWidth = 3; for (let i = 0; i < q.n; i++) { const u = X(q.z - i * q.dz); x.beginPath(); x.moveTo(u + 3, Y(q.y1)); x.quadraticCurveTo(u - 4, Y((q.y0 + q.y1) / 2), u + 2, Y(q.y0)); x.stroke(); } }
  // 피부 결: 잔점, 얼룩, 상처
  for (let i = 0; i < (o.speck ?? 900); i++) { x.fillStyle = R() < 0.55 ? `rgba(0,0,0,${0.05 + R() * 0.12})` : `rgba(255,255,255,${0.04 + R() * 0.1})`; const r = 0.6 + R() * R() * 5; x.beginPath(); x.ellipse(R() * W, R() * Hh, r * 1.6, r, 0, 0, 7); x.fill(); }
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(0,0,0,${0.04 + R() * 0.06})`; x.beginPath(); x.ellipse(R() * W, R() * Hh, 20 + R() * 50, 8 + R() * 22, R() * 3, 0, 7); x.fill(); }
  for (let i = 0; i < (o.scars || 0); i++) { x.strokeStyle = `rgba(235,235,230,${0.3 + R() * 0.35})`; x.lineWidth = 1 + R() * 1.5; const u = R() * W, v = R() * Hh * 0.7; x.beginPath(); x.moveTo(u, v); x.lineTo(u + (R() - 0.5) * 70, v + (R() - 0.5) * 26); x.stroke(); }
  for (let i = 0; i < (o.barn || 0); i++) { x.fillStyle = `rgba(240,240,232,${0.5 + R() * 0.4})`; x.beginPath(); x.arc(X(0.2 + R() * 0.3), R() * Hh, 1.5 + R() * 3.5, 0, 7); x.fill(); }
  if (o.scales) { x.strokeStyle = 'rgba(0,0,0,.13)'; x.lineWidth = 1; for (let v = 0; v < Hh; v += 9) for (let u = (v / 9 % 2) * 6; u < W; u += 12) { x.beginPath(); x.arc(u, v, 6, 0.2, 2.9); x.stroke(); } }
  if (o.custom) o.custom(x, X, Y, SX, SY, R);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// 텍스처용/일반용 겸용 빌더 도우미: s() 는 피부, x() 는 눈·이빨 같은 세부
function kit(o) { const T = o.tex, g = new GB(), d = new GB(); return { T, g, d, dt: T ? d : g, s: (geo, m, col, opt) => g.add(geo, m, T ? 0xffffff : col, opt), x: (geo, m, col) => (T ? d : g).add(geo, m, col) }; }
function finish(k, mode, extra = [], more = {}) {
  const geo = k.g.build(); let map, bb;
  if (k.T) { geo.computeBoundingBox(); const b = geo.boundingBox; bb = { y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z }; sideUV(geo, bb); map = paintTex(bb, k.T); }
  const parts = [{ geo, m: mode, p: [0, 0, 0], role: 'body', map, bb }];
  if (k.T && !k.d.empty) parts.push({ geo: k.d.build(), m: M.litDS, p: [0, 0, 0], role: 'detail' });
  return { anim: 'swim', parts: [...parts, ...extra], ...more };
}
const eye = (g, x, y, z, r, col = 0x101010) => { for (const s of [1, -1]) { g.add(G.sph, mat([s * x, y, z], 0, r), 0xe8ead8); g.add(G.sph, mat([s * (x + r * 0.45), y, z + r * 0.25], 0, r * 0.68), col); } };

function fish(o) {
  const h = o.h ?? 0.24, w = o.w ?? 0.12, c = o.c, f = o.fin ?? shade(c, 0.8), k = kit(o), g = k.g;
  const pat = o.stripes !== undefined ? (v) => (Math.floor((v.z + 0.5) * (o.bands || 5)) % 2 ? o.stripes : c) : null, fw = o.fwd ?? 0.62;
  k.s(tube((t) => { let s = Math.pow(Math.sin(PI * Math.pow(t, fw)), 0.8); if (t > 0.7) s = Math.max(s, 0.17 * (1 - (t - 0.7) * 1.2)); return [w * s, h * s, h * s * 0.95, 0]; }, o.tex ? 36 : 26, o.tex ? 22 : 16), mat([0, 0, 0.03], 0, [1, 1, 0.92]), skin(c, o.belly, pat));
  k.s(G.fin, mat([0, h * 0.82, -0.02], 0, [1, (o.dorsal ?? 0.8) * h * 1.4, 0.42]), f);
  if (o.anal) k.s(G.fin, mat([0, -h * 0.82, -0.05], [0, 0, PI], [1, o.anal * h * 1.4, 0.36]), f);
  k.s(G.fin, mat([0, -h * 0.7, -0.2], [0, 0, PI], [1, h * 0.5, 0.14]), f);
  const th = h * (o.tailH ?? 1.25);
  k.s(G.fin, mat([0, 0, -0.46], 0, [1, th, 0.2]), f); k.s(G.fin, mat([0, 0, -0.46], [0, 0, PI], [1, th, 0.2]), f);
  for (const s of [1, -1]) {
    k.s(G.fin, mat([s * w * 0.85, -h * 0.2, 0.17], [0, 0, -s * 2.0], [1, h * 0.85, 0.18]), f);
    if (o.spines) for (let i = 0; i < 5; i++) g.add(G.cone, dirMat([s * w * 0.5, 0, 0.2 - i * 0.12], [s, 0.5 - i * 0.1, -0.3], 0.35, 0.012), o.stripes ?? f);
  }
  eye(k.dt, w * 0.72, h * 0.28, 0.33, 0.04 * (o.eye || 1), o.eyeC);
  k.x(G.box, mat([0, -h * 0.12, 0.475], 0, [w * 0.7, 0.012, 0.05]), shade(c, 0.35));
  if (o.spines) for (let i = 0; i < 6; i++) g.add(G.cone, dirMat([0, h * 0.7, 0.25 - i * 0.1], [0, 1, -0.4], 0.35, 0.012), f);
  if (o.bill) k.s(G.cone, mat([0, 0, 0.48 + o.bill / 2], [H, 0, 0], [0.022, o.bill, 0.016]), shade(c, 0.8));
  if (o.teeth) for (let i = -2; i <= 2; i++) { k.x(G.cone, mat([i * w * 0.22, -h * 0.2, 0.44 - Math.abs(i) * 0.02], [PI, 0, 0], [0.012, 0.09, 0.012]), 0xffffff); k.x(G.cone, mat([i * w * 0.22 + 0.01, -h * 0.34, 0.43 - Math.abs(i) * 0.02], 0, [0.01, 0.07, 0.01]), 0xffffff); }
  if (o.armor) g.add(tube((t) => { const s = Math.pow(Math.sin(PI * Math.pow(t * 0.5, 0.62)), 0.8); return [w * s * 1.12, h * s * 1.12, h * s * 1.05, 0]; }, 12, 14), mat([0, 0, 0.27], 0, [1, 1, 0.5]), skin(o.armor, undefined, (v) => (Math.floor(v.z * 14) % 2 ? o.armor : shade(o.armor, 0.75))));
  const extra = [];
  if (o.lure || o.photo) {
    const gl = new GB();
    if (o.lure) { g.add(G.cyl, dirMat([0, h * 0.8, 0.3], [0, 0.8, 1], 0.35, 0.008), c); gl.add(G.sph, mat([0, h * 0.8 + 0.22, 0.58], 0, 0.05), o.lure); }
    if (o.photo) for (let i = 0; i < 6; i++) for (const s of [1, -1]) gl.add(G.sph, mat([s * w * 0.8, -h * 0.45, 0.3 - i * 0.12], 0, 0.018), o.photo);
    extra.push(part(gl, 'glow', [0, 0, 0], M.glow));
  }
  return finish(k, 'swimS', extra);
}

function shark(o) {
  const c = o.c, fat = o.fat || 1, belly = o.belly ?? 0xe9eef0, fc = shade(c, 0.85), k = kit(o), g = k.g;
  const pat = o.spots !== undefined ? (v, n) => (n.y > -0.1 && hash2(Math.floor(v.x * 38), Math.floor(v.z * 16 + v.y * 11)) > 0.7 ? o.spots : c) : o.bars !== undefined ? (v, n) => (n.y > 0 && Math.sin(v.z * 46 + v.y * 20) > 0.45 ? o.bars : c) : null;
  k.s(tube((t) => { const s = t < 0.32 ? Math.pow(t / 0.32, 0.55) : 1 - Math.pow((t - 0.32) / 0.68, 1.5) * 0.87; const sn = clamp(t / 0.18, 0.35, 1); return [0.088 * fat * s, 0.092 * fat * s * sn, 0.08 * fat * s * (0.6 + sn * 0.4), t < 0.2 ? (0.2 - t) * -0.06 : 0]; }, o.tex ? 44 : 26, o.tex ? 26 : 16), mat([0, 0, 0.03], 0, [1, 1, 0.92]), skin(c, belly, pat, 0.12));
  if (o.goblin) g.add(G.cone4, mat([0, 0.03, 0.6], [H, 0, 0], [0.035, 0.3, 0.012]), c);
  if (o.saw) { g.add(G.box, mat([0, -0.01, 0.66], 0, [0.04, 0.012, 0.36]), c); for (let i = 0; i < 9; i++) for (const s of [1, -1]) g.add(G.cone, dirMat([s * 0.018, -0.01, 0.52 + i * 0.035], [s, 0, 0], 0.035, 0.006), 0xf0f0e0); }
  if (o.hammer) { g.add(G.sph, mat([0, 0, 0.47], 0, [0.2, 0.018, 0.05]), skin(c, belly, null, 0.1)); for (const s of [1, -1]) g.add(G.sph, mat([s * 0.195, 0, 0.47], 0, 0.014), 0x050505); }
  if (o.spiral) g.add(G.tor, mat([0, -0.075, 0.36], [0, H, 0], [0.04, 0.04, 0.1]), 0xf4f0e0);
  k.s(G.fin, mat([0, 0.085 * fat, 0.06], 0, [0.4, 0.17, 0.2]), fc);
  k.s(G.fin, mat([0, 0.05 * fat, -0.26], 0, [0.4, 0.045, 0.07]), fc);
  k.s(G.fin, mat([0, -0.045 * fat, -0.24], [0, 0, PI], [0.4, 0.04, 0.07]), fc);
  for (const s of [1, -1]) {
    k.s(G.fin, mat([s * 0.07 * fat, -0.045 * fat, 0.17], [0, 0, -s * (H + 0.45)], [0.4, 0.21, 0.13]), fc);
    k.s(G.fin, mat([s * 0.04 * fat, -0.045 * fat, -0.12], [0, 0, -s * (H + 0.6)], [0.4, 0.07, 0.07]), fc);
    if (!o.hammer) { k.x(G.sph, mat([s * 0.062 * fat, 0.012, 0.37], 0, 0.013), 0x050505); k.x(G.sph, mat([s * 0.066 * fat, 0.016, 0.373], 0, 0.004), 0xffffff); }
    if (!o.tex) for (let i = 0; i < 5; i++) g.add(G.box, mat([s * 0.084 * fat, -0.005, 0.24 - i * 0.022], [0, 0, s * 0.15], [0.004, 0.07 * fat, 0.005]), shade(c, 0.45));
  }
  if (o.jaws) { // 벌린 입: 잇몸, 아래턱, 이빨 두 줄
    k.x(G.sph, mat([0, -0.05 * fat, 0.385], [0.3, 0, 0], [0.058 * fat, 0.03 * fat, 0.07]), 0x5a1620);
    k.x(tube((t) => { const s = Math.pow(Math.sin(PI * Math.pow(t, 0.5) * 0.9), 0.7); return [0.055 * fat * s, 0.008 * fat * s, 0.022 * fat * s, 0]; }, 10, 12), mat([0, -0.082 * fat, 0.365], [0.42, 0, 0], [1, 1, 0.13]), 0xeef0f0);
    for (let i = -5; i <= 5; i++) { const a = i / 5, x = a * 0.05 * fat, z = 0.425 - a * a * 0.05; k.x(G.cone, mat([x, -0.047 * fat, z], [PI, 0, 0], [0.006 * fat, 0.026 * fat, 0.006 * fat]), 0xffffff); k.x(G.cone, mat([x * 0.92, -0.09 * fat + a * a * 0.012, z - 0.012], 0, [0.005 * fat, 0.02 * fat, 0.005 * fat]), 0xffffff); }
  } else {
    k.x(G.box, mat([0, -0.058 * fat, 0.37], [0.12, 0, 0], [0.075 * fat, 0.012, 0.09]), 0x301418);
    if (o.teeth) for (let i = -3; i <= 3; i++) k.x(G.cone, mat([i * 0.011 * fat, -0.07 * fat, 0.405 - Math.abs(i) * 0.012], [PI, 0, 0], [0.006, 0.03 * fat, 0.006]), 0xffffff);
  }
  const up = o.longTail ? 0.62 : 0.25;
  k.s(G.fin, mat([0, 0, -0.455], [-0.25, 0, 0], [0.4, up, 0.11]), fc); k.s(G.fin, mat([0, 0, -0.45], [0.35, 0, PI], [0.4, 0.13, 0.09]), fc);
  return finish(k, 'swim');
}

function whale(o) {
  const c = o.c, fat = o.fat || 1, belly = o.belly, fc = o.pecC ?? shade(c, 0.9), k = kit(o), g = k.g;
  const pat = o.patch ? (v, n) => ((Math.abs(v.x) > 0.06 && v.y > 0.02 && v.y < 0.07 && v.z > 0.27 && v.z < 0.37) || (v.y > 0.06 && v.z < -0.02 && v.z > -0.14 && Math.abs(v.x) > 0.03) ? 0xf4f4f4 : c) : o.spots !== undefined ? (v, n) => (n.y > -0.2 && hash2(Math.floor(v.x * 44), Math.floor(v.z * 30 + v.y * 20)) > 0.72 ? o.spots : c) : o.throat ? (v, n) => (n.y < -0.3 && v.z > 0.05 && Math.sin(v.x * 260) > 0.3 ? shade(belly, 0.7) : c) : null;
  k.s(tube((t) => { const s = o.boxHead ? (t < 0.04 ? Math.pow(t / 0.04, 0.3) * 0.9 : t < 0.42 ? 0.9 + (t - 0.04) * 0.26 : 1 - Math.pow((t - 0.42) / 0.58, 1.25) * 0.9) : (t < 0.2 ? Math.pow(t / 0.2, 0.5) : t < 0.42 ? 1 : 1 - Math.pow((t - 0.42) / 0.58, 1.3) * 0.9); return [0.118 * fat * s, 0.115 * fat * s, 0.125 * fat * s, 0]; }, o.tex ? 44 : 30, o.tex ? 26 : 18), mat([0, 0, 0.03], 0, [1, 1, 0.92]), skin(c, belly, pat, 0.1));
  if (o.beak) k.s(G.cone, mat([0, -0.015, 0.5], [H, 0, 0], [0.032, 0.14, 0.026]), skin(c, belly, null, 0.05));
  if (o.tusk) k.x(G.cone, mat([0.02, 0, 0.74], [H, 0, 0], [0.01, 0.52, 0.01]), 0xf4f0e0);
  if (o.dorsal !== 0) k.s(G.fin, mat([0, 0.1 * fat, -0.1], 0, [0.4, o.dorsal ?? 0.07, 0.12]), shade(c, 0.9));
  if (o.knobs) for (let i = 0; i < 22; i++) { const a = hash2(i, 3) * 1.6 - 0.8, z = 0.3 + hash2(i, 9) * 0.17; k.s(G.sph, mat([Math.sin(a) * 0.1 * fat * (1 - (z - 0.3) * 2.2), 0.02 + Math.cos(a) * 0.09 * fat * (1 - (z - 0.3) * 2.2), z], 0, 0.008), c); }
  for (const s of [1, -1]) {
    k.s(G.fin, mat([s * 0.1 * fat, -0.07 * fat, 0.2], [0, 0, -s * (H + 0.55)], [0.4, o.pec ?? 0.16, 0.085]), fc);
    k.x(G.sph, mat([s * 0.108 * fat, -0.01, 0.34], 0, 0.011), 0x050505);
    if (o.whisk) g.add(G.cyl, dirMat([s * 0.04, -0.03, 0.47], [s, -0.2, 0.3], 0.1, 0.004), 0xffffff);
    k.s(G.fin, mat([0, 0, -0.47], [0, 0, -s * H], [0.4, 0.2 * (o.fluke ?? 1), 0.13]), shade(c, 0.9));
  }
  return finish(k, 'swimV');
}

function ray(o) {
  const c = o.c, span = o.span ?? 0.5, g = new GB();
  const pat = o.spots !== undefined ? (v, n) => (n.y > 0 && hash2(Math.floor(v.x * 22), Math.floor(v.z * 22)) > 0.76 ? o.spots : c) : null;
  g.add(tube((t) => { const b = Math.pow(Math.sin(PI * Math.pow(t, 0.8)), 0.7), wing = t < 0.42 ? Math.pow(t / 0.42, 1.25) : Math.pow(Math.max(0, 1 - (t - 0.42) / 0.58), 1.7); return [0.06 * b + span * wing, 0.055 * b, 0.035 * b, 0]; }, 30, 24), mat([0, 0, 0.06], 0, [1, 1, 0.72]), skin(c, o.belly ?? 0xf0f0f0, pat, 0.12));
  g.add(G.cone, mat([0, 0, -0.6], [-H, 0, 0], [0.012, 0.65, 0.012]), shade(c, 0.8));
  for (const s of [1, -1]) if (o.manta) g.add(G.sph, mat([s * 0.075, -0.01, 0.43], [0, s * 0.3, 0], [0.018, 0.035, 0.08]), c);
  eye(g, o.manta ? 0.1 : 0.05, 0.04, 0.3, 0.014);
  return { anim: 'swim', amp: 0.05, parts: [part(g, 'body', [0, 0, 0], 'flap')] };
}

function turtle(o) {
  const g = new GB();
  g.add(tube((t) => { const s = Math.pow(Math.sin(PI * t), 0.55); return [0.29 * s, 0.17 * s, 0.045 * s, 0]; }, 22, 20), mat([0, 0, 0], 0, [1, 1, 0.8]), (v, n) => { if (n.y < -0.2) return 0xd8d2a0; const k = hash2(Math.floor(v.x * 9 + 20), Math.floor(v.z * 9 + 20)), e = Math.abs(((v.x * 9) % 1 + 1) % 1 - 0.5) > 0.42 || Math.abs(((v.z * 9) % 1 + 1) % 1 - 0.5) > 0.42; return e ? shade(o.c2, 0.5) : k > 0.5 ? o.c : o.c2; });
  g.add(tube((t) => { const s = Math.pow(Math.sin(PI * Math.pow(t, 0.6)), 0.7); return [0.06 * s, 0.055 * s, 0.05 * s, 0]; }, 12, 12), mat([0, 0.02, 0.47], 0, [1, 1, 0.26]), skin(o.skin, 0xd8d2a0, (v) => (hash2(Math.floor(v.x * 60), Math.floor(v.z * 60)) > 0.5 ? o.skin : shade(o.skin, 0.6)), 0.1));
  eye(g, 0.045, 0.04, 0.52, 0.013);
  for (const s of [1, -1]) g.add(G.fin, mat([s * 0.2, -0.01, -0.3], [0, 0, -s * (H + 0.2)], [0.4, 0.16, 0.12]), o.skin);
  const wing = (s) => { const w = new GB(); w.add(G.fin, mat([0, 0, 0], [0, 0, -s * H], [0.4, 0.44, 0.17]), skin(o.skin, undefined, (v) => (hash2(Math.floor(v.x * 40), Math.floor(v.z * 40)) > 0.5 ? o.skin : shade(o.skin, 0.6)), 0.1)); return w; };
  return { anim: 'swim', parts: [part(g, 'body'), part(wing(1), 'wingR', [0.22, 0, 0.2]), part(wing(-1), 'wingL', [-0.22, 0, 0.2])] };
}

function reptile(o) {
  const c = o.c, nl = o.neck ?? 0.35, belly = o.belly ?? 0xd9d4b8, hs = o.head ?? 1, k = kit(o), g = k.g, sk = skin(c, belly, (v, n) => (n.y > 0.2 && noise2(v.x * 30, v.z * 30, 7) > 0.62 ? shade(c, 0.6) : c), 0.14), hi = o.tex ? 1.5 : 1;
  k.s(tube((t) => { const s = t < 0.3 ? Math.pow(Math.sin(H * t / 0.3), 0.8) : 1 - Math.pow((t - 0.3) / 0.7, 1.1) * 0.93; return [0.12 * s, 0.1 * s, 0.11 * s, 0]; }, 26 * hi, 16 * hi), mat([0, 0, -0.14], 0, [1, 1, 0.78]), sk);
  k.s(tube((t) => { const s = 1 - t * 0.45; return [0.06 * s * (1 + hs * 0.15), 0.055 * s * (1 + hs * 0.15), 0.055 * s, 0]; }, 10, 12), mat([0, 0.005, 0.15 + nl / 2], [0, PI, 0], [1, 1, nl + 0.14]), sk);
  const hz = 0.2 + nl, hl = 0.22 * hs;
  k.s(tube((t) => { const s = Math.pow(Math.sin(PI * Math.pow(1 - t, 0.5) * 0.9 + 0.1), 0.7); return [0.045 * hs * s, 0.03 * hs * s, 0.012 * hs * s, 0]; }, 12, 12), mat([0, 0.012 * hs, hz + hl * 0.35], 0, [1, 1, hl]), sk);
  k.s(tube((t) => { const s = Math.pow(Math.sin(PI * Math.pow(1 - t, 0.5) * 0.9 + 0.1), 0.7); return [0.04 * hs * s, 0.008 * hs * s, 0.022 * hs * s, 0]; }, 12, 12), mat([0, -0.012 * hs, hz + hl * 0.32], [0.16, 0, 0], [1, 1, hl * 0.95]), skin(belly, undefined, null, 0.1));
  eye(k.dt, 0.034 * hs, 0.028 * hs, hz + hl * 0.05, 0.011 * hs, o.eyeC ?? 0xffe04a);
  if (o.tex) k.x(G.sph, mat([0, 0, hz + hl * 0.3], [0.08, 0, 0], [0.03 * hs, 0.008 * hs, hl * 0.42]), 0x6a1a22);
  if (o.teeth) for (let i = 0; i < 7; i++) for (const s of [1, -1]) { const z = hz + hl * (0.2 + i * 0.09), x = s * 0.03 * hs * (1 - i * 0.1); k.x(G.cone, mat([x, -0.002 * hs, z], [PI, 0, 0], [0.005 * hs, 0.03 * hs, 0.005 * hs]), 0xffffff); k.x(G.cone, mat([x * 0.9, -0.022 * hs - i * 0.004 * hs, z], 0, [0.004 * hs, 0.025 * hs, 0.004 * hs]), 0xffffff); }
  for (const s of [1, -1]) k.s(G.fin, mat([s * 0.09, -0.05, -0.2], [0, 0, -s * (H + 0.5)], [0.4, 0.22, 0.1]), shade(c, 0.85));
  if (o.tailFin) { k.s(G.fin, mat([0, 0, -0.5], 0, [0.4, 0.13, 0.16]), shade(c, 0.85)); k.s(G.fin, mat([0, 0, -0.5], [0, 0, PI], [0.4, 0.08, 0.13]), shade(c, 0.85)); }
  if (o.ridge) for (let i = 0; i < 12; i++) k.s(G.cone4, mat([0, 0.09 - i * 0.005, 0.05 - i * 0.045], 0, [0.012, 0.035, 0.02]), shade(c, 0.6));
  const wc = o.tex ? o.tex.top : shade(c, 0.85), wing = (s) => { const w = new GB(); w.add(G.fin, mat([0, 0, 0], [0, 0, -s * (H + 0.3)], [0.4, 0.3, 0.12]), wc); return w; };
  return finish(k, 'swim', [part(wing(1), 'wingR', [0.1, -0.04, 0.02]), part(wing(-1), 'wingL', [-0.1, -0.04, 0.02])]);
}

// ---------- 육지 동물 ----------
const pw = (a, b) => Math.pow(Math.max(0, a), b);
function legPart(gb, x, y, z, ph) { return { geo: gb.build(), m: M.litDS, p: [x, y, z], role: 'leg', ph }; }
// 두 발로 걷는 육식 공룡
function theropod(o) {
  const c = o.c, belly = o.belly, k = kit(o), sk = skin(c, belly, null, 0.2), hs = o.head ?? 1, hy = 0.36;
  k.s(tube((t) => {
    const r = t < 0.04 ? Math.pow(t / 0.04, 0.6) * 0.62 : t < 0.17 ? 0.62 + Math.sin((t - 0.04) / 0.13 * PI) * 0.22 * hs : t < 0.24 ? 0.55 : t < 0.5 ? 0.55 + Math.sin((t - 0.24) / 0.26 * PI) * 0.45 : Math.max(0.02, 0.55 * pw(1 - (t - 0.5) / 0.5, 1.15));
    const yc = t < 0.2 ? hy + 0.13 - (t < 0.05 ? (0.05 - t) * 0.3 : 0) : t < 0.34 ? hy + 0.13 - (t - 0.2) / 0.14 * 0.11 : hy + 0.02 + (t - 0.34) * 0.03;
    return [0.078 * r, 0.1 * r * (t < 0.17 ? 0.8 : 1), 0.1 * r * (t < 0.17 ? 0.45 : 1), yc];
  }, 48, 22), mat(), sk);
  const hz = 0.42, hY = hy + 0.13;
  k.s(tube((t) => { const s = Math.pow(Math.sin(PI * Math.pow(t, 0.5) * 0.92), 0.7); return [0.036 * hs * s, 0.008 * s, 0.03 * hs * s, 0]; }, 12, 12), mat([0, hY - 0.047, hz], [0.38, 0, 0], [1, 1, 0.17]), skin(belly ?? c, undefined, null, 0.1)); // 아래턱
  k.x(G.sph, mat([0, hY - 0.03, hz], [0.2, 0, 0], [0.03 * hs, 0.012, 0.075]), 0x6a1a22);
  for (let i = 0; i < 9; i++) for (const s of [1, -1]) { const z = hz - 0.06 + i * 0.016, x = s * 0.03 * hs * (1 - Math.pow(i / 9, 3) * 0.7); k.x(G.cone, mat([x, hY - 0.03, z], [PI, 0, 0], [0.004, 0.022 + (i % 3) * 0.004, 0.004]), 0xfff6e0); k.x(G.cone, mat([x * 0.9, hY - 0.058 - i * 0.004, z - 0.004], 0, [0.0035, 0.016, 0.0035]), 0xfff6e0); }
  eye(k.dt, 0.035 * hs, hY + 0.035, hz - 0.035, 0.009, 0xffb02a);
  for (const s of [1, -1]) { k.s(G.sph, mat([s * 0.03 * hs, hY + 0.05, hz - 0.03], 0, [0.012, 0.01, 0.03]), shade(c, 0.8)); k.s(G.cone, dirMat([s * 0.045, hy - 0.01, 0.2], [s * 0.3, -1, 0.5], 0.07, 0.012), sk); k.x(G.cone, dirMat([s * 0.058, hy - 0.07, 0.235], [0, -1, 0.6], 0.02, 0.004), 0x1a1612); }
  if (o.spine) for (let i = 0; i < 16; i++) k.s(G.cone4, mat([0, hy + 0.105 - Math.abs(i - 5) * 0.004, 0.1 - i * 0.035], 0, [0.006, 0.02, 0.012]), shade(c, 0.6));
  const leg = () => { const l = new GB(), lc = skin(k.T ? k.T.top : c, undefined, (v) => (noise2(v.x * 90, v.y * 60, 3) > 0.6 ? shade(k.T ? k.T.top : c, 0.6) : (k.T ? k.T.top : c)), 0.22);
    l.add(tube((t) => { const r = Math.pow(Math.sin(PI * Math.pow(t, 0.8) * 0.95 + 0.05), 0.7); return [0.034 * r, 0.06 * r, 0.06 * r, 0]; }, 14, 14), mat([0, -0.075, 0.012], [H - 0.3, 0, 0], [1, 1, 0.2]), lc); // 허벅지
    l.add(tube((t) => { const r = 0.6 + Math.sin(t * PI) * 0.4; return [0.02 * r, 0.026 * r, 0.026 * r, 0]; }, 10, 12), mat([0, -0.21, 0.005], [H + 0.5, 0, 0], [1, 1, 0.16]), lc); // 정강이
    l.add(G.cyl, dirMat([0, -0.27, -0.03], [0, -1, 0.42], 0.085, 0.015), lc);
    for (let i = -1; i <= 1; i++) { l.add(G.cone, dirMat([i * 0.012, -0.345, 0], [i * 0.35, -0.1, 1], 0.08, 0.014), lc); l.add(G.cone, dirMat([i * 0.038, -0.352, 0.072], [i * 0.3, -0.5, 1], 0.024, 0.006), 0x1a1612); }
    return l; };
  return finish(k, 'swim', [legPart(leg(), 0.06, hy, -0.03, 0), legPart(leg(), -0.06, hy, -0.03, PI)], { stride: 0.55, amp: 0.02 });
}
// 네 발 동물: 용각류(sauro), 각룡(trike), 매머드(mam)
function quad(o) {
  const c = o.c, belly = o.belly, k = kit(o), sk = skin(c, belly, null, 0.2), ty = o.type, hy = o.hip ?? 0.26;
  if (ty === 'sauro') k.s(tube((t) => {
    const r = t < 0.03 ? Math.pow(t / 0.03, 0.6) * 0.3 : t < 0.07 ? 0.32 : t < 0.36 ? 0.24 + (t - 0.07) / 0.29 * 0.4 : t < 0.6 ? 0.64 + Math.sin((t - 0.36) / 0.24 * PI) * 0.36 : Math.max(0.02, 0.62 * pw(1 - (t - 0.6) / 0.4, 1.3));
    const yc = t < 0.36 ? hy + 0.08 + pw(1 - t / 0.36, 0.8) * 0.5 : t < 0.6 ? hy + 0.08 : hy + 0.08 - (t - 0.6) * 0.22;
    return [0.085 * r, 0.1 * r, 0.1 * r, yc];
  }, 56, 22), mat(), sk);
  else if (ty === 'trike') k.s(tube((t) => {
    const r = t < 0.05 ? Math.pow(t / 0.05, 0.7) * 0.4 : t < 0.26 ? 0.4 + Math.sin((t - 0.05) / 0.21 * H) * 0.32 : t < 0.7 ? 0.72 + Math.sin((t - 0.26) / 0.44 * PI) * 0.3 : Math.max(0.02, 0.72 * pw(1 - (t - 0.7) / 0.3, 1.2));
    return [0.1 * r, 0.115 * r, 0.11 * r, t < 0.26 ? hy + 0.01 - (0.26 - t) * 0.22 : hy + 0.04 - Math.max(0, t - 0.7) * 0.25];
  }, 44, 22), mat(), sk);
  else k.s(tube((t) => {
    const r = t < 0.06 ? Math.pow(t / 0.06, 0.5) * 0.8 : t < 0.3 ? 0.8 + Math.sin((t - 0.06) / 0.24 * PI) * 0.12 : t < 0.9 ? 0.86 + Math.sin((t - 0.3) / 0.6 * PI) * 0.14 : Math.max(0.02, 0.86 * pw(1 - (t - 0.9) / 0.1, 0.6));
    return [0.115 * r, 0.14 * r, 0.13 * r, hy + 0.12 + (t < 0.3 ? Math.sin(t / 0.3 * H) * 0.05 + 0.0 : 0.05 - (t - 0.3) * 0.11)];
  }, 40, 22), mat([0, 0, 0], 0, [1, 1, 0.72]), sk);
  if (ty === 'sauro') { eye(k.dt, 0.022, hy + 0.6, 0.47, 0.006, 0x1a1a10); }
  if (ty === 'trike') {
    const hY = hy - 0.04;
    k.s(G.sphHi, mat([0, hY + 0.12, 0.262], [-0.55, 0, 0], [0.15, 0.13, 0.018]), sk); // 프릴
    for (let i = 0; i < 11; i++) { const a = (i / 10 - 0.5) * 2.6; k.s(G.cone, dirMat([Math.sin(a) * 0.125, hY + 0.2 + Math.cos(a) * 0.075 - 0.07, 0.215 - Math.cos(a) * 0.04], [Math.sin(a), Math.cos(a) * 0.8, -0.5], 0.025, 0.012), shade(c, 0.7)); }
    for (const s of [1, -1]) k.x(G.cone, dirMat([s * 0.045, hY + 0.085, 0.35], [s * 0.18, 0.5, 1], 0.2, 0.015), 0xe8dcc0);
    k.x(G.cone, dirMat([0, hY + 0.03, 0.455], [0, 1, 0.5], 0.05, 0.012), 0xe8dcc0);
    k.x(G.cone, mat([0, hY - 0.035, 0.5], [H + 0.5, 0, 0], [0.02, 0.05, 0.03]), 0x3a3226); // 부리
    eye(k.dt, 0.05, hY + 0.04, 0.4, 0.008, 0x1a1a10);
  }
  if (ty === 'mam') {
    const hY = hy + 0.2, hz = 0.33;
    let p = [0, hY - 0.06, hz + 0.01]; for (let q = 0; q < 7; q++) { const d = [0, -1 + q * 0.06, 0.28 - q * 0.02 + (q > 4 ? (q - 4) * 0.35 : 0)], dl = Math.hypot(...d), r = 0.036 - q * 0.0038; k.s(q < 6 ? G.cyl : G.cone, dirMat(p, d, 0.062, r), sk); p = [0, p[1] + d[1] / dl * 0.058, p[2] + d[2] / dl * 0.058]; } // 코
    for (const s of [1, -1]) { let t = [s * 0.045, hY - 0.09, hz + 0.02]; for (let q = 0; q < 7; q++) { const d = [s * (0.25 - q * 0.11), -0.75 + q * 0.33, 1 - q * 0.08], dl = Math.hypot(...d); k.x(q < 6 ? G.cyl : G.cone, dirMat(t, d, 0.062, 0.015 - q * 0.0017), 0xf2ead2); t = [t[0] + d[0] / dl * 0.058, t[1] + d[1] / dl * 0.058, t[2] + d[2] / dl * 0.058]; } // 상아
      k.s(G.sph, mat([s * 0.105, hY - 0.01, hz - 0.09], [0, 0, s * 0.3], [0.012, 0.05, 0.04]), sk); }
    k.s(G.sphHi, mat([0, hY + 0.055, hz - 0.08], 0, [0.075, 0.07, 0.08]), sk); // 정수리 혹
    eye(k.dt, 0.085, hY - 0.005, hz - 0.01, 0.008, 0x1a1008);
    for (let i = 0; i < 46; i++) { const z = 0.3 - hash2(i, 1) * 0.62, s = i % 2 ? 1 : -1; k.s(G.cone, mat([s * (0.06 + hash2(i, 2) * 0.05), hy + 0.01 + hash2(i, 5) * 0.03, z], [PI, 0, 0], [0.012, 0.06 + hash2(i, 3) * 0.05, 0.012]), sk); } // 늘어진 털
  }
  const L = hy, leg = (front) => { const l = new GB(), lc = skin(k.T ? k.T.top : c, undefined, null, 0.22), rr = (o.leg ?? 0.035);
    l.add(tube((t) => { const r = t < 0.06 ? 1.15 : t < 0.14 ? 1.15 - (t - 0.06) * 4.5 : t < 0.45 ? 0.78 + Math.sin((t - 0.14) / 0.31 * PI) * 0.1 : 0.82 + (t - 0.45) * 1.25; return [rr * r, rr * r * 1.15, rr * r * 1.15, 0]; }, 16, 14), mat([0, -L * 0.48, front ? 0.004 : -0.004], [H, 0, 0], [1, 1, L * 1.04]), lc);
    for (let i = -1; i <= 1; i++) l.add(G.sph, mat([i * rr * 0.62, -L * 0.975, rr * 1.0], 0, [rr * 0.27, L * 0.035, rr * 0.22]), 0x2a241c);
    return l; };
  const fz = o.fz ?? 0.14, bz = o.bz ?? -0.1, lw = o.lw ?? 0.065;
  return finish(k, 'swim', [legPart(leg(1), lw, hy, fz, 0), legPart(leg(1), -lw, hy, fz, PI), legPart(leg(0), lw, hy, bz, PI), legPart(leg(0), -lw, hy, bz, 0)], { stride: o.stride ?? 0.32, amp: ty === 'mam' ? 0.004 : 0.016 });
}

function jelly(o) {
  const g = new GB(), t = new GB(), m = o.glow ? M.glow : M.ghost, c2 = o.c2 ?? o.c;
  g.add(G.dome, mat([0, 0, 0], 0, [0.5, 0.38, 0.5]), (v) => (v.y > 0.25 ? shade(o.c, 1.1) : o.c));
  g.add(G.dome, mat([0, -0.03, 0], 0, [0.34, 0.2, 0.34]), c2);
  for (let i = 0; i < 20; i++) { const a = i / 20 * PI * 2; g.add(G.sph, mat([Math.cos(a) * 0.49, 0.01, Math.sin(a) * 0.49], 0, [0.07, 0.035, 0.07]), o.c); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + 0.4; g.add(G.tor, mat([Math.cos(a) * 0.15, 0.12, Math.sin(a) * 0.15], [H, 0, a], [0.09, 0.09, 0.3]), c2); }
  const n = (o.n ?? 8) * 2, L = o.len ?? 1.2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2, l = L * (0.5 + hash2(i, 7) * 0.5);
    t.add(G.cone, mat([Math.cos(a) * 0.46, -l / 2, Math.sin(a) * 0.46], [PI, 0, 0], [0.012, l, 0.012]), c2);
  }
  for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2, l = L * 0.55; let p = [Math.cos(a) * 0.08, -0.02, Math.sin(a) * 0.08]; for (let k = 0; k < 3; k++) { const d = [Math.cos(a + k) * 0.25, -1, Math.sin(a + k) * 0.25], dl = Math.hypot(...d); t.add(k < 2 ? G.cyl : G.cone, dirMat(p, d, l / 3, 0.05 - k * 0.014), shade(c2, 1.1)); p = [p[0] + d[0] / dl * l / 3, p[1] + d[1] / dl * l / 3, p[2] + d[2] / dl * l / 3]; } }
  return { anim: 'jelly', parts: [part(g, 'body', [0, 0, 0], m), part(t, 'tail', [0, 0, 0], m)] };
}

function squid(o) {
  const c = o.c, g = new GB(), t = new GB(), L = o.arm ?? 0.5, sp = o.spread ?? 0.12, c2 = o.c2 ?? shade(c, 1.1);
  const sk = skin(c, o.belly, (v) => (noise2(v.x * 60, v.z * 60 + v.y * 40, 4) > 0.66 ? shade(c, 0.6) : c), 0.18);
  if (o.shell) {
    g.add(G.sphHi, mat([0, 0.05, 0.1], 0, [0.16, 0.4, 0.4]), (v) => (Math.floor((Math.atan2(v.y - 0.05, v.z - 0.1) + PI) * 3.2) % 2 ? o.shell : 0xf5efe0));
    g.add(G.sph, mat([0, -0.12, -0.25], 0, [0.12, 0.14, 0.16]), c);
  } else if (o.cone) {
    g.add(G.cone, mat([0, 0, 0.12], [H, 0, 0], [0.085, 0.76, 0.085]), (v) => (Math.floor((v.z + 0.5) * 14) % 2 ? o.cone : 0xe8dcc0));
    g.add(G.sph, mat([0, 0, -0.27], 0, [0.075, 0.07, 0.08]), c);
  } else if (o.octo) {
    g.add(tube((q) => { const s = Math.pow(Math.sin(PI * Math.pow(q, 0.7)), 0.6); return [0.19 * s, 0.2 * s, 0.17 * s, 0]; }, 16, 16), mat([0, 0.04, 0.13], 0, [1, 1, 0.5]), sk);
    g.add(G.sphHi, mat([0, 0, -0.14], 0, [0.13, 0.11, 0.13]), sk);
  } else {
    g.add(tube((q) => { const s = Math.pow(Math.sin(PI * Math.pow(q, 0.5) * 0.9), 0.85); return [0.1 * s, 0.1 * s, 0.1 * s, 0]; }, 20, 16), mat([0, 0, 0.16], 0, [1, 1, 0.68]), sk);
    g.add(G.sphHi, mat([0, 0, -0.23], 0, [0.085, 0.08, 0.1]), sk);
    for (const s of [1, -1]) g.add(G.fin, mat([s * 0.03, 0, 0.36], [0, 0, -s * H], [0.4, 0.16, 0.22]), c2);
  }
  eye(g, o.octo ? 0.105 : 0.07, 0.03, o.octo ? -0.16 : -0.22, o.eye ?? 0.035, o.eyeC ?? 0x111111);
  for (const s of [1, -1]) if (o.ears) g.add(G.sph, mat([s * 0.2, 0.2, 0.15], [0, 0, s * 0.6], [0.12, 0.02, 0.09]), c);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2 + 0.2, ca = Math.cos(a), sa = Math.sin(a), long = i % 4 === 0 && !o.octo && !o.shell, len = L * (long ? 1.6 : 1);
    let p = [ca * 0.05, sa * 0.05, 0];
    for (let k = 0; k < 3; k++) {
      const b = o.octo ? k * 0.9 : k * 0.15, d = [ca * sp * (1 + b * 1.6), sa * sp * (1 + b * 1.6), -1 + b * 0.55], dl = Math.hypot(...d), r = 0.028 * (1 - k * 0.3) * (o.octo ? 1.3 : 1);
      t.add(k < 2 ? G.cyl : G.cone, dirMat(p, d, len / 3 * 1.04, r), c2);
      p = [p[0] + d[0] / dl * len / 3, p[1] + d[1] / dl * len / 3, p[2] + d[2] / dl * len / 3];
    }
    if (long) t.add(G.sph, mat(p, 0, [0.03, 0.03, 0.07]), c2);
  }
  const parts = [part(g, 'body'), part(t, 'tail', [0, 0, -0.3])];
  if (o.glow) { const gl = new GB(); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; gl.add(G.sph, mat([Math.cos(a) * sp * L, Math.sin(a) * sp * L, -0.3 - L * 0.95], 0, 0.02), o.glow); gl.add(G.sph, mat([Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0.1], 0, 0.012), o.glow); } parts.push(part(gl, 'glow', [0, 0, 0], M.glow)); }
  return { anim: 'squid', parts };
}

function serpent(o) {
  const n = o.n ?? 10, r0 = o.r ?? 0.035, tall = o.tall ?? 1, hs = o.headS ?? 1.25, js = o.jaw ?? 1, g = new GB();
  const pat = o.stripes !== undefined ? (v) => (Math.floor((v.z + 0.5) * n * 1.3) % 2 ? o.stripes : o.c) : null, sk = skin(o.c, o.belly, pat, 0.16);
  const rad = (t) => (t < 0.03 ? Math.pow(t / 0.03, 0.5) * 0.8 * hs : t < 0.1 ? hs * (0.8 + 0.2 * Math.sin((t - 0.03) / 0.07 * PI)) : Math.max(0.03, 1 - 0.9 * Math.pow((t - 0.1) / 0.9, 1.7)));
  g.add(tube((t) => { const s = rad(t), hd = t < 0.1; return [r0 * s, r0 * s * (hd ? 0.75 : tall), r0 * s * (hd ? 0.35 : tall), 0]; }, 56, 12), mat(), sk);
  const r = r0 * hs, hl = 0.09;
  g.add(tube((t) => { const s = Math.pow(Math.sin(PI * Math.pow(t, 0.45) * 0.92), 0.7); return [r * 0.85 * js * s, r * 0.12 * s, r * 0.4 * js * s, 0]; }, 10, 10), mat([0, -r * 0.4 * js, 0.5 - hl * 0.5], [o.gape ?? 0.25, 0, 0], [1, 1, hl * 1.05]), skin(o.belly ?? shade(o.c, 1.2), undefined, null, 0.1));
  eye(g, r * 0.62, r * 0.4, 0.5 - hl * 0.45, r * 0.17, o.eyeGlow ? 0x200000 : 0xd9c83a);
  for (const s of [1, -1]) {
    if (o.horns) { g.add(G.cone, dirMat([s * r * 0.5, r * 0.5, 0.5 - hl], [s * 0.5, 1, -1.2], r * 3, r * 0.22), o.horns); g.add(G.cone, dirMat([s * r * 0.8, 0, 0.5 - hl], [s * 1, 0.2, -1], r * 1.9, r * 0.15), o.horns); g.add(G.cone, dirMat([s * r * 0.3, -r * 0.5, 0.5 - hl * 0.3], [s * 0.3, -1, 0.3], r * 1.2, r * 0.06), o.horns); }
    if (o.teeth) for (let k = 0; k < 6; k++) { const z = 0.5 - hl * (0.12 + k * 0.13), x = s * r * (0.25 + k * 0.08); g.add(G.cone, mat([x, -r * 0.2, z], [PI, 0, 0], [r * 0.05, r * 0.42, r * 0.05]), 0xffffff); g.add(G.cone, mat([x * 0.9, -r * (0.5 + k * 0.05) * js, z], 0, [r * 0.045, r * 0.36, r * 0.045]), 0xffffff); }
  }
  for (let i = 1; i < n * 2; i++) {
    const t = 0.1 + (i / (n * 2)) * 0.88, rr = r0 * rad(t) * tall, z = 0.5 - t;
    if (o.crest) g.add(G.fin, mat([0, rr * 0.85, z], 0, [0.35, r0 * 1.8 * (o.crestH ?? 1) * (1 - t * 0.4), 0.5 / n * 1.25]), o.crest);
    if (o.plates && i % 2) g.add(G.cone4, mat([0, rr, z], 0, [r0 * 0.3, r0 * 1.6 * (1 - t * 0.5), 0.3 / n]), o.plates);
  }
  const parts = [part(g, 'body', [0, 0, 0], 'snake')];
  if (o.glow) {
    const gl = new GB();
    for (const s of [1, -1]) { gl.add(G.sph, mat([s * r * 0.68, r * 0.4, 0.5 - hl * 0.42], 0, r * 0.14), o.eyeGlow ?? o.glow); for (let i = 1; i < n; i++) { const t = 0.1 + (i / n) * 0.85; gl.add(G.sph, mat([s * r0 * rad(t) * 0.97, 0, 0.5 - t], 0, [r0 * 0.08, r0 * 0.2, 0.012]), o.glow); } }
    parts.push(part(gl, 'glow', [0, 0, 0], 'snakeG'));
  }
  return { anim: 'swim', parts, amp: o.amp ?? 0.06 };
}

function crab(o) {
  const c = o.c, g = new GB();
  if (o.long) { // 바닷가재류
    g.add(G.sph, mat([0, 0.06, 0.1], 0, [0.1, 0.09, 0.25]), c);
    for (let i = 0; i < 4; i++) g.add(G.sph, mat([0, 0.05, -0.15 - i * 0.09], 0, [0.085 - i * 0.008, 0.06, 0.07]), c);
    g.add(G.cone4, mat([0, 0.04, -0.52], [H, 0, 0], [0.12, 0.12, 0.015]), c);
    for (const s of [1, -1]) g.add(G.cyl, dirMat([s * 0.03, 0.1, 0.32], [s * 0.4, 0.4, 1], 0.6, 0.006), c);
  } else if (o.iso) {
    g.add(G.sphHi, mat([0, 0.08, 0], 0, [0.2, 0.11, 0.45]), (v) => (Math.floor((v.z + 0.5) * 9) % 2 ? c : o.c2));
    for (const s of [1, -1]) g.add(G.cyl, dirMat([s * 0.06, 0.08, 0.4], [s * 0.6, 0.1, 1], 0.3, 0.006), c);
  } else g.add(G.sph, mat([0, o.spider ? 0.35 : 0.1, 0], 0, o.spider ? [0.14, 0.09, 0.14] : [0.3, 0.11, 0.2]), c, { belly: o.belly });
  const by = o.spider ? 0.35 : 0.1, bw = o.long || o.iso ? 0.08 : o.spider ? 0.12 : 0.25, ll = o.spider ? 0.75 : o.iso ? 0.12 : 0.22;
  for (let i = 0; i < 4; i++) for (const s of [1, -1]) {
    const z = (o.long ? 0.22 : 0.12) - i * (o.iso ? 0.14 : 0.08), kx = s * (bw + ll * 0.7), ky = by + ll * (o.spider ? 0.5 : 0.3);
    g.add(G.cyl, dirMat([s * bw, by, z], [s * 0.7, o.spider ? 0.5 : 0.3, (1.5 - i) * 0.15], ll, 0.012), c);
    g.add(G.cone, dirMat([kx, ky, z + (1.5 - i) * 0.03], [s * 0.3, -1, (1.5 - i) * 0.1], ky, 0.012), c);
  }
  if (!o.iso) for (const s of [1, -1]) {
    g.add(G.cyl, dirMat([s * bw * 0.8, by, 0.15], [s * 0.5, 0.2, 1], 0.22, 0.02), c);
    g.add(G.sph, mat([s * (bw * 0.8 + 0.11), by + 0.05, 0.4], 0, o.spider ? [0.03, 0.03, 0.08] : [0.06, 0.05, 0.1]), o.claw ?? c);
    g.add(G.sph, mat([s * 0.06, by + 0.1, o.long ? 0.34 : 0.17], 0, 0.02), 0x050505);
  }
  return { anim: 'none', parts: [part(g, 'body')] };
}

function star(o) {
  const g = new GB();
  if (o.urchin) {
    g.add(G.sph, mat([0, 0.3, 0], 0, 0.28), o.c);
    for (let i = 0; i < 26; i++) { const a = hash2(i, 1) * PI * 2, e = hash2(i, 2) * 1.3; g.add(G.cone, dirMat([0, 0.3, 0], [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], 0.75, 0.018), o.c2 ?? o.c); }
  } else if (o.cuke) {
    g.add(G.sphHi, mat([0, 0.12, 0], 0, [0.13, 0.12, 0.5]), o.c);
    for (let i = 0; i < 8; i++) g.add(G.cone, mat([(i % 2 ? 1 : -1) * 0.06, o.pig ? 0 : 0.22, 0.35 - i * 0.1], [o.pig ? PI : 0, 0, 0], [0.025, 0.1, 0.025]), o.c2 ?? o.c);
    if (o.pig) for (const s of [1, -1]) g.add(G.cone, dirMat([s * 0.05, 0.2, 0.4], [s * 0.4, 1, 0.4], 0.25, 0.012), o.c2);
  } else {
    g.add(G.sph, mat([0, 0.05, 0], 0, [0.16, 0.06, 0.16]), o.c);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; g.add(G.cone, mat([Math.sin(a) * 0.3, 0.04, Math.cos(a) * 0.3], [H, a, 0], [0.11, 0.5, 0.05], 'YXZ'), o.c); }
  }
  return { anim: 'none', parts: [part(g, 'body')] };
}

function seahorse(o) {
  const c = o.c, g = new GB();
  g.add(G.sph, mat([0, 0, 0], 0, [0.1, 0.26, 0.13]), c, { belly: o.belly });
  g.add(G.sph, mat([0, 0.33, 0.05], 0, [0.075, 0.09, 0.1]), c);
  g.add(G.cone, mat([0, 0.31, 0.2], [H, 0, 0], [0.025, 0.2, 0.025]), c);
  g.add(G.cone, mat([0, 0.45, 0], 0, [0.03, 0.08, 0.03]), c);
  g.add(G.tor, mat([0, -0.38, 0.04], [0, H, PI], [0.16, 0.16, 0.25]), c);
  g.add(G.fin, mat([0, 0, -0.12], [-H, 0, 0], [1, 0.12, 0.2]), o.fin ?? c);
  for (const s of [1, -1]) g.add(G.sph, mat([s * 0.06, 0.36, 0.08], 0, 0.018), 0x050505);
  return { anim: 'none', parts: [part(g, 'body')] };
}

const B = { fish, shark, whale, ray, turtle, reptile, jelly, squid, serpent, crab, star, seahorse, theropod, quad };

// ---------- 생물 목록 ----------
// [id, 이름, 빌더, 옵션, 길이(m), 최소수심, 최대수심, 행동, 희귀도(1~5), 설명, 추가]
// 행동: school 떼 / swim 유영 / drift 표류 / bottom 바닥 / hunter 포식자 / giant 거대 / ambush 매복
const S = [
  // 햇빛 산호초
  ['clown', '흰동가리', 'fish', { c: 0xff7a1a, h: 0.3, w: 0.13, fin: 0xff7a1a, tex: { top: 0xff6a12, bands: [{ z: 0.26, w: 0.045 }, { z: 0.02, w: 0.06 }, { z: -0.3, w: 0.04 }], speck: 300, scales: 1, custom(x, X, Y, SX, SY) { x.strokeStyle = '#111'; x.lineWidth = 7; x.strokeRect(-3, 3, 774, 378); } } }, 0.35, 5, 45, 'school', 1, '말미잘 사이에 사는 주황빛 줄무늬 물고기.', { near: 1, n: 8 }],
  ['tang', '블루탱', 'fish', { c: 0x2a6cf0, fin: 0xffd91a, h: 0.34, w: 0.07 }, 0.5, 5, 45, 'school', 1, '선명한 파란 몸에 노란 꼬리를 가졌다.', { near: 1, n: 14 }],
  ['butterfly', '나비고기', 'fish', { c: 0xffe14a, stripes: 0x222222, bands: 3, h: 0.4, w: 0.06, anal: 0.7 }, 0.4, 5, 45, 'school', 1, '나비처럼 납작하고 화려한 산호초 물고기.', { near: 1, n: 6 }],
  ['angel', '엔젤피시', 'fish', { c: 0x3b4fd1, stripes: 0xffd24a, bands: 9, h: 0.42, w: 0.07, anal: 1, dorsal: 1.1 }, 0.6, 5, 50, 'swim', 2, '긴 지느러미를 휘날리는 산호초의 귀족.', { near: 1 }],
  ['parrot', '파랑비늘돔', 'fish', { c: 0x2fc7b4, fin: 0xff6fa8, belly: 0xffa3c4, h: 0.3, w: 0.14 }, 0.9, 5, 50, 'swim', 2, '산호를 갉아먹고 모래를 만들어내는 물고기.', { near: 1 }],
  ['puffer', '복어', 'fish', { c: 0xd9c56a, belly: 0xffffff, h: 0.4, w: 0.4, tailH: 0.5, dorsal: 0.2, eye: 1.6 }, 0.5, 3, 50, 'swim', 2, '위험을 느끼면 몸을 공처럼 부풀린다.', { near: 1, slow: 1 }],
  ['lion', '쏠배감펭', 'fish', { c: 0xb5412b, stripes: 0xf5e6d0, bands: 8, h: 0.28, spines: 1 }, 0.6, 8, 60, 'swim', 3, '독가시를 부채처럼 펼친 화려한 사냥꾼.', { near: 1, slow: 1 }],
  ['seahorse', '해마', 'seahorse', { c: 0xf2b632, belly: 0xffe08a }, 0.4, 3, 40, 'drift', 3, '꼬리로 해초를 감고 서서 헤엄친다.', { near: 1 }],
  ['turtle', '바다거북', 'turtle', { c: 0x5a7a3a, c2: 0x7a6238, skin: 0x8aa05a }, 1.6, 0, 60, 'swim', 2, '수천 km를 여행하는 바다의 순례자.', {}],
  ['moray', '곰치', 'serpent', { c: 0x8a7a2a, stripes: 0x5a4a1a, belly: 0xd9c56a, r: 0.05, tall: 1.5, crest: 0x6a5a1a, n: 9, teeth: 1 }, 2.2, 5, 60, 'swim', 3, '바위틈에 숨어 사는 날카로운 이빨의 장어.', { near: 1, slow: 1 }],
  ['reefshark', '흑기흉상어', 'shark', { c: 0x8a8f96 }, 1.8, 3, 50, 'swim', 2, '지느러미 끝이 검은 얌전한 암초 상어.', { near: 1 }],
  ['crab', '꽃게', 'crab', { c: 0xd9482b, belly: 0xf5d9c0, claw: 0xff7a4a }, 0.5, 0, 80, 'bottom', 1, '옆으로 걷는 집게발의 주인.', {}],
  ['lobster', '닭새우', 'crab', { c: 0xc23a2a, long: 1 }, 0.8, 5, 120, 'bottom', 2, '긴 더듬이를 가진 바위틈의 갑각류.', {}],
  ['starfish', '불가사리', 'star', { c: 0xff6a3a }, 0.5, 0, 150, 'bottom', 1, '다섯 개의 팔로 천천히 기어 다닌다.', { still: 1 }],
  ['urchin', '성게', 'star', { c: 0x2a1a3a, c2: 0x5a2a7a, urchin: 1 }, 0.45, 0, 120, 'bottom', 1, '가시로 온몸을 무장했다. 밟지 말 것!', { still: 1 }],
  ['cucumber', '해삼', 'star', { c: 0x6a3a2a, c2: 0x8a5a3a, cuke: 1 }, 0.6, 5, 200, 'bottom', 1, '바닥을 청소하는 느릿느릿한 생물.', { still: 1 }],
  ['octopus', '문어', 'squid', { c: 0xc2553a, octo: 1, arm: 0.7, spread: 0.45, eyeC: 0xffe04a }, 1.2, 5, 100, 'swim', 3, '여덟 개의 팔과 뛰어난 지능을 가졌다.', { near: 1, slow: 1 }],
  ['cuttle', '갑오징어', 'squid', { c: 0xb08a5a, belly: 0xf0e0c0, arm: 0.25 }, 0.7, 5, 100, 'swim', 2, '순식간에 몸 색을 바꾸는 위장의 달인.', { near: 1 }],
  ['stingray', '노랑가오리', 'ray', { c: 0xa08a4a, spots: 0x4a8ad9, span: 0.35 }, 1.4, 3, 70, 'swim', 2, '모래 바닥을 스치듯 날아다닌다. 꼬리에 독침이 있다.', { near: 1 }],
  ['dugong', '듀공', 'whale', { c: 0x9a948a, belly: 0xc9c2b4, fat: 1.35, dorsal: 0, pec: 0.1, whisk: 1 }, 3, 2, 35, 'swim', 3, '해초를 뜯어 먹는 온순한 바다소. 인어 전설의 주인공.', { near: 1, slow: 1 }],
  ['sardine', '정어리 떼', 'fish', { c: 0xb8c8d8, belly: 0xffffff, h: 0.16, w: 0.08 }, 0.3, 2, 150, 'school', 1, '수천 마리가 하나처럼 움직이는 은빛 구름.', { n: 40 }],
  ['moonjelly', '보름달물해파리', 'jelly', { c: 0xcfe8ff, c2: 0xf0b8e0, len: 0.5 }, 0.6, 0, 120, 'drift', 1, '달처럼 둥글고 투명한 해파리.', { n: 4 }],
  // 켈프 숲
  ['garibaldi', '가리발디', 'fish', { c: 0xff5a14, h: 0.36, w: 0.1 }, 0.45, 5, 60, 'school', 2, '켈프 숲을 지키는 새빨간 물고기.', { near: 1, n: 5, zr: [80, 380] }],
  ['kelpbass', '볼락', 'fish', { c: 0x7a6a3a, belly: 0xc9b88a, stripes: 0x5a4a2a, bands: 7 }, 0.5, 5, 70, 'school', 1, '켈프 줄기 사이에 떠 있는 얼룩무늬 물고기.', { near: 1, n: 9, zr: [80, 380] }],
  ['sealion', '바다사자', 'whale', { c: 0x6a5238, belly: 0x8a7252, fat: 0.95, dorsal: 0, pec: 0.2, fluke: 0.6, whisk: 1 }, 2.2, 0, 60, 'swim', 2, '켈프 숲의 장난꾸러기. 다이버 주위를 빙글빙글 돈다.', { zr: [80, 380], fast: 1, curious: 1 }],
  ['otter', '해달', 'whale', { c: 0x5a4030, belly: 0xc9b89a, fat: 0.9, dorsal: 0, pec: 0.08, fluke: 0.4, whisk: 1 }, 1.3, 0, 8, 'swim', 3, '켈프를 몸에 감고 수면에서 잠을 잔다.', { zr: [80, 380] }],
  ['leopard', '레오파드상어', 'shark', { c: 0xb8a888, spots: 0x3a3028 }, 1.6, 5, 60, 'swim', 2, '표범 무늬를 가진 얌전한 상어.', { near: 1, zr: [60, 400] }],
  // 푸른 대양
  ['dolphin', '돌고래', 'whale', { c: 0x7a8a9a, belly: 0xe0e6ea, fat: 0.85, beak: 1, dorsal: 0.12, pec: 0.1 }, 2.6, 0, 80, 'swim', 2, '호기심 많은 바다의 친구. 무리 지어 다닌다.', { open: 1, fast: 1, n: 4, curious: 1 }],
  ['humpback', '혹등고래', 'whale', { c: 0x3a4652, belly: 0xd9dfe4, pec: 0.36, pecC: 0xd9dfe4, dorsal: 0.04, fat: 1.1, knobs: 1, tex: { top: 0x2c3640, belly: 0xe8ecee, line: -0.05, rag: 10, strokeTop: 1, barn: 70, scars: 8, grooves: { z0: 0.02, z1: 0.47, y0: -0.145, y1: -0.055, n: 10, col: 0x7c858c } } }, 15, 5, 180, 'giant', 4, '바다에 울려 퍼지는 노래를 부르는 거대한 고래.', { open: 1 }],
  ['bluewhale', '대왕고래', 'whale', { c: 0x4a6a8a, belly: 0x8aa6c0, dorsal: 0.03, pec: 0.14, fat: 0.85 }, 28, 10, 200, 'giant', 5, '지구 역사상 가장 큰 동물. 심장만 자동차만 하다.', { open: 1 }],
  ['orca', '범고래', 'whale', { c: 0x14161a, belly: 0xffffff, dorsal: 0.22, pec: 0.14, beak: 0, tex: { top: 0x0d0f13, belly: 0xf7f7f5, line: -0.055, rag: 1.5, soft: 3, speck: 250, lineF: (z) => (z > 0.2 ? (z - 0.2) * 0.12 : z < -0.15 ? Math.min(0.09, (-0.15 - z) * 0.5) : 0), patches: [{ z: 0.3, y: 0.035, rz: 0.05, ry: 0.011, col: 0xf7f7f5, rot: -0.2 }, { z: -0.13, y: 0.075, rz: 0.075, ry: 0.022, col: 0x70777f, rot: 0.25 }] } }, 8, 0, 150, 'giant', 4, '바다의 최상위 포식자. 흑백의 사냥꾼.', { open: 1, n: 2, curious: 1 }],
  ['beluga', '흰돌고래 벨루가', 'whale', { c: 0xf2f4f6, fat: 1.1, dorsal: 0, pec: 0.1 }, 4.5, 0, 120, 'swim', 3, '바다의 카나리아라 불리는 새하얀 고래.', { open: 1, n: 2 }],
  ['narwhal', '일각고래', 'whale', { c: 0x8a949e, belly: 0xe6eaee, dorsal: 0, pec: 0.09, tusk: 1 }, 5, 30, 250, 'swim', 4, '긴 뿔을 가진 바다의 유니콘.', { open: 1, n: 2 }],
  ['whaleshark', '고래상어', 'shark', { c: 0x3a5a7a, fat: 1.5, tex: { top: 0x38566f, belly: 0xeaf0f3, line: -0.035, rag: 3, grid: 1, speck: 400, gills: { z: 0.2, n: 5, dz: 0.022, y0: -0.06, y1: 0.04 } } }, 12, 0, 150, 'giant', 4, '세상에서 가장 큰 물고기. 플랑크톤만 먹는 온순한 거인.', { open: 1 }],
  ['manta', '쥐가오리', 'ray', { c: 0x1a1e26, manta: 1, span: 0.7 }, 5, 0, 150, 'swim', 3, '거대한 날개로 바닷속을 나는 가오리.', { open: 1 }],
  ['tuna', '참다랑어 떼', 'fish', { c: 0x2a4a7a, belly: 0xd9e0e6, fin: 0xffd91a, h: 0.2, w: 0.14 }, 1.8, 5, 200, 'school', 2, '시속 70km로 질주하는 대양의 스프린터.', { open: 1, n: 10, fast: 1 }],
  ['mackerel', '고등어 떼', 'fish', { c: 0x3a8a8a, stripes: 0x1a4a5a, bands: 10, belly: 0xffffff, h: 0.15, w: 0.09 }, 0.4, 2, 150, 'school', 1, '등에 물결무늬가 있는 은빛 무리.', { open: 1, n: 30 }],
  ['marlin', '청새치', 'fish', { c: 0x1a3a8a, belly: 0xd9e0e6, bill: 0.35, h: 0.16, w: 0.1, dorsal: 1.6 }, 3.5, 0, 150, 'swim', 3, '창 같은 주둥이를 가진 바다의 검객.', { open: 1, fast: 1 }],
  ['swordfish', '황새치', 'fish', { c: 0x4a4a6a, belly: 0xc0c0d0, bill: 0.5, h: 0.17, w: 0.1, dorsal: 1.2 }, 3.5, 100, 400, 'swim', 3, '칼처럼 납작하고 긴 주둥이로 먹이를 벤다.', { open: 1, fast: 1 }],
  ['mahi', '만새기', 'fish', { c: 0x3ad98a, fin: 0x2a6cf0, belly: 0xffe14a, h: 0.24, w: 0.08, dorsal: 1.2 }, 1.4, 0, 90, 'school', 2, '금빛과 초록빛이 번쩍이는 대양의 물고기.', { open: 1, n: 5 }],
  ['sunfish', '개복치', 'fish', { c: 0x9aa4ae, h: 0.5, w: 0.1, dorsal: 1.3, anal: 1.3, tailH: 0.9 }, 3, 5, 250, 'swim', 3, '둥글넓적한 몸으로 느긋하게 떠다닌다.', { open: 1, slow: 1 }],
  ['barracuda', '바라쿠다', 'fish', { c: 0x9ab0c0, belly: 0xffffff, h: 0.1, w: 0.07, teeth: 1, dorsal: 0.6 }, 1.8, 3, 120, 'hunter', 3, '번개처럼 달려드는 은빛 창. 반짝이는 것을 문다.', { dmg: 10 }],
  ['lionsmane', '사자갈기해파리', 'jelly', { c: 0xd9742a, c2: 0xb03a2a, n: 14, len: 4 }, 2.2, 5, 200, 'drift', 3, '수십 m 촉수를 늘어뜨린 거대 해파리. 닿으면 쏘인다!', { open: 1, sting: 8 }],
  ['greatwhite', '백상아리', 'shark', { c: 0x6a7480, teeth: 1, fat: 1.15, jaws: 1, tex: { top: 0x5c6872, belly: 0xf3f5f5, line: -0.014, rag: 6, strokeTop: 1, scars: 16, gills: { z: 0.215, n: 5, dz: 0.021, y0: -0.045, y1: 0.03 }, lineF: (z) => (z > 0.3 ? (z - 0.3) * -0.12 : z < -0.3 ? (z + 0.3) * 0.25 : 0) } }, 5.5, 10, 250, 'hunter', 4, '바다의 포식자. 주위를 맴돌다 순식간에 돌진한다.', { open: 1, dmg: 28 }],
  ['hammerhead', '귀상어', 'shark', { c: 0x8a8672, hammer: 1 }, 4, 10, 250, 'hunter', 3, '망치 모양 머리로 먹이의 전기를 감지한다.', { open: 1, dmg: 20 }],
  ['tiger', '뱀상어', 'shark', { c: 0x6a7a78, bars: 0x2a3636, teeth: 1, fat: 1.1 }, 4.5, 10, 300, 'hunter', 4, '무엇이든 삼키는 줄무늬 상어.', { open: 1, dmg: 24 }],
  ['mako', '청상아리', 'shark', { c: 0x2a4a9a, teeth: 1, fat: 0.9 }, 3.2, 20, 300, 'hunter', 4, '가장 빠른 상어. 눈 깜짝할 사이에 거리를 좁힌다.', { open: 1, dmg: 18, fast: 1 }],
  // 황혼 지대
  ['sperm', '향유고래', 'whale', { c: 0x4a4e56, boxHead: 1, dorsal: 0.03, pec: 0.08 }, 17, 120, 480, 'giant', 4, '대왕오징어를 사냥하러 심해까지 잠수하는 고래.', { open: 1 }],
  ['giantsquid', '대왕오징어', 'squid', { c: 0xb03a3a, belly: 0xd98a8a, arm: 0.9, eye: 0.06, eyeC: 0xfff2c0 }, 11, 200, 520, 'giant', 4, '농구공만 한 눈을 가진 전설 속 오징어.', { open: 1 }],
  ['lantern', '샛비늘치 떼', 'fish', { c: 0x2a3a5a, photo: 0x7af0ff, h: 0.2 }, 0.3, 180, 500, 'school', 2, '배에 발광기관이 줄지어 있는 작은 물고기.', { n: 24, glowSchool: 0x7af0ff }],
  ['hatchet', '도끼고기 떼', 'fish', { c: 0xc0c8d0, h: 0.42, w: 0.05, eye: 1.8 }, 0.25, 200, 520, 'school', 2, '도끼날 같은 은빛 몸으로 그림자를 지운다.', { n: 18 }],
  ['oarfish', '산갈치', 'serpent', { c: 0xc8d0d8, r: 0.022, tall: 2.2, crest: 0xe0302a, crestH: 1.4, n: 16, amp: 0.04 }, 9, 150, 450, 'swim', 4, '붉은 갈기를 휘날리는 은빛 띠. 바다뱀 전설의 정체.', { open: 1, slow: 1 }],
  ['nautilus', '앵무조개', 'squid', { c: 0xe0d0b0, shell: 0xb5522a, arm: 0.2, spread: 0.3 }, 0.5, 150, 450, 'drift', 3, '5억 년 전 모습 그대로인 살아있는 화석.', {}],
  ['comb', '빗해파리', 'jelly', { c: 0x7af0ff, c2: 0xff7af0, glow: 1, n: 6, len: 0.6 }, 0.5, 150, 600, 'drift', 2, '무지갯빛을 내며 반짝이는 투명한 생물.', { n: 3 }],
  ['coelacanth', '실러캔스', 'fish', { c: 0x3a4a7a, stripes: 0x8a9ac0, bands: 11, h: 0.24, w: 0.14, anal: 0.6 }, 2, 180, 500, 'swim', 4, '공룡 시대부터 살아온 살아있는 화석 물고기.', { near: 1, slow: 1 }],
  ['goblin', '마귀상어', 'shark', { c: 0xd9a0a8, goblin: 1, teeth: 1, belly: 0xf0c8cc }, 4, 250, 620, 'hunter', 4, '턱이 튀어나오는 분홍빛 심해 상어.', { dmg: 22 }],
  ['greenland', '그린란드상어', 'shark', { c: 0x5a5a52, fat: 1.25, belly: 0x6a6a62 }, 6, 250, 620, 'giant', 4, '400년을 사는 가장 오래 사는 척추동물.', { slow: 1 }],
  ['crownjelly', '왕관해파리', 'jelly', { c: 0xff3a3a, c2: 0x7a3aff, glow: 1, n: 12, len: 1.5 }, 0.9, 300, 700, 'drift', 3, '위험하면 푸른 섬광을 터뜨리는 심해의 경보등.', { n: 2 }],
  // 심해
  ['angler', '초롱아귀', 'fish', { c: 0x2a1e1a, h: 0.36, w: 0.3, teeth: 1, lure: 0xaaffcc, eye: 0.6, tailH: 0.6, dorsal: 0.3 }, 1.6, 380, 720, 'ambush', 4, '어둠 속 불빛으로 먹이를 유인한다. 빛을 따라가지 말 것.', { dmg: 18 }],
  ['gulper', '풍선장어', 'serpent', { c: 0x16161e, r: 0.05, headS: 2.2, jaw: 1.6, gape: 0.8, n: 12, glow: 0xff5a8a }, 2.2, 400, 760, 'swim', 3, '몸보다 큰 입을 가진 심해의 장어.', {}],
  ['viper', '독사고기', 'fish', { c: 0x1a2a3a, h: 0.16, w: 0.09, teeth: 1, photo: 0x5affc8 }, 1.1, 380, 720, 'hunter', 3, '입 밖으로 튀어나온 송곳니의 심해 사냥꾼.', { dmg: 12 }],
  ['dragonfish', '드래곤피시', 'serpent', { c: 0x0e0e14, r: 0.035, n: 10, teeth: 1, glow: 0xff2a2a, eyeGlow: 0xff2a2a }, 1.4, 400, 760, 'hunter', 3, '붉은 빛을 쏘아 먹이를 몰래 비추는 사냥꾼.', { dmg: 10 }],
  ['dumbo', '덤보문어', 'squid', { c: 0xf2a03a, octo: 1, ears: 1, arm: 0.35, spread: 0.6 }, 0.8, 380, 760, 'drift', 3, '귀 같은 지느러미를 펄럭이는 심해의 귀염둥이.', {}],
  ['vampire', '흡혈오징어', 'squid', { c: 0x5a0e16, octo: 1, arm: 0.5, spread: 0.5, eyeC: 0x7ac8ff, glow: 0x7ac8ff }, 0.7, 380, 760, 'drift', 3, '망토 같은 팔을 뒤집어 몸을 숨긴다.', {}],
  ['isopod', '대왕등각류', 'crab', { c: 0xc8b8c8, c2: 0x9a8a9a, iso: 1 }, 0.7, 300, 800, 'bottom', 2, '심해 바닥을 기어 다니는 거대한 쥐며느리.', {}],
  ['spidercrab', '키다리게', 'crab', { c: 0xd9623a, spider: 1 }, 3.5, 250, 700, 'bottom', 3, '다리를 펴면 4m에 이르는 세계 최대의 게.', {}],
  ['seapig', '바다돼지', 'star', { c: 0xf0b8c0, c2: 0xd98a9a, cuke: 1, pig: 1 }, 0.5, 380, 800, 'bottom', 2, '통통한 분홍빛 몸으로 진흙 위를 걷는 해삼.', {}],
  ['atolla', '아톨라해파리', 'jelly', { c: 0xb0122a, c2: 0x3a7aff, glow: 1, n: 16, len: 1 }, 0.8, 420, 800, 'drift', 3, '회전하는 푸른 빛 고리로 도움을 청한다.', {}],
  ['colossal', '남극하트지느러미오징어', 'squid', { c: 0x8a2a3a, arm: 0.6, eye: 0.07, eyeC: 0xd9f2ff, glow: 0x7ac8ff }, 13, 420, 760, 'giant', 5, '대왕오징어보다 무거운, 갈고리 달린 촉수의 주인.', {}],
  ['megalodon', '메갈로돈', 'shark', { c: 0x3a3e46, teeth: 1, fat: 1.3, belly: 0x9a9ea6 }, 18, 430, 760, 'hunter', 5, '멸종한 줄 알았던 고대의 거대 상어. 도망쳐!', { dmg: 45, legend: 1 }],
  // 해구
  ['snailfish', '심해꼼치', 'fish', { c: 0xf0e0e8, h: 0.2, w: 0.14, tailH: 0.4, dorsal: 0.3, eye: 0.5 }, 0.5, 600, 900, 'school', 3, '가장 깊은 바다에 사는 유령 같은 물고기.', { near: 1, n: 5 }],
  ['dunk', '둔클레오스테우스', 'fish', { c: 0x4a4436, armor: 0x6a6048, h: 0.3, w: 0.2, teeth: 1, eyeC: 0xffb82a }, 7, 600, 900, 'hunter', 5, '갑옷 머리를 가진 3억 6천만 년 전의 포식자.', { dmg: 35, legend: 1 }],
  ['plesio', '플레시오사우루스', 'reptile', { c: 0x3a5a5a, neck: 0.45 }, 10, 600, 900, 'giant', 5, '긴 목의 고대 해양 파충류. 해구에 살아남아 있었다.', { legend: 1 }],
  ['mosa', '모사사우루스', 'reptile', { c: 0x2a3a4a, neck: 0.1, head: 2.4, teeth: 1, tailFin: 1, eyeC: 0xff5a2a, ridge: 1, tex: { top: 0x2b3e50, belly: 0xd9d3ba, line: -0.03, rag: 7, strokeTop: 1, bars: { n: 16, col: 0x16222c, w: 0.018 }, scales: 1, scars: 6 } }, 14, 600, 900, 'hunter', 5, '백악기 바다의 지배자. 거대한 턱을 가졌다.', { dmg: 40, legend: 1 }],
  ['ammonite', '암모나이트', 'squid', { c: 0xc0a080, shell: 0x6a4a8a, arm: 0.25, spread: 0.3 }, 1.6, 580, 900, 'drift', 4, '화석으로만 알려졌던 나선 껍데기의 주인.', {}],
  // 위협 생물
  ['bull', '황소상어', 'shark', { c: 0x7a7a72, teeth: 1, fat: 1.25 }, 3.2, 3, 150, 'hunter', 3, '얕은 바다까지 올라오는 가장 공격적인 상어.', { dmg: 22, shallow: 1 }],
  ['croc', '바다악어', 'reptile', { c: 0x4a5a32, belly: 0xc9c48a, neck: 0.04, head: 2.1, teeth: 1, tailFin: 1, eyeC: 0xd9e04a }, 5.5, 0, 45, 'hunter', 4, '수면 근처에 숨어 있다가 덮치는 최대의 파충류.', { dmg: 26, shallow: 1 }],
  ['seasnake', '대왕 바다뱀', 'serpent', { c: 0xe8d23a, stripes: 0x16161a, r: 0.03, n: 14, teeth: 1, amp: 0.07 }, 5, 3, 120, 'hunter', 3, '코브라보다 강한 독을 가진 줄무늬 바다뱀.', { dmg: 20, shallow: 1, fast: 1 }],
  ['boxjelly', '상자해파리', 'jelly', { c: 0xbfe8ff, c2: 0xe8f6ff, n: 12, len: 3.5 }, 1.2, 0, 80, 'drift', 4, '세상에서 가장 독한 해파리. 거의 보이지 않는다.', { sting: 24, n: 3 }],
  ['bluering', '파란고리문어', 'squid', { c: 0xd9b84a, octo: 1, arm: 0.6, spread: 0.45, glow: 0x2a6aff, eyeC: 0x2a6aff }, 0.7, 3, 50, 'drift', 4, '작지만 치명적인 독. 파란 고리가 빛나면 물러서라.', { near: 1, sting: 18, stingAll: 1 }],
  ['torpedo', '전기가오리', 'ray', { c: 0x5a4a6a, spots: 0x9a8ac0, span: 0.3 }, 1.6, 10, 150, 'swim', 3, '200볼트 전기를 내뿜는 둥근 가오리.', { near: 1, sting: 14, stingAll: 1, slow: 1 }],
  ['thresher', '환도상어', 'shark', { c: 0x4a5a8a, longTail: 1, teeth: 1 }, 6, 40, 350, 'hunter', 4, '몸만큼 긴 꼬리를 채찍처럼 휘둘러 먹이를 기절시킨다.', { open: 1, dmg: 20, fast: 1 }],
  ['sawshark', '톱상어', 'shark', { c: 0x9a8a6a, saw: 1 }, 4.5, 60, 450, 'hunter', 4, '톱날 주둥이를 휘둘러 무엇이든 베어 버린다.', { dmg: 24 }],
  ['humboldt', '훔볼트오징어', 'squid', { c: 0xc21a1a, belly: 0xff6a5a, arm: 0.55, eye: 0.05, eyeC: 0xfff2c0, glow: 0xff3a2a }, 2.2, 150, 600, 'hunter', 4, '붉은 악마. 무리 지어 번쩍이며 사냥한다.', { dmg: 9, n: 4, pack: 1, fast: 1 }],
  ['basilo', '바실로사우루스', 'serpent', { c: 0x4a5258, belly: 0xb8c0c4, r: 0.045, tall: 1.1, n: 16, teeth: 1, jaw: 1.2, gape: 0.45, amp: 0.045 }, 18, 100, 420, 'hunter', 5, '뱀처럼 긴 몸을 가진 4천만 년 전의 고대 고래.', { open: 1, dmg: 38, legend: 1 }],
  ['lio', '리오플레우로돈', 'reptile', { c: 0x26323a, belly: 0xa8b0a0, neck: 0.12, head: 2.7, teeth: 1, eyeC: 0xff7a2a }, 15, 220, 560, 'hunter', 5, '쥐라기 바다의 폭군. 턱 길이만 3m.', { open: 1, dmg: 42, legend: 1 }],
  ['helico', '헬리코프리온', 'shark', { c: 0x5a4a52, spiral: 1, teeth: 1, fat: 1.1 }, 7, 280, 680, 'hunter', 5, '회전 톱날 같은 나선형 이빨을 가진 고대 상어.', { dmg: 30, legend: 1 }],
  ['frilled', '주름상어', 'serpent', { c: 0x5a4636, belly: 0x8a7256, r: 0.04, n: 12, teeth: 1, crest: 0x4a3626, jaw: 1.2, gape: 0.5 }, 3, 300, 720, 'hunter', 4, '300개의 이빨을 가진 뱀 같은 원시 상어.', { dmg: 16 }],
  ['watcher', '심연의 감시자', 'fish', { c: 0x14100e, h: 0.4, w: 0.34, teeth: 1, lure: 0xff4a3a, eye: 0.9, eyeC: 0xff2a1a, tailH: 0.6, dorsal: 0.3 }, 13, 520, 860, 'ambush', 5, '붉은 등불로 어둠을 지키는 집채만 한 아귀. 불빛에 다가가면 늦는다.', { dmg: 42, legend: 1 }],
  // 포식자 추가
  ['whitetip', '장완흉상어', 'shark', { c: 0x8a7a5a, teeth: 1, spots: 0xf0f0f0 }, 3.5, 0, 180, 'hunter', 3, '난파선 생존자를 노리는 것으로 악명 높은 대양의 상어.', { open: 1, dmg: 20 }],
  ['silky', '미흑점상어', 'shark', { c: 0x6a6258, teeth: 1, fat: 0.9 }, 3, 10, 250, 'hunter', 3, '비단결 피부의 날쌘 대양 상어. 떼로 몰려든다.', { open: 1, dmg: 14, n: 3, pack: 1, fast: 1 }],
  ['salmonshark', '악상어', 'shark', { c: 0x3a4250, teeth: 1, fat: 1.3, spots: 0x1a1e26 }, 3, 20, 300, 'hunter', 3, '차가운 바다의 근육질 사냥꾼.', { open: 1, dmg: 20, fast: 1 }],
  ['sevengill', '칠성상어', 'shark', { c: 0x6a6a5a, spots: 0x2a2a22, teeth: 1 }, 3, 20, 200, 'hunter', 3, '아가미가 일곱 쌍인 원시 상어. 켈프 숲을 배회한다.', { dmg: 18, shallow: 1, zr: [60, 460] }],
  ['wobbegong', '수염상어', 'shark', { c: 0xa08a5a, spots: 0x5a4226, fat: 1.5, teeth: 1 }, 2.4, 5, 80, 'ambush', 3, '바닥에 카펫처럼 엎드려 있다가 덥석 문다.', { near: 1, dmg: 16, slow: 1 }],
  ['sawfish', '톱가오리', 'shark', { c: 0x9a9272, saw: 1, fat: 1.25 }, 5, 3, 90, 'hunter', 4, '얕은 바다 바닥을 훑는 거대한 톱날.', { near: 1, dmg: 24, shallow: 1 }],
  ['sailfish', '돛새치', 'fish', { c: 0x1a3a7a, belly: 0xd9e0e6, bill: 0.4, h: 0.15, w: 0.09, dorsal: 3.2, fin: 0x243a9a }, 3.2, 0, 150, 'hunter', 3, '시속 110km. 바다에서 가장 빠른 창잡이.', { open: 1, dmg: 16, fast: 1 }],
  ['trevally', '자이언트 트레발리', 'fish', { c: 0x8a949a, belly: 0xe6eaee, h: 0.3, w: 0.13, teeth: 1 }, 1.7, 3, 90, 'hunter', 3, '암초의 깡패. 새까지 낚아채는 은빛 포식자.', { dmg: 10, shallow: 1, n: 2, pack: 1 }],
  ['giantmoray', '대왕곰치', 'serpent', { c: 0x5a4a2a, stripes: 0x3a2e16, belly: 0xa08a4a, r: 0.055, tall: 1.5, crest: 0x4a3a1a, n: 9, teeth: 1, jaw: 1.2, gape: 0.5 }, 4, 5, 80, 'ambush', 3, '바위틈에서 튀어나오는 3m의 이빨.', { near: 1, dmg: 18, slow: 1 }],
  ['wolfeel', '늑대장어', 'serpent', { c: 0x6a6e72, stripes: 0x3a3e42, r: 0.05, tall: 1.4, crest: 0x4a4e52, n: 10, teeth: 1, headS: 1.6, jaw: 1.3 }, 2.6, 10, 120, 'ambush', 3, '성게도 부숴 먹는 턱을 가진 켈프 숲의 괴물.', { near: 1, dmg: 14, slow: 1, zr: [60, 460] }],
  ['leopardseal', '레오파드물범', 'whale', { c: 0x5a626a, belly: 0xc9ced2, spots: 0x1e2226, fat: 0.85, dorsal: 0, pec: 0.16, fluke: 0.6, whisk: 1 }, 3.6, 0, 120, 'hunter', 4, '펭귄을 사냥하는 남극의 맹수. 장난치듯 다가와 문다.', { dmg: 20, fast: 1, shallow: 1 }],
  ['falsekiller', '흑범고래', 'whale', { c: 0x16181c, belly: 0x2a2e34, dorsal: 0.14, pec: 0.12, fat: 0.85 }, 5.5, 5, 250, 'hunter', 4, '무리 지어 상어까지 사냥하는 검은 고래.', { open: 1, dmg: 18, n: 3, pack: 1, fast: 1 }],
  ['stonefish', '스톤피시', 'fish', { c: 0x6a5a4a, stripes: 0x8a6a5a, bands: 9, h: 0.34, w: 0.3, spines: 1, eye: 0.6, tailH: 0.7 }, 0.9, 3, 60, 'ambush', 4, '돌처럼 위장한 세상에서 가장 독한 물고기.', { near: 1, dmg: 22, slow: 1 }],
  ['xiph', '시파크티누스', 'fish', { c: 0x5a6a72, belly: 0xc9d2d6, h: 0.2, w: 0.12, teeth: 1, dorsal: 0.6, eyeC: 0xff9a2a }, 6, 80, 380, 'hunter', 5, '불도그 얼굴의 백악기 대형 포식어.', { open: 1, dmg: 26, legend: 1, fast: 1 }],
  ['cameroceras', '카메로케라스', 'squid', { c: 0x8a5a3a, cone: 0xb5522a, arm: 0.3, spread: 0.25, eye: 0.03 }, 8, 180, 520, 'hunter', 5, '전봇대만 한 껍데기를 가진 오르도비스기의 지배자.', { dmg: 28, legend: 1 }],
  ['fangtooth', '송곳니고기', 'fish', { c: 0x1e1612, h: 0.34, w: 0.2, teeth: 1, eye: 0.7, tailH: 0.7, dorsal: 0.4 }, 1.2, 380, 800, 'hunter', 3, '몸에 비해 가장 큰 이빨을 가진 심해어.', { dmg: 12, n: 2, pack: 1 }],
  ['loosejaw', '적색등 드래곤피시', 'serpent', { c: 0x100c10, r: 0.04, n: 10, teeth: 1, jaw: 1.5, gape: 0.7, glow: 0xff2a2a, eyeGlow: 0xff2a2a }, 2, 400, 800, 'hunter', 4, '보이지 않는 붉은 탐조등으로 먹이를 비춘다.', { dmg: 14, fast: 1 }],
  ['bigfin', '큰지느러미오징어', 'squid', { c: 0xd9d2e0, arm: 2.2, spread: 0.5, eye: 0.03, glow: 0x9ad2ff }, 5, 450, 860, 'ambush', 5, '팔꿈치처럼 꺾인 실 같은 촉수를 늘어뜨린 심해의 유령.', { dmg: 20, slow: 1 }],
  ['kronos', '크로노사우루스', 'reptile', { c: 0x2a2e3a, belly: 0x9aa0a8, neck: 0.08, head: 2.9, teeth: 1, eyeC: 0xffb02a, ridge: 1 }, 11, 300, 640, 'hunter', 5, '시간의 신 이름을 가진 턱 3m의 플리오사우루스.', { open: 1, dmg: 40, legend: 1 }],
  ['tylo', '틸로사우루스', 'reptile', { c: 0x3a4a3a, belly: 0xb8c0a0, neck: 0.1, head: 2.3, teeth: 1, tailFin: 1, eyeC: 0xe0ff4a, ridge: 1 }, 13, 60, 300, 'hunter', 5, '상어도 통째로 삼킨 백악기 바다의 도마뱀.', { open: 1, dmg: 36, legend: 1 }],
  // 육지 (시안)
  ['trex', '티라노사우루스', 'theropod', { c: 0x6a5636, belly: 0xcbb88a, spine: 1, head: 1.15, tex: { top: 0x7a6038, belly: 0xcdb98c, line: 0.33, rag: 7, bars: { n: 14, col: 0x3d2c12, w: 0.012 }, scales: 1, scars: 8, lineF: (z) => (z > 0.3 ? 0.1 : z < -0.1 ? 0.02 : 0) } }, 13, 0, 0, 'hunter', 5, '폭군 도마뱀. 지상 최강의 턱 힘을 가진 포식자.', { land: 1, dmg: 40, spd: 7, zone: [-760, -240] }],
  ['trike', '트리케라톱스', 'quad', { c: 0x7a6a48, belly: 0xc9b68c, type: 'trike', hip: 0.2, leg: 0.036, fz: 0.15, bz: -0.16, lw: 0.075, tex: { top: 0x7b6842, belly: 0xcab78d, line: 0.17, rag: 6, strokeTop: 1, spots: { n: 60, col: 0x4a3c22, r0: 0.006, r1: 0.02 }, scales: 1, custom(x, X, Y, SX, SY) { for (const z of [0.2, 0.26, 0.31]) { x.fillStyle = '#b5522a'; x.beginPath(); x.ellipse(X(z), Y(0.33), 0.022 * SX, 0.03 * SY, 0, 0, 7); x.fill(); x.fillStyle = '#e8d8a8'; x.beginPath(); x.ellipse(X(z), Y(0.33), 0.01 * SX, 0.014 * SY, 0, 0, 7); x.fill(); } } } }, 9, 0, 0, 'lwalk', 4, '세 개의 뿔과 방패 같은 프릴을 가진 초식 공룡.', { land: 1, spd: 3, zone: [-760, -240] }],
  ['brachio', '브라키오사우루스', 'quad', { c: 0x6f7f68, belly: 0xb9c3a0, type: 'sauro', hip: 0.27, leg: 0.036, fz: 0.07, bz: -0.1, lw: 0.06, stride: 0.22, tex: { top: 0x6c7c64, belly: 0xbcc6a4, line: 0.31, rag: 6, strokeTop: 1, spots: { n: 90, col: 0x4a5a44, r0: 0.006, r1: 0.022 }, scales: 1, lineF: (z) => (z > 0.14 ? (z - 0.14) * 1.35 : 0) } }, 30, 0, 0, 'lwalk', 5, '아파트 5층 높이까지 목을 뻗는 거대한 용각류.', { land: 1, spd: 2.2, zone: [-760, -240] }],
  ['mammoth', '매머드', 'quad', { c: 0x5a3a22, type: 'mam', hip: 0.24, leg: 0.045, fz: 0.2, bz: -0.2, lw: 0.075, stride: 0.26, tex: { top: 0x5c3b22, fur: 1, speck: 500 } }, 7, 0, 0, 'lwalk', 4, '긴 털과 휘어진 상아를 가진 빙하기의 거인.', { land: 1, spd: 2.5, zone: [-1450, -700] }],
  // 전설
  ['kraken', '대왕 크라켄', null, {}, 60, 400, 700, 'boss', 6, '배를 통째로 끌고 들어간다는 심해의 괴수. 촉수에 붙잡히면 연타로 탈출하라!', {}],
  ['leviathan', '레비아탄', 'serpent', { c: 0x12202a, stripes: 0x0a141c, belly: 0x2a4a5a, r: 0.03, tall: 1.2, n: 28, plates: 0x1a3a4a, horns: 0xc8d8d0, teeth: 1, glow: 0x3affd0, eyeGlow: 0xff3a2a, jaw: 1.3, gape: 0.5, amp: 0.035 }, 170, 600, 900, 'boss', 6, '해구의 주인. 세상의 끝에서 잠들어 있던 바다의 용.', {}],
];

// 실제로 큰 생물일수록 더 크게 (최대 10배)
const MUL = (size, b, beh, id) => { if (beh === 'boss') return id === 'leviathan' ? 2.5 : 1; let m = clamp(1 + (size - 2.5) * 0.5, 1, 10); if (b === 'shark' || beh === 'hunter' || beh === 'ambush' || beh === 'giant') m = Math.max(m, 1.6); return m; };
// 종별 유영 속도 (m/s)
const SPD = { sailfish: 16, marlin: 13, swordfish: 12, mako: 12, tuna: 11, xiph: 10, mahi: 9, dolphin: 9, barracuda: 9, orca: 8.5, falsekiller: 8, salmonshark: 8, trevally: 8, sealion: 8, leopardseal: 8, mosa: 8, tylo: 8, greatwhite: 7, thresher: 7, megalodon: 7, lio: 7, kronos: 7, humboldt: 7, silky: 6, basilo: 6, dunk: 6, bull: 5.5, hammerhead: 5.5, tiger: 5, bluewhale: 5, croc: 5, mackerel: 5, helico: 5, whitetip: 4, manta: 4, narwhal: 4, giantsquid: 4, plesio: 4, seasnake: 4, humpback: 3.5, sperm: 3.5, sardine: 3.5, sevengill: 3.5, loosejaw: 3.5, beluga: 3, otter: 3, reefshark: 3, sawshark: 3, sawfish: 3, colossal: 3, viper: 3, cameroceras: 3, goblin: 2.5, stingray: 2.5, leopard: 2.5, dragonfish: 2.5, turtle: 2.2, whaleshark: 2.2, parrot: 2, lantern: 2, frilled: 2, fangtooth: 2, tang: 1.8, butterfly: 1.8, angel: 1.6, dugong: 1.5, cuttle: 1.5, oarfish: 1.5, kelpbass: 1.5, garibaldi: 1.5, hatchet: 1.5, giantmoray: 1.5, watcher: 1.5, clown: 1.2, sunfish: 1.2, moray: 1.2, gulper: 1.2, puffer: 1, octopus: 1, coelacanth: 1, torpedo: 1, wobbegong: 1, wolfeel: 1, lion: 0.8, greenland: 0.8, snailfish: 0.8, angler: 0.6, bigfin: 0.5, seahorse: 0.3, stonefish: 0.3 };
// 종별 습성
const TRAIT = { puffer: 'inflate', octopus: 'ink hover', cuttle: 'ink jet', bluering: 'blink hover', giantsquid: 'ink jet', colossal: 'jet blink', humboldt: 'jet blink', vampire: 'blink', cameroceras: 'jet', sailfish: 'burst', marlin: 'burst', swordfish: 'burst', mako: 'burst', tuna: 'burst ball', xiph: 'burst', mahi: 'burst', barracuda: 'burst', manta: 'loop', sealion: 'loop', dolphin: 'loop', otter: 'loop', leopardseal: 'loop', humpback: 'breach', bluewhale: 'breach', sperm: 'breach', orca: 'breach', beluga: 'breach', narwhal: 'breach', turtle: 'breach', dugong: 'breach', angler: 'blink', watcher: 'blink', viper: 'blink', dragonfish: 'blink', loosejaw: 'blink', gulper: 'blink', bigfin: 'blink', sardine: 'ball', mackerel: 'ball', lantern: 'ball', hatchet: 'ball', moray: 'hover', seahorse: 'hover', lion: 'hover', stonefish: 'hover', giantmoray: 'hover', wolfeel: 'hover', wobbegong: 'hover', clown: 'dart hover', tang: 'dart', butterfly: 'dart', garibaldi: 'dart', angel: 'dart', trevally: 'burst' };
export const TRAIT_NAME = { inflate: '위협받으면 몸을 부풀림', ink: '먹물을 뿜고 달아남', jet: '물을 뿜어 뒤로 추진', burst: '순간 가속 질주', loop: '빙글빙글 재주넘기', breach: '수면으로 올라와 숨을 쉼', blink: '발광기관을 깜빡임', ball: '위협받으면 공처럼 뭉침', hover: '제 구역을 지킴', dart: '쏜살같이 방향 전환' };
export const SPECIES = S.map(([id, name, builder, opts, size, d0, d1, beh, rar, desc, x]) => { const sz = x.land ? size * 1.4 : size * MUL(size, builder, beh, id); return { id, name, builder, opts, size: sz >= 10 ? Math.round(sz) : Math.round(sz * 10) / 10, d0, d1, beh, rar, desc, spd: SPD[id], traits: (TRAIT[id] || '').split(' ').filter(Boolean), ...x }; });
export const SP = Object.fromEntries(SPECIES.map((s) => [s.id, s]));
export const RAR_NAME = ['', '흔함', '보통', '희귀', '매우 희귀', '전설', '신화'];
export const RAR_PTS = [0, 5, 12, 30, 70, 160, 400];
export const RAR_COL = ['', '#9fd8e0', '#7ee08a', '#5ab0ff', '#c58aff', '#ffb84a', '#ff5a6a'];

const tplCache = {};
export function template(sp) {
  if (!tplCache[sp.id]) tplCache[sp.id] = B[sp.builder](sp.opts);
  return tplCache[sp.id];
}

// 개별 개체 생성: { obj, parts }
export function instantiate(sp) {
  const tpl = template(sp), obj = new THREE.Group(), parts = { segs: [] };
  let last = null;
  for (const p of tpl.parts) {
    let mt = p.m;
    if (typeof mt === 'string') { mt = swimMat({ ...SWM[mt], amp: tpl.amp, map: p.map }); (parts.mats = parts.mats || []).push(mt); }
    const m = new THREE.Mesh(p.geo, mt);
    m.position.set(p.p[0], p.p[1], p.p[2]);
    if (p.role === 'child') { last.add(m); continue; }
    obj.add(m); last = m;
    if (p.role === 'leg') { (parts.legs = parts.legs || []).push(m); m.userData.ph = p.ph; continue; }
    if (p.role === 'seg') { parts.segs.push(m); m.userData.z = p.p[2]; } else parts[p.role] = m;
  }
  obj.scale.setScalar(sp.size);
  return { obj, parts, anim: tpl.anim, amp: tpl.amp, stride: tpl.stride };
}

// 떼(인스턴스)용 단일 지오메트리
const flatCache = {};
export function flatGeo(sp) {
  if (!flatCache[sp.id]) {
    const gb = new GB(), tp = template(sp).parts;
    for (const p of tp) if (p.role !== 'glow' || sp.glowSchool) gb.add(p.geo, mat(p.p), null);
    const geo = gb.build(); if (tp[0].bb) sideUV(geo, tp[0].bb); flatCache[sp.id] = geo;
  }
  return flatCache[sp.id];
}
export const flatMap = (sp) => template(sp).parts[0].map;

export function animate(c, t, sp) {
  const p = c.parts, w = t * c.wag + c.phase;
  if (p.mats) for (const m of p.mats) m.userData.u.uPh.value = w;
  if (p.legs) for (const l of p.legs) l.rotation.x = Math.sin(w + l.userData.ph) * (c.stride || 0.4) * (c.walkK ?? 1);
  if (p.wingR) { p.wingR.rotation.z = Math.sin(w) * 0.45; p.wingL.rotation.z = -Math.sin(w) * 0.45; }
  switch (c.anim) {
    case 'jelly': { const s = 1 + Math.sin(w) * 0.12; p.body.scale.set(s, 2 - s, s); p.tail.scale.y = 1 - Math.sin(w - 0.6) * 0.15; break; }
    case 'squid': { const s = 1 + Math.sin(w) * 0.15; p.tail.scale.set(s, s, 1 - Math.sin(w) * 0.1); break; }
  }
}
