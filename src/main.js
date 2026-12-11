import * as THREE from 'three';
import { G, M, GB, mat, clamp, lerp, rand } from './util.js';
import { SPECIES, SP, RAR_NAME, RAR_PTS, RAR_COL, instantiate, flatGeo, animate, swimMat } from './creatures.js';
import { World, floorY, warpZ, uTime, TEX, ZMIN, ZMAX, KRAKEN_POS } from './world.js';
import { Sound } from './sound.js';

const $ = (id) => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PI = Math.PI;

// ---------- 저장 ----------
const KEY = 'seongwoo-ocean-v1';
const save = { found: {}, got: {}, rp: 0, up: {}, maxDepth: 0, ended: false, tips: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* 저장소 없음 */ }
save.up = { hull: 0, speed: 0, harpoon: 0, reload: 0, ...save.up };
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 무시 */ } };

const UPG = {
  hull: { name: '내압 선체', desc: (l) => `잠수 한계 ${HULL[l]}m` + (l < 4 ? ` → ${HULL[l + 1] > 5000 ? '무제한' : HULL[l + 1] + 'm'}` : ''), cost: [40, 110, 240, 480] },
  speed: { name: '추진기', desc: (l) => `속도 +${l * 20}%` + (l < 4 ? ` → +${(l + 1) * 20}%` : ''), cost: [30, 70, 150, 280] },
  harpoon: { name: '작살 위력', desc: (l) => `피해 ${1 + l * 0.5}` + (l < 4 ? ` → ${1.5 + l * 0.5}` : ''), cost: [35, 90, 190, 360] },
  reload: { name: '작살 재장전', desc: (l) => `${(1 - l * 0.13).toFixed(2)}초` + (l < 4 ? ` → ${(0.87 - l * 0.13).toFixed(2)}초` : ''), cost: [30, 70, 150, 280] },
};
const HULL = [130, 280, 450, 640, 9999];

// ---------- 렌더러 ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !matchMedia('(pointer:coarse)').matches, powerPreference: 'high-performance' });
const mobile = matchMedia('(pointer:coarse)').matches;
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.75 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x3fb8c8, 0, 70);
scene.background = new THREE.Color(0x3fb8c8);
const camera = new THREE.PerspectiveCamera(72, 1, 0.3, 460);
camera.rotation.order = 'YXZ';
scene.add(camera);
const hemi = new THREE.HemisphereLight(0xbff4ff, 0x2a6a6a, 2.2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(0.3, 1, 0.2); scene.add(sun);
const spot = new THREE.SpotLight(0xeaf8ff, 0, 60, 0.42, 0.7, 1.3);
camera.add(spot); spot.position.set(0, 0, 0); camera.add(spot.target); spot.target.position.set(0, 0, -1);
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w > h ? 72 : 88; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const dome = new THREE.Mesh(new THREE.SphereGeometry(440, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, depthWrite: false })); dome.material.defines = { NO_CAUSTIC: 1 }; dome.renderOrder = -10; scene.add(dome);
// 수면, 빛줄기, 부유물
const surface = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: 0xffffff, map: TEX.surf, side: THREE.DoubleSide }));
surface.rotation.x = Math.PI / 2; scene.add(surface);
TEX.surf.repeat.set(28, 28);
const rayTex = TEX.ray;
const rayMat = new THREE.MeshBasicMaterial({ map: rayTex, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
const glare = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshBasicMaterial({ map: TEX.dot, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); glare.rotation.x = Math.PI / 2; scene.add(glare);
const rays = [];
for (let i = 0; i < 26; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(3 + Math.random() * 9, 85), rayMat); m.userData = { x: Math.random() * 140, z: Math.random() * 140, t: Math.random() * 6 }; scene.add(m); rays.push(m); }
const NP = 420, pgeo = new THREE.BufferGeometry(), ppos = new Float32Array(NP * 3);
for (let i = 0; i < NP * 3; i++) ppos[i] = Math.random() * 50;
pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
const pmat = new THREE.PointsMaterial({ color: 0xdff6ff, size: 0.16, map: TEX.dot, transparent: true, opacity: 0.55, depthWrite: false });
const snow = new THREE.Points(pgeo, pmat); snow.frustumCulled = false; scene.add(snow);

const ENV = [ // 수심, 안개색, 가시거리, 주변광, 햇빛
  [0, 0x2f9fb0, 78, 1.8, 2.5], [60, 0x1a7896, 82, 1.4, 1.8], [200, 0x0a3d63, 95, 0.8, 0.5], [400, 0x031624, 90, 0.2, 0.05], [620, 0x010509, 90, 0.09, 0], [900, 0x000203, 90, 0.06, 0]];
const cA = new THREE.Color(), cB = new THREE.Color();
function applyEnv(d) {
  let i = 1; while (i < ENV.length - 1 && d > ENV[i][0]) i++;
  const a = ENV[i - 1], b = ENV[i], t = clamp((d - a[0]) / (b[0] - a[0]), 0, 1);
  cA.set(a[1]).lerp(cB.set(b[1]), t);
  scene.fog.color.copy(cA); scene.background.copy(cA); scene.fog.far = lerp(a[2], b[2], t);
  hemi.intensity = lerp(a[3], b[3], t); sun.intensity = lerp(a[4], b[4], t);
  rayMat.opacity = 0.22 * clamp(1 - d / 110, 0, 1); pmat.opacity = lerp(0.55, 0.3, clamp(d / 400, 0, 1));
}

// ---------- 상태 ----------
const world = new World(scene, save);
const snd = new Sound();
const P = { pos: V(0, -7, -25), vel: V(), yaw: PI, pitch: -0.05, hp: 100, reload: 0, recoil: 0, safeT: 0, hurtT: 99, shake: 0, grabbed: null, dead: false, boost: false };
const inp = { jx: 0, jy: 0, up: 0, down: 0, boost: false, keys: {} };
let running = false, paused = false, time = 0, zoneName = '', warnT = 0;
const creatures = []; let activeHunter = null, aggroCd = 20;
const fwd = V(), right = V(), tmp = V(), tmp2 = V(), tmp3 = V(), dummy = new THREE.Object3D();
const depthOf = () => -P.pos.y;

// ---------- UI 유틸 ----------
function toast(html, ms = 3200) { const d = document.createElement('div'); d.className = 'toast panel'; d.innerHTML = html; $('toasts').appendChild(d); while ($('toasts').children.length > 3) $('toasts').firstChild.remove(); setTimeout(() => d.remove(), ms); }
function warn(t, ms = 2500) { $('warn').textContent = t; $('warn').style.opacity = 1; warnT = ms / 1000; }
function tip(id, html) { if (save.tips[id]) return; save.tips[id] = 1; toast(html, 6000); persist(); }
function showZone(n, s) { const z = $('zone'); z.innerHTML = n + `<small>${s}</small>`; z.style.opacity = 1; setTimeout(() => (z.style.opacity = 0), 3200); }
function openOv(id) { paused = true; $(id).style.display = 'flex'; }
function closeOv(id) { $(id).style.display = 'none'; paused = false; last = performance.now(); }
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeOv(b.closest('.ov').id)));
function message(t, p, btn, cb) { $('msgt').textContent = t; $('msgp').innerHTML = p; $('msgb').textContent = btn; $('msgb').onclick = () => { closeOv('msg'); cb && cb(); }; openOv('msg'); }

