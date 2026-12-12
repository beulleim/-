import * as THREE from 'three';

// ---------- 전역 셰이더 패치: 깊이감 있는 물안개 + 물결 빛무늬(커스틱) ----------
// Fog.near 를 시간으로, Fog.far 를 가시거리로 사용한다.
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vWPos;\n#endif';
C.fog_vertex = `#ifdef USE_FOG
 vFogDepth = -mvPosition.z;
 vec4 wp_ = vec4(transformed, 1.0);
 #ifdef USE_INSTANCING
  wp_ = instanceMatrix * wp_;
 #endif
 vWPos = (modelMatrix * wp_).xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
 varying float vFogDepth; varying vec3 vWPos;
 float caus_(vec2 p, float t){
  vec2 i = p; float c = 1.0; const float inten = 0.005;
  for (int n = 0; n < 3; n++) { float tt = t * (1.0 - (3.5 / float(n + 1)));
   i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
   c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten))); }
  c /= 3.0; c = 1.17 - pow(c, 1.4); return pow(abs(c), 8.0);
 }
#endif`;
C.fog_fragment = `#ifdef USE_FOG
 float dW_ = -vWPos.y;
 float cs_ = clamp(1.0 - dW_ / 85.0, 0.0, 1.0) * clamp(1.0 - vFogDepth / (fogFar * 0.9), 0.0, 1.0) * step(0.0, dW_);
 #ifndef NO_CAUSTIC
 if (cs_ > 0.01) {
  vec2 cp_ = mod(vWPos.xz * 0.22 + vWPos.y * 0.07, 6.2831853) - 250.0;
  float c_ = caus_(cp_, fogNear * 0.55);
  gl_FragColor.rgb *= 1.0 + (c_ * 1.6 - 0.22) * cs_;
 }
 #endif
 vec3 vd_ = normalize(vWPos - cameraPosition);
 float up_ = smoothstep(-0.45, 0.85, vd_.y);
 float sh_ = clamp(1.0 - (-cameraPosition.y) / 140.0, 0.0, 1.0);
 vec3 fc_ = mix(fogColor * 0.42, fogColor * (1.0 + 0.75 * sh_) + vec3(0.05, 0.12, 0.11) * sh_, up_);
 if (cameraPosition.y > 0.0) fc_ = mix(fogColor * 0.94, fogColor * 1.06, up_); // 물 밖: 하늘빛 안개
 float ff_ = 1.0 - exp(-pow(vFogDepth / fogFar * 1.9, 1.35));
 gl_FragColor.rgb = mix(gl_FragColor.rgb, fc_, ff_);
#endif`;

// ---------- 절차적 텍스처 ----------
function tileNoise(size, seed) {
  const out = new Float32Array(size * size);
  const h = (x, y, p, s) => { let n = (((x % p) + p) % p) * 374761393 + (((y % p) + p) % p) * 668265263 + s * 1274126177; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  let amp = 0.5, per = 6;
  for (let o = 0; o < 6; o++) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = (x / size) * per, fy = (y / size) * per, xi = Math.floor(fx), yi = Math.floor(fy);
      let tx = fx - xi, ty = fy - yi; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const a = h(xi, yi, per, seed + o), b = h(xi + 1, yi, per, seed + o), c = h(xi, yi + 1, per, seed + o), d = h(xi + 1, yi + 1, per, seed + o);
      out[y * size + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
    }
    amp *= 0.5; per *= 2;
  }
  return out;
}
function canvasTex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

