import * as THREE from 'three';
import { GB, G, M, mat, dirMat, hash2 } from './util.js';

const PI = Math.PI, H = PI / 2;
const part = (gb, role, p = [0, 0, 0], m = M.litDS, extra = {}) => ({ geo: gb.build(), m, p, role, ...extra });

// ---------- 몸 형태별 빌더 (길이 1 기준, 머리는 +Z) ----------
function fish(o) {
  const h = o.h ?? 0.24, w = o.w ?? 0.12, c = o.c, f = o.fin ?? c;
  const col = o.stripes !== undefined ? (v) => (Math.floor((v.z + 0.5) * (o.bands || 5)) % 2 ? o.stripes : c) : c;
  const g = new GB();
  g.add(G.sph, mat([0, 0, 0], 0, [w, h, 0.5]), col, { belly: o.belly });
  g.add(G.fin, mat([0, h * 0.8, -0.05], 0, [1, (o.dorsal ?? 0.8) * h * 1.5, 0.45]), f);
  if (o.anal) g.add(G.fin, mat([0, -h * 0.8, -0.05], [0, 0, PI], [1, o.anal * h * 1.5, 0.4]), f);
  for (const s of [1, -1]) {
    g.add(G.fin, mat([s * w * 0.9, -h * 0.2, 0.15], [0, 0, -s * 2.0], [1, h * 0.9, 0.2]), f);
    g.add(G.sph, mat([s * w * 0.75, h * 0.25, 0.33], 0, 0.035 * (o.eye || 1)), o.eyeC ?? 0x101010);
    if (o.spines) for (let i = 0; i < 5; i++) g.add(G.cone, dirMat([s * w * 0.5, 0, 0.2 - i * 0.12], [s, 0.5 - i * 0.1, -0.3], 0.35, 0.012), o.stripes ?? f);
  }
  if (o.spines) for (let i = 0; i < 6; i++) g.add(G.cone, dirMat([0, h * 0.7, 0.25 - i * 0.1], [0, 1, -0.4], 0.35, 0.012), f);
  if (o.bill) g.add(G.cone, mat([0, 0, 0.5 + o.bill / 2], [H, 0, 0], [0.02, o.bill, 0.02]), c);
  if (o.teeth) for (let i = -2; i <= 2; i++) g.add(G.cone, mat([i * w * 0.25, -h * 0.25, 0.42 - Math.abs(i) * 0.02], [PI, 0, 0], [0.012, 0.09, 0.012]), 0xffffff);
  if (o.armor) g.add(G.box, mat([0, 0, 0.3], 0, [w * 2.1, h * 1.9, 0.38]), o.armor);
  const t = new GB();
  t.add(G.cone4, mat([0, 0, -0.14], [H, 0, 0], [0.025, 0.3, h * (o.tailH ?? 1.2)]), f);
  const parts = [part(g, 'body'), part(t, 'tail', [0, 0, -0.44])];
  if (o.lure || o.photo) {
    const gl = new GB();
    if (o.lure) { g.add(G.cyl, dirMat([0, h * 0.8, 0.3], [0, 0.8, 1], 0.35, 0.008), c); gl.add(G.sph, mat([0, h * 0.8 + 0.22, 0.58], 0, 0.05), o.lure); }
    if (o.photo) for (let i = 0; i < 6; i++) for (const s of [1, -1]) gl.add(G.sph, mat([s * w * 0.9, -h * 0.3, 0.3 - i * 0.12], 0, 0.018), o.photo);
    parts[0] = part(g, 'body'); parts.push(part(gl, 'glow', [0, 0, 0], M.glow));
  }
  return { anim: 'fish', parts };
}