const foundCount = () => Object.keys(save.found).length;
function refreshHudStatic() { $('ccount').textContent = foundCount() + '/' + SPECIES.length; $('rp').textContent = save.rp; }

// 도감
let thumbR = null, thumbScene, thumbCam; const thumbs = {};
function thumb(sp) {
  if (thumbs[sp.id] || !sp.builder) return thumbs[sp.id];
  try {
    if (!thumbR) {
      thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true }); thumbR.setSize(240, 150, false);
      thumbScene = new THREE.Scene(); thumbScene.background = new THREE.Color(0x0b4a66);
      thumbScene.add(new THREE.HemisphereLight(0xdffaff, 0x1a4a5a, 2.6)); const d = new THREE.DirectionalLight(0xffffff, 2); d.position.set(1, 2, 2); thumbScene.add(d);
      thumbCam = new THREE.PerspectiveCamera(30, 1.6, 0.1, 50);
    }
    const c = instantiate(sp); c.obj.scale.setScalar(1); c.wag = 1; c.phase = 1; animate(c, 0.4, sp);
    const box = new THREE.Box3().setFromObject(c.obj), ctr = box.getCenter(V()), r = box.getSize(V()).length() / 2;
    thumbScene.add(c.obj); thumbScene.background.set(sp.d0 >= 380 ? 0x04121c : sp.d0 >= 150 ? 0x082c48 : 0x0f6485);
    thumbCam.position.set(ctr.x + r * 2.6, ctr.y + r * 0.9, ctr.z + r * 2.2); thumbCam.lookAt(ctr);
    thumbR.render(thumbScene, thumbCam); thumbs[sp.id] = thumbR.domElement.toDataURL('image/jpeg', 0.8); thumbScene.remove(c.obj);
  } catch (e) { /* 썸네일 실패 시 생략 */ }
  return thumbs[sp.id];
}
function openCodex() {
  $('ccount2').textContent = `${foundCount()} / ${SPECIES.length}`;
  $('cgrid').innerHTML = SPECIES.map((s) => {
    if (!save.found[s.id]) return `<div class="card no"><div class="ph">?</div><b>???</b><span>수심 ${s.d0}~${s.d1}m 부근</span></div>`;
    const t = thumb(s);
    return `<div class="card">${t ? `<img src="${t}" alt="">` : '<div class="ph">★</div>'}<b style="color:${RAR_COL[s.rar]}">${s.name}</b><span>${RAR_NAME[s.rar]} · ${s.size}m<br>${s.desc}</span></div>`;
  }).join('');
  openOv('codex');
}
function openLab() {
  $('rp2').textContent = save.rp;
  $('ulist').innerHTML = Object.entries(UPG).map(([k, u]) => {
    const l = save.up[k], max = l >= 4, c = u.cost[l];
    return `<div class="up"><div><b>${u.name}</b><span class="pips">${'●'.repeat(l)}${'○'.repeat(4 - l)}</span><br>${u.desc(l)}</div><button class="btn" data-up="${k}" ${max || save.rp < c ? 'disabled' : ''}>${max ? '최대' : c + 'P'}</button></div>`;
  }).join('');
  $('ulist').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.up, c = UPG[k].cost[save.up[k]]; if (save.rp < c) return;
    save.rp -= c; save.up[k]++;
    snd.fx('discover'); persist(); refreshHudStatic(); openLab();
  }));
  openOv('lab');
}
const fsEl = document.documentElement;
const isFs = () => document.fullscreenElement || document.webkitFullscreenElement;
function goFull() {
  try {
    const req = fsEl.requestFullscreen || fsEl.webkitRequestFullscreen;
    if (!req) { toast('이 브라우저는 전체화면 전환을 지원하지 않습니다<small>아이폰은 공유 → 홈 화면에 추가로 실행하면 전체화면이 됩니다</small>', 6000); return; }
    if (isFs()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const pr = req.call(fsEl, { navigationUI: 'hide' });
    if (pr && pr.then) pr.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* 무시 */ } }).catch(() => toast('전체화면이 차단되었습니다<small>앱 안 미리보기에서는 막힐 수 있습니다. 브라우저에서 직접 열어 주세요</small>', 6000));
  } catch (e) { /* 무시 */ }
}
$('bfull').addEventListener('click', goFull);
$('bcodex').addEventListener('click', openCodex); $('blab').addEventListener('click', openLab);

function discover(sp) {
  if (save.found[sp.id]) return;
  save.found[sp.id] = 1; const pts = RAR_PTS[sp.rar]; save.rp += pts;
  toast(`<span style="color:${RAR_COL[sp.rar]}">새로운 발견! ${sp.name}</span><small>${RAR_NAME[sp.rar]} · +${pts}P · ${sp.desc}</small>`, 5000);
  snd.fx('discover'); persist(); refreshHudStatic();
  if (foundCount() === 3) tip('lab', '연구 포인트가 모였습니다<small>오른쪽 위 [연구소]에서 내압 선체를 강화하면 더 깊이 잠수할 수 있습니다</small>');
  if (sp.id === 'leviathan' && !save.ended) {
    save.ended = true; persist();
    setTimeout(() => message('전설을 기록하다', `성우는 해구의 주인 <b>레비아탄</b>을 마주하고 살아 돌아왔습니다.<br>도감 ${foundCount()} / ${SPECIES.length}종 · 최대 수심 ${Math.round(save.maxDepth)}m<br>바다에는 아직 발견하지 못한 생물이 남아 있습니다.`, '탐험 계속하기'), 2500);
  }
}

// ---------- 입력 ----------
let joyId = null, lookId = null, jx0 = 0, jy0 = 0, lx = 0, ly = 0;
const joyb = $('joyb'), joyk = $('joyk');
canvas.addEventListener('pointerdown', (e) => {
  if (!running) return;
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.42 && joyId === null) {
    joyId = e.pointerId; jx0 = e.clientX; jy0 = e.clientY;
    joyb.style.left = jx0 - 55 + 'px'; joyb.style.top = jy0 - 55 + 'px'; joyb.style.bottom = 'auto';
  } else if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === joyId) {
    let dx = e.clientX - jx0, dy = e.clientY - jy0; const l = Math.hypot(dx, dy), m = 50;
    if (l > m) { dx *= m / l; dy *= m / l; }
    inp.jx = dx / m; inp.jy = -dy / m; joyk.style.transform = `translate(${dx}px,${dy}px)`;
  } else if (e.pointerId === lookId) {
    const s = 0.0052 * (camera.fov / 72);
    P.yaw -= (e.clientX - lx) * s; P.pitch = clamp(P.pitch - (e.clientY - ly) * s, -1.45, 1.45); lx = e.clientX; ly = e.clientY;
  }
});
const pup = (e) => {
  if (e.pointerId === joyId) { joyId = null; inp.jx = inp.jy = 0; joyk.style.transform = ''; }
  if (e.pointerId === lookId) lookId = null;
};
canvas.addEventListener('pointerup', pup); canvas.addEventListener('pointercancel', pup);
function hold(id, on, off) { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('on'); on(); }); const u = () => { b.classList.remove('on'); off(); }; b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); b.addEventListener('pointerleave', u); }
hold('battack', () => { inp.fire = true; fire(); }, () => (inp.fire = false)); hold('bboost', () => (inp.boost = true), () => (inp.boost = false));
$('bgrab').addEventListener('pointerdown', (e) => { e.preventDefault(); struggle(); });
addEventListener('keydown', (e) => { inp.keys[e.code] = 1; if (e.code === 'KeyF' || e.code === 'KeyJ' || e.code === 'Enter') { if (!e.repeat) fire(); } if (e.code === 'KeyB') openCodex(); });
addEventListener('keyup', (e) => (inp.keys[e.code] = 0));
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) snd.mute(true); else { snd.mute(false); last = performance.now(); } });

