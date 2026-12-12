import * as THREE from 'three';
import { GB, G, M, mat, dirMat, hash2, rng, noise2, fbm, clamp, lerp } from './util.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEX } from './gfx.js';
export { TEX };

export const CH = 64, SEG = 40;
const PI = Math.PI, H = PI / 2;
const PROF = [[-1500, -75], [-1250, -42], [-950, -26], [-700, -18], [-420, -12], [-300, -5], [-250, -1.5], [-220, 1], [-120, 8], [0, 18], [100, 28], [350, 52], [430, 72], [520, 200], [700, 265], [900, 400], [1100, 445], [1250, 560], [1380, 640], [1460, 800], [1640, 812], [1720, 640], [1820, 480]];
export const ZMIN = -1440, ZMAX = 1760;
export const KRAKEN_POS = new THREE.Vector3(40, 0, 1185);
export const SITES = [{ id: 'crystal', name: '수정 동굴', x: 190, z: 265 }, { id: 'fleet', name: '난파 함대', x: -170, z: 585 }, { id: 'city', name: '침몰한 도시', x: 150, z: 930 }, { id: 'grave', name: '고래 무덤', x: -150, z: 1290 }];

function prof(z) {
  if (z <= PROF[0][0]) return PROF[0][1];
  for (let i = 1; i < PROF.length; i++) if (z < PROF[i][0]) {
    const [z0, d0] = PROF[i - 1], [z1, d1] = PROF[i]; let t = (z - z0) / (z1 - z0); t = t * t * (3 - 2 * t);
    return lerp(d0, d1, t);
  }
  return PROF[PROF.length - 1][1];
}
export const warpZ = (x, z) => z + (noise2(x / 220, z / 400, 5) - 0.5) * 110;
// 해저 높이 (y, 음수)
export function floorY(x, z) {
  const zz = warpZ(x, z), d = prof(zz), amp = clamp(d * 0.35, 3, 46);
  let h = d + (fbm(x / 70, z / 70, 3, 1) - 0.5) * amp * 2;
  const r = noise2(x / 22, z / 22, 9); h -= r * r * r * clamp(d * 0.3, 2, 16);
  if (d < 110) { // 얕은 바다의 암반 능선
    const m = clamp((noise2(x / 95, z / 95, 60) - 0.42) * 4, 0, 1);
    if (m > 0) { const rg = 1 - Math.abs(noise2(x / 30, z / 30, 50) * 2 - 1); h -= rg * rg * rg * m * clamp(d * 0.55, 3, 17) * (0.7 + noise2(x / 7, z / 7, 52) * 0.5); }
  }
  // 크라켄 둥지: 움푹한 분화구
  const kd = Math.hypot(x - KRAKEN_POS.x, z - KRAKEN_POS.z);
  if (kd < 200) { const k = 1 - kd / 200; h = lerp(h, 600, k * k * (3 - 2 * k)); }
  const ys = -Math.max(2.5, h);
  if (d >= 8) return ys;
  // 해안과 육지: 완만한 해변에서 언덕, 산으로
  let yl = -d;
  if (d < 0) { const up = -d; yl = up + (fbm(x / 90, z / 90, 3, 31) - 0.35) * clamp(up * 0.9, 0, 24) + (up > 3 ? (noise2(x / 17, z / 17, 33) - 0.5) * 1.8 : 0); if (up > 30) yl += Math.pow(noise2(x / 55, z / 55, 35), 2) * (up - 30) * 1.6; yl = Math.max(yl, 0.4 + up * 0.15); }
  const k = clamp((d - 4) / 4, 0, 1); return lerp(yl, ys, k);
}
export const landZone = (x, z) => { const zz = warpZ(x, z); return zz > -275 ? 0 : zz > -700 ? 1 : 2; }; // 해변, 공룡의 숲, 빙하기 설원

// ---------- 머티리얼 ----------
export const uTime = { value: 0 };
const swayPatch = (s) => {
  s.uniforms.uTime = uTime;
  s.vertexShader = 'attribute float sway;\nuniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n float sw = sin(uTime*0.9 + position.x*0.13 + position.y*0.11) + 0.35*sin(uTime*2.3 + position.y*0.7 + position.z*0.5); transformed.x += sw*sway; transformed.z += cos(uTime*0.7 + position.z*0.1 + position.y*0.09)*sway*0.7;');
};
TEX.grain.repeat.set(1, 1);
export const swayMat = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, map: TEX.grain, normalMap: TEX.normal, normalScale: new THREE.Vector2(1.6, 1.6), shininess: 12, specular: 0x1a2426 });
swayMat.onBeforeCompile = swayPatch;
const cardMat = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, map: TEX.atlas, alphaTest: 0.42, shininess: 30, specular: 0x33402a, emissive: 0x1c2408 });
cardMat.onBeforeCompile = swayPatch;
const terrainMat = new THREE.MeshPhongMaterial({ vertexColors: true, map: TEX.grain, normalMap: TEX.normal, normalScale: new THREE.Vector2(1.3, 1.3), shininess: 8, specular: 0x182022 });
const stalk = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
const tube = new THREE.CylinderGeometry(1, 0.6, 1, 12, 1, true);