function shark(o) {
  const c = o.c, fat = o.fat || 1, belly = o.belly ?? 0xe6edf0;
  const col = o.spots !== undefined ? (v) => (hash2(Math.floor(v.x * 38), Math.floor(v.z * 16 + v.y * 11)) > 0.7 ? o.spots : c) : c;
  const g = new GB();
  g.add(G.sphHi, mat([0, 0, 0], 0, [0.1 * fat, 0.105 * fat, 0.5]), col, { belly });
  g.add(G.cone, mat([0, -0.005, 0.42], [H, 0, 0], [0.075 * fat, 0.22, 0.06 * fat]), c, { belly });
  if (o.goblin) g.add(G.cone4, mat([0, 0.045, 0.56], [H, 0, 0], [0.03, 0.3, 0.012]), c);
  if (o.hammer) g.add(G.box, mat([0, 0, 0.5], 0, [0.36, 0.03, 0.09]), c);
  g.add(G.fin, mat([0, 0.09 * fat, 0.05], 0, [1, 0.17, 0.2]), c);
  g.add(G.fin, mat([0, 0.07 * fat, -0.27], 0, [1, 0.05, 0.07]), c);
  for (const s of [1, -1]) {
    g.add(G.fin, mat([s * 0.08 * fat, -0.04, 0.15], [0, 0, -s * (H + 0.35)], [1, 0.2, 0.14]), c);
    g.add(G.sph, mat(o.hammer ? [s * 0.17, 0, 0.5] : [s * 0.07 * fat, 0.02, 0.36], 0, 0.014), 0x050505);
  }
  if (o.teeth) g.add(G.box, mat([0, -0.062 * fat, 0.36], 0, [0.085 * fat, 0.014, 0.07]), 0xffffff);
  const t = new GB();
  t.add(G.cone, mat([0, 0, 0], [H, 0, 0], [0.035, 0.16, 0.04]), c);
  t.add(G.cone4, mat([0, 0.09, -0.1], [H + 0.9, 0, 0], [0.02, 0.26, 0.07]), c);
  t.add(G.cone4, mat([0, -0.05, -0.07], [H - 0.8, 0, 0], [0.02, 0.16, 0.05]), c);
  return { anim: 'fish', parts: [part(g, 'body'), part(t, 'tail', [0, 0, -0.42])] };
}

function whale(o) {
  const c = o.c, fat = o.fat || 1, belly = o.belly;
  const g = new GB();
  g.add(G.sphHi, mat([0, 0, 0.08], 0, [0.13 * fat, 0.13 * fat, 0.42]), c, { belly });
  if (o.boxHead) g.add(G.box, mat([0, 0.02, 0.33], 0, [0.2 * fat, 0.2 * fat, 0.36]), c);
  if (o.beak) g.add(G.cone, mat([0, -0.01, 0.52], [H, 0, 0], [0.035, 0.14, 0.03]), c, { belly });
  if (o.tusk) g.add(G.cone, mat([0.02, 0, 0.72], [H, 0, 0], [0.01, 0.5, 0.01]), 0xf4f0e0);
  g.add(G.cone, mat([0, 0, -0.28], [-H, 0, 0], [0.09 * fat, 0.34, 0.09 * fat]), c, { belly });
  if (o.dorsal !== 0) g.add(G.fin, mat([0, 0.11 * fat, -0.08], 0, [1, o.dorsal ?? 0.07, 0.12]), c);
  for (const s of [1, -1]) {
    g.add(G.fin, mat([s * 0.11 * fat, -0.06, 0.2], [0, 0, -s * (H + 0.5)], [1, o.pec ?? 0.16, 0.1]), o.pecC ?? c);
    g.add(G.sph, mat([s * 0.115 * fat, 0, 0.36], 0, 0.012), 0x050505);
    if (o.patch) g.add(G.sph, mat([s * 0.105 * fat, 0.04, 0.33], 0, [0.02, 0.025, 0.05]), 0xffffff);
    if (o.whisk) g.add(G.cyl, dirMat([s * 0.04, -0.03, 0.48], [s, -0.2, 0.3], 0.1, 0.004), 0xffffff);
  }
  const t = new GB();
  t.add(G.cone4, mat([0, 0, -0.07], [H, 0, 0], [0.2 * (o.fluke ?? 1), 0.14, 0.015]), c);
  return { anim: 'whale', parts: [part(g, 'body'), part(t, 'tail', [0, 0, -0.44])] };
}