// ---------- 작살 ----------
const gun = new THREE.Group();
{ const gm = new THREE.MeshPhongMaterial({ color: 0x2a3238, shininess: 80, specular: 0x8899a0 }), sm = new THREE.MeshPhongMaterial({ color: 0xc8d4da, shininess: 120, specular: 0xffffff });
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.75, 10), gm); b.rotation.x = Math.PI / 2; gun.add(b);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.07), gm); grip.position.set(0, -0.1, 0.25); gun.add(grip);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 12), new THREE.MeshPhongMaterial({ color: 0xff7a2a })); band.position.z = -0.2; gun.add(band);
  const spear = new THREE.Group(); const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.0, 6), sm); sh.rotation.x = Math.PI / 2; spear.add(sh);
  const tipm = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.14, 8), sm); tipm.rotation.x = -Math.PI / 2; tipm.position.z = -0.56; spear.add(tipm);
  spear.position.z = -0.35; gun.add(spear); gun.userData.spear = spear; gun.userData.proto = spear; }
gun.position.set(0.3, -0.28, -0.75); gun.rotation.set(0.04, 0.1, 0); camera.add(gun);
const shots = [], puffs = [];
const puffGeo = new THREE.SphereGeometry(1, 10, 8);
function puff(pos, color, size) { const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false })); m.position.copy(pos); m.scale.setScalar(size * 0.3); m.userData = { t: 0, size }; scene.add(m); puffs.push(m); }
function fire() {
  if (!running || paused || P.dead) return;
  if (P.grabbed) { struggle(); struggle(); }
  if (P.reload > 0) return;
  P.reload = 1 - save.up.reload * 0.13; P.recoil = 1; snd.fx('shoot');
  const m = gun.userData.proto.clone(); m.scale.setScalar(2.2); camera.getWorldDirection(tmp);
  gun.userData.spear.getWorldPosition(m.position); const dir = tmp.clone();
  // 조준점을 향해 살짝 보정
  tmp2.copy(camera.position).addScaledVector(dir, 40).sub(m.position).normalize(); dir.copy(tmp2);
  tmp2.copy(m.position).add(dir); m.lookAt(tmp2); m.rotateY(Math.PI); scene.add(m);
  shots.push({ m, dir, life: 1.1 });
}
function hitCreature(c, pos) {
  const sp = c.sp, dmg = 1 + save.up.harpoon * 0.5, threat = sp.beh === 'hunter' || sp.beh === 'ambush';
  puff(pos, threat ? 0x8a0a12 : 0xbfe8ff, 1.2 + sp.size * 0.25); snd.fx('stab');
  if (c.school) { c.fleeT = 4; return; }
  if (!threat) { c.fleeT = 5; c.turnT = 0; return; }
  c.hp -= dmg;
  if (c.hp <= 0) { c.state = 'dead'; c.timer = 5; if (activeHunter === c) { activeHunter = null; aggroCd = rand(8, 14); } const pts = 4 + Math.round(sp.size * 2); save.rp += pts; toast(`${sp.name} 격퇴! +${pts}P`, 2200); refreshHudStatic(); discover(sp); }
  else { c.state = 'retreat'; c.timer = 2.2 + Math.random(); c.angry = true; }
}
function updateShots(dt) {
  P.reload = Math.max(0, P.reload - dt); P.recoil = Math.max(0, P.recoil - dt * 5);
  if (inp.fire && P.reload <= 0) fire();
  gun.position.z = -0.75 + P.recoil * 0.12; gun.rotation.x = 0.04 + P.recoil * 0.12; gun.userData.spear.visible = P.reload < 0.25;
  gun.position.y = -0.28 + Math.sin(time * 1.3) * 0.006;
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i], step = 75 * dt; let hit = false;
    tmp.copy(s.m.position).addScaledVector(s.dir, step * 0.5);
    for (const c of creatures) { if (c.state === 'dead') continue; const r = (c.school ? c.R : c.sp.size * 0.32) + 0.7 + step * 0.5; if (c.pos.distanceToSquared(tmp) < r * r) { hitCreature(c, tmp); hit = true; break; } }
    if (!hit && kraken && kraken.awake) {
      if (tmp.distanceTo(kraken.pos) < 15) { hit = true; puff(tmp, 0x5a0a1a, 5); snd.fx('stab'); kraken.hp -= 1 + save.up.harpoon * 0.5; kraken.recoil = Math.max(kraken.recoil, 3.5); if (P.grabbed) releaseGrab(); if (kraken.hp <= 0) { kraken.awake = false; kraken.eyes.visible = false; kraken.sleep = 80; kraken.hp = 14; kraken.reach.fill(0); snd.fx('roar', 0.6); toast('크라켄이 촉수를 거두고 물러났다!', 3500); discover(SP.kraken); } }
      else for (let k = 0; k < NT; k++) if (kraken.reach[k] > 0.2 && tmp.distanceTo(kraken.tips[k]) < 6) { hit = true; puff(tmp, 0x5a0a1a, 3); snd.fx('stab'); kraken.reach[k] = 0; kraken.recoil = Math.max(kraken.recoil, 2.5); if (P.grabbed) releaseGrab(); break; }
    }
    if (!hit && levi) for (let k = 0; k < 26; k += 2) { tmp2.copy(levi.pos).addScaledVector(levi.dir, -k / 27 * 170); if (tmp2.distanceTo(tmp) < 9) { hit = true; puff(tmp, 0x0a5a4a, 4); snd.fx('stab'); levi.hits = (levi.hits || 0) + 1; if (levi.state === 'pass' && levi.hits >= 3) { levi.hits = 0; levi.state = 'veer'; levi.timer = 6; toast('작살에 레비아탄이 방향을 틀었다!', 2500); snd.fx('roar', 0.5); } break; } }
    s.m.position.addScaledVector(s.dir, step); s.life -= dt;
    if (!hit && s.m.position.y < floorY(s.m.position.x, s.m.position.z)) { hit = true; puff(s.m.position, 0xcfd8c8, 1); }
    if (hit || s.life <= 0) { scene.remove(s.m); shots.splice(i, 1); }
  }
  for (let i = puffs.length - 1; i >= 0; i--) { const m = puffs[i], u = m.userData; u.t += dt; m.scale.setScalar(u.size * (0.3 + u.t * 1.1)); m.material.opacity = 0.55 * (1 - u.t / 1.3); m.position.y += dt * 0.3; if (u.t > 1.3) { scene.remove(m); m.material.dispose(); puffs.splice(i, 1); } }
}