// 울퉁불퉁한 바위 원형
function rockGeo(seed, detail) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g);
  const P = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const d = 1 + (fbm(v.x * 1.2 + seed * 7, v.y * 1.2 + v.z * 0.8, 3, seed) - 0.5) * 1.0 + (noise2(v.x * 3.7 + v.z * 3.1, v.y * 3.9 - v.z * 2.2, seed + 5) - 0.5) * 0.24 + (noise2(v.x * 9 + v.z * 7, v.y * 9 - v.z * 6, seed + 9) - 0.5) * 0.07;
    v.multiplyScalar(d); P.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}
const ROCK_HI = [rockGeo(1, 3), rockGeo(2, 3), rockGeo(3, 3)], ROCK_LO = [rockGeo(4, 2), rockGeo(5, 2), rockGeo(6, 2)];

// 카드(텍스처 판) 빌더: 켈프 잎, 부채산호, 해초
class Cards {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.sw = []; this.idx = []; }
  // pts: 중심선 점들, side: 폭 방향, w: 폭, col: 아틀라스 열(0~3)
  strip(pts, side, w, colIdx, color, sw0, sw1, nrm) {
    const b = this.pos.length / 3, n = pts.length, u0 = colIdx * 0.25 + 0.004, u1 = u0 + 0.242;
    _cc.set(color);
    for (let i = 0; i < n; i++) {
      const p = pts[i], t = i / (n - 1), sw = lerp(sw0, sw1, t);
      this.pos.push(p[0] - side[0] * w, p[1] - side[1] * w, p[2] - side[2] * w, p[0] + side[0] * w, p[1] + side[1] * w, p[2] + side[2] * w);
      this.nor.push(nrm[0], nrm[1], nrm[2], nrm[0], nrm[1], nrm[2]); this.uv.push(u0, t, u1, t); this.col.push(_cc.r, _cc.g, _cc.b, _cc.r, _cc.g, _cc.b); this.sw.push(sw, sw);
      if (i < n - 1) { const a = b + i * 2; this.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  get empty() { return !this.pos.length; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sw, 1));
    g.setIndex(this.idx); g.computeBoundingSphere(); return g;
  }
}
const _cc = new THREE.Color(), _c1 = new THREE.Color(), _c2 = new THREE.Color();

const CORAL = [0xff5f8a, 0xff8a5c, 0xffc14a, 0xd655b8, 0x8a5ed0, 0xf2e85a, 0xff6f57, 0x45e0c8, 0xe9b8ff, 0xf4efe6, 0xc23a5a, 0x5a8ae0];
const pick = (r, a) => a[Math.floor(r() * a.length)];
const shade = (hex, k) => _c1.set(hex).multiplyScalar(k).getHex();

function rockColor(deep, D, land = 0) {
  const base = land ? 0x5a554a : D < 90 ? 0x3d5550 : D < 420 ? 0x3a4046 : 0x1e2026, top = land === 2 ? 0xf0f4f6 : land ? 0x8a8474 : D < 90 ? 0x6f8a78 : D < 420 ? 0x565c60 : 0x2c2e34; if (land) D = 999;
  return (v, n) => {
    const t = noise2(v.x * 0.45 + v.y * 0.3, v.z * 0.45 - v.y * 0.2, 71), u = clamp(n.y * 0.6 + 0.4, 0, 1);
    _c1.set(base).lerp(_c2.set(top), u * (0.5 + t * 0.6));
    if (D < 80) { if (t > 0.62 && n.y > 0.1) _c1.lerp(_c2.set(0xa56ac0), 0.55); else if (t < 0.3 && n.y > 0.2) _c1.lerp(_c2.set(0x7a8a3a), 0.45); else if (t > 0.5 && t < 0.56) _c1.lerp(_c2.set(0xd9a05a), 0.5); }
    return _c1.getHex();
  };
}
let COL = null;
function rock(gb, r, x, y, z, s, colFn, hi = false) {
  if (COL && s > 1.5) COL.push([x, y + s * 0.15, z, s * 0.8, s * 0.7]);
  gb.add(pick(r, hi ? ROCK_HI : ROCK_LO), mat([x, y + s * 0.15, z], [r() * 6, r() * 6, r() * 6], [s * (0.8 + r() * 0.5), s * (0.6 + r() * 0.6), s * (0.8 + r() * 0.5)]), colFn);
}
// 큰 바위 군락. 반환: 꼭대기 좌표들 (산호 배치용)
function formation(gb, r, x, y, z, S, colFn, tall = 1) {
  const tops = [], k = 3 + Math.floor(r() * 4);
  for (let i = 0; i < k; i++) {
    const a = r() * 6.3, d = r() * S * 0.7, sx = S * (0.45 + r() * 0.5), sy = sx * (0.7 + r() * 0.9) * tall, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = floorY(px, pz) + sy * 0.45;
    gb.add(pick(r, ROCK_HI), mat([px, py, pz], [r() * 0.5, r() * 6, r() * 0.5], [sx, sy, sx * (0.7 + r() * 0.6)]), colFn);
    tops.push([px, py + sy * 0.8, pz, sx]); if (COL) COL.push([px, py, pz, sx * 0.82, sy * 0.86]);
  }
  return tops;
}
function arch(gb, r, x, y, z, S, colFn) {
  const a = r() * PI, dx = Math.cos(a) * S, dz = Math.sin(a) * S;
  for (const s of [1, -1]) gb.add(pick(r, ROCK_HI), mat([x + dx * s, y + S * 0.7, z + dz * s], [0, r() * 6, 0], [S * 0.55, S * 1.3, S * 0.6]), colFn);
  gb.add(pick(r, ROCK_HI), mat([x, y + S * 1.75, z], [0, -a, 0], [S * 1.75, S * 0.5, S * 0.7], 'YXZ'), colFn);
  if (COL) { for (const s of [1, -1]) COL.push([x + dx * s, y + S * 0.7, z + dz * s, S * 0.48, S * 1.15]); for (const k of [-1.2, -0.6, 0, 0.6, 1.2]) COL.push([x + dx * k, y + S * 1.75, z + dz * k, S * 0.55, S * 0.42]); }
  return [[x, y + S * 2.15, z, S]];
}