function ray(o) {
  const c = o.c, g = new GB();
  const col = o.spots !== undefined ? (v) => (hash2(Math.floor(v.x * 20), Math.floor(v.z * 20)) > 0.75 ? o.spots : c) : c;
  g.add(G.sph, mat([0, 0, 0], 0, [0.2, 0.05, 0.3]), col, { belly: o.belly ?? 0xf0f0f0 });
  g.add(G.cone, mat([0, 0, -0.5], [-H, 0, 0], [0.012, 0.6, 0.012]), c);
  for (const s of [1, -1]) {
    if (o.manta) g.add(G.cone, mat([s * 0.09, 0, 0.32], [H, 0, 0], [0.025, 0.14, 0.03]), c);
    g.add(G.sph, mat([s * 0.1, 0.04, 0.2], 0, 0.014), 0x050505);
  }
  const wing = (s) => { const w = new GB(); w.add(G.fin, mat([0, 0, 0.05], [0, 0, -s * H], [1, o.span ?? 0.5, 0.55]), col); return w; };
  return { anim: 'ray', parts: [part(g, 'body'), part(wing(1), 'wingR', [0.14, 0, 0]), part(wing(-1), 'wingL', [-0.14, 0, 0])] };
}

function turtle(o) {
  const g = new GB();
  g.add(G.dome, mat([0, 0, 0], 0, [0.3, 0.17, 0.38]), (v) => (hash2(Math.floor(v.x * 9), Math.floor(v.z * 9)) > 0.5 ? o.c : o.c2));
  g.add(G.disc, mat([0, 0, 0], 0, [0.29, 1, 0.37]), 0xd8d2a0);
  g.add(G.sph, mat([0, 0.02, 0.45], 0, [0.07, 0.06, 0.1]), o.skin);
  for (const s of [1, -1]) {
    g.add(G.sph, mat([s * 0.055, 0.04, 0.5], 0, 0.014), 0x050505);
    g.add(G.fin, mat([s * 0.2, 0, -0.3], [0, 0, -s * (H + 0.2)], [1, 0.16, 0.12]), o.skin);
  }
  const wing = (s) => { const w = new GB(); w.add(G.fin, mat([0, 0, 0], [0, 0, -s * H], [1, 0.42, 0.16]), o.skin); return w; };
  return { anim: 'ray', parts: [part(g, 'body'), part(wing(1), 'wingR', [0.24, 0, 0.2]), part(wing(-1), 'wingL', [-0.24, 0, 0.2])] };
}

function reptile(o) {
  const c = o.c, nl = o.neck ?? 0.35, g = new GB(), belly = o.belly ?? 0xd9d4b8;
  g.add(G.sphHi, mat([0, 0, 0], 0, [0.13, 0.11, 0.26]), c, { belly });
  g.add(G.cone, mat([0, 0.01, 0.12 + nl / 2], [H, 0, 0], [0.07, nl + 0.2, 0.065]), c, { belly });
  const hz = 0.2 + nl, hs = o.head ?? 1;
  g.add(G.sph, mat([0, 0.01, hz], 0, [0.045 * hs, 0.04 * hs, 0.09 * hs]), c, { belly });
  g.add(G.cone, mat([0, 0, hz + 0.1 * hs], [H, 0, 0], [0.035 * hs, 0.16 * hs, 0.028 * hs]), c);
  for (const s of [1, -1]) {
    g.add(G.sph, mat([s * 0.035 * hs, 0.03 * hs, hz + 0.03], 0, 0.012 * hs), o.eyeC ?? 0xffe04a);
    g.add(G.fin, mat([s * 0.1, -0.05, -0.15], [0, 0, -s * (H + 0.5)], [1, 0.22, 0.1]), c);
    if (o.teeth) for (let i = 0; i < 4; i++) g.add(G.cone, mat([s * 0.02 * hs, -0.02 * hs, hz + 0.05 * hs + i * 0.03 * hs], [PI, 0, 0], [0.006 * hs, 0.035 * hs, 0.006 * hs]), 0xffffff);
  }
  const t = new GB();
  t.add(G.cone, mat([0, 0, -0.2], [-H, 0, 0], [0.08, 0.45, 0.07]), c, { belly });
  if (o.tailFin) t.add(G.cone4, mat([0, 0, -0.36], [H, 0, 0], [0.015, 0.2, 0.1]), c);
  const wing = (s) => { const w = new GB(); w.add(G.fin, mat([0, 0, 0], [0, 0, -s * (H + 0.3)], [1, 0.3, 0.12]), c); return w; };
  return { anim: 'reptile', parts: [part(g, 'body'), part(t, 'tail', [0, 0, -0.18]), part(wing(1), 'wingR', [0.1, -0.04, 0.12]), part(wing(-1), 'wingL', [-0.1, -0.04, 0.12])] };
}