// ---------- 생물 ----------
function makeCreature(sp, pos) {
  let c;
  if (sp.beh === 'school') {
    const n = sp.n || 10, smat = sp.glowSchool ? M.glow : swimMat({ inst: 1, scaly: 1 }), mesh = new THREE.InstancedMesh(flatGeo(sp), smat, n); mesh.frustumCulled = false;
    const R = sp.size * 1.3 * Math.cbrt(n) + 0.5, offs = [];
    for (let i = 0; i < n; i++) offs.push(V(rand(-R, R), rand(-R, R) * 0.5, rand(-R, R)));
    c = { obj: mesh, school: true, offs, R, pos: pos.clone(), radius: R, parts: { mat: sp.glowSchool ? null : smat } };
  } else { c = instantiate(sp); c.pos = c.obj.position; c.pos.copy(pos); c.radius = sp.size * 0.5; }
  c.sp = sp; c.dir = V(rand(-1, 1), 0, rand(-1, 1)).normalize(); c.tdir = c.dir.clone(); c.turnT = 0; c.state = 'wander'; c.timer = 0; c.floor = floorY(pos.x, pos.z); c.fT = Math.random() * 0.5;
  c.speed = clamp(1.3 + sp.size * 0.28, 1.4, 5) * (sp.fast ? 1.8 : sp.slow ? 0.45 : 1) * (sp.beh === 'bottom' ? 0.25 : sp.beh === 'drift' ? 0.3 : 1);
  c.wag = clamp(9 / Math.sqrt(sp.size), 1.1, 11) * (sp.beh === 'drift' ? 0.35 : 1); c.phase = Math.random() * 6; c.scanT = 0; c.hp = 1.5 + sp.size * 0.3; c.fleeT = 0;
  if (sp.beh === 'bottom') c.obj.rotation.y = Math.random() * 6;
  scene.add(c.obj); creatures.push(c); return c;
}
function removeCreature(c) { scene.remove(c.obj); if (c.school) c.obj.dispose(); if (c.parts && c.parts.mat) c.parts.mat.dispose(); if (c.parts && c.parts.mats) c.parts.mats.forEach((m) => m.dispose()); const i = creatures.indexOf(c); if (i >= 0) creatures.splice(i, 1); if (activeHunter === c) activeHunter = null; }

const RW = [0, 10, 7, 4.5, 2.6, 1.1];
let spawnT = 0;
function spawn() {
  const d = depthOf(), cap = mobile ? 34 : 44; if (creatures.length >= cap) return;
  const counts = {}; let hunters = 0;
  for (const c of creatures) { counts[c.sp.id] = (counts[c.sp.id] || 0) + 1; if (c.sp.beh === 'hunter') hunters++; }
  const pfloor = -floorY(P.pos.x, P.pos.z);
  let tot = 0; const cand = [];
  for (const sp of SPECIES) {
    if (!sp.builder || sp.beh === 'boss') continue;
    if (d < sp.d0 - 35 || d > sp.d1 + 30) continue;
    const mx = sp.beh === 'hunter' || sp.beh === 'giant' || sp.legend ? 1 : sp.beh === 'bottom' ? 3 : 2;
    if ((counts[sp.id] || 0) >= mx) continue;
    if (sp.beh === 'hunter' && (hunters >= (d > 300 ? 5 : 3) || pfloor < (sp.shallow ? 14 : 40) || time < 40)) continue;
    let w = RW[sp.rar] * (save.found[sp.id] ? 1 : 2.6); if (sp.legend) w *= 0.6; if (sp.beh === 'hunter' || sp.beh === 'ambush') w *= 1.7;
    cand.push([sp, w]); tot += w;
  }
  if (!cand.length) return;
  let r = Math.random() * tot, sp = cand[0][0];
  for (const [s, w] of cand) { r -= w; if (r <= 0) { sp = s; break; } }
  const big = sp.size > 6, small = sp.beh === 'bottom' || sp.size < 1;
  const dist = big ? rand(100, 150) : small ? rand(28, 75) : rand(50, 100);
  const a = P.yaw + PI + rand(-1, 1) * (Math.random() < 0.7 ? 1.1 : PI);
  const x = P.pos.x + Math.sin(a) * dist, z = P.pos.z + Math.cos(a) * dist;
  if (z < ZMIN - 40 || z > ZMAX + 60) return;
  const fy = floorY(x, z), fd = -fy;
  if (sp.open && fd < 85) return;
  if (sp.zr) { const zz = warpZ(x, z); if (zz < sp.zr[0] || zz > sp.zr[1]) return; }
  let y;
  const clear = sp.size * 0.5 + 1.5;
  if (sp.beh === 'bottom') y = fy + 0.02;
  else if (sp.near) y = fy + rand(clear, clear + 9);
  else y = P.pos.y + rand(-35, 28);
  y = clamp(y, -sp.d1, -Math.max(sp.d0, sp.size * 0.4 + 0.8));
  if (sp.beh !== 'bottom' && y < fy + clear) { y = fy + clear; if (-y < sp.d0 - 5) return; }
  if (sp.beh === 'bottom' && (fd < sp.d0 || fd > sp.d1)) return;
  const n = sp.beh === 'school' ? 1 : (sp.n || 1);
  for (let i = 0; i < n; i++) { const c = makeCreature(sp, V(x + i * sp.size * 1.5, y + (i % 2) * sp.size * 0.6, z + i * sp.size * 0.8)); if (i > 0) { c.dir.copy(creatures[creatures.length - 2].dir); c.buddy = creatures[creatures.length - 2]; } }
}

function hurt(dmg, msg) {
  if (P.dead) return; P.hp -= dmg; P.hurtT = 0; P.shake = Math.min(1, 0.4 + dmg / 40); snd.fx('hit');
  if (msg) warn(msg);
  if (navigator.vibrate) try { navigator.vibrate(120); } catch (e) { /* 무시 */ }
}

