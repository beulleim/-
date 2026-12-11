import * as THREE from 'three';
import './gfx.js';

// ---------- 난수 / 노이즈 ----------
export function hash2(x, y, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sm = (t) => t * t * (3 - 2 * t);
export function noise2(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = sm(x - xi), yf = sm(y - yi);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s);
  const c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
export function fbm(x, y, o = 3, s = 0) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < o; i++) { v += a * noise2(x * f, y * f, s + i * 17); a *= 0.5; f *= 2.1; }
  return v;
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);

// ---------- 지오메트리 병합 빌더 ----------
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color(), _nm = new THREE.Matrix3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

export function mat(p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], ord = 'XYZ') {
  if (!r) r = [0, 0, 0];
  if (typeof s === 'number') s = [s, s, s];
  _q.setFromEuler(_e.set(r[0], r[1], r[2], ord));
  return new THREE.Matrix4().compose(_p.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2]));
}

export class GB {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.sw = []; this.idx = []; }
  // color: hex | fn(v, n) -> hex ; opt.belly: 배 색상, opt.sway: fn(v)->number | number
  add(geo, m, color, opt = {}) {
    const base = this.pos.length / 3;
    const P = geo.attributes.position, N = geo.attributes.normal;
    _nm.getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i);
      const ly = _v.y;
      _v.applyMatrix4(m);
      _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize();
      if (color === null) _c.fromBufferAttribute(geo.attributes.color, i);
      else {
        let hex = typeof color === 'function' ? color(_v, _n) : color;
        if (opt.belly !== undefined && _n.y < -0.35) hex = opt.belly;
        _c.set(hex);
      }
      this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z); this.col.push(_c.r, _c.g, _c.b);
      this.sw.push(typeof opt.sway === 'function' ? opt.sway(ly) : (opt.sway || 0));
    }
    if (geo.index) { const I = geo.index; for (let i = 0; i < I.count; i++) this.idx.push(base + I.getX(i)); }
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    return this;
  }
  get empty() { return this.pos.length === 0; }
  build(withSway = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (withSway) g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sw, 1));
    const uv = new Float32Array(this.pos.length / 3 * 2);
    for (let i = 0, j = 0; i < this.pos.length; i += 3, j += 2) { uv[j] = this.pos[i] * 0.11 + this.pos[i + 1] * 0.06; uv[j + 1] = this.pos[i + 2] * 0.11 + this.pos[i + 1] * 0.06; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// 공용 기본 도형 (저폴리)
export const G = {
  sph: new THREE.SphereGeometry(1, 14, 10),
  sphHi: new THREE.SphereGeometry(1, 22, 16),
  dome: new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  cone: new THREE.ConeGeometry(1, 1, 10),
  cone4: new THREE.ConeGeometry(1, 1, 4),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  ico: new THREE.IcosahedronGeometry(1, 0),
  dod: new THREE.DodecahedronGeometry(1, 0),
  tor: new THREE.TorusGeometry(1, 0.18, 8, 18, Math.PI),
  disc: new THREE.CylinderGeometry(1, 1, 0.06, 18),
  // 삼각 지느러미 (YZ 평면, 얇음): 밑변은 z축 -0.5..0.5, 꼭짓점은 y=1 뒤쪽으로 기울어짐
  fin: (() => {
    const s = new THREE.Shape(); s.moveTo(0.5, 0); s.quadraticCurveTo(0.12, 0.72, -0.6, 1); s.quadraticCurveTo(-0.3, 0.45, -0.5, 0); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, -0.03); g.rotateY(-Math.PI / 2); // x 얇게, z 길이
    return g;
  })(),
};

// 공용 머티리얼 (부드러운 음영 + 젖은 광택)
const skin = { vertexColors: true, shininess: 55, specular: 0x33444a };
export const M = {
  lit: new THREE.MeshPhongMaterial({ ...skin }),
  litDS: new THREE.MeshPhongMaterial({ ...skin, side: THREE.DoubleSide }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  ghost: new THREE.MeshPhongMaterial({ ...skin, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, emissive: 0x223344 }),
};
M.glow.defines = { NO_CAUSTIC: 1 };

const _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
// 원점 o에서 d 방향으로 뻗는 길이 len, 반지름 r 의 뿔/기둥용 행렬 (기본 도형의 y축 = 길이)
export function dirMat(o, d, len, r, rz = r) {
  _d.set(d[0], d[1], d[2]).normalize();
  _q.setFromUnitVectors(_up, _d);
  return new THREE.Matrix4().compose(_p.set(o[0] + _d.x * len / 2, o[1] + _d.y * len / 2, o[2] + _d.z * len / 2), _q, _s.set(r, len, rz));
}