function jelly(o) {
  const g = new GB(), t = new GB(), m = o.glow ? M.glow : M.ghost;
  g.add(G.dome, mat([0, 0, 0], 0, [0.5, 0.4, 0.5]), o.c);
  g.add(G.dome, mat([0, -0.02, 0], 0, [0.3, 0.2, 0.3]), o.c2 ?? o.c);
  const n = o.n ?? 8, L = o.len ?? 1.2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2, r = i % 2 ? 0.4 : 0.2, l = L * (0.6 + hash2(i, 7) * 0.4);
    t.add(G.cone, mat([Math.cos(a) * r, -l / 2, Math.sin(a) * r], [PI, 0, 0], [0.025, l, 0.025]), o.c2 ?? o.c);
  }
  return { anim: 'jelly', parts: [part(g, 'body', [0, 0, 0], m), part(t, 'tail', [0, 0, 0], m)] };
}

function squid(o) {
  const c = o.c, g = new GB(), t = new GB(), L = o.arm ?? 0.5, sp = o.spread ?? 0.12;
  if (o.shell) {
    g.add(G.sphHi, mat([0, 0.05, 0.1], 0, [0.16, 0.4, 0.4]), (v) => (Math.floor((Math.atan2(v.y - 0.05, v.z - 0.1) + PI) * 3) % 2 ? o.shell : 0xf5efe0));
    g.add(G.sph, mat([0, -0.12, -0.25], 0, [0.12, 0.14, 0.16]), c);
  } else if (o.octo) {
    g.add(G.sphHi, mat([0, 0.03, 0.12], 0, [0.2, 0.2, 0.28]), c);
    g.add(G.sph, mat([0, 0, -0.15], 0, [0.14, 0.12, 0.14]), c);
  } else {
    g.add(G.cone, mat([0, 0, 0.15], [H, 0, 0], [0.11, 0.7, 0.11]), c, { belly: o.belly });
    g.add(G.sph, mat([0, 0, -0.24], 0, [0.09, 0.085, 0.1]), c);
    for (const s of [1, -1]) g.add(G.fin, mat([s * 0.03, 0, 0.36], [0, 0, -s * H], [1, 0.16, 0.22]), c);
  }
  for (const s of [1, -1]) {
    g.add(G.sph, mat([s * (o.octo ? 0.12 : 0.085), 0.03, -0.2], 0, o.eye ?? 0.035), o.eyeC ?? 0x111111);
    if (o.ears) g.add(G.disc, mat([s * 0.2, 0.2, 0.15], [0, 0, s * 0.6], [0.12, 1, 0.09]), c);
  }
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2 + 0.2;
    t.add(G.cone, dirMat([Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [Math.cos(a) * sp, Math.sin(a) * sp, -1], L * (i % 4 === 0 && !o.octo ? 1.5 : 1), 0.025), o.c2 ?? c);
  }
  const parts = [part(g, 'body'), part(t, 'tail', [0, 0, -0.3])];
  if (o.glow) { const gl = new GB(); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; gl.add(G.sph, mat([Math.cos(a) * sp * L, Math.sin(a) * sp * L, -0.3 - L * 0.95], 0, 0.02), o.glow); } parts.push(part(gl, 'glow', [0, 0, 0], M.glow)); }
  return { anim: 'squid', parts };
}