function kelp(gb, cards, r, x, y, z, hgt) {
  const n = Math.ceil(hgt / 2.4), sl = hgt / n, lx = (r() - 0.5) * 0.1, lz = (r() - 0.5) * 0.1, amp = hgt * 0.055;
  const g = 0.75 + r() * 0.35;
  for (let i = 0; i < n; i++) gb.add(stalk, mat([x + lx * (i + 0.5) * sl, y + (i + 0.5) * sl, z + lz * (i + 0.5) * sl], [lz, 0, -lx], [0.06, sl * 1.02, 0.06]), 0x6a6a1c, { sway: (v) => Math.pow(clamp((i + 0.5 + v) / n, 0, 1), 1.3) * amp });
  const nb = Math.floor(hgt / 0.42);
  for (let i = 0; i < nb; i++) {
    const t = (i + 1.5) / (nb + 1), yy = t * hgt, a = i * 2.4 + r() * 0.8, L = 1.1 + r() * 1.3, ca = Math.cos(a), sa = Math.sin(a), sw = Math.pow(t, 1.3) * amp;
    const bx = x + lx * yy, by = y + yy, bz = z + lz * yy, rise = 0.05 + r() * 0.45;
    const pts = [[bx, by, bz], [bx + ca * L * 0.45, by + L * rise * 0.5, bz + sa * L * 0.45], [bx + ca * L * 0.85, by + L * (rise * 0.6 - 0.12), bz + sa * L * 0.85], [bx + ca * L * 1.1, by + L * (rise * 0.35 - 0.4), bz + sa * L * 1.1]];
    cards.strip(pts, [-sa, 0.25, ca], 0.2 + r() * 0.13, 0, _c2.setRGB(g * (0.62 + r() * 0.25), g * (0.85 + r() * 0.2), g * 0.5).getHex(), sw, sw + 0.14, [ca * 0.4, 0.9, sa * 0.4]);
    if (i % 3 === 0) gb.add(G.sph, mat([bx + ca * 0.12, by, bz + sa * 0.12], 0, [0.09, 0.14, 0.09]), 0x8a8a2a, { sway: sw }); // 기포주머니
  }
}
function card(cards, r, x, y, z, w, h, colIdx, color, sway) {
  const a = r() * PI, ca = Math.cos(a), sa = Math.sin(a), ln = (r() - 0.5) * 0.3;
  for (let k = 0; k < (colIdx === 1 ? 1 : 2); k++) { const c = k ? -sa : ca, s = k ? ca : sa; cards.strip([[x, y - 0.1, z], [x + ln * h * 0.5, y + h * 0.5, z], [x + ln * h, y + h, z]], [c, 0, s], w, colIdx, color, 0, sway, [0, 1, 0]); }
}
// 나무: 야자, 활엽수, 침엽수
function tree(gb, cards, r, x, y, z, kind) {
  const h = kind === 'palm' ? 6 + r() * 4 : kind === 'pine' ? 8 + r() * 7 : 7 + r() * 8, bark = kind === 'pine' ? 0x4a3626 : 0x6a5236;
  if (COL) COL.push([x, y + h * 0.4, z, 0.5, h * 0.45]);
  if (kind === 'palm') {
    const lx = (r() - 0.5) * 0.5, lz = (r() - 0.5) * 0.5; for (let i = 0; i < 5; i++) gb.add(stalk, mat([x + lx * i * i * 0.12, y + (i + 0.5) * h / 5, z + lz * i * i * 0.12], [lz * 0.3, 0, -lx * 0.3], [0.28 - i * 0.025, h / 5 * 1.05, 0.28 - i * 0.025]), i % 2 ? 0x8a7250 : 0x7a6444);
    const tx = x + lx * 16 * 0.12, tz = z + lz * 16 * 0.12, ty = y + h;
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.3 + r(), ca = Math.cos(a), sa = Math.sin(a), L = 3.2 + r() * 1.6; cards.strip([[tx, ty, tz], [tx + ca * L * 0.4, ty + L * 0.3, tz + sa * L * 0.4], [tx + ca * L * 0.8, ty + L * 0.1, tz + sa * L * 0.8], [tx + ca * L * 1.1, ty - L * 0.45, tz + sa * L * 1.1]], [-sa, 0.2, ca], 0.75, 0, 0x8fd060, 0.02, 0.18, [ca * 0.3, 1, sa * 0.3]); }
    for (let i = 0; i < 3; i++) gb.add(G.sph, mat([tx + (r() - 0.5) * 0.6, ty - 0.3, tz + (r() - 0.5) * 0.6], 0, 0.22), 0x5a4426);
  } else if (kind === 'pine') {
    gb.add(stalk, mat([x, y + h * 0.25, z], 0, [0.3, h * 0.5, 0.3]), bark);
    for (let i = 0; i < 4; i++) gb.add(G.cone, mat([x, y + h * (0.32 + i * 0.19), z], 0, [h * (0.3 - i * 0.055), h * 0.3, h * (0.3 - i * 0.055)]), (v) => (v.y > y + h * (0.36 + i * 0.19) ? 0xf2f6f8 : i % 2 ? 0x2f5a3a : 0x275032), { sway: 0.03 });
  } else {
    gb.add(stalk, mat([x, y + h * 0.3, z], [(r() - 0.5) * 0.15, 0, (r() - 0.5) * 0.15], [0.42, h * 0.62, 0.42]), bark);
    for (let i = 0; i < 4; i++) { const s = h * (0.26 + r() * 0.14), flat = kind === 'acacia' ? 0.35 : 0.75; gb.add(pick(r, ROCK_LO), mat([x + (r() - 0.5) * h * 0.4, y + h * (0.62 + r() * 0.22), z + (r() - 0.5) * h * 0.4], [0, r() * 6, 0], [s, s * flat, s]), (v, n) => (n.y > 0.2 ? (i % 2 ? 0x4f9a3a : 0x66ad42) : 0x2f6a2a), { sway: 0.05 }); }
    for (let i = 0; i < 3; i++) gb.add(stalk, dirMat([x, y + h * 0.5, z], [r() - 0.5, 0.8, r() - 0.5], h * 0.3, 0.12), bark);
  }
}
function coral(gb, cards, r, x, y, z, s) {
  if (y > -1.5) return;
  const t = Math.floor(r() * 9), c = pick(r, CORAL);
  if (t === 0 || t === 1) { // 가지산호
    for (let i = 0; i < 6; i++) {
      const d = [r() - 0.5, 0.7 + r() * 0.6, r() - 0.5], L = s * (0.6 + r() * 0.7); gb.add(G.cone, dirMat([x, y - 0.1, z], d, L, s * 0.11), c);
      const l = Math.hypot(...d), bx = x + d[0] / l * L * 0.5, by = y + d[1] / l * L * 0.5, bz = z + d[2] / l * L * 0.5;
      for (let k = 0; k < 2; k++) gb.add(G.cone, dirMat([bx, by, bz], [d[0] + r() - 0.5, 0.8, d[2] + r() - 0.5], L * 0.55, s * 0.07), shade(c, 1.15));
    }
  } else if (t === 2) gb.add(pick(r, ROCK_LO), mat([x, y + s * 0.15, z], [0, r() * 6, 0], [s * 0.75, s * 0.5, s * 0.75]), (v) => (noise2(v.x * 6, v.z * 6 + v.y * 5, 3) > 0.5 ? c : shade(c, 0.72))); // 뇌산호
  else if (t === 3) card(cards, r, x, y, z, s * 0.9, s * 1.9, 1, c, 0.06); // 부채산호
  else if (t === 4) for (let i = 0; i < 5; i++) { const h = s * (0.5 + r() * 1.0), a = r() * 6.3, col = pick(r, [0xffc93a, 0xff9a2a, 0xb06ad9, 0xf2e85a]); gb.add(tube, mat([x + Math.cos(a) * s * 0.28, y + h / 2 - 0.1, z + Math.sin(a) * s * 0.28], [(r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3], [s * 0.17, h, s * 0.17]), (v) => (v.y > y + h * 0.75 ? shade(col, 1.1) : shade(col, 0.8))); } // 관해면
  else if (t === 5) { gb.add(G.cyl, mat([x, y + s * 0.12, z], 0, [s * 0.26, s * 0.3, s * 0.26]), 0x9a5a7a); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.3 + r(), rr = s * (0.08 + (i % 3) * 0.07); gb.add(G.cone, dirMat([x + Math.cos(a) * rr, y + s * 0.25, z + Math.sin(a) * rr], [Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6], s * 0.55, s * 0.035), i % 2 ? c : 0xfff0f6, { sway: 0.06 }); } } // 말미잘
  else if (t === 6) { gb.add(G.cone, mat([x, y + s * 0.3, z], [PI, 0, 0], [0.16 * s, s * 0.7, 0.16 * s]), shade(c, 0.6)); gb.add(pick(r, ROCK_LO), mat([x, y + s * 0.66, z], [0, r() * 6, 0], [s * 1.0, s * 0.09, s * 1.0]), c); } // 테이블산호
  else if (t === 7) card(cards, r, x, y, z, s * 0.7, s * 1.6, 3, c, 0.14); // 깃털산호
  else for (let i = 0; i < 5; i++) { const h = s * (0.7 + r() * 1.3), a = r() * 6.3, d = r() * s * 0.4; gb.add(G.sph, mat([x + Math.cos(a) * d, y + h * 0.4, z + Math.sin(a) * d], 0, [s * 0.14, h * 0.6, s * 0.14]), c); } // 기둥산호
}
function wreck(gb, r, x, y, z) {
  const a = r() * PI, wood = 0x4a3a2a, m = (p, rr, s) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeRotationZ(0.3)).multiply(mat(p, rr, s));
  gb.add(G.sph, m([0, 1.5, 0], 0, [3.2, 2.6, 11]), wood); gb.add(G.box, m([0, 3.4, 0], 0, [5.6, 0.4, 19]), 0x5a4a36);
  gb.add(G.box, m([0, 4.6, -7], 0, [5, 2.6, 4.5]), 0x3e3024);
  for (const zz of [-2, 5]) { gb.add(G.cyl, m([0, 9.5, zz], 0, [0.25, 13, 0.25]), wood); gb.add(G.cyl, m([0, 11, zz], [0, 0, H], [0.15, 7, 0.15]), wood); }
  gb.add(G.cone, m([0, 3.2, 12.5], [H - 0.3, 0, 0], [0.2, 6, 0.2]), wood);
  for (let i = 0; i < 6; i++) gb.add(G.box, m([(r() - 0.5) * 5, 3.7, (r() - 0.5) * 16], [0, r(), 0], [1.2, 0.2, 0.5]), 0x2a2018);
}
function bones(gb, r, x, y, z) {
  const a = r() * PI, c = 0xe8e4d0, m = (p, rr, s) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(mat(p, rr, s));
  gb.add(G.cyl, m([0, 0.6, 0], [H, 0, 0], [0.35, 18, 0.35]), c);
  for (let i = 0; i < 9; i++) gb.add(G.tor, m([0, 0.5, -6 + i * 1.5], 0, [2.6 - Math.abs(i - 3) * 0.2, 3 - Math.abs(i - 3) * 0.25, 1.5]), c);
  gb.add(G.sph, m([0, 1, 10.5], 0, [1.6, 1.1, 3]), c); gb.add(G.cone, m([0, 0.6, 14], [H, 0, 0], [1.1, 5, 0.5]), c);
}
function ruins(gb, gl, r, x, y, z) {
  const c = 0x7a8478;
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * 6.3, px = x + Math.cos(a) * 9, pz = z + Math.sin(a) * 9, h = 4 + r() * 8, broken = r() < 0.4;
    gb.add(G.cyl, mat([px, y + h / 2 - 1, pz], [broken ? 0.15 : 0, 0, 0], [0.9, h, 0.9]), c); gb.add(G.box, mat([px, y - 0.5, pz], 0, [2.6, 1, 2.6]), c);
    if (!broken) gb.add(G.box, mat([px, y + h - 0.8, pz], 0, [2.4, 0.6, 2.4]), c);
  }
  gb.add(G.cyl, mat([x, y, z], 0, [5, 1.2, 5]), 0x6a746a); gb.add(G.cyl, mat([x, y + 1.6, z], 0, [1, 2.4, 1]), c);
  gl.add(G.ico, mat([x, y + 4, z], 0, 0.7), 0x4affe0);
}