function updateCreature(c, dt) {
  const sp = c.sp, beh = sp.beh, toP = tmp.copy(P.pos).sub(c.pos), dist = toP.length();
  if (dist > (sp.size > 6 ? 260 : 175)) return removeCreature(c);
  c.fT -= dt; if (c.fT <= 0) { c.fT = 0.4 + Math.random() * 0.2; c.floor = floorY(c.pos.x, c.pos.z); }
  let speed = c.speed;
  if (c.state === 'dead') { c.timer -= dt; c.pos.y -= dt * 1.6; c.obj.rotation.z += dt * 0.5; c.obj.rotation.x += dt * 0.2; if (c.timer <= 0) removeCreature(c); return; }
  c.fleeT -= dt;
  if (beh === 'bottom') {
    c.pos.y = c.floor + 0.02;
    if (!sp.still) { c.turnT -= dt; if (c.turnT <= 0) { c.turnT = rand(2, 7); c.tdir.set(rand(-1, 1), 0, rand(-1, 1)).normalize(); c.moving = Math.random() < 0.7; }
      if (c.moving) { c.dir.lerp(c.tdir, dt).normalize(); c.pos.addScaledVector(c.dir, speed * dt); c.obj.rotation.y = Math.atan2(c.dir.x, c.dir.z) + (sp.builder === 'crab' && !sp.opts.long && !sp.opts.iso ? PI / 2 : 0); } }
    return;
  }
  // 목표 방향 결정
  c.turnT -= dt;
  if (beh === 'hunter' || beh === 'ambush') hunterAI(c, dt, toP, dist);
  if (c.state === 'wander') {
    if (c.turnT <= 0) {
      c.turnT = rand(3, 8);
      if (c.buddy && creatures.includes(c.buddy)) c.tdir.copy(c.buddy.dir).add(tmp2.copy(c.buddy.pos).sub(c.pos).multiplyScalar(0.02)).normalize();
      else c.tdir.set(rand(-1, 1), rand(-0.25, 0.25), rand(-1, 1)).normalize();
      if (sp.curious && dist < 60 && dist > 8) { c.tdir.set(-toP.z, 0, toP.x).normalize().addScaledVector(toP, 0.6 / dist).normalize(); c.turnT = 2; }
      if (beh === 'drift') c.tdir.multiplyScalar(0.4).setY(rand(-0.5, 0.6));
    }
    // 작은 생물은 가까이 가면 달아남
    if (c.fleeT > 0 && beh !== 'hunter' && beh !== 'ambush') { c.tdir.copy(toP).multiplyScalar(-1 / dist); c.tdir.y *= 0.3; speed *= 2.6; }
    else if (sp.size < 3 && beh !== 'drift' && !sp.curious && !sp.sting && dist < 3 + sp.size * 2) { c.tdir.copy(toP).multiplyScalar(-1 / dist); c.tdir.y *= 0.3; speed *= 2.4; c.turnT = 1.5; }
  }
  // 수심/바닥 제한
  const top = -Math.max(sp.d0 - 4, sp.size * 0.35 + 0.6), clear = sp.size * 0.5 + 1.2;
  if (c.pos.y > top) c.tdir.y = -0.5; else if (c.pos.y < -sp.d1 - 10) c.tdir.y = 0.5;
  if (c.pos.y < c.floor + clear) { c.tdir.y = 0.7; if (c.pos.y < c.floor + clear * 0.5) c.pos.y = c.floor + clear * 0.5; }
  else if (sp.near && c.state === 'wander' && c.pos.y > c.floor + clear + 14) c.tdir.y = -0.4;
  const tr = c.state === 'charge' ? 1.5 : beh === 'drift' ? 0.6 : clamp(3 / Math.sqrt(sp.size), 0.5, 3);
  c.dir.lerp(c.tdir, Math.min(1, dt * tr)).normalize();
  if (c.state === 'stalk') speed *= 1.6; else if (c.state === 'charge') speed = Math.max(13, c.speed * 3.1) * (sp.fast ? 1.15 : 1); else if (c.state === 'retreat') speed *= 2.2;
  c.pos.addScaledVector(c.dir, speed * dt);
  c.curSpeed = speed;
  if (c.school) {
    const t = time, s = sp.size; if (c.parts.mat) c.parts.mat.userData.u.uPh.value = time * c.wag;
    for (let i = 0; i < c.offs.length; i++) {
      const o = c.offs[i];
      dummy.position.set(c.pos.x + o.x + Math.sin(t * 0.7 + i) * s * 0.8, c.pos.y + o.y + Math.sin(t * 0.9 + i * 2) * s * 0.4, c.pos.z + o.z + Math.cos(t * 0.6 + i * 3) * s * 0.8);
      tmp2.copy(dummy.position).add(c.dir); dummy.lookAt(tmp2); dummy.rotateY(Math.sin(t * c.wag + i * 1.7) * 0.18); dummy.scale.setScalar(s); dummy.updateMatrix(); c.obj.setMatrixAt(i, dummy.matrix);
    }
    c.obj.instanceMatrix.needsUpdate = true;
  } else if (beh === 'drift' && c.anim === 'jelly') { c.obj.rotation.y += dt * 0.1; }
  else { tmp2.copy(c.pos).add(c.dir); c.obj.lookAt(tmp2); }
  if (!c.school) animate(c, time * (speed / c.speed > 1.3 ? 1.6 : 1), sp);
  // 쏘는 해파리
  if (sp.sting && dist < sp.size * 0.9 + 1.2 && (sp.stingAll || P.pos.y < c.pos.y + 1) && P.hurtT > 1.2) hurt(sp.sting, `${sp.name}에 쏘였다!`);
}

function hunterAI(c, dt, toP, dist) {
  const sp = c.sp;
  c.timer -= dt;
  if (c.state === 'wander') {
    const sense = sp.beh === 'ambush' ? 11 + sp.size * 1.6 : 42 + sp.size * 2.5;
    if (dist < sense && (!activeHunter || sp.pack || c.angry) && (aggroCd <= 0 || c.angry || sp.pack) && depthOf() > 2 && !P.dead) {
      if (!activeHunter) activeHunter = c;
      if (sp.beh === 'ambush') { c.state = 'charge'; c.timer = 1.6; snd.fx('sting'); }
      else { c.state = 'stalk'; c.timer = c.angry ? rand(1, 2) : sp.pack ? rand(1.5, 4.5) : rand(3, 5.5); c.orbit = Math.random() < 0.5 ? 1 : -1; warn(`⚠ ${sp.name}${josa(sp.name, '이', '가')} 주위를 맴돈다`, 3500); snd.fx('warn'); tip('hunter', '포식자가 노리고 있습니다<small>[공격]으로 작살을 쏴 쫓아내거나, 돌진하는 순간 [부스트]로 옆으로 피하세요</small>'); }
    }
  } else if (c.state === 'stalk') {
    const R = 13 + sp.size * 1.6;
    c.tdir.set(-toP.z * c.orbit, 0, toP.x * c.orbit).normalize().addScaledVector(toP, (dist - R) / R / dist * 1.4).setY(toP.y / (dist + 1)).normalize();
    if (c.timer <= 0) { c.state = 'charge'; c.timer = 5; c.near = false; warn(`⚠ ${sp.name} 돌진!`, 1800); snd.fx('sting'); }
    if (dist > 110) { c.state = 'wander'; activeHunter = null; }
  } else if (c.state === 'charge') {
    c.tdir.copy(toP).multiplyScalar(1 / (dist || 1));
    const hitR = 1.6 + sp.size * 0.2;
    if (dist < hitR) { hurt(sp.dmg || 15, `${sp.name}에게 물렸다!`); P.vel.addScaledVector(c.dir, 10); c.state = 'retreat'; c.timer = 7; }
    else if (dist < hitR + 9) c.near = true;
    else if ((c.near && c.dir.dot(toP) < 0) || c.timer <= 0) { if (c.near) toast('아슬아슬하게 피했다!', 1800); c.state = 'retreat'; c.timer = 5; }
  } else if (c.state === 'retreat') {
    c.tdir.copy(toP).multiplyScalar(-1 / (dist || 1)); c.tdir.y *= 0.3;
    if (c.timer <= 0) { c.state = 'wander'; if (activeHunter === c) { activeHunter = null; aggroCd = c.angry ? 0 : rand(5, 10); } }
  }
}
function josa(w, a, b) { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b; }