function serpent(o) {
  const n = o.n ?? 10, parts = [], r0 = o.r ?? 0.035, tall = o.tall ?? 1, seg = 1 / n;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), r = r0 * (i === 0 ? (o.headS ?? 1.25) : 1 - 0.8 * t * t), g = new GB();
    const col = o.stripes !== undefined && i % 2 ? o.stripes : o.c;
    g.add(G.sph, mat([0, 0, 0], 0, [r, r * tall, seg * 0.78]), col, { belly: o.belly });
    if (o.crest && i > 0) g.add(G.fin, mat([0, r * tall * 0.8, 0], 0, [1, r * 1.6 * (o.crestH ?? 1), seg * 1.1]), o.crest);
    if (o.plates && i > 0) g.add(G.cone4, mat([0, r * tall, 0], 0, [r * 0.3, r * 1.4, seg * 0.5]), o.plates);
    if (i === 0) {
      const js = o.jaw ?? 1;
      g.add(G.cone, mat([0, r * 0.15, seg * 0.9], [H, 0, 0], [r * 0.85 * js, seg * 1.3, r * 0.6]), o.c);
      g.add(G.cone, mat([0, -r * 0.45 * js, seg * 0.75], [H + (o.gape ?? 0.25), 0, 0], [r * 0.75 * js, seg * 1.1, r * 0.3]), o.belly ?? o.c);
      for (const s of [1, -1]) {
        g.add(G.sph, mat([s * r * 0.7, r * 0.45, seg * 0.45], 0, r * 0.16), 0x050505);
        if (o.horns) { g.add(G.cone, dirMat([s * r * 0.5, r * 0.6, 0], [s * 0.5, 1, -1.2], r * 2.6, r * 0.2), o.horns); g.add(G.cone, dirMat([s * r * 0.8, 0, 0], [s * 1, 0.2, -1], r * 1.6, r * 0.14), o.horns); }
        if (o.teeth) for (let k = 0; k < 4; k++) g.add(G.cone, mat([s * r * 0.45, -r * 0.1, seg * (0.6 + k * 0.22)], [PI, 0, 0], [r * 0.06, r * 0.4, r * 0.06]), 0xffffff);
      }
    }
    parts.push({ geo: g.build(), m: M.litDS, p: [0, 0, 0.5 - t], role: 'seg' });
    if (o.glow && (i % 2 === 0 || i === 0)) {
      const gl = new GB();
      for (const s of [1, -1]) gl.add(G.sph, i === 0 ? mat([s * r * 0.7, r * 0.45, seg * 0.5], 0, r * 0.2) : mat([s * r * 0.95, 0, 0], 0, [r * 0.1, r * 0.22, seg * 0.3]), i === 0 ? (o.eyeGlow ?? o.glow) : o.glow);
      parts.push({ geo: gl.build(), m: M.glow, p: [0, 0, 0], role: 'child' });
    }
  }
  return { anim: 'serpent', parts, amp: o.amp ?? 0.06, n };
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

const B = { fish, shark, whale, ray, turtle, reptile, jelly, squid, serpent, crab, star, seahorse };