export class World {
  constructor(scene, save) {
    this.scene = scene; this.save = save; this.chunks = new Map(); this.queue = [];
    this.treasures = []; this.vents = []; this.colliders = [];
  }
  update(px, pz) {
    const cx = Math.floor(px / CH), cz = Math.floor(pz / CH), R = this.R || 2;
    for (const [k, c] of this.chunks) if (Math.abs(c.cx - cx) > R + 1 || Math.abs(c.cz - cz) > R + 1) this.drop(k, c);
    let best = null, bd = 1e9;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const k = (cx + i) + ',' + (cz + j);
      if (!this.chunks.has(k)) { const d = i * i + j * j; if (d < bd) { bd = d; best = [cx + i, cz + j, k]; } }
    }
    if (best) this.make(...best); // 프레임당 1개
    return !best;
  }
  drop(k, c) {
    this.scene.remove(c.group);
    c.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.treasures = this.treasures.filter((t) => t.chunk !== k);
    this.vents = this.vents.filter((t) => t.chunk !== k); this.colliders = this.colliders.filter((t) => t[5] !== k);
    this.chunks.delete(k);
  }
  make(cx, cz, key) {
    const group = new THREE.Group(), ox = cx * CH, oz = cz * CH, n = SEG + 1, st = CH / SEG;
    // 지형
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = [], c = new THREE.Color(), c2 = new THREE.Color();
    const hs = new Float32Array((n + 2) * (n + 2));
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) hs[(j + 1) * (n + 2) + i + 1] = floorY(ox + i * st, oz + j * st);
    const hh = (i, j) => hs[(j + 1) * (n + 2) + i + 1];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = ox + i * st, z = oz + j * st, y = hh(i, j), q = j * n + i, p = q * 3, d = -y;
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z; uv[q * 2] = x * 0.085; uv[q * 2 + 1] = z * 0.085;
      const gx = (hh(i + 1, j) - hh(i - 1, j)) / (2 * st), gz = (hh(i, j + 1) - hh(i, j - 1)) / (2 * st), slope = Math.hypot(gx, gz), nl = Math.hypot(gx, 1, gz);
      nor[p] = -gx / nl; nor[p + 1] = 1 / nl; nor[p + 2] = -gz / nl;
      const nz = noise2(x / 9, z / 9, 3), n2 = noise2(x / 3.1, z / 3.1, 8);
      if (d < 90) c.set(0xb7d6c4).lerp(c2.set(0x86b8ad), nz); else if (d < 420) c.set(0x8a8f86).lerp(c2.set(0x6a7078), nz); else c.set(0x4a4e58).lerp(c2.set(0x3a3640), nz);
      const rk = clamp((slope - 0.38) * 2.6, 0, 1);
      c.lerp(c2.set(d < 90 ? 0x40574f : 0x2a2e34), rk);
      if (d < 80) { if (rk > 0.3 && n2 > 0.6) c.lerp(c2.set(0xa56ac0), 0.5); else if (rk > 0.3 && n2 < 0.3) c.lerp(c2.set(0x6f8a3a), 0.4); else if (nz > 0.74) c.lerp(c2.set(0xb08ad0), 0.35); }
      if (y > 0.3) { // 육지 색
        const lz = warpZ(x, z);
        if (y < 2.4) c.set(0xe9dcae).lerp(c2.set(0xd9c88e), nz);
        else if (lz > -700) c.set(0x3f7a30).lerp(c2.set(0x6f9f42), nz);
        else if (lz > -900) c.set(0x6f9f42).lerp(c2.set(0xe8f0f4), clamp((-700 - lz) / 200, 0, 1));
        else c.set(0xf2f6f9).lerp(c2.set(0xcfdbe4), nz);
        if (y >= 2.4) c.lerp(c2.set(lz > -800 ? 0x6a6252 : 0x8a8e94), rk);
      }
      c.multiplyScalar(0.88 + n2 * 0.24);
      col[p] = c.r; col[p + 1] = c.g; col[p + 2] = c.b;
    }
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) { const a = j * n + i, b = a + 1, d = a + n, e = d + 1; idx.push(a, d, b, b, d, e); }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(col, 3)); tg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    tg.setIndex(idx);
    group.add(new THREE.Mesh(tg, terrainMat));

    // 장식
    const r = rng(cx * 7919 + cz * 104729 + 13), gb = new GB(), gl = new GB(), cards = new Cards(); COL = [];
    const at = () => { const x = ox + r() * CH, z = oz + r() * CH; return [x, floorY(x, z), z]; };
    const mid = floorY(ox + CH / 2, oz + CH / 2), D = -mid, zz = warpZ(ox + CH / 2, oz + CH / 2);
    const land = mid > 0.6, lzone = zz > -275 ? 0 : zz > -700 ? 1 : 2;
    const rockCol = rockColor(0, D, land ? (lzone === 2 ? 2 : 1) : 0);
    const tre = (x, y, z, type, val, i) => {
      const id = key + ':' + i; if (this.save.got[id]) return;
      const g2 = new GB();
      if (type === 'chest') { g2.add(G.box, mat([0, 0.3, 0], 0, [1, 0.6, 0.7]), 0xffc83a); g2.add(G.cyl, mat([0, 0.6, 0], [0, 0, H], [0.35, 1, 0.35]), 0xffe27a); }
      else if (type === 'pearl') g2.add(G.sphHi, mat([0, 0.5, 0], 0, 0.35), 0xfff4ff);
      else if (type === 'log') { g2.add(G.cyl, mat([0, 0.5, 0], [0, 0, 0.5], [0.16, 0.6, 0.16]), 0xffe27a); g2.add(G.sph, mat([-0.17, 0.85, 0], 0, 0.1), 0xfff6c8); }
      else { g2.add(G.ico, mat([0, 0.7, 0], 0, [0.35, 0.6, 0.35]), 0x4affe0); }
      const m = new THREE.Mesh(g2.build(), M.glow); m.position.set(x, y, z); group.add(m);
      this.treasures.push({ id, chunk: key, mesh: m, pos: m.position, type, val });
    };
    const garden = (tops) => { for (const [x, y, z, s] of tops) for (let i = 0; i < 4; i++) { const px = x + (r() - 0.5) * s, pz = z + (r() - 0.5) * s; coral(gb, cards, r, px, y - Math.hypot(px - x, pz - z) * 0.35, pz, 0.7 + r() * 1.1); } };

    if (land) { // 육지 식생
      const kind = lzone === 2 ? 'pine' : lzone === 0 ? 'palm' : null;
      for (let i = 0; i < (lzone === 1 ? 15 : lzone === 2 ? 7 : 5); i++) { const [x, y, z] = at(); if (y < 2.6) continue; if (lzone === 1 && noise2(x / 50, z / 50, 66) < 0.33) continue; tree(gb, cards, r, x, y, z, kind || (y < 5 ? 'palm' : r() < 0.25 ? 'acacia' : 'broad')); }
      if (lzone !== 2) for (let i = 0; i < 70; i++) { const [x, y, z] = at(); if (y > 2.6) card(cards, r, x, y, z, 0.8, 0.7 + r() * 1.1, 2, 0xffffff, 0.16); }
      if (lzone === 1) for (let i = 0; i < 26; i++) { const [x, y, z] = at(); if (y > 2.6) card(cards, r, x, y, z, 1.1, 1.4 + r() * 1.4, 3, 0x4fb040, 0.14); }
      if (r() < 0.5) { const [x, y, z] = at(); if (y > 3) formation(gb, r, x, y, z, 4 + r() * 6, rockCol, 1.2); }
    } else if (D < 85) { // 얕은 바다: 산호, 해초
      const nCoral = D < 45 ? 90 : 36;
      for (let i = 0; i < nCoral; i++) { const [x, y, z] = at(); if (noise2(x / 30, z / 30, 21) > 0.3) coral(gb, cards, r, x, y, z, 0.7 + r() * 1.9); }
      for (let i = 0; i < 40; i++) { const [x, y, z] = at(); if (y < -1.5 && noise2(x / 40, z / 40, 33) > 0.46) card(cards, r, x, y, z, 0.7, 1 + r() * 1.3, 2, 0xffffff, 0.2); }
      if (zz > 70 && zz < 420) { // 켈프 숲
        for (let i = 0; i < 30; i++) { const [x, y, z] = at(); const d = -y; if (noise2(x / 45, z / 45, 44) > 0.3 && d > 10) for (let q = 0, nq = 1 + Math.floor(r() * 3); q < nq; q++) { const kx = x + (r() - 0.5) * 1.6, kz = z + (r() - 0.5) * 1.6; kelp(gb, cards, r, kx, floorY(kx, kz), kz, Math.min(d - 1.5, 20 + r() * 20)); } }
      }
      for (let q = 0; q < 2; q++) if (r() < (q ? 0.45 : 0.9)) { const [x, y, z] = at(); garden(formation(gb, r, x, y, z, 6 + r() * 8, rockCol, zz > 70 ? 1.9 : 1.1)); }
      if (r() < 0.35) { const [x, y, z] = at(); garden(arch(gb, r, x, y, z, 4 + r() * 3.5, rockCol)); } // 바위 아치
      if (r() < 0.3) { // 대왕조개와 진주
        const [x, y, z] = at();
        for (const s of [1, -1]) gb.add(G.dome, mat([x, y + 0.3, z], [0, 0, s * 2.2], [1.3, 0.5, 1]), 0x7a9ad0);
        tre(x, y + 0.3, z, 'pearl', 12, 0);
      }
    }
    for (let i = 0; i < (D < 90 ? 10 : 7); i++) { const [x, y, z] = at(); rock(gb, r, x, y, z, 0.5 + r() * r() * (D < 90 ? 3.5 : 6), rockCol); }
    for (let i = 0; i < 26; i++) { const [x, y, z] = at(); rock(gb, r, x, y - 0.05, z, 0.08 + r() * 0.22, rockCol); } // 자갈
    if (D >= 85 && r() < 0.5) { const [x, y, z] = at(); formation(gb, r, x, y, z, 7 + r() * 10, rockCol, 1 + r()); }
    if (D >= 80) { // 깊은 바다 장식
      for (let i = 0; i < 9; i++) {
        const [x, y, z] = at(), t = r();
        if (t < 0.35) { for (let k = 0; k < 6; k++) { const h = 0.8 + r() * 1.6, px = x + r() - 0.5, pz = z + r() - 0.5; gb.add(stalk, mat([px, y + h / 2, pz], 0, [0.07, h, 0.07]), 0xe8e0d0); gl.add(G.sph, mat([px, y + h, pz], 0, [0.09, 0.2, 0.09]), 0xff3a4a); } } // 관벌레
        else if (t < 0.55) gb.add(tube, mat([x, y + 1, z], 0, [0.7, 2.2, 0.7]), 0xe6eef2); // 유리해면
        else if (t < 0.8) { card(cards, r, x, y, z, 0.9, 2 + r() * 1.5, r() < 0.5 ? 3 : 1, pick(r, [0xd97ae0, 0xf2f2ff, 0xff8a6a]), 0.1); if (D > 250) gl.add(G.sph, mat([x, y + 2.6, z], 0, 0.1), 0x9affea); } // 심해 산호
        else if (D > 250) for (let k = 0; k < 6; k++) gl.add(G.sph, mat([x + (r() - 0.5) * 4, y + 0.15, z + (r() - 0.5) * 4], 0, 0.08 + r() * 0.1), pick(r, [0x4affe0, 0x7a9aff, 0xc87aff])); // 발광 군락
      }
      if (D > 360 && r() < 0.35) { // 열수 분출공
        const [x, y, z] = at();
        for (let i = 0; i < 3; i++) { const h = 4 + r() * 7, px = x + (r() - 0.5) * 5, pz = z + (r() - 0.5) * 5; gb.add(ROCK_LO[i], mat([px, y + h / 2 - 0.5, pz], 0, [1 + r(), h * 0.6, 1 + r()]), 0x26221e); gl.add(G.sph, mat([px, y + h * 1.05 - 0.5, pz], 0, [0.3, 0.2, 0.3]), 0xff7a2a); }
      }
    }
    // 숨겨진 장소
    for (const st of SITES) if (st.x >= ox && st.x < ox + CH && st.z >= oz && st.z < oz + CH) {
      const x = st.x, z = st.z, y = floorY(x, z);
      if (st.id === 'crystal') { for (let i = 0; i < 7; i++) { const a = i / 7 * 6.3, px = x + Math.cos(a) * 11, pz = z + Math.sin(a) * 11; if (i !== 0) formation(gb, r, px, y, pz, 5, rockCol, 2.4); for (let k = 0; k < 5; k++) { const cx2 = x + Math.cos(a + k) * (3 + k * 1.6), cz2 = z + Math.sin(a + k) * (3 + k * 1.6); gl.add(G.cone, dirMat([cx2, floorY(cx2, cz2) - 0.3, cz2], [r() - 0.5, 1.4, r() - 0.5], 1.5 + r() * 3.5, 0.3 + r() * 0.3), pick(r, [0x4affe0, 0xc87aff, 0x7ac8ff, 0xff7ae0])); } } }
      else if (st.id === 'fleet') { for (let i = 0; i < 3; i++) { const px = x + (i - 1) * 24, pz = z + (i % 2) * 16 - 8; wreck(gb, r, px, floorY(px, pz), pz); if (i !== 1) tre(px + 3, floorY(px + 3, pz) + 0.6, pz, 'chest', 45, 6 + i); } }
      else if (st.id === 'city') { for (let i = 0; i < 4; i++) { const px = x + (i % 2 ? 1 : -1) * 16, pz = z + (i < 2 ? 1 : -1) * 16; ruins(gb, gl, r, px, floorY(px, pz), pz); } gb.add(G.cyl, mat([x, y + 6, z], 0, [2.2, 13, 2.2]), 0x7a8478); gb.add(G.sphHi, mat([x, y + 14.5, z], 0, [2.4, 3, 2.4]), 0x8a9488); for (const s2 of [1, -1]) { gb.add(G.cyl, mat([x + s2 * 3.4, y + 9, z], [0, 0, s2 * 0.5], [0.7, 7, 0.7]), 0x7a8478); gl.add(G.sph, mat([x + s2 * 0.9, y + 15, z + 2.1], 0, 0.35), 0x4affe0); } }
      else { for (let i = 0; i < 5; i++) { const a = i / 5 * 6.3, px = x + Math.cos(a) * 16, pz = z + Math.sin(a) * 16; bones(gb, r, px, floorY(px, pz), pz); for (let k = 0; k < 4; k++) gl.add(G.sph, mat([px + (r() - 0.5) * 9, floorY(px, pz) + 0.3, pz + (r() - 0.5) * 9], 0, 0.14), 0x9affea); } }
      tre(x, y + 1.2, z, 'relic', 110, 8); tre(x + 2.5, y + 0.6, z + 1.5, 'log', 20, 9);
    }
    // 랜드마크
    const lm = r();
    if (D > 35 && D < 480 && lm < 0.13) { const [x, y, z] = at(); wreck(gb, r, x, y, z); tre(x + 3, y + 0.5, z + 2, 'chest', 20 + Math.floor(D / 8), 1); if (r() < 0.6) tre(x - 3, y + 0.6, z - 2, 'log', 15, 4); }
    else if (D > 120 && lm < 0.22) { const [x, y, z] = at(); bones(gb, r, x, y, z); }
    else if (D > 240 && lm < 0.34) { const [x, y, z] = at(); ruins(gb, gl, r, x, y, z); tre(x, y + 3.5, z, 'relic', 40 + Math.floor(D / 6), 2); if (r() < 0.6) tre(x + 4, y + 0.6, z, 'log', 15, 5); }
    if (r() < 0.3) { const [x, y, z] = at(); tre(x, y + 0.2, z, D < 80 ? 'pearl' : 'relic', 8 + Math.floor(D / 12), 3); }
    // 산소 기포 샘
    if (D > 25 && r() < (D > 300 ? 0.4 : 0.28)) {
      const [x, y, z] = at();
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.3; gl.add(G.ico, mat([x + Math.cos(a) * 1.6, y + 0.2, z + Math.sin(a) * 1.6], 0, 0.3), 0x9af2ff); }
      const col2 = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 0.5, 16, 8, 1, true), ventMat); col2.position.set(x, y + 8, z); group.add(col2);
      this.vents.push({ chunk: key, pos: new THREE.Vector3(x, y + 2, z) });
    }
    for (const c of COL) { c.push(key); this.colliders.push(c); } COL = null;
    if (!gb.empty) group.add(new THREE.Mesh(gb.build(true), swayMat));
    if (!cards.empty) group.add(new THREE.Mesh(cards.build(), cardMat));
    if (!gl.empty) group.add(new THREE.Mesh(gl.build(), M.glow));
    this.scene.add(group);
    this.chunks.set(key, { cx, cz, group });
  }
}
const ventMat = new THREE.MeshBasicMaterial({ color: 0x9af2ff, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