// ---------- 크라켄 ----------
let kraken = null;
const NT = 8, NS = 13;
function makeKraken() {
  const g = new THREE.Group(), y = floorY(KRAKEN_POS.x, KRAKEN_POS.z);
  g.position.set(KRAKEN_POS.x, y, KRAKEN_POS.z);
  const b = new GB();
  b.add(G.sphHi, mat([0, 12, 0], 0, [11, 16, 11]), (v) => (v.y > 14 ? 0x5a1018 : 0x7a1a22));
  b.add(G.cone, mat([0, 30, -3], [-0.25, 0, 0], [8, 22, 8]), 0x4a0c14);
  b.add(G.sphHi, mat([0, 3, 0], 0, [13, 5, 13]), 0x6a141c);
  for (const s of [1, -1]) b.add(G.fin, mat([s * 5, 34, -4], [0, 0, -s * 1.2], [1, 9, 12]), 0x5a1018);
  g.add(new THREE.Mesh(b.build(), M.litDS));
  const e = new GB(); for (const s of [1, -1]) { e.add(G.sphHi, mat([s * 7.5, 12, 7], 0, [1.6, 2.2, 1.6]), 0xffd23a); e.add(G.sph, mat([s * 8.1, 12, 8.2], 0, [0.5, 1.6, 0.5]), 0x000000); }
  const eyes = new THREE.Mesh(e.build(), M.glow); eyes.visible = false; g.add(eyes);
  const tent = new THREE.InstancedMesh(G.sphHi, new THREE.MeshPhongMaterial({ color: 0x8a2028, shininess: 60, specular: 0x553333 }), NT * NS); tent.frustumCulled = false; scene.add(tent);
  scene.add(g);
  return { g, eyes, tent, awake: false, recoil: 0, reach: new Float32Array(NT), pos: V(KRAKEN_POS.x, y + 14, KRAKEN_POS.z), tips: Array.from({ length: NT }, () => V()), scanT: 0, sp: SP.kraken, radius: 30, hp: 14, sleep: 0 };
}
function updateKraken(dt) {
  const dk = Math.hypot(P.pos.x - KRAKEN_POS.x, P.pos.z - KRAKEN_POS.z);
  if (!kraken) { if (dk < 260) kraken = makeKraken(); return; }
  const k = kraken, dist = P.pos.distanceTo(k.pos);
  k.recoil = Math.max(0, k.recoil - dt); k.sleep -= dt;
  if (!k.awake && dist < 85 && k.sleep <= 0) { k.awake = true; k.eyes.visible = true; snd.fx('roar'); warn('⚠ 무언가 깨어났다…', 4000); P.shake = 0.6; tip('kraken', '대왕 크라켄<small>뻗어 오는 촉수와 몸통을 작살로 쏘세요. 붙잡히면 연타로 탈출!</small>'); }
  if (k.awake && dist > 170) { k.awake = false; k.eyes.visible = false; }
  // 가장 가까운 촉수가 플레이어에게 뻗음
  let best = -1, bd = 1e9;
  for (let i = 0; i < NT; i++) { const a = i / NT * PI * 2, d = Math.hypot(P.pos.x - (k.g.position.x + Math.cos(a) * 12), P.pos.z - (k.g.position.z + Math.sin(a) * 12)); if (d < bd) { bd = d; best = i; } }
  const segL = 4.6;
  for (let i = 0; i < NT; i++) {
    const want = k.awake && k.recoil <= 0 && dist < 72 && (i === best || i === (best + 1) % NT) && !P.dead ? 1 : 0;
    k.reach[i] += clamp(want - k.reach[i], -dt * 0.8, dt * 0.45);
    const a = i / NT * PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    tmp.set(k.g.position.x + ca * 11, k.g.position.y + 3, k.g.position.z + sa * 11);
    const idle = k.awake ? 1 : 0.25;
    for (let s = 0; s < NS; s++) {
      const f = s / (NS - 1), w = Math.sin(time * (0.6 + idle * 0.7) + i * 1.3 + s * 0.45) * (0.25 + f * 0.6) * idle;
      tmp2.set(ca * (0.9 - f * 0.5) + -sa * w, 0.35 + f * 1.1 * idle + (k.awake ? 0 : -0.3), sa * (0.9 - f * 0.5) + ca * w).normalize();
      if (k.reach[i] > 0.01) { tmp3.copy(P.pos).sub(tmp).normalize(); tmp2.lerp(tmp3, k.reach[i] * Math.min(1, f * 1.6)).normalize(); }
      tmp.addScaledVector(tmp2, segL);
      const r = 2.6 * (1 - f * 0.82);
      dummy.position.copy(tmp); dummy.rotation.set(0, 0, 0); dummy.scale.set(r, r, r * 1.3); dummy.updateMatrix(); k.tent.setMatrixAt(i * NS + s, dummy.matrix);
    }
    k.tips[i].copy(tmp);
    if (!P.grabbed && k.reach[i] > 0.75 && tmp.distanceTo(P.pos) < 5.5 && !P.dead) { P.grabbed = { n: 0, need: 14, t: 0 }; $('grab').style.display = 'flex'; snd.fx('roar'); hurt(8, '촉수에 붙잡혔다!'); }
  }
  k.tent.instanceMatrix.needsUpdate = true;
  if (P.grabbed) {
    P.grabbed.t += dt; tmp.copy(k.pos).sub(P.pos); const d = tmp.length();
    if (d > 16) P.pos.addScaledVector(tmp, (dt * 5) / d);
    P.vel.set(0, 0, 0); P.hp -= dt * 6; P.shake = Math.max(P.shake, 0.35); P.hurtT = 0;
    $('grabn').textContent = `${P.grabbed.n} / ${P.grabbed.need}`;
  }
}
function struggle() { if (!P.grabbed) return; P.grabbed.n++; P.shake = 0.5; snd.fx('click'); if (P.grabbed.n >= P.grabbed.need) releaseGrab(); }
function releaseGrab() { if (!P.grabbed) return; P.grabbed = null; $('grab').style.display = 'none'; if (kraken) { kraken.recoil = Math.max(kraken.recoil, 6); kraken.reach.fill(0); tmp.copy(P.pos).sub(kraken.pos).normalize(); P.vel.addScaledVector(tmp, 22); } toast('촉수에서 벗어났다! 지금 도망쳐!', 2500); }