export function makeTextures() {
  const S = 256, n = tileNoise(S, 3);
  // 표면 결(밝기 맵) + 노멀 맵
  const [gc, gx] = mk(S, S), gi = gx.createImageData(S, S), [nc, nx] = mk(S, S), ni = nx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, v = n[i], g = 140 + v * 130 + (Math.random() - 0.5) * 14;
    gi.data[i * 4] = gi.data[i * 4 + 1] = gi.data[i * 4 + 2] = g; gi.data[i * 4 + 3] = 255;
    const dx = n[y * S + ((x + 1) % S)] - n[y * S + ((x + S - 1) % S)], dy = n[((y + 1) % S) * S + x] - n[((y + S - 1) % S) * S + x];
    const k = 9, l = Math.hypot(dx * k, dy * k, 1);
    ni.data[i * 4] = (-dx * k / l * 0.5 + 0.5) * 255; ni.data[i * 4 + 1] = (-dy * k / l * 0.5 + 0.5) * 255; ni.data[i * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; ni.data[i * 4 + 3] = 255;
  }
  gx.putImageData(gi, 0, 0); nx.putImageData(ni, 0, 0);
  const grain = canvasTex(gc), normal = canvasTex(nc, true, false);

  // 카드 아틀라스: 켈프 잎 | 부채산호 | 해초 | 깃털산호
  const [ac, a] = mk(512, 256);
  // 켈프 잎 (세로, 아래가 뿌리)
  const lg = a.createLinearGradient(0, 256, 0, 0); lg.addColorStop(0, '#5d6a12'); lg.addColorStop(0.5, '#93a21e'); lg.addColorStop(1, '#c4bf3a');
  a.fillStyle = lg; a.beginPath(); a.moveTo(64, 256);
  for (let i = 0; i <= 40; i++) { const t = i / 40, w = Math.sin(Math.pow(t, 0.7) * Math.PI) * 46 + 5; a.lineTo(64 - w - (i % 2) * 5, 256 - t * 250); }
  for (let i = 40; i >= 0; i--) { const t = i / 40, w = Math.sin(Math.pow(t, 0.7) * Math.PI) * 46 + 5; a.lineTo(64 + w + (i % 2) * 5, 256 - t * 250); }
  a.fill();
  a.strokeStyle = 'rgba(40,50,0,.35)'; a.lineWidth = 1.5;
  for (let i = 0; i < 9; i++) { a.beginPath(); a.moveTo(64 + (i - 4) * 3, 256); a.quadraticCurveTo(64 + (i - 4) * 14, 130, 64 + (i - 4) * 5, 12); a.stroke(); }
  a.strokeStyle = 'rgba(230,235,120,.5)'; a.lineWidth = 3; a.beginPath(); a.moveTo(64, 256); a.lineTo(64, 20); a.stroke();
  for (let i = 0; i < 60; i++) { a.fillStyle = `rgba(${40 + Math.random() * 40},${50 + Math.random() * 30},0,.25)`; a.beginPath(); a.arc(30 + Math.random() * 68, Math.random() * 256, 1 + Math.random() * 4, 0, 7); a.fill(); }
  // 부채산호
  const branch = (x, y, ang, len, w, depth, spread) => {
    const x2 = x + Math.sin(ang) * len, y2 = y - Math.cos(ang) * len;
    a.lineWidth = w; a.beginPath(); a.moveTo(x, y); a.lineTo(x2, y2); a.stroke();
    if (depth > 0) { const k = 2 + (Math.random() < 0.4 ? 1 : 0); for (let i = 0; i < k; i++) branch(x2, y2, ang + (i - (k - 1) / 2) * spread + (Math.random() - 0.5) * 0.3, len * (0.68 + Math.random() * 0.2), Math.max(1, w * 0.7), depth - 1, spread); }
  };
  a.strokeStyle = '#fff'; a.lineCap = 'round'; branch(192, 254, 0, 46, 7, 6, 0.55);
  // 해초
  for (let i = 0; i < 16; i++) { const x = 266 + Math.random() * 108, hgt = 120 + Math.random() * 130, bend = (Math.random() - 0.5) * 50; const g2 = a.createLinearGradient(0, 256, 0, 256 - hgt); g2.addColorStop(0, '#2f6b2a'); g2.addColorStop(1, '#8fd05a'); a.strokeStyle = g2; a.lineWidth = 4 + Math.random() * 4; a.beginPath(); a.moveTo(x, 256); a.quadraticCurveTo(x, 256 - hgt * 0.5, x + bend, 256 - hgt); a.stroke(); }
  // 깃털산호
  a.strokeStyle = '#fff';
  for (let s = 0; s < 3; s++) { const bx = 420 + s * 28, top = 20 + Math.random() * 60; a.lineWidth = 4; a.beginPath(); a.moveTo(448, 256); a.quadraticCurveTo(448, 170, bx, top); a.stroke(); a.lineWidth = 2; for (let i = 0; i < 22; i++) { const t = i / 22, px = 448 + (bx - 448) * t * t, py = 256 + (top - 256) * t, l = 22 * (1 - t * 0.6); a.beginPath(); a.moveTo(px - l, py - l * 0.6); a.lineTo(px, py); a.lineTo(px + l, py - l * 0.6); a.stroke(); } }
  const atlas = canvasTex(ac, false);

  // 부유물 입자
  const [pc, p] = mk(32, 32), pg = p.createRadialGradient(16, 16, 0, 16, 16, 16); pg.addColorStop(0, 'rgba(255,255,255,1)'); pg.addColorStop(0.4, 'rgba(255,255,255,.5)'); pg.addColorStop(1, 'rgba(255,255,255,0)'); p.fillStyle = pg; p.fillRect(0, 0, 32, 32);
  const dot = canvasTex(pc, false);

  // 수면
  const [sc, s] = mk(S, S), si = s.createImageData(S, S), n2 = tileNoise(S, 11);
  for (let i = 0; i < S * S; i++) { const v = Math.pow(Math.abs(n2[i] * 2 - 1), 0.6), g = 255 - v * 150; si.data[i * 4] = g * 0.82; si.data[i * 4 + 1] = g * 0.98; si.data[i * 4 + 2] = g; si.data[i * 4 + 3] = 255; }
  s.putImageData(si, 0, 0);
  const surf = canvasTex(sc);

  // 빛줄기
  const [rc, r] = mk(64, 128);
  for (let x = 0; x < 64; x++) { const edge = Math.sin((x / 63) * Math.PI), st = 0.45 + 0.55 * Math.abs(Math.sin(x * 0.9) * Math.sin(x * 0.37 + 1)); const g = r.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, `rgba(255,255,255,${edge * st})`); g.addColorStop(1, 'rgba(255,255,255,0)'); r.fillStyle = g; r.fillRect(x, 0, 1, 128); }
  const ray = canvasTex(rc, false);
  // 비늘 노멀 맵
  const SS = 128, [hc, hx] = mk(SS, SS); hx.fillStyle = '#000'; hx.fillRect(0, 0, SS, SS);
  for (let row = -1; row < 9; row++) for (let k = -1; k < 9; k++) { const cx = k * 16 + (row % 2 ? 8 : 0), cy = row * 16 + 8, g = hx.createRadialGradient(cx, cy - 4, 1, cx, cy, 11); g.addColorStop(0, '#fff'); g.addColorStop(0.8, '#888'); g.addColorStop(1, '#000'); hx.fillStyle = g; hx.beginPath(); hx.arc(cx, cy, 11, 0, 7); hx.fill(); }
  const hd = hx.getImageData(0, 0, SS, SS), [sc2, sx2] = mk(SS, SS), sd = sx2.createImageData(SS, SS), H2 = (x, y) => hd.data[((((y % SS) + SS) % SS) * SS + (((x % SS) + SS) % SS)) * 4] / 255;
  for (let y = 0; y < SS; y++) for (let x = 0; x < SS; x++) { const dx = (H2(x + 1, y) - H2(x - 1, y)) * 2.2, dy = (H2(x, y + 1) - H2(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1), i = (y * SS + x) * 4; sd.data[i] = (-dx / l * 0.5 + 0.5) * 255; sd.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; sd.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; sd.data[i + 3] = 255; }
  sx2.putImageData(sd, 0, 0);
  const scales = canvasTex(sc2, true, false); scales.repeat.set(55, 55);
  const skinN = canvasTex(nc, true, false); skinN.repeat.set(14, 14);
  return { grain, normal, atlas, dot, surf, ray, scales, skinN };
}

export const TEX = makeTextures();