// ---------- 생물 목록 ----------
// [id, 이름, 빌더, 옵션, 길이(m), 최소수심, 최대수심, 행동, 희귀도(1~5), 설명, 추가]
// 행동: school 떼 / swim 유영 / drift 표류 / bottom 바닥 / hunter 포식자 / giant 거대 / ambush 매복
const S = [
  // 햇빛 산호초
  ['clown', '흰동가리', 'fish', { c: 0xff7a1a, stripes: 0xffffff, bands: 6, h: 0.28 }, 0.35, 5, 45, 'school', 1, '말미잘 사이에 사는 주황빛 줄무늬 물고기.', { near: 1, n: 8 }],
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
  ['humpback', '혹등고래', 'whale', { c: 0x3a4652, belly: 0xd9dfe4, pec: 0.36, pecC: 0xd9dfe4, dorsal: 0.04, fat: 1.1 }, 15, 5, 180, 'giant', 4, '바다에 울려 퍼지는 노래를 부르는 거대한 고래.', { open: 1 }],
  ['bluewhale', '대왕고래', 'whale', { c: 0x4a6a8a, belly: 0x8aa6c0, dorsal: 0.03, pec: 0.14, fat: 0.85 }, 28, 10, 200, 'giant', 5, '지구 역사상 가장 큰 동물. 심장만 자동차만 하다.', { open: 1 }],
  ['orca', '범고래', 'whale', { c: 0x14161a, belly: 0xffffff, patch: 1, dorsal: 0.22, pec: 0.14 }, 8, 0, 150, 'giant', 4, '바다의 최상위 포식자. 흑백의 사냥꾼.', { open: 1, n: 2, curious: 1 }],
  ['beluga', '흰돌고래 벨루가', 'whale', { c: 0xf2f4f6, fat: 1.1, dorsal: 0, pec: 0.1 }, 4.5, 0, 120, 'swim', 3, '바다의 카나리아라 불리는 새하얀 고래.', { open: 1, n: 2 }],
  ['narwhal', '일각고래', 'whale', { c: 0x8a949e, belly: 0xe6eaee, dorsal: 0, pec: 0.09, tusk: 1 }, 5, 30, 250, 'swim', 4, '긴 뿔을 가진 바다의 유니콘.', { open: 1, n: 2 }],
  ['whaleshark', '고래상어', 'shark', { c: 0x3a5a7a, spots: 0xe6f0f6, fat: 1.5 }, 12, 0, 150, 'giant', 4, '세상에서 가장 큰 물고기. 플랑크톤만 먹는 온순한 거인.', { open: 1 }],
  ['manta', '쥐가오리', 'ray', { c: 0x1a1e26, manta: 1, span: 0.7 }, 5, 0, 150, 'swim', 3, '거대한 날개로 바닷속을 나는 가오리.', { open: 1 }],
  ['tuna', '참다랑어 떼', 'fish', { c: 0x2a4a7a, belly: 0xd9e0e6, fin: 0xffd91a, h: 0.2, w: 0.14 }, 1.8, 5, 200, 'school', 2, '시속 70km로 질주하는 대양의 스프린터.', { open: 1, n: 10, fast: 1 }],
  ['mackerel', '고등어 떼', 'fish', { c: 0x3a8a8a, stripes: 0x1a4a5a, bands: 10, belly: 0xffffff, h: 0.15, w: 0.09 }, 0.4, 2, 150, 'school', 1, '등에 물결무늬가 있는 은빛 무리.', { open: 1, n: 30 }],
  ['marlin', '청새치', 'fish', { c: 0x1a3a8a, belly: 0xd9e0e6, bill: 0.35, h: 0.16, w: 0.1, dorsal: 1.6 }, 3.5, 0, 150, 'swim', 3, '창 같은 주둥이를 가진 바다의 검객.', { open: 1, fast: 1 }],
  ['swordfish', '황새치', 'fish', { c: 0x4a4a6a, belly: 0xc0c0d0, bill: 0.5, h: 0.17, w: 0.1, dorsal: 1.2 }, 3.5, 100, 400, 'swim', 3, '칼처럼 납작하고 긴 주둥이로 먹이를 벤다.', { open: 1, fast: 1 }],
  ['mahi', '만새기', 'fish', { c: 0x3ad98a, fin: 0x2a6cf0, belly: 0xffe14a, h: 0.24, w: 0.08, dorsal: 1.2 }, 1.4, 0, 90, 'school', 2, '금빛과 초록빛이 번쩍이는 대양의 물고기.', { open: 1, n: 5 }],
  ['sunfish', '개복치', 'fish', { c: 0x9aa4ae, h: 0.5, w: 0.1, dorsal: 1.3, anal: 1.3, tailH: 0.9 }, 3, 5, 250, 'swim', 3, '둥글넓적한 몸으로 느긋하게 떠다닌다.', { open: 1, slow: 1 }],
  ['barracuda', '바라쿠다', 'fish', { c: 0x9ab0c0, belly: 0xffffff, h: 0.1, w: 0.07, teeth: 1, dorsal: 0.6 }, 1.8, 3, 120, 'hunter', 3, '번개처럼 달려드는 은빛 창. 반짝이는 것을 문다.', { dmg: 10 }],
  ['lionsmane', '사자갈기해파리', 'jelly', { c: 0xd9742a, c2: 0xb03a2a, n: 14, len: 4 }, 2.2, 5, 200, 'drift', 3, '수십 m 촉수를 늘어뜨린 거대 해파리. 닿으면 쏘인다!', { open: 1, sting: 8 }],
  ['greatwhite', '백상아리', 'shark', { c: 0x6a7480, teeth: 1, fat: 1.15 }, 5.5, 10, 250, 'hunter', 4, '바다의 포식자. 주위를 맴돌다 순식간에 돌진한다.', { open: 1, dmg: 28 }],
  ['hammerhead', '귀상어', 'shark', { c: 0x8a8672, hammer: 1 }, 4, 10, 250, 'hunter', 3, '망치 모양 머리로 먹이의 전기를 감지한다.', { open: 1, dmg: 20 }],
  ['tiger', '뱀상어', 'shark', { c: 0x5a6a6a, spots: 0x2a3636, teeth: 1, fat: 1.1 }, 4.5, 10, 300, 'hunter', 4, '무엇이든 삼키는 줄무늬 상어.', { open: 1, dmg: 24 }],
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
  ['mosa', '모사사우루스', 'reptile', { c: 0x2a3a4a, neck: 0.1, head: 2.4, teeth: 1, tailFin: 1, eyeC: 0xff5a2a }, 14, 600, 900, 'hunter', 5, '백악기 바다의 지배자. 거대한 턱을 가졌다.', { dmg: 40, legend: 1 }],
  ['ammonite', '암모나이트', 'squid', { c: 0xc0a080, shell: 0x6a4a8a, arm: 0.25, spread: 0.3 }, 1.6, 580, 900, 'drift', 4, '화석으로만 알려졌던 나선 껍데기의 주인.', {}],
  // 전설
  ['kraken', '대왕 크라켄', null, {}, 60, 400, 700, 'boss', 6, '배를 통째로 끌고 들어간다는 심해의 괴수. 촉수에 붙잡히면 연타로 탈출하라!', {}],
  ['leviathan', '레비아탄', 'serpent', { c: 0x12202a, stripes: 0x0a141c, belly: 0x2a4a5a, r: 0.03, tall: 1.2, n: 28, plates: 0x1a3a4a, horns: 0xc8d8d0, teeth: 1, glow: 0x3affd0, eyeGlow: 0xff3a2a, jaw: 1.3, gape: 0.5, amp: 0.035 }, 170, 600, 900, 'boss', 6, '해구의 주인. 세상의 끝에서 잠들어 있던 바다의 용.', {}],
];