// ---------- 레비아탄 ----------
let levi = null, omen = { 200: 0, 400: 0, 600: 0 };
function updateLevi(dt) {
  const d = depthOf(), zz = P.pos.z;
  if (!levi) {
    if (zz > 1250 && d > 520) { const c = instantiate(SP.leviathan); c.sp = SP.leviathan; c.pos = c.obj.position; c.pos.set(P.pos.x + 200, -740, 1550); c.dir = V(-1, 0, 0); c.wag = 0.9; c.phase = 0; c.state = 'patrol'; c.timer = 14; c.ang = 0; c.scanT = 0; c.radius = 20; scene.add(c.obj); levi = c; }
    return;
  }
  const L = levi, sp = L.sp, toP = tmp.copy(P.pos).sub(L.pos), dist = toP.length();
  L.timer -= dt; let speed = 13;
  const inTrench = d > 600 && zz > 1300 && !P.dead;
  if (L.state === 'patrol') {
    L.ang += dt * 0.09; tmp2.set(P.pos.x + Math.cos(L.ang) * 150, -735 + Math.sin(L.ang * 2.3) * 30, 1550 + Math.sin(L.ang) * 70);
    L.tdir = tmp2.sub(L.pos).normalize();
    if (inTrench && L.timer <= 0) { L.state = 'pass'; L.timer = 16; L.near = false; snd.fx('roar'); warn('⚠ 레비아탄이 다가온다!', 4000); P.shake = 0.7; tip('levi', '레비아탄<small>정면으로 맞서지 말고 옆으로 피하세요. 작살을 세 번 맞히면 방향을 틉니다. 조준을 유지하면 스캔됩니다</small>'); }
  } else if (L.state === 'pass') {
    speed = 24; L.tdir = toP.multiplyScalar(1 / (dist || 1));
    if (dist < 11) { hurt(45, '레비아탄에게 받혔다!'); P.vel.addScaledVector(L.dir, 30); L.state = 'veer'; L.timer = 7; }
    else if (dist < 50) L.near = true;
    else if ((L.near && L.dir.dot(tmp.copy(P.pos).sub(L.pos)) < 0) || L.timer <= 0) { L.state = 'veer'; L.timer = 7; }
  } else { speed = 20; if (L.timer <= 0) { L.state = 'patrol'; L.timer = rand(14, 24); } L.tdir = L.dir; }
  L.dir.lerp(L.tdir, Math.min(1, dt * (L.state === 'pass' ? 0.9 : 0.5))).normalize();
  L.pos.addScaledVector(L.dir, speed * dt);
  const fy = floorY(L.pos.x, L.pos.z); if (L.pos.y < fy + 9) L.pos.y = fy + 9;
  tmp2.copy(L.pos).add(L.dir); L.obj.lookAt(tmp2); animate(L, time, sp);
  // 몸통 충돌
  if (P.hurtT > 1.5 && !P.dead) for (let i = 2; i < 26; i += 2) { tmp2.copy(L.pos).addScaledVector(L.dir, -i / 27 * sp.size); if (tmp2.distanceTo(P.pos) < 7.5 * (1 - i / 40)) { hurt(22, '레비아탄의 몸에 휩쓸렸다!'); P.vel.addScaledVector(tmp3.copy(P.pos).sub(tmp2).normalize(), 20); break; } }
  if (!inTrench && dist > 500) { scene.remove(L.obj); levi = null; }
}

// ---------- 스캔 ----------
let scanTarget = null;
function updateScan(dt) {
  let best = null, bestA = 1;
  camera.getWorldDirection(fwd);
  const test = (c, pos, size) => {
    tmp.copy(pos).sub(P.pos); const dist = tmp.length(); if (dist > Math.min(150, 13 + size * 5) || dist < 0.1) return;
    const ang = Math.acos(clamp(tmp.dot(fwd) / dist, -1, 1)), lim = Math.max(0.13, Math.atan((size * 0.55) / dist) + 0.07);
    if (ang < lim && ang / lim < bestA) { bestA = ang / lim; best = c; }
  };
  for (const c of creatures) test(c, c.pos, c.school ? c.R * 2 : c.sp.size);
  if (kraken && kraken.awake) test(kraken, kraken.pos, 30);
  if (levi) { test(levi, levi.pos, 26); tmp2.copy(levi.pos).addScaledVector(levi.dir, -50); test(levi, tmp2, 30); }
  const ring = $('ring'), lbl = $('scanlbl');
  if (best !== scanTarget) { if (scanTarget) scanTarget.scanT = 0; scanTarget = best; }
  if (!best) { ring.style.strokeDashoffset = 119.4; $('ring0').setAttribute('opacity', 0); lbl.textContent = ''; return; }
  const sp = best.sp; $('ring0').setAttribute('opacity', 1);
  if (save.found[sp.id]) { ring.style.strokeDashoffset = 119.4; lbl.innerHTML = `<span style="color:${RAR_COL[sp.rar]}">${sp.name}</span>`; return; }
  const need = sp.rar >= 5 ? 2.6 : sp.rar >= 4 ? 1.8 : 1.1;
  if (best.scanT === 0) snd.fx('scan');
  best.scanT += dt; ring.style.strokeDashoffset = 119.4 * (1 - Math.min(1, best.scanT / need)); lbl.textContent = '분석 중…';
  if (best.scanT >= need) discover(sp);
}

// ---------- 플레이어 ----------
function updatePlayer(dt) {
  const k = inp.keys;
  let jx = inp.jx + (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), jy = inp.jy + (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0);
  const upv = (k.Space ? 1 : 0) - (k.KeyC ? 1 : 0);
  const wantBoost = inp.boost || k.ShiftLeft || k.ShiftRight; if (wantBoost && !jx && !jy && !upv) jy = 1; // 부스트만 누르면 전진
  if (k.ArrowLeft) P.yaw += dt * 1.8; if (k.ArrowRight) P.yaw -= dt * 1.8; if (k.ArrowUp) P.pitch = Math.min(1.45, P.pitch + dt * 1.3); if (k.ArrowDown) P.pitch = Math.max(-1.45, P.pitch - dt * 1.3);
  P.boost = wantBoost && !P.grabbed;
  const cp = Math.cos(P.pitch);
  fwd.set(-Math.sin(P.yaw) * cp, Math.sin(P.pitch), -Math.cos(P.yaw) * cp); right.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  const sp = (7 * (1 + save.up.speed * 0.2)) * (P.boost ? 1.9 : 1);
  tmp.set(0, 0, 0).addScaledVector(fwd, jy).addScaledVector(right, jx); tmp.y += upv; if (P.boost && tmp.lengthSq() > 0.01) tmp.normalize(); else if (tmp.lengthSq() > 1) tmp.normalize();
  if (!P.grabbed && !P.dead) P.vel.lerp(tmp.multiplyScalar(sp), Math.min(1, dt * (P.boost ? 5 : 3.2))); else P.vel.multiplyScalar(Math.max(0, 1 - dt * 2));
  P.pos.addScaledVector(P.vel, dt);
  P.pos.z = clamp(P.pos.z, ZMIN, ZMAX);
  const fy = floorY(P.pos.x, P.pos.z) + 1.4; if (P.pos.y < fy) { P.pos.y = fy; if (P.vel.y < 0) P.vel.y = 0; }
  // 바위 충돌
  for (const c of world.colliders) {
    const dx = P.pos.x - c[0], dy = P.pos.y - c[1], dz = P.pos.z - c[2], rx = c[3] + 0.7, ry = c[4] + 0.7;
    if (Math.abs(dx) > rx || Math.abs(dz) > rx || Math.abs(dy) > ry) continue;
    const q = Math.sqrt((dx * dx + dz * dz) / (rx * rx) + (dy * dy) / (ry * ry));
    if (q < 1 && q > 0.001) { P.pos.set(c[0] + dx / q, c[1] + dy / q, c[2] + dz / q); P.vel.multiplyScalar(0.9); }
  }
  if (P.pos.y > -0.6) { P.pos.y = -0.6; if (P.vel.y > 0) P.vel.y = 0; }
  const d = depthOf();
  // 수압
  const lim = HULL[save.up.hull];
  if (d > lim) { P.hp -= dt * (3 + (d - lim) * 0.12); P.hurtT = Math.min(P.hurtT, 1); P.shake = Math.max(P.shake, 0.15); if (warnT <= 0) { warn(`⚠ 수압 한계 ${lim}m 초과! 선체가 찌그러진다`, 2000); snd.fx('creak'); } }
  else if (d > lim - 20 && warnT <= 0) warn(`잠수 한계 ${lim}m 접근 — 연구소에서 내압 선체를 강화하세요`, 2000);
  P.hurtT += dt; aggroCd -= dt;
  if (P.hurtT > 8 && P.hp < 100) P.hp = Math.min(100, P.hp + dt * 2.5);
  if (d > save.maxDepth) save.maxDepth = d;
  if (P.hp <= 0 && !P.dead) die();
  // 보물
  for (let i = world.treasures.length - 1; i >= 0; i--) {
    const t = world.treasures[i]; t.mesh.rotation.y += dt * 1.5;
    if (t.pos.distanceTo(P.pos) < 3.4) { save.got[t.id] = 1; save.rp += t.val; t.mesh.parent.remove(t.mesh); world.treasures.splice(i, 1); snd.fx('pickup'); toast(`${{ chest: '보물 상자', pearl: '진주', relic: '고대 유물' }[t.type]} 발견! +${t.val}P`, 2200); persist(); refreshHudStatic(); }
  }
  // 카메라
  P.shake = Math.max(0, P.shake - dt * 1.4);
  camera.position.copy(P.pos); camera.position.y += Math.sin(time * 1.3) * 0.06;
  camera.rotation.set(P.pitch + (Math.random() - 0.5) * P.shake * 0.08, P.yaw + (Math.random() - 0.5) * P.shake * 0.08, Math.sin(time * 0.7) * 0.012 - jx * 0.03 + (Math.random() - 0.5) * P.shake * 0.05);
  spot.intensity = lerp(spot.intensity, clamp((d - 90) / 110, 0, 1) * 170, 0.1); spot.distance = 95;
}
function die() {
  P.dead = true; $('fade').style.opacity = 1; snd.fx('hit'); if (P.grabbed) { P.grabbed = null; $('grab').style.display = 'none'; }
  setTimeout(() => {
    P.pos.set(0, -5, -25); P.vel.set(0, 0, 0); P.yaw = PI; P.pitch = 0; P.hp = 100; activeHunter = null; aggroCd = 25;
    for (const c of [...creatures]) removeCreature(c);
    message('구조되었습니다', '정신을 잃은 성우를 구조선이 끌어올렸습니다.<br>도감과 연구 포인트는 그대로입니다. 장비를 강화하고 다시 도전하세요.', '다시 잠수', () => { P.dead = false; $('fade').style.opacity = 0; });
  }, 1400);
}