export const SPECIES = S.map(([id, name, builder, opts, size, d0, d1, beh, rar, desc, x]) => ({ id, name, builder, opts, size, d0, d1, beh, rar, desc, ...x }));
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
    const m = new THREE.Mesh(p.geo, p.m);
    m.position.set(p.p[0], p.p[1], p.p[2]);
    if (p.role === 'child') { last.add(m); continue; }
    obj.add(m); last = m;
    if (p.role === 'seg') { parts.segs.push(m); m.userData.z = p.p[2]; } else parts[p.role] = m;
  }
  obj.scale.setScalar(sp.size);
  return { obj, parts, anim: tpl.anim, amp: tpl.amp };
}

// 떼(인스턴스)용 단일 지오메트리
const flatCache = {};
export function flatGeo(sp) {
  if (!flatCache[sp.id]) {
    const gb = new GB();
    for (const p of template(sp).parts) if (p.role !== 'glow') gb.add(p.geo, mat(p.p), null);
    flatCache[sp.id] = gb.build();
  }
  return flatCache[sp.id];
}

export function animate(c, t, sp) {
  const p = c.parts, w = t * c.wag + c.phase;
  switch (c.anim) {
    case 'fish': p.tail.rotation.y = Math.sin(w) * 0.45; c.obj.rotation.z = 0; break;
    case 'whale': p.tail.rotation.x = Math.sin(w) * 0.35; break;
    case 'reptile': p.tail.rotation.y = Math.sin(w) * 0.3; // fallthrough
    case 'ray': p.wingR.rotation.z = Math.sin(w) * 0.45; p.wingL.rotation.z = -Math.sin(w) * 0.45; break;
    case 'jelly': { const s = 1 + Math.sin(w) * 0.12; p.body.scale.set(s, 2 - s, s); p.tail.scale.y = 1 - Math.sin(w - 0.6) * 0.15; break; }
    case 'squid': { const s = 1 + Math.sin(w) * 0.15; p.tail.scale.set(s, s, 1 - Math.sin(w) * 0.1); break; }
    case 'serpent': {
      const segs = p.segs, n = segs.length, A = c.amp;
      for (let i = 0; i < n; i++) {
        const f = Math.min(1, i / 3), ph = i * 0.55 - w;
        segs[i].position.x = Math.sin(ph) * A * f;
        segs[i].rotation.y = -Math.cos(ph) * A * 0.55 * n * f;
      }
      break;
    }
  }
}