// ---------- HUD ----------
const ZONES = [[60, '햇빛 산호초', '따뜻한 빛이 닿는 얕은 바다'], [200, '푸른 대양', '끝없이 펼쳐진 푸른 물'], [400, '황혼 지대', '빛이 사라져 가는 곳'], [620, '심해', '칠흑 같은 어둠과 발광 생물의 세계'], [1e9, '레비아탄 해구', '세상의 가장 깊은 곳']];
let hudT = 0, heartT = 0;
function updateHud(dt) {
  const d = depthOf(); hudT -= dt; warnT -= dt; if (warnT <= 0) $('warn').style.opacity = 0;
  $('red').style.opacity = clamp(1 - P.hurtT * 1.2, 0, 1) * 0.8 + (P.hp < 35 ? (0.25 + Math.sin(time * 5) * 0.12) : 0);
  $('arrow').style.transform = `rotate(${Math.atan2(-Math.sin(P.yaw), -Math.cos(P.yaw))}rad)`;
  if (hudT > 0) return; hudT = 0.12;
  let z = ZONES.find((q) => d < q[0]); const zz = warpZ(P.pos.x, P.pos.z);
  if (d < 60 && zz > 90 && zz < 410) z = [60, '켈프 숲', '하늘까지 뻗은 해초의 숲'];
  if (z[1] !== zoneName) { zoneName = z[1]; showZone(z[1], z[2]); if (d > 150) snd.fx('ping'); }
  $('depth').firstChild.textContent = Math.round(d) + 'm'; $('depth').lastChild.textContent = zoneName;
  // 심장 박동
  heartT -= 0.12; const tense = P.hp < 35 || activeHunter || P.grabbed || (levi && levi.state === 'pass');
  if (tense && heartT <= 0) { snd.fx('heart'); heartT = activeHunter && activeHunter.state === 'charge' ? 0.45 : 0.85; }
  for (const om of [200, 400, 600]) if (d > om && !omen[om]) { omen[om] = 1; if (om !== 200) { snd.fx('roar', 0.35); toast('…깊은 곳에서 무언가 울부짖는다', 3500); } }
  snd.setDepth(d, tense);
  if (Math.random() < 0.004 && creatures.some((c) => c.sp.builder === 'whale' && c.sp.size > 6)) snd.fx('whale');
}

// ---------- 루프 ----------
let last = performance.now(), saveT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!running) { time += dt; uTime.value = time; camera.position.set(Math.sin(time * 0.1) * 6, -9, -25 + time * 0.6 % 40); camera.rotation.set(0.05, PI + Math.sin(time * 0.2) * 0.3, 0); world.update(camera.position.x, camera.position.z); applyEnv(9); envFollow(); renderer.render(scene, camera); return; }
  if (paused) return;
  time += dt; uTime.value = time;
  updatePlayer(dt);
  world.update(P.pos.x, P.pos.z);
  spawnT -= dt; if (spawnT <= 0) { spawnT = 0.3; spawn(); }
  for (let i = creatures.length - 1; i >= 0; i--) updateCreature(creatures[i], dt);
  if (activeHunter && !creatures.includes(activeHunter)) activeHunter = null;
  updateKraken(dt); updateLevi(dt); updateShots(dt);
  updateScan(dt); updateHud(dt);
  applyEnv(depthOf()); envFollow();
  saveT += dt; if (saveT > 20) { saveT = 0; persist(); }
  renderer.render(scene, camera);
}
function envFollow() {
  const c = camera.position; surface.position.set(c.x, 0, c.z); dome.position.copy(c); glare.position.set(c.x + 25, -0.4, c.z + 15); glare.material.opacity = 0.9 * Math.max(0, 1 + c.y / 120); scene.fog.near = time; TEX.surf.offset.set(time * 0.004 + c.x / 900 * 28, time * 0.003 - c.z / 900 * 28);
  for (const r of rays) { const u = r.userData; r.position.set(c.x + (((u.x - c.x) % 140) + 140) % 140 - 70, -38, c.z + (((u.z - c.z) % 140) + 140) % 140 - 70); r.rotation.set(0, Math.atan2(c.x - r.position.x, c.z - r.position.z), 0.12 + Math.sin(time * 0.3 + u.t) * 0.04); }
  const a = pgeo.attributes.position.array; snow.position.set(0, 0, 0);
  for (let i = 0; i < NP * 3; i += 3) { a[i] = c.x + (((a[i] - c.x) % 50) + 75) % 50 - 25; a[i + 1] = c.y + (((a[i + 1] - time * 0.0 - c.y) % 50) + 75) % 50 - 25; a[i + 2] = c.z + (((a[i + 2] - c.z) % 50) + 75) % 50 - 25; }
  pgeo.attributes.position.needsUpdate = true;
}

$('start').addEventListener('click', () => {
  snd.start(); $('title').style.display = 'none'; $('hud').style.display = 'block'; running = true; last = performance.now(); refreshHudStatic();
  if (!isFs() && (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen)) goFull();
  tip('start', '바닷속에 오신 것을 환영합니다<small>조준점을 생물에 맞추면 자동으로 스캔됩니다. 위험한 생물은 [공격]으로 작살을 쏴 쫓아내세요</small>');
});
requestAnimationFrame(frame);
window.__game = { P, save, creatures, world, SPECIES, makeCreature, discover, get kraken() { return kraken; }, get levi() { return levi; }, scene, camera };
