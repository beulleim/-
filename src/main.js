import * as THREE from 'three';
import { G, M, GB, mat, clamp, lerp, rand, noise2 } from './util.js';
import { SPECIES, SP, RAR_NAME, RAR_PTS, RAR_COL, TRAIT_NAME, instantiate, flatGeo, flatMap, animate, swimMat, tube, skin } from './creatures.js';
import { World, floorY, warpZ, landZone, uTime, TEX, ZMIN, ZMAX, KRAKEN_POS, SITES } from './world.js';
import { Sound } from './sound.js';

const $ = (id) => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PI = Math.PI;

// ---------- 저장 ----------
const KEY = 'seongwoo-ocean-v1';
const save = { found: {}, got: {}, rp: 0, up: {}, maxDepth: 0, ended: false, tips: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* 저장소 없음 */ }
save.up = { hull: 0, speed: 0, harpoon: 0, reload: 0, ...save.up };
if (save.weapon === undefined) save.weapon = 0; if (!save.sens) save.sens = 1; if (save.light === undefined) save.light = 'auto'; if (save.bright === undefined) save.bright = true;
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
const PR_MAX = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2); let PR = mobile ? Math.min(PR_MAX, 1.25) : PR_MAX, frN = 0, frT = 0;
renderer.setPixelRatio(PR);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x3fb8c8, 0, 70);
scene.background = new THREE.Color(0x3fb8c8);
const camera = new THREE.PerspectiveCamera(72, 1, 0.3, 460);
camera.rotation.order = 'YXZ';
scene.add(camera);
const hemi = new THREE.HemisphereLight(0xbff4ff, 0x2a6a6a, 2.2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(0.3, 1, 0.2); scene.add(sun);
const spot = new THREE.SpotLight(0xeaf8ff, 0, 320, 0.7, 0.8, 0);
const fill = new THREE.PointLight(0xbfe8ff, 0, 140, 0); camera.add(fill);
camera.add(spot); spot.position.set(0, 0, 0); camera.add(spot.target); spot.target.position.set(0, 0, -1);
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w > h ? 72 : 88; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const dome = new THREE.Mesh(new THREE.SphereGeometry(440, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, depthWrite: false })); dome.material.defines = { NO_CAUSTIC: 1 }; dome.renderOrder = -10; scene.add(dome);
// 수면, 빛줄기, 부유물
const surface = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: 0xffffff, map: TEX.surf, side: THREE.DoubleSide, transparent: true }));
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
function applyEnv(d, open = 0) {
  if (camera.position.y > 0.05) { // 물 밖: 하늘
    const nk = typeof nightK === 'number' ? nightK : 0, lz = landZone(camera.position.x, camera.position.z);
    cA.set(lz === 2 ? 0xc4d6e4 : 0x9fd0ee).multiplyScalar(1 - nk * 0.85); scene.fog.color.copy(cA); scene.background.copy(cA); scene.fog.far = 235;
    hemi.intensity = 2.3 * (1 - nk * 0.8); sun.intensity = 3.0 * (1 - nk * 0.95); rayMat.opacity = 0; pmat.opacity = 0; return;
  }
  let i = 1; while (i < ENV.length - 1 && d > ENV[i][0]) i++;
  const a = ENV[i - 1], b = ENV[i], t = clamp((d - a[0]) / (b[0] - a[0]), 0, 1);
  cA.set(a[1]).lerp(cB.set(b[1]), t);
  scene.fog.color.copy(cA); scene.background.copy(cA); scene.fog.far = lerp(a[2], b[2], t) * (1 + clamp((open - 25) / 110, 0, 1) * 1.3);
  const nk = typeof nightK === 'number' ? nightK : 0; scene.fog.color.multiplyScalar(1 - nk * 0.8); scene.background.copy(scene.fog.color);
  hemi.intensity = lerp(a[3], b[3], t) * (1 - nk * 0.82); sun.intensity = lerp(a[4], b[4], t) * (1 - nk * 0.95);
  if (save.bright && d > 120) { const bk = clamp((d - 120) / 220, 0, 1); scene.fog.color.lerp(cB.set(0x155a78), bk * 0.8); scene.background.copy(scene.fog.color); hemi.intensity = Math.max(hemi.intensity, 1.5 * bk); scene.fog.far *= 1 + bk * 1.5; }
  rayMat.opacity = 0.22 * clamp(1 - d / 110, 0, 1) * (1 - nk); pmat.opacity = lerp(0.55, 0.3, clamp(d / 400, 0, 1));
}

// ---------- 상태 ----------
const world = new World(scene, save);
const snd = new Sound();
const P = { pos: V(0, -7, -25), vel: V(), yaw: PI, pitch: -0.05, yawT: PI, pitchT: -0.05, hp: 100, reload: 0, recoil: 0, safeT: 0, hurtT: 99, shake: 0, grabbed: null, dead: false, boost: false };
const inp = { jx: 0, jy: 0, up: 0, down: 0, boost: false, keys: {} };
let running = false, paused = false, time = 0, zoneName = '', warnT = 0;
const creatures = []; let activeHunter = null, aggroCd = 20;
const fwd = V(), right = V(), tmp = V(), tmp2 = V(), tmp3 = V(), dummy = new THREE.Object3D();
const depthOf = () => -P.pos.y;

// ---------- UI 유틸 ----------
function toast(html, ms = 3200, cls = '') { const d = document.createElement('div'); d.className = 'toast panel ' + cls; d.innerHTML = html; $('toasts').appendChild(d); while ($('toasts').children.length > 5) $('toasts').children[1].remove(); setTimeout(() => d.remove(), ms); }
function warn(t, ms = 2500) { if (warnT > 0) return; warnT = ms / 1000 + 2; toast(t, ms, 'red'); }
function tip(id, html) { if (save.tips[id]) return; save.tips[id] = 1; toast(html, 5000); persist(); }
function showZone(n, s) { toast(`${n}<small>${s}</small>`, 3000); }
function openOv(id) { paused = true; $(id).style.display = 'flex'; }
function closeOv(id) { $(id).style.display = 'none'; paused = false; last = performance.now(); }
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeOv(b.closest('.ov').id)));
function message(t, p) { toast(`${t}<small>${p}</small>`, 9000); }
function messageOld(t, p, btn, cb) { $('msgt').textContent = t; $('msgp').innerHTML = p; $('msgb').textContent = btn; $('msgb').onclick = () => { closeOv('msg'); cb && cb(); }; openOv('msg'); }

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
  $('cgrid').innerHTML = (save.logs ? `<div class="card" style="grid-column:1/-1"><b>낡은 일지 ${save.logs} / ${JOURNAL.length}</b><span>${JOURNAL.slice(0, save.logs).map((t, i) => (i + 1) + '. ' + t).join('<br>')}</span></div>` : '') + SPECIES.map((s) => {
    if (!save.found[s.id]) return `<div class="card no"><div class="ph">?</div><b>???</b><span>${s.land ? '육지' : `수심 ${s.d0}~${s.d1}m 부근`}</span></div>`;
    const t = thumb(s);
    return `<div class="card">${t ? `<img src="${t}" alt="">` : '<div class="ph">★</div>'}<b style="color:${RAR_COL[s.rar]}">${s.name}</b><span>${RAR_NAME[s.rar]} · ${s.size}m${s.spd ? ' · 속도 ' + s.spd : ''}<br>${s.desc}${s.traits.length ? '<br><i style="color:#7ff0ff;font-style:normal">▸ ' + s.traits.map((t) => TRAIT_NAME[t]).join(', ') + '</i>' : ''}</span></div>`;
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
function openSet() {
  $('wlist').innerHTML = WEAPONS.map((w, i) => `<div class="up" data-w="${i}" style="cursor:pointer;${i === save.weapon ? 'border-color:#7ff0ff;background:rgba(127,240,255,.14)' : ''}"><div><b style="color:#${w.col.toString(16).padStart(6, '0')}">${i + 1}. ${w.name}${i === save.weapon ? ' ✓' : ''}</b>${w.desc}<br>피해 ${w.dmg}${w.n > 1 ? ' ×' + w.n : ''} · 재장전 ${w.reload}초</div></div>`).join('');
  $('wlist').querySelectorAll('[data-w]').forEach((el) => el.addEventListener('click', () => { setWeapon(+el.dataset.w); persist(); snd.fx('click'); openSet(); }));
  $('optlight').textContent = save.light === 'on' ? '항상 켜기 ✓' : '자동 (어두울 때만)'; $('optbright').textContent = save.bright ? '켜짐 ✓' : '꺼짐';
  $('sens').value = save.sens; openOv('settings');
}
$('optlight').addEventListener('click', () => { save.light = save.light === 'on' ? 'auto' : 'on'; persist(); openSet(); });
$('optbright').addEventListener('click', () => { save.bright = !save.bright; persist(); openSet(); });
$('sens').addEventListener('input', (e) => { save.sens = +e.target.value; persist(); });
$('bset').addEventListener('click', openSet); $('bset0').addEventListener('click', openSet);
function openMap() {
  const cv = $('mapc'), W = 760, Hh = 300, x = cv.getContext('2d'); cv.width = W; cv.height = Hh;
  const z0 = ZMIN - 30, z1 = ZMAX + 30, xr = (z1 - z0) / W * Hh / 2, img = x.createImageData(W, Hh), st = 4;
  const cols = [[0, [120, 220, 215]], [45, [60, 170, 190]], [120, [30, 110, 160]], [260, [16, 60, 110]], [450, [8, 26, 60]], [640, [4, 8, 24]], [820, [30, 4, 30]]];
  for (let py = 0; py < Hh; py += st) for (let px = 0; px < W; px += st) {
    const wz = z0 + (px / W) * (z1 - z0), wx = P.pos.x + (py / Hh - 0.5) * 2 * xr, d = -floorY(wx, wz);
    let i = 1; while (i < cols.length - 1 && d > cols[i][0]) i++; let a = cols[i - 1], b = cols[i], t = clamp((d - a[0]) / (b[0] - a[0]), 0, 1), band = Math.floor(d / 40) % 2 ? 0.93 : 1;
    if (d < 0) { const lz = landZone(wx, wz), lc = d > -2 ? [233, 220, 174] : lz === 2 ? [236, 242, 246] : [86, 150, 66]; a = b = [0, lc]; band = 1 - Math.min(0.3, -d / 200); }
    for (let yy = 0; yy < st; yy++) for (let xx = 0; xx < st; xx++) { const q = ((py + yy) * W + px + xx) * 4; for (let k = 0; k < 3; k++) img.data[q + k] = (a[1][k] + (b[1][k] - a[1][k]) * t) * band; img.data[q + 3] = 255; }
  }
  x.putImageData(img, 0, 0);
  const X = (wz) => (wz - z0) / (z1 - z0) * W, Y = (wx) => ((wx - P.pos.x) / xr / 2 + 0.5) * Hh;
  x.font = '600 13px sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(255,255,255,.92)'; x.shadowColor = '#000'; x.shadowBlur = 4;
  for (const [z, n, dd] of [[-1100, '빙하기 설원', '육지'], [-500, '공룡의 숲', '육지'], [20, '산호초', '~30m'], [240, '켈프 숲', '~55m'], [600, '푸른 대양', '~250m'], [890, '황혼 지대', '~400m'], [1300, '심해', '~620m'], [1550, '레비아탄 해구', '~800m']]) { x.fillText(n, X(z), 22); x.font = '11px sans-serif'; x.fillText(dd, X(z), 38); x.font = '600 13px sans-serif'; }
  const mark = (wz, wx, label, col) => { x.fillStyle = col; x.beginPath(); x.arc(X(wz), Y(wx), 6, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillText(label, X(wz), Y(wx) - 11); };
  mark(KRAKEN_POS.z, KRAKEN_POS.x, save.found.kraken ? '크라켄 둥지' : '수상한 분화구', '#ff5a6a');
  mark(-25, 0, '출발점', '#7ff0ff');
  for (const st of SITES) mark(st.z, st.x, save.sites[st.id] ? st.name : '?', save.sites[st.id] ? '#c87aff' : '#888');
  if (bounty) mark(bounty.pos.z, bounty.pos.x, '현상금', '#ff2a2a'); if (ev && ev.mark) mark(ev.mark.z, ev.mark.x, ev.label, '#5aff9a');
  for (const t of world.treasures) { x.fillStyle = '#ffd23a'; x.fillRect(X(t.pos.z) - 2, Y(t.pos.x) - 2, 5, 5); }
  for (const c of creatures) if (c.sp.beh === 'hunter' || c.sp.beh === 'ambush') { x.fillStyle = '#ff3a2a'; x.beginPath(); x.arc(X(c.pos.z), Y(c.pos.x), 3, 0, 7); x.fill(); }
  x.save(); x.translate(X(P.pos.z), Y(P.pos.x)); x.rotate(Math.atan2(-Math.sin(P.yaw), -Math.cos(P.yaw)) + Math.PI / 2); x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -11); x.lineTo(7, 8); x.lineTo(0, 4); x.lineTo(-7, 8); x.closePath(); x.stroke(); x.fill(); x.restore();
  $('mapinfo').textContent = `현재 수심 ${Math.round(depthOf())}m · 최대 도달 ${Math.round(save.maxDepth)}m · 노란 점: 보물 · 빨간 점: 근처 포식자`;
  openOv('map');
}
$('bmap').addEventListener('click', openMap);
$('bcodex').addEventListener('click', openCodex); $('blab').addEventListener('click', openLab);

function discover(sp) {
  if (save.found[sp.id]) return;
  save.found[sp.id] = 1; const pts = RAR_PTS[sp.rar]; save.rp += pts;
  toast(`<span style="color:${RAR_COL[sp.rar]}">새로운 발견! ${sp.name}</span><small>${RAR_NAME[sp.rar]} · +${pts}P · ${sp.desc}</small>`, 5000);
  snd.fx('discover'); persist(); refreshHudStatic(); mis('scan'); if (sp.builder === 'shark') mis('scanShark');
  if (foundCount() === 3) tip('lab', '연구 포인트가 모였습니다<small>오른쪽 위 [연구소]에서 내압 선체를 강화하면 더 깊이 잠수할 수 있습니다</small>');
  if (sp.id === 'leviathan' && !save.ended) {
    save.ended = true; persist();
    setTimeout(() => message('전설을 기록하다', `성우는 해구의 주인 <b>레비아탄</b>을 마주하고 살아 돌아왔습니다.<br>도감 ${foundCount()} / ${SPECIES.length}종 · 최대 수심 ${Math.round(save.maxDepth)}m<br>바다에는 아직 발견하지 못한 생물이 남아 있습니다.`, '탐험 계속하기'), 2500);
  }
}

// ---------- 입력 ----------
let joyId = null, lookId = null, jx0 = 0, jy0 = 0, lx = 0, ly = 0;
const joyb = $('joyb'), joyk = $('joyk'), JR = 46;
const placeJoy = () => { joyb.style.left = jx0 - 55 + 'px'; joyb.style.top = jy0 - 55 + 'px'; joyb.style.bottom = 'auto'; };
const JR2 = 40;
function joyMove(x, y) {
  let dx = x - jx0, dy = y - jy0; const l = Math.hypot(dx, dy);
  if (l > JR2) { jx0 += dx * (1 - JR2 / l); jy0 += dy * (1 - JR2 / l); dx *= JR2 / l; dy *= JR2 / l; placeJoy(); }
  const mag = Math.min(1, l / JR2); if (mag < 0.04) { inp.jx = inp.jy = 0; } else { inp.jx = dx / JR2; inp.jy = -dy / JR2; }
  joyk.style.transform = `translate(${dx}px,${dy}px)`;
}
function lookMove(x, y) { const s = 0.0052 * (camera.fov / 72) * save.sens; P.yawT -= (x - lx) * s; P.pitchT = clamp(P.pitchT - (y - ly) * s, -1.45, 1.45); lx = x; ly = y; }
const joyEnd = () => { joyId = null; inp.jx = inp.jy = 0; joyk.style.transform = ''; };
// 터치: 화면 왼쪽 절반 어디서든 조이스틱, 나머지는 시점
document.addEventListener('touchstart', (e) => {
  if (!running || paused) return;
  for (const t of e.changedTouches) {
    if (t.target.closest && t.target.closest('button,input,.ov,#grab')) continue;
    if (t.clientX < innerWidth * 0.5 && joyId === null) { joyId = t.identifier; jx0 = t.clientX; jy0 = t.clientY; placeJoy(); joyMove(t.clientX, t.clientY); }
    else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
  }
  if (e.target === canvas) e.preventDefault();
}, { passive: false });
document.addEventListener('touchmove', (e) => {
  if (!running || paused) return;
  for (const t of e.changedTouches) { if (t.identifier === joyId) joyMove(t.clientX, t.clientY); else if (t.identifier === lookId) lookMove(t.clientX, t.clientY); }
  if (e.target === canvas) e.preventDefault();
}, { passive: false });
const tEnd = (e) => {
  for (const t of e.changedTouches) { if (t.identifier === joyId) joyEnd(); if (t.identifier === lookId) lookId = null; }
  const live = [...e.touches].map((t) => t.identifier); if (joyId !== null && !live.includes(joyId)) joyEnd(); if (lookId !== null && !live.includes(lookId)) lookId = null;
};
document.addEventListener('touchend', tEnd); document.addEventListener('touchcancel', tEnd);
// 마우스
let mouseLook = false;
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || !running) return; mouseLook = true; lx = e.clientX; ly = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } });
canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && mouseLook) lookMove(e.clientX, e.clientY); });
canvas.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') mouseLook = false; });
function hold(id, on, off) { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('on'); on(); }); const u = () => { b.classList.remove('on'); off(); }; b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); b.addEventListener('pointerleave', u); }
hold('battack', () => { inp.fire = true; fire(); }, () => (inp.fire = false)); hold('bboost', () => (inp.boost = true), () => (inp.boost = false));
$('bgrab').addEventListener('pointerdown', (e) => { e.preventDefault(); struggle(); });
addEventListener('keydown', (e) => { inp.keys[e.code] = 1; if (e.code === 'KeyF' || e.code === 'KeyJ' || e.code === 'Enter') { if (!e.repeat) fire(); } if (e.code === 'KeyB') openCodex(); if (e.code === 'KeyM') openMap(); if (e.code >= 'Digit0' && e.code <= 'Digit9') { setWeapon((+e.code[5] + 9) % 10); toast(weapon().name, 1200); } });
addEventListener('keyup', (e) => (inp.keys[e.code] = 0));
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) snd.mute(true); else { snd.mute(false); last = performance.now(); } });

// ---------- 무기 (원거리 10종) ----------
const WEAPONS = [
  { name: '작살총', desc: '균형 잡힌 기본 무기. 한 발이 묵직하다.', kind: 'spear', dmg: 1, reload: 1.0, speed: 75, n: 1, col: 0xff7a2a },
  { name: '연발 다트건', desc: '한 발은 약하지만 쉴 새 없이 연사한다.', kind: 'dart', dmg: 0.35, reload: 0.2, speed: 100, n: 1, spread: 0.025, col: 0xffe27a },
  { name: '산탄 작살', desc: '세 갈래로 퍼진다. 가까운 적에게 강력.', kind: 'spear', dmg: 0.7, reload: 1.35, speed: 70, n: 3, spread: 0.1, col: 0xff4a4a },
  { name: '전기 작살', desc: '맞은 포식자를 감전시켜 오래 쫓아낸다.', kind: 'bolt', dmg: 0.8, reload: 1.5, speed: 70, n: 1, shock: 1, col: 0x4ad2ff },
  { name: '음파포', desc: '전방 넓은 범위의 포식자를 한꺼번에 밀어낸다.', dmg: 0.3, reload: 2.6, sonic: 1, col: 0xb07aff },
  { name: '어뢰 발사기', desc: '느리지만 폭발이 주변을 휩쓴다.', kind: 'torpedo', dmg: 2.5, reload: 2.4, speed: 38, n: 1, aoe: 16, col: 0xffa02a },
  { name: '레이저 절단기', desc: '쏘는 즉시 닿는 광선. 빗나갈 일이 없다.', dmg: 0.45, reload: 0.3, beam: 1, col: 0xff3a6a },
  { name: '냉동 작살', desc: '맞은 적을 얼려 한동안 꼼짝 못 하게 한다.', kind: 'ice', dmg: 0.5, reload: 1.6, speed: 65, n: 1, freeze: 7, col: 0x9af2ff },
  { name: '그물 발사기', desc: '피해는 없지만 포식자를 그물에 가둔다.', kind: 'net', dmg: 0, reload: 2.2, speed: 45, n: 1, net: 10, aoe: 5, col: 0xe8e0c0 },
  { name: '유도 미사일', desc: '가장 가까운 포식자를 스스로 쫓아간다.', kind: 'missile', dmg: 1.4, reload: 1.9, speed: 48, n: 1, homing: 1, aoe: 6, col: 0x5aff7a },
];
const weapon = () => WEAPONS[save.weapon] || WEAPONS[0];
const gun = new THREE.Group(); gun.position.set(0.3, -0.28, -0.75); gun.rotation.set(0.04, 0.1, 0); camera.add(gun);
const GM = (c, sh = 80) => new THREE.MeshPhongMaterial({ color: c, shininess: sh, specular: 0x99aab0 }), GL = (c) => new THREE.MeshBasicMaterial({ color: c });
const cylZ = (rBack, rFront, len, m, z = 0, y = 0, x = 0, seg = 12) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rBack, rFront, len, seg), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); return o; };
const bx = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const ring = (r, t, m, z) => { const o = new THREE.Mesh(new THREE.TorusGeometry(r, t, 6, 14), m); o.position.z = z; return o; };
function projMesh(kind, col) {
  const g = new THREE.Group(), steel = GM(0xc8d4da, 120), acc = GL(col);
  if (kind === 'spear' || kind === 'bolt' || kind === 'ice') { g.add(cylZ(0.008, 0.008, 1, kind === 'spear' ? steel : acc, 0, 0, 0, 6)); const t = new THREE.Mesh(new THREE.ConeGeometry(kind === 'ice' ? 0.05 : 0.028, kind === 'ice' ? 0.3 : 0.14, 6), kind === 'spear' ? steel : acc); t.rotation.x = -Math.PI / 2; t.position.z = -0.56; g.add(t); if (kind === 'bolt') for (const s of [1, -1]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.16, 5), acc); f.rotation.x = -Math.PI / 2; f.position.set(s * 0.03, 0, -0.5); g.add(f); } }
  else if (kind === 'dart') { g.add(cylZ(0.006, 0.012, 0.35, acc, 0, 0, 0, 6)); }
  else if (kind === 'torpedo' || kind === 'missile') { const body = GM(kind === 'torpedo' ? 0x4a5258 : 0xe8e8e8); g.add(cylZ(0.05, 0.05, 0.55, body)); const n = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), acc); n.position.z = -0.28; n.scale.z = 1.8; g.add(n); for (let i = 0; i < 4; i++) { const f = bx(0.004, 0.12, 0.12, body, 0, 0, 0.24); f.rotation.z = i * Math.PI / 4; g.add(f); } g.add(cylZ(0.03, 0.045, 0.06, GL(0xffc86a), 0.3)); }
  else if (kind === 'net') { g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshBasicMaterial({ color: col, wireframe: true }))); }
  return g;
}
function buildGun(i) {
  const g = new THREE.Group(), w = WEAPONS[i], dark = GM(0x2a3238), steel = GM(0xc8d4da, 120), acc = GL(w.col), body = GM(0x4a5560);
  const grip = bx(0.05, 0.16, 0.07, dark, 0, -0.1, 0.25); grip.rotation.x = 0.25; g.add(grip);
  let ammo = null;
  switch (i) {
    case 0: g.add(cylZ(0.04, 0.03, 0.75, dark)); g.add(ring(0.045, 0.012, acc, -0.2)); g.add(bx(0.02, 0.05, 0.3, dark, 0, 0.05, 0.1)); ammo = projMesh('spear', w.col); ammo.position.z = -0.35; break;
    case 1: g.add(cylZ(0.05, 0.045, 0.4, body, 0.05)); for (let k = 0; k < 3; k++) g.add(cylZ(0.014, 0.014, 0.3, steel, -0.28, Math.sin(k * 2.1) * 0.022, Math.cos(k * 2.1) * 0.022)); { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 16), acc); d.position.set(0, -0.1, 0); g.add(d); } g.add(bx(0.03, 0.03, 0.2, dark, 0, 0.065, 0.05)); break;
    case 2: for (const x of [-0.055, 0, 0.055]) { const b = cylZ(0.026, 0.024, 0.62, dark, -0.05, 0, x); b.rotation.y = -x * 1.4; g.add(b); const t = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.12, 6), steel); t.rotation.x = -Math.PI / 2; t.position.set(x * 1.5, 0, -0.42); g.add(t); } g.add(bx(0.17, 0.035, 0.12, acc, 0, 0, 0.12)); g.add(bx(0.09, 0.07, 0.3, body, 0, -0.01, 0.25)); break;
    case 3: g.add(cylZ(0.028, 0.024, 0.7, dark)); for (let k = 0; k < 5; k++) g.add(ring(0.05, 0.01, acc, -0.25 + k * 0.1)); g.add(bx(0.07, 0.09, 0.18, body, 0, 0, 0.28)); for (const s of [1, -1]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.2, 5), acc); t.rotation.x = -Math.PI / 2; t.position.set(s * 0.035, 0, -0.44); g.add(t); } break;
    case 4: g.add(bx(0.1, 0.1, 0.35, body, 0, 0, 0.15)); { const c = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.3, 20, 1, true), new THREE.MeshPhongMaterial({ color: 0x3a4450, side: THREE.DoubleSide, shininess: 90 })); c.rotation.x = Math.PI / 2; c.position.z = -0.18; g.add(c); } for (let k = 0; k < 3; k++) g.add(ring(0.07 + k * 0.055, 0.008, acc, -0.12 - k * 0.09)); g.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), acc)); break;
    case 5: g.add(cylZ(0.085, 0.085, 0.75, body, 0.05, 0.03)); g.add(cylZ(0.095, 0.095, 0.06, dark, -0.3, 0.03)); g.add(bx(0.03, 0.05, 0.12, dark, 0, 0.14, 0.05)); g.add(bx(0.02, 0.02, 0.5, acc, 0.09, 0.03, 0.05)); ammo = projMesh('torpedo', w.col); ammo.position.set(0, 0.03, -0.22); break;
    case 6: g.add(bx(0.06, 0.08, 0.6, GM(0xe8ecf0, 120), 0, 0, 0.02)); g.add(cylZ(0.02, 0.02, 0.3, dark, -0.4)); for (let k = 0; k < 4; k++) g.add(bx(0.1, 0.006, 0.05, dark, 0, 0.02, -0.15 + k * 0.08)); { const l = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), acc); l.position.z = -0.56; g.add(l); } g.add(bx(0.012, 0.012, 0.5, acc, 0.034, 0, 0.02)); break;
    case 7: g.add(cylZ(0.045, 0.04, 0.6, GM(0xcfeaf2, 120), -0.02, 0, 0, 6)); for (let k = 0; k < 5; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.14, 5), acc); c.rotation.x = -Math.PI / 2 + 0.5; c.rotation.z = 0; c.position.set(Math.cos(k * 1.26) * 0.05, Math.sin(k * 1.26) * 0.05, -0.34); c.lookAt(Math.cos(k * 1.26) * 0.3, Math.sin(k * 1.26) * 0.3, -1.2); c.rotateX(Math.PI / 2); g.add(c); } g.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), acc)).position.set(0, 0.06, 0.2); ammo = projMesh('ice', w.col); ammo.position.z = -0.3; break;
    case 8: g.add(cylZ(0.05, 0.05, 0.4, body, 0.12)); g.add(cylZ(0.05, 0.15, 0.3, dark, -0.22)); g.add(ring(0.15, 0.012, acc, -0.37)); ammo = projMesh('net', w.col); ammo.position.z = -0.3; ammo.scale.setScalar(0.55); break;
    case 9: g.add(bx(0.17, 0.17, 0.5, body, 0, 0.02, 0.02)); for (const x of [-0.042, 0.042]) for (const y of [-0.022, 0.062]) { g.add(cylZ(0.034, 0.034, 0.04, dark, -0.245, y, x)); const n = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), acc); n.position.set(x, y, -0.25); g.add(n); } g.add(bx(0.19, 0.02, 0.1, acc, 0, 0.115, 0.1)); break;
  }
  const muzzle = new THREE.Object3D(); muzzle.position.z = -0.45; g.add(muzzle); if (ammo) g.add(ammo);
  g.userData = { ammo, muzzle }; return g;
}
let gunModel = null;
function setWeapon(i) { save.weapon = i; if (gunModel) gun.remove(gunModel); gunModel = buildGun(i); gun.add(gunModel); P.reload = 0.3; }
const shots = [], puffs = [], beams = [];
const puffGeo = new THREE.SphereGeometry(1, 10, 8);
function puff(pos, color, size) { const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false })); m.position.copy(pos); m.scale.setScalar(size * 0.3); m.userData = { t: 0, size }; scene.add(m); puffs.push(m); }
const isThreat = (c) => c.sp.beh === 'hunter' || c.sp.beh === 'ambush';
const _bd = new THREE.Vector3(), _st = new THREE.Vector3();
function bodyDist(c, pt) { if (c.school) return c.pos.distanceTo(pt) - c.R; if (c.sp.land) { _bd.copy(c.pos); _bd.y += c.sp.size * 0.3; return _bd.distanceTo(pt) - c.sp.size * 0.3; } const L = c.sp.size * 0.5, t = clamp(_bd.copy(pt).sub(c.pos).dot(c.dir), -L, L); return _bd.copy(c.pos).addScaledVector(c.dir, t).distanceTo(pt) - c.sp.size * 0.13; }
function hitCreature(c, pos, w = weapon()) {
  const sp = c.sp, dmg = w.dmg * (1 + save.up.harpoon * 0.5), threat = isThreat(c);
  puff(pos, w.shock ? 0x4ad2ff : w.freeze ? 0x9af2ff : w.net ? 0xe8e0c0 : threat ? 0x8a0a12 : 0xbfe8ff, Math.min(8, 1.2 + sp.size * 0.12)); if (!w.sonic && !w.beam) snd.fx('stab');
  if (c.school) { c.fleeT = 4; return; }
  if (!threat) { c.fleeT = 5; c.turnT = 0; return; }
  if (w.freeze || w.net) c.stun = w.freeze || w.net;
  c.hp -= dmg;
  if (c.hp <= 0) {
    c.state = 'dead'; c.timer = 5; if (activeHunter === c) { activeHunter = null; aggroCd = rand(8, 14); }
    const pts = 4 + Math.round(Math.min(sp.size, 30) * 2); mis('kill');
    if (c.bounty) { save.rp += c.bounty.reward; toast(`현상금 획득! ${c.bounty.name} +${c.bounty.reward}P`, 4500); snd.fx('discover'); }
    save.rp += pts; toast(`${sp.name} 격퇴! +${pts}P`, 2200); refreshHudStatic(); discover(sp);
  } else if (!c.stun) { c.state = 'retreat'; c.timer = w.shock ? 8 : w.sonic ? 6 : 2.2 + Math.random(); c.angry = !w.shock && !w.sonic; }
}
// 한 지점에 무기 효과 적용 (rad > 0 이면 범위)
function strike(pt, w, rad = 0) {
  let hit = false; const dmg = w.dmg * (1 + save.up.harpoon * 0.5); _st.copy(pt);
  for (const c of creatures) { if (c.state === 'dead' || c.pet || c.calf || c.trapped) continue; if (bodyDist(c, _st) < 0.8 + rad) { hitCreature(c, _st, w); hit = true; if (!rad) break; } }
  if (kraken && kraken.awake) {
    if (_st.distanceTo(kraken.pos) < 15 * KS + rad) {
      hit = true; puff(_st, 0x5a0a1a, 8); kraken.hp -= dmg; kraken.recoil = Math.max(kraken.recoil, 3.5); if (P.grabbed) releaseGrab();
      if (kraken.hp <= 0) { kraken.awake = false; kraken.eyes.visible = false; kraken.sleep = 80; kraken.hp = 22; kraken.reach.fill(0); snd.fx('roar', 0.6); toast('크라켄이 촉수를 거두고 물러났다!', 3500); discover(SP.kraken); }
    } else for (let k = 0; k < NT; k++) if (kraken.reach[k] > 0.2 && _st.distanceTo(kraken.tips[k]) < 14 + rad) { hit = true; puff(_st, 0x5a0a1a, 5); kraken.reach[k] = 0; kraken.recoil = Math.max(kraken.recoil, 2.5); if (P.grabbed) releaseGrab(); break; }
  }
  if (levi && !hit) for (let k = 0; k < 26; k += 2) { tmp2.copy(levi.pos).addScaledVector(levi.dir, (0.5 - k / 26) * levi.sp.size); if (tmp2.distanceTo(_st) < levi.sp.size * 0.04 + rad) { hit = true; puff(_st, 0x0a5a4a, 6); levi.hits = (levi.hits || 0) + 1; if (levi.state === 'pass' && levi.hits >= 3) { levi.hits = 0; levi.state = 'veer'; levi.timer = 6; toast('레비아탄이 방향을 틀었다!', 2500); snd.fx('roar', 0.5); } break; } }
  return hit;
}
function fire() {
  if (!running || paused) return;
  if (P.grabbed) { struggle(); struggle(); }
  if (P.reload > 0) return;
  const w = weapon(); P.reload = w.reload * (1 - save.up.reload * 0.13); P.recoil = 1;
  camera.getWorldDirection(tmp); const aim = tmp.clone(), mz = gunModel.userData.muzzle.getWorldPosition(new THREE.Vector3());
  if (w.sonic) {
    snd.fx('sonic'); puff(camera.position.clone().addScaledVector(aim, 6), w.col, 9);
    for (const c of creatures) { if (c.state === 'dead' || c.pet || c.calf || c.trapped) continue; const dv = c.pos.clone().sub(P.pos), d = dv.length(); if (d < 55 + c.sp.size * 0.5 && dv.dot(aim) / d > 0.72) hitCreature(c, c.pos, w); }
    if (kraken && kraken.awake && kraken.pos.distanceTo(P.pos) < 90 * KS) { kraken.recoil = Math.max(kraken.recoil, 5); kraken.reach.fill(0); if (P.grabbed) releaseGrab(); }
    if (levi && levi.state === 'pass' && levi.pos.distanceTo(P.pos) < 260) { levi.state = 'veer'; levi.timer = 6; }
    return;
  }
  if (w.beam) { // 즉발 광선
    snd.fx('laser'); let end = 130; const pt = new THREE.Vector3();
    for (let s = 2; s <= 130; s += 1.5) { pt.copy(camera.position).addScaledVector(aim, s); if (strike(pt, w, 0.5) || pt.y < floorY(pt.x, pt.z)) { end = s; break; } }
    pt.copy(camera.position).addScaledVector(aim, end); const len = pt.distanceTo(mz), b = cylZ(0.035, 0.035, len, new THREE.MeshBasicMaterial({ color: w.col, transparent: true, opacity: 0.9 }), 0, 0, 0, 6);
    const holder = new THREE.Group(); holder.add(b); b.position.z = len / 2; holder.position.copy(mz); holder.lookAt(pt); scene.add(holder); beams.push({ m: holder, t: 0.09 });
    return;
  }
  snd.fx(w.kind === 'torpedo' || w.kind === 'missile' ? 'launch' : 'shoot');
  for (let i = 0; i < w.n; i++) {
    const m = projMesh(w.kind, w.col); m.scale.setScalar(w.kind === 'dart' ? 1.4 : 2.2); m.position.copy(mz);
    const dir = tmp2.copy(camera.position).addScaledVector(aim, 40).sub(mz).normalize().clone();
    if (w.spread) { const k = w.n > 1 ? (i - (w.n - 1) / 2) * w.spread : (Math.random() - 0.5) * w.spread; right.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); dir.addScaledVector(right, k); if (w.n === 1) dir.y += (Math.random() - 0.5) * w.spread; dir.normalize(); }
    tmp2.copy(m.position).add(dir); m.lookAt(tmp2); m.rotateY(Math.PI); scene.add(m);
    shots.push({ m, dir, life: w.homing ? 3.2 : w.speed < 50 ? 2.4 : 1.2, w });
  }
}
function updateShots(dt) {
  P.reload = Math.max(0, P.reload - dt); P.recoil = Math.max(0, P.recoil - dt * 5);
  if (inp.fire && P.reload <= 0) fire();
  gun.position.z = -0.75 + P.recoil * 0.12; gun.rotation.x = 0.04 + P.recoil * 0.12; gun.position.y = -0.28 + Math.sin(time * 1.3) * 0.006;
  if (gunModel.userData.ammo) gunModel.userData.ammo.visible = P.reload < 0.25;
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i], w = s.w, step = w.speed * dt;
    if (w.homing) { let best = null, bd = 110 * 110; for (const c of creatures) if (isThreat(c) && c.state !== 'dead') { const d = c.pos.distanceToSquared(s.m.position); if (d < bd) { bd = d; best = c; } } if (best) { s.dir.lerp(tmp.copy(best.pos).sub(s.m.position).normalize(), Math.min(1, dt * 4)).normalize(); } if (Math.random() < 0.4) puff(s.m.position, 0xdddddd, 0.6); }
    else if (w.kind === 'torpedo' && Math.random() < 0.4) puff(s.m.position, 0xcfe8ff, 0.7);
    tmp.copy(s.m.position).addScaledVector(s.dir, step * 0.5);
    let hit = strike(tmp, w, step * 0.5 > 1 ? 0.6 : 0);
    s.m.position.addScaledVector(s.dir, step); s.life -= dt; tmp2.copy(s.m.position).add(s.dir); s.m.lookAt(tmp2); s.m.rotateY(Math.PI);
    if (!hit && s.m.position.y < floorY(s.m.position.x, s.m.position.z)) { hit = true; puff(s.m.position, 0xcfd8c8, 1); }
    if (hit || s.life <= 0) {
      if (w.aoe && (hit || w.kind !== 'net')) { strike(s.m.position, w, w.aoe); puff(s.m.position, w.net ? 0xe8e0c0 : 0xffa02a, w.aoe * 1.1); if (!w.net) { puff(s.m.position, 0xfff2c0, w.aoe * 0.6); snd.fx('boom'); P.shake = Math.max(P.shake, 0.4); } }
      scene.remove(s.m); shots.splice(i, 1);
    }
  }
  for (let i = beams.length - 1; i >= 0; i--) { const b = beams[i]; b.t -= dt; if (b.t <= 0) { scene.remove(b.m); beams.splice(i, 1); } }
  for (let i = puffs.length - 1; i >= 0; i--) { const m = puffs[i], u = m.userData; u.t += dt; m.scale.setScalar(u.size * (0.3 + u.t * 1.1)); m.material.opacity = 0.55 * (1 - u.t / 1.3); m.position.y += dt * 0.3; if (u.t > 1.3) { scene.remove(m); m.material.dispose(); puffs.splice(i, 1); } }
}

// ---------- 생물 ----------
function makeCreature(sp, pos) {
  let c;
  if (sp.beh === 'school') {
    const n = sp.n || 10, smat = sp.glowSchool ? M.glow : swimMat({ inst: 1, scaly: 1, map: flatMap(sp) }), mesh = new THREE.InstancedMesh(flatGeo(sp), smat, n); mesh.frustumCulled = false;
    const R = sp.size * 1.3 * Math.cbrt(n) + 0.5, offs = [];
    for (let i = 0; i < n; i++) offs.push(V(rand(-R, R), rand(-R, R) * 0.5, rand(-R, R)));
    c = { obj: mesh, school: true, offs, R, pos: pos.clone(), radius: R, parts: { mat: sp.glowSchool ? null : smat } };
  } else { c = instantiate(sp); c.pos = c.obj.position; c.pos.copy(pos); c.radius = sp.size * 0.5; }
  c.sp = sp; c.dir = V(rand(-1, 1), 0, rand(-1, 1)).normalize(); c.tdir = c.dir.clone(); c.turnT = 0; c.state = 'wander'; c.timer = 0; c.floor = floorY(pos.x, pos.z); c.fT = Math.random() * 0.5;
  c.speed = sp.spd ? sp.spd * rand(0.9, 1.1) : clamp(1.3 + sp.size * 0.2, 1.4, 4) * (sp.fast ? 1.8 : sp.slow ? 0.45 : 1) * (sp.beh === 'bottom' ? 0.25 : sp.beh === 'drift' ? 0.3 : 1);
  c.home = pos.clone(); c.tT = rand(4, 12); c.tOn = 0; c.roll = 0; c.inkCd = 0; c.spin = 0;
  c.wag = clamp(9 / Math.sqrt(sp.size), 1.1, 11) * (sp.beh === 'drift' ? 0.35 : 1); c.phase = Math.random() * 6; c.scanT = 0; c.hp = Math.min(16, 1.5 + sp.size * 0.3); c.fleeT = 0;
  if (sp.beh === 'bottom') c.obj.rotation.y = Math.random() * 6;
  if (!c.school && c.parts.mats && time > 20 && Math.random() < 0.035) { // 희귀 개체
    c.rare = Math.random() < 0.5 ? '황금' : '알비노';
    for (const m of c.parts.mats) if (m.emissive) { if (c.rare === '황금') { m.color.setRGB(1.3, 0.95, 0.25); m.emissive.set(0x6a4200); } else { m.color.setRGB(1.2, 1.2, 1.2); m.emissive.set(0xa0a0a0); } }
  }
  scene.add(c.obj); creatures.push(c); return c;
}
function removeCreature(c) { scene.remove(c.obj); if (c.school) c.obj.dispose(); if (c.parts && c.parts.mat) c.parts.mat.dispose(); if (c.parts && c.parts.mats) c.parts.mats.forEach((m) => m.dispose()); const i = creatures.indexOf(c); if (i >= 0) creatures.splice(i, 1); if (activeHunter === c) activeHunter = null; }

const RW = [0, 10, 7, 4.5, 2.6, 1.1];
let spawnT = 0;
function spawnLand() {
  let n = 0; for (const c of creatures) if (c.sp.land) n++; if (n >= 9) return;
  const a = P.yaw + PI + rand(-1.6, 1.6), dist = rand(55, 130), x = P.pos.x + Math.sin(a) * dist, z = P.pos.z + Math.cos(a) * dist, gy = floorY(x, z); if (gy < 1.2) return;
  const zz = warpZ(x, z), pool = SPECIES.filter((s) => s.land && zz > s.zone[0] && zz < s.zone[1] && creatures.filter((c) => c.sp === s).length < (s.beh === 'hunter' ? 1 : 3)); if (!pool.length) return;
  makeCreature(pool[Math.floor(Math.random() * pool.length)], V(x, gy, z));
}
function landAI(c, dt) {
  const sp = c.sp, toP = tmp.copy(P.pos).sub(c.pos), dist = toP.length();
  if (c.state === 'dead') { c.timer -= dt; c.obj.rotation.z = Math.min(1.5, c.obj.rotation.z + dt * 1.6); if (c.timer <= 0) removeCreature(c); return; }
  if (dist > 290 && !c.keep) return removeCreature(c);
  c.turnT -= dt; let speed = c.speed;
  if (c.turnT <= 0) { c.turnT = rand(4, 10); c.tdir.set(rand(-1, 1), 0, rand(-1, 1)).normalize(); c.idle = Math.random() < 0.3; }
  if (sp.beh === 'hunter' && !(c.stun > 0) && c.state !== 'retreat') {
    if (dist < 80 && P.walk) { c.tdir.copy(toP).setY(0).normalize(); speed *= 1.9; c.idle = false; if (!c.roared) { c.roared = 1; snd.fx('roar', 0.7); P.shake = 0.5; } if (dist < sp.size * 0.42 + 2 && P.hurtT > 1.2) { hurt(sp.dmg || 20); P.vel.addScaledVector(c.dir, 14); snd.fx('roar', 0.5); } }
    else c.roared = 0;
  }
  if (c.state === 'retreat') { c.timer -= dt; c.fleeT = 1; if (c.timer <= 0) c.state = 'wander'; }
  if (c.fleeT > 0) { c.fleeT -= dt; c.tdir.copy(toP).multiplyScalar(-1).setY(0).normalize(); speed *= 2; c.idle = false; }
  if (c.stun > 0) { c.stun -= dt; speed = 0; } else if (c.idle) speed = 0;
  c.dir.lerp(c.tdir, Math.min(1, dt * 1.5)).setY(0).normalize();
  const nx = c.pos.x + c.dir.x * speed * dt, nz = c.pos.z + c.dir.z * speed * dt, gy = floorY(nx, nz);
  if (gy < 0.7) { c.tdir.set(-c.dir.x, 0, -Math.abs(c.dir.z) - 0.6).normalize(); c.turnT = 3; speed = 0; } else c.pos.set(nx, gy, nz);
  tmp2.copy(c.pos).add(c.dir); c.obj.lookAt(tmp2);
  c.walkK = lerp(c.walkK ?? 0, speed > 0.1 ? 1 : 0, Math.min(1, dt * 5)); c.legT = (c.legT || 0) + dt * Math.max(speed, 0.4) / (sp.size * 0.17);
  c.wag = 1; c.phase = 0; animate(c, c.legT, sp);
}
function spawn() {
  if (P.pos.y > -4 && floorY(P.pos.x, P.pos.z) > -8) spawnLand();
  const d = depthOf(), cap = mobile ? 34 : 44; if (creatures.length >= cap) return;
  const counts = {}; let hunters = 0;
  for (const c of creatures) { counts[c.sp.id] = (counts[c.sp.id] || 0) + 1; if (c.sp.beh === 'hunter') hunters++; }
  const pfloor = -floorY(P.pos.x, P.pos.z);
  let tot = 0; const cand = [];
  for (const sp of SPECIES) {
    if (!sp.builder || sp.beh === 'boss' || sp.land) continue;
    if (d < sp.d0 - 35 || d > sp.d1 + 30) continue;
    const mx = sp.beh === 'hunter' || sp.beh === 'giant' || sp.legend ? 1 : sp.beh === 'bottom' ? 3 : 2;
    if ((counts[sp.id] || 0) >= mx) continue;
    if (sp.beh === 'hunter' && (hunters >= (d > 300 ? 5 : 3) || pfloor < (sp.shallow ? 14 : 40) || time < 40)) continue;
    let w = RW[sp.rar] * (save.found[sp.id] ? 1 : 2.6); if (sp.legend) w *= 0.6; if (sp.beh === 'hunter' || sp.beh === 'ambush') w *= 1.7 + nightK * 1.5;
    cand.push([sp, w]); tot += w;
  }
  if (!cand.length) return;
  let r = Math.random() * tot, sp = cand[0][0];
  for (const [s, w] of cand) { r -= w; if (r <= 0) { sp = s; break; } }
  const big = sp.size > 6, small = sp.beh === 'bottom' || sp.size < 1;
  const dist = big ? Math.max(rand(100, 150), sp.size * 0.7 + 70) : small ? rand(28, 75) : rand(50, 100);
  const a = P.yaw + PI + rand(-1, 1) * (Math.random() < 0.7 ? 1.1 : PI);
  const x = P.pos.x + Math.sin(a) * dist, z = P.pos.z + Math.cos(a) * dist;
  if (z < ZMIN - 40 || z > ZMAX + 60) return;
  const fy = floorY(x, z), fd = -fy; if (fy > -3) return;
  if (sp.open && fd < 85) return;
  if (sp.zr) { const zz = warpZ(x, z); if (zz < sp.zr[0] || zz > sp.zr[1]) return; }
  let y;
  const clear = (sp.size > 6 ? sp.size * 0.16 : sp.size * 0.5) + 1.5;
  if (sp.beh === 'bottom') y = fy + 0.02;
  else if (sp.near) y = fy + rand(clear, clear + 9);
  else y = P.pos.y + rand(-35, 28);
  y = clamp(y, -sp.d1, -Math.max(sp.d0, (sp.size > 6 ? sp.size * 0.16 : sp.size * 0.4) + 0.8));
  if (sp.beh !== 'bottom' && y < fy + clear) { y = fy + clear; if (-y < sp.d0 - 5) return; }
  if (sp.beh === 'bottom' && (fd < sp.d0 || fd > sp.d1)) return;
  const n = sp.beh === 'school' ? 1 : (sp.n || 1);
  for (let i = 0; i < n; i++) { const c = makeCreature(sp, V(x + i * sp.size * 1.5, y + (i % 2) * sp.size * 0.6, z + i * sp.size * 0.8)); if (i > 0) { c.dir.copy(creatures[creatures.length - 2].dir); c.buddy = creatures[creatures.length - 2]; } }
}

function hurt(dmg, msg) {
  P.hp = Math.max(15, P.hp - dmg * 0.5); P.hurtT = 0; P.shake = Math.min(1, 0.4 + dmg / 40); snd.fx('hit');
  if (msg) warn(msg);
  if (navigator.vibrate) try { navigator.vibrate(120); } catch (e) { /* 무시 */ }
}

function updateCreature(c, dt) {
  const sp = c.sp, beh = sp.beh, toP = tmp.copy(P.pos).sub(c.pos), dist = toP.length();
  if (sp.land) return landAI(c, dt);
  if (c.pet || c.calf || c.trapped) return specialAI(c, dt);
  if (!c.keep && !c.bounty && dist > (sp.size > 6 ? Math.max(260, sp.size * 1.6 + 160) : 175)) return removeCreature(c);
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
  // 종별 습성
  const tr = sp.traits; c.tT -= dt; c.inkCd -= dt;
  if (tr.length && c.state === 'wander') {
    if (c.tOn > 0) c.tOn -= dt; else if (c.tT <= 0) { c.tT = rand(7, 16); c.tOn = tr.includes('breach') ? 14 : tr.includes('loop') ? 4 : 2.2; if (tr.includes('breach')) c.tT += 25; }
    if (tr.includes('burst') && c.tOn > 0) speed *= 2.6;
    if (tr.includes('loop') && c.tOn > 0) { c.tdir.y = Math.sin((4 - c.tOn) * 2.4) * 1.6; c.tdir.normalize(); speed *= 1.5; }
    if (tr.includes('breach') && c.tOn > 0) { c.tdir.y = c.tOn > 6 ? 0.75 : -0.6; if (c.tOn > 6 && c.pos.y > -(sp.size * 0.16 + 3)) { c.tOn = 6; puff(tmp2.copy(c.pos).setY(-0.5), 0xffffff, Math.min(12, 2 + sp.size * 0.1)); } }
    if (tr.includes('jet')) speed *= 0.35 + 1.7 * Math.max(0, Math.sin(time * c.wag + c.phase));
    if (tr.includes('hover') && c.pos.distanceToSquared(c.home) > 49) { c.tdir.copy(c.home).sub(c.pos).normalize(); }
    if (tr.includes('dart') && c.turnT > 1.6) c.turnT = rand(0.5, 1.6);
    if (tr.includes('ink') && dist < 5 + sp.size && c.inkCd <= 0) { c.inkCd = 9; c.fleeT = 3.5; puff(c.pos, 0x06060a, Math.min(10, 3 + sp.size * 0.4)); }
    if (tr.includes('inflate')) { const k = dist < 7 ? 1.9 : 1; c.infl = lerp(c.infl || 1, k, Math.min(1, dt * 4)); c.obj.scale.set(sp.size * c.infl, sp.size * c.infl, sp.size * (1 - (c.infl - 1) * 0.25)); if (c.infl > 1.3) speed *= 0.3; }
  }
  if (tr.includes('blink') && c.parts && c.parts.glow) c.parts.glow.visible = Math.sin(time * 3.1 + c.phase * 5) > -0.35 || dist < 14;
  if (c.school && tr.includes('ball')) { const near = dist < 30 ? 1 : 0; c.ball = lerp(c.ball || 0, near, Math.min(1, dt * 1.5)); c.spin += dt * c.ball * 1.6; }
  // 수심/바닥 제한
  const top = -Math.max(sp.d0 - 4, (sp.size > 6 ? sp.size * 0.15 : sp.size * 0.35) + 0.6), clear = (sp.size > 6 ? sp.size * 0.16 : sp.size * 0.5) + 1.2;
  if (c.pos.y > top) c.tdir.y = -0.5; else if (c.pos.y < -sp.d1 - 10) c.tdir.y = 0.5;
  if (c.pos.y < c.floor + clear) { c.tdir.y = 0.7; if (c.pos.y < c.floor + clear * 0.5) c.pos.y = c.floor + clear * 0.5; }
  else if (sp.near && c.state === 'wander' && c.pos.y > c.floor + clear + 14) c.tdir.y = -0.4;
  const trn = c.state === 'charge' ? 1.5 : beh === 'drift' ? 0.6 : clamp(3 / Math.sqrt(sp.size), 0.5, 3);
  c.dir.lerp(c.tdir, Math.min(1, dt * trn)).normalize();
  if (c.state === 'stalk') speed *= 1.6; else if (c.state === 'charge') speed = clamp(c.speed * 1.9, 12, 23); else if (c.state === 'retreat') speed = Math.max(speed * 1.8, 9);
  if (c.stun > 0) { c.stun -= dt; speed *= 0.05; if (c.stun <= 0) c.stun = 0; }
  c.pos.addScaledVector(c.dir, speed * dt);
  c.curSpeed = speed;
  if (c.school) {
    const t = time, s = sp.size; if (c.parts.mat) c.parts.mat.userData.u.uPh.value = time * c.wag;
    const bk = 1 - (c.ball || 0) * 0.55, cs = Math.cos(c.spin), sn = Math.sin(c.spin);
    for (let i = 0; i < c.offs.length; i++) {
      const o = c.offs[i], ox = (o.x * cs - o.z * sn) * bk, oz = (o.x * sn + o.z * cs) * bk;
      dummy.position.set(c.pos.x + ox + Math.sin(t * 0.7 + i) * s * 0.8, c.pos.y + o.y * bk + Math.sin(t * 0.9 + i * 2) * s * 0.4, c.pos.z + oz + Math.cos(t * 0.6 + i * 3) * s * 0.8);
      tmp2.copy(dummy.position).add(c.dir); dummy.lookAt(tmp2); dummy.rotateY(Math.sin(t * c.wag + i * 1.7) * 0.18); dummy.scale.setScalar(s); dummy.updateMatrix(); c.obj.setMatrixAt(i, dummy.matrix);
    }
    c.obj.instanceMatrix.needsUpdate = true;
  } else if (beh === 'drift' && c.anim === 'jelly') { c.obj.rotation.y += dt * 0.1; }
  else { tmp2.copy(c.pos).add(c.dir); c.obj.lookAt(tmp2); const turn = c.dir.x * c.tdir.z - c.dir.z * c.tdir.x; c.roll = lerp(c.roll, clamp(turn * 1.3, -0.7, 0.7), Math.min(1, dt * 3)); c.obj.rotateZ(c.roll); }
  if (c.parts && c.parts.mats) for (const m of c.parts.mats) { const u = m.userData; if (u.a0 === undefined) u.a0 = u.u.uAmp.value; u.u.uAmp.value = u.a0 * clamp(0.55 + (speed / c.speed) * 0.5, 0.6, 1.7); }
  if (!c.school) animate(c, time * (speed / c.speed > 1.3 ? 1.6 : 1), sp);
  // 쏘는 해파리
  if (sp.sting && dist < sp.size * 0.9 + 1.2 && (sp.stingAll || P.pos.y < c.pos.y + 1) && P.hurtT > 1.2) hurt(sp.sting, `${sp.name}에 쏘였다!`);
}

function hunterAI(c, dt, toP, dist) {
  const sp = c.sp;
  if (c.stun > 0) { c.state = 'wander'; if (activeHunter === c) activeHunter = null; return; }
  c.timer -= dt;
  if (c.state === 'wander') {
    const sense = sp.beh === 'ambush' ? 11 + sp.size * 1.6 : 42 + sp.size * 2.5;
    if (dist < sense && (!activeHunter || sp.pack || c.angry) && (aggroCd <= 0 || c.angry || sp.pack) && depthOf() > 2 && !P.dead) {
      if (!activeHunter) { activeHunter = c; snd.fx('chirp'); }
      if (sp.beh === 'ambush') { c.state = 'charge'; c.timer = 1.6; snd.fx('sting'); }
      else { c.state = 'stalk'; c.timer = c.angry ? rand(1, 2) : sp.pack ? rand(1.5, 4.5) : rand(3, 5.5); c.orbit = Math.random() < 0.5 ? 1 : -1; snd.fx('warn'); tip('hunter', '포식자가 노리고 있습니다<small>[공격]으로 작살을 쏴 쫓아내거나, 돌진하는 순간 [부스트]로 옆으로 피하세요</small>'); }
    }
  } else if (c.state === 'stalk') {
    const R = 13 + Math.min(sp.size, 25) * 1.6 + sp.size * 0.35;
    c.tdir.set(-toP.z * c.orbit, 0, toP.x * c.orbit).normalize().addScaledVector(toP, (dist - R) / R / dist * 1.4).setY(toP.y / (dist + 1)).normalize();
    if (c.timer <= 0) { c.state = 'charge'; c.timer = 5; c.near = false; snd.fx('sting'); }
    if (dist > 110) { c.state = 'wander'; activeHunter = null; }
  } else if (c.state === 'charge') {
    c.tdir.copy(toP).multiplyScalar(1 / (dist || 1));
    const hitR = 1.6 + Math.min(sp.size, 12) * 0.2 + sp.size * 0.45; // 머리(몸 앞쪽 끝)까지의 거리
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
const NT = 8, NS = 16, RS = 8, KS = 2.7;
function makeKraken() {
  const g = new THREE.Group(), y = floorY(KRAKEN_POS.x, KRAKEN_POS.z);
  g.position.set(KRAKEN_POS.x, y, KRAKEN_POS.z); g.scale.setScalar(KS);
  const b = new GB(), sk = skin(0x7a1a22, 0xd9a898, (v) => (noise2(v.x * 0.35 + v.y * 0.2, v.z * 0.35 - v.y * 0.15, 3) > 0.58 ? 0x4a0c14 : noise2(v.x * 1.1, v.z * 1.1 + v.y, 9) > 0.7 ? 0xa83a32 : 0x7a1a22), 0.25);
  // 외투막(몸통), 머리, 지느러미
  b.add(tube((t) => { const s = Math.pow(Math.sin(PI * Math.pow(t, 0.62) * 0.9), 0.8); return [s, s, s, 0]; }, 34, 28), mat([0, 24, -3], [-PI / 2 + 0.18, 0, 0], [11, 10, 40]), sk);
  b.add(G.sphHi, mat([0, 7, 1], 0, [10, 7.5, 10]), sk);
  b.add(G.sphHi, mat([0, 2.5, 0], 0, [13.5, 4.5, 13.5]), sk);
  for (const s of [1, -1]) { b.add(G.fin, mat([s * 6, 34, -6], [0.2, 0, -s * 1.15], [0.5, 13, 15]), sk); b.add(G.sphHi, mat([s * 7.2, 9, 6.4], 0, [2.9, 3.2, 2.2]), 0x2a0a10); }
  for (let i = 0; i < 26; i++) { const a = i / 26 * PI * 2; b.add(G.cone, mat([Math.cos(a) * 8.5, 11.5, Math.sin(a) * 8.5 - 1], [PI, 0, 0], [0.9, 2.4, 0.9]), 0x5a1018); } // 외투막 가장자리 주름
  b.add(G.cone, mat([0, 3.5, 9.5], [PI / 2 + 0.5, 0, 0], [1.6, 3.2, 1.2]), 0x1a1210); b.add(G.cone, mat([0, 2.2, 9], [PI / 2 - 0.4, 0, 0], [1.3, 2.4, 1]), 0x1a1210); // 부리
  const bm = new THREE.Mesh(b.build(), new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x664444, normalMap: TEX.skinN, normalScale: new THREE.Vector2(0.9, 0.9), side: THREE.DoubleSide })); g.add(bm);
  const e = new GB(); for (const s of [1, -1]) { e.add(G.sphHi, mat([s * 7.6, 9, 7], 0, [2.1, 2.5, 1.7]), 0xffc82a); e.add(G.sph, mat([s * 8.0, 9, 8.5], [0, 0, 0], [1.7, 0.45, 0.5]), 0x000000); e.add(G.sph, mat([s * 7.2, 10, 8.5], 0, 0.3), 0xffffff); }
  for (let i = 0; i < 40; i++) { const a = hash3(i) * PI * 2, hgt = 14 + hash3(i + 50) * 24, r = 9.6 * Math.sin(PI * Math.pow(1 - (hgt - 4) / 40, 0.62) * 0.9); e.add(G.sph, mat([Math.cos(a) * r, hgt, Math.sin(a) * r - 3 + (hgt - 24) * 0.18], 0, 0.22), 0xff5a3a); }
  const eyes = new THREE.Mesh(e.build(), M.glow); eyes.visible = false; g.add(eyes);
  // 촉수: 매끈한 관 + 빨판
  const tmat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x664444, normalMap: TEX.skinN, normalScale: new THREE.Vector2(0.8, 0.8) }), tents = [];
  for (let i = 0; i < NT; i++) {
    const geo = new THREE.BufferGeometry(), pos = new Float32Array(NS * RS * 3), col = new Float32Array(NS * RS * 3), uv = new Float32Array(NS * RS * 2), idx = [], c = new THREE.Color();
    for (let s = 0; s < NS; s++) for (let j = 0; j < RS; j++) { const q = s * RS + j, under = Math.cos(j / RS * PI * 2) > 0.3; c.set(under ? 0xe0b0a0 : s % 2 ? 0x7a1a22 : 0x8a2428); col.set([c.r, c.g, c.b], q * 3); uv[q * 2] = j / RS * 2; uv[q * 2 + 1] = s * 0.6; if (s < NS - 1) { const a = q, b2 = s * RS + (j + 1) % RS, d = a + RS, f = b2 + RS; idx.push(a, d, b2, b2, d, f); } }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, tmat); m.frustumCulled = false; scene.add(m); tents.push(m);
  }
  const suck = new THREE.InstancedMesh(G.sph, new THREE.MeshPhongMaterial({ color: 0xf2d0c0, shininess: 40 }), NT * NS * 2); suck.frustumCulled = false; scene.add(suck);
  scene.add(g);
  return { g, eyes, tents, suck, awake: false, recoil: 0, reach: new Float32Array(NT), pos: V(KRAKEN_POS.x, y + 16 * KS, KRAKEN_POS.z), tips: Array.from({ length: NT }, () => V()), scanT: 0, sp: SP.kraken, radius: 30 * KS, hp: 22, sleep: 0 };
}
const hash3 = (i) => { const x = Math.sin(i * 127.1 + 3.3) * 43758.5; return x - Math.floor(x); };
const _kp = Array.from({ length: NS }, () => new THREE.Vector3()), _ku = new THREE.Vector3(), _kv = new THREE.Vector3(), _kt = new THREE.Vector3(), _kr = new THREE.Vector3();
function updateKraken(dt) {
  const dk = Math.hypot(P.pos.x - KRAKEN_POS.x, P.pos.z - KRAKEN_POS.z);
  if (!kraken) { if (dk < 480) kraken = makeKraken(); return; }
  const k = kraken, dist = P.pos.distanceTo(k.pos);
  k.recoil = Math.max(0, k.recoil - dt); k.sleep -= dt;
  if (!k.awake && dist < 210 && k.sleep <= 0) { k.awake = true; k.eyes.visible = true; snd.fx('roar'); P.shake = 0.8; tip('kraken', '대왕 크라켄이 깨어났다<small>뻗어 오는 촉수와 몸통을 쏘세요. 붙잡히면 연타!</small>'); }
  if (k.awake && dist > 420) { k.awake = false; k.eyes.visible = false; }
  k.g.rotation.y = Math.sin(time * 0.3) * 0.08; k.g.scale.set(KS * (1 + Math.sin(time * 0.9) * 0.025), KS * (1 - Math.sin(time * 0.9) * 0.02), KS * (1 + Math.sin(time * 0.9) * 0.025)); // 숨쉬듯 부푸는 몸통
  let best = -1, bd = 1e9;
  for (let i = 0; i < NT; i++) { const a = i / NT * PI * 2, d = Math.hypot(P.pos.x - (k.g.position.x + Math.cos(a) * 12 * KS), P.pos.z - (k.g.position.z + Math.sin(a) * 12 * KS)); if (d < bd) { bd = d; best = i; } }
  const segL = 4.2 * KS, idle = k.awake ? 1 : 0.25; let si = 0;
  for (let i = 0; i < NT; i++) {
    const want = k.awake && k.recoil <= 0 && dist < 190 && (i === best || i === (best + 1) % NT || i === (best + NT - 1) % NT) ? 1 : 0;
    k.reach[i] += clamp(want - k.reach[i], -dt * 0.8, dt * 0.4);
    const a = i / NT * PI * 2, ca = Math.cos(a), sa = Math.sin(a), long = i % 4 === 0 ? 1.25 : 1;
    tmp.set(k.g.position.x + ca * 10 * KS, k.g.position.y + 3 * KS, k.g.position.z + sa * 10 * KS);
    for (let s = 0; s < NS; s++) {
      const f = s / (NS - 1), w = Math.sin(time * (0.5 + idle * 0.6) + i * 1.3 + s * 0.42) * (0.2 + f * 0.75) * idle, cu = Math.sin(time * 0.37 + i * 2.1 + s * 0.3) * 0.5 * f * idle;
      tmp2.set(ca * (0.95 - f * 0.6) - sa * w, 0.3 + f * 1.0 * idle + cu + (k.awake ? 0 : -0.3), sa * (0.95 - f * 0.6) + ca * w).normalize();
      if (k.reach[i] > 0.01) { tmp3.copy(P.pos).sub(tmp).normalize(); tmp2.lerp(tmp3, k.reach[i] * Math.min(1, f * 1.5)).normalize(); }
      _kp[s].copy(tmp); tmp.addScaledVector(tmp2, segL * long);
    }
    k.tips[i].copy(_kp[NS - 1]);
    const P3 = k.tents[i].geometry.attributes.position; _kr.set(-sa, 0, ca);
    for (let s = 0; s < NS; s++) {
      const f = s / (NS - 1), r = 2.7 * KS * Math.pow(1 - f, 0.8) * (i % 4 === 0 && f > 0.82 ? 2.2 : 1) + 0.25;
      _kt.copy(_kp[Math.min(NS - 1, s + 1)]).sub(_kp[Math.max(0, s - 1)]).normalize(); _ku.crossVectors(_kr, _kt).normalize(); _kv.crossVectors(_kt, _ku);
      for (let j = 0; j < RS; j++) { const an = j / RS * PI * 2, cx = Math.cos(an) * r, sy = Math.sin(an) * r; P3.setXYZ(s * RS + j, _kp[s].x + _ku.x * cx + _kv.x * sy, _kp[s].y + _ku.y * cx + _kv.y * sy, _kp[s].z + _ku.z * cx + _kv.z * sy); }
      for (const o of [-0.35, 0.35]) { dummy.position.copy(_kp[s]).addScaledVector(_ku, r * 0.93).addScaledVector(_kv, r * o); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(r * 0.22); dummy.updateMatrix(); k.suck.setMatrixAt(si++, dummy.matrix); }
    }
    P3.needsUpdate = true; k.tents[i].geometry.computeVertexNormals();
    if (!P.grabbed && k.reach[i] > 0.75 && k.tips[i].distanceTo(P.pos) < 9) { P.grabbed = { n: 0, need: 12, t: 0 }; $('grab').style.display = 'flex'; snd.fx('roar'); hurt(8); }
  }
  k.suck.instanceMatrix.needsUpdate = true;
  if (P.grabbed) {
    P.grabbed.t += dt; tmp.copy(k.pos).sub(P.pos); const d = tmp.length();
    if (d > 45) P.pos.addScaledVector(tmp, (dt * 9) / d);
    P.vel.set(0, 0, 0); P.shake = Math.max(P.shake, 0.35); P.hurtT = 0;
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
    if (zz > 1250 && d > 520) { const c = instantiate(SP.leviathan); c.sp = SP.leviathan; c.pos = c.obj.position; c.pos.set(P.pos.x + 380, -730, 1550); c.dir = V(-1, 0, 0); c.wag = 0.9; c.phase = 0; c.state = 'patrol'; c.timer = 14; c.ang = 0; c.scanT = 0; c.radius = 20; scene.add(c.obj); levi = c; }
    return;
  }
  const L = levi, sp = L.sp, toP = tmp.copy(P.pos).sub(L.pos), dist = toP.length();
  L.timer -= dt; let speed = 22;
  const inTrench = d > 600 && zz > 1300 && !P.dead;
  if (L.state === 'patrol') {
    L.ang += dt * 0.09; tmp2.set(P.pos.x + Math.cos(L.ang) * 300, -735 + Math.sin(L.ang * 2.3) * 30, 1550 + Math.sin(L.ang) * 70);
    L.tdir = tmp2.sub(L.pos).normalize();
    if (inTrench && L.timer <= 0) { L.state = 'pass'; L.timer = 16; L.near = false; snd.fx('roar'); P.shake = 0.7; tip('levi', '레비아탄<small>정면으로 맞서지 말고 옆으로 피하세요. 작살을 세 번 맞히면 방향을 틉니다. 조준을 유지하면 스캔됩니다</small>'); }
  } else if (L.state === 'pass') {
    speed = 36; tmp3.copy(L.pos).addScaledVector(L.dir, sp.size * 0.5); L.tdir = toP.copy(P.pos).sub(tmp3).normalize();
    if (tmp3.distanceTo(P.pos) < 20) { hurt(45, '레비아탄에게 받혔다!'); P.vel.addScaledVector(L.dir, 30); L.state = 'veer'; L.timer = 7; }
    else if (tmp3.distanceTo(P.pos) < 70) L.near = true;
    else if ((L.near && L.dir.dot(tmp.copy(P.pos).sub(L.pos)) < 0) || L.timer <= 0) { L.state = 'veer'; L.timer = 7; }
  } else { speed = 30; if (L.timer <= 0) { L.state = 'patrol'; L.timer = rand(14, 24); } L.tdir = L.dir; }
  L.dir.lerp(L.tdir, Math.min(1, dt * (L.state === 'pass' ? 0.9 : 0.5))).normalize();
  L.pos.addScaledVector(L.dir, speed * dt);
  const fy = floorY(L.pos.x, L.pos.z); if (L.pos.y < fy + 9) L.pos.y = fy + 9;
  tmp2.copy(L.pos).add(L.dir); L.obj.lookAt(tmp2); animate(L, time, sp);
  // 몸통 충돌
  if (P.hurtT > 1.5 && !P.dead) for (let i = 2; i < 26; i += 2) { tmp2.copy(L.pos).addScaledVector(L.dir, (0.5 - i / 26) * sp.size); if (tmp2.distanceTo(P.pos) < sp.size * 0.03 * (1 - i / 40)) { hurt(22, '레비아탄의 몸에 휩쓸렸다!'); P.vel.addScaledVector(tmp3.copy(P.pos).sub(tmp2).normalize(), 20); break; } }
  if (!inTrench && dist > 500) { scene.remove(L.obj); levi = null; }
}

// ---------- 스캔 ----------
let scanTarget = null;
function updateScan(dt) {
  let best = null, bestA = 1;
  camera.getWorldDirection(fwd);
  const test = (c, pos, size) => {
    tmp.copy(pos).sub(P.pos); const dist = tmp.length(); if (dist > Math.min(420, 13 + size * 5) || dist < 0.1) return;
    const ang = Math.acos(clamp(tmp.dot(fwd) / dist, -1, 1)), lim = Math.max(0.13, Math.atan((size * 0.55) / dist) + 0.07);
    if (ang < lim && ang / lim < bestA) { bestA = ang / lim; best = c; }
  };
  for (const c of creatures) test(c, c.sp.land ? tmp3.copy(c.pos).setY(c.pos.y + c.sp.size * 0.3) : c.pos, c.school ? c.R * 2 : c.sp.size);
  if (kraken && kraken.awake) test(kraken, kraken.pos, 80);
  if (levi) { test(levi, levi.pos, 60); tmp2.copy(levi.pos).addScaledVector(levi.dir, levi.sp.size * 0.4); test(levi, tmp2, 60); }
  const ring = $('ring'), lbl = $('scanlbl');
  if (best !== scanTarget) { if (scanTarget) scanTarget.scanT = 0; scanTarget = best; }
  if (!best) { ring.style.strokeDashoffset = 119.4; $('ring0').setAttribute('opacity', 0); lbl.textContent = ''; return; }
  const sp = best.sp; $('ring0').setAttribute('opacity', 1);
  const rk = best.rare ? sp.id + best.rare : null, rareNew = rk && !save.rare[rk], nm = best.bounty ? '현상금 · ' + best.bounty.name : best.pet ? "동료 돌고래 '파도'" : (best.rare ? best.rare + ' ' : '') + sp.name;
  if (save.found[sp.id] && !rareNew) { ring.style.strokeDashoffset = 119.4; lbl.innerHTML = `<span style="color:${best.rare ? '#ffd23a' : RAR_COL[sp.rar]}">${nm}</span>`; return; }
  const need = sp.rar >= 5 ? 2.6 : sp.rar >= 4 ? 1.8 : 1.1;
  if (best.scanT === 0) snd.fx('scan');
  best.scanT += dt; ring.style.strokeDashoffset = 119.4 * (1 - Math.min(1, best.scanT / need)); lbl.textContent = '분석 중…';
  if (best.scanT >= need) { discover(sp); if (rareNew) { save.rare[rk] = 1; save.rp += 80; persist(); refreshHudStatic(); toast(`희귀 개체! ${best.rare} ${sp.name} +80P`, 4000); snd.fx('pickup'); mis('rare'); } }
}

// ---------- 플레이어 ----------
function updatePlayer(dt) {
  const k = inp.keys;
  let jx = inp.jx + (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), jy = inp.jy + (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0);
  const upv = (k.Space ? 1 : 0) - (k.KeyC ? 1 : 0);
  const wantBoost = inp.boost || k.ShiftLeft || k.ShiftRight; if (wantBoost && !jx && !jy && !upv) jy = 1; // 부스트만 누르면 전진
  if (k.ArrowLeft) P.yawT += dt * 1.8; if (k.ArrowRight) P.yawT -= dt * 1.8; if (k.ArrowUp) P.pitchT = Math.min(1.45, P.pitchT + dt * 1.3); if (k.ArrowDown) P.pitchT = Math.max(-1.45, P.pitchT - dt * 1.3);
  const ls = Math.min(1, dt * 22); P.yaw += (P.yawT - P.yaw) * ls; P.pitch += (P.pitchT - P.pitch) * ls;
  P.boost = wantBoost && !P.grabbed;
  const cp = Math.cos(P.pitch);
  fwd.set(-Math.sin(P.yaw) * cp, Math.sin(P.pitch), -Math.cos(P.yaw) * cp); right.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  if (P.walk) { fwd.y = 0; fwd.normalize(); }
  const sp = (7 * (1 + save.up.speed * 0.2)) * (P.boost ? (P.walk ? 2.4 : 3.1) : 1);
  tmp.set(0, 0, 0).addScaledVector(fwd, jy).addScaledVector(right, jx); tmp.y += upv; if (P.boost && tmp.lengthSq() > 0.01) tmp.normalize(); else if (tmp.lengthSq() > 1) tmp.normalize();
  if (!P.grabbed && !P.dead) P.vel.lerp(tmp.multiplyScalar(sp), Math.min(1, dt * (tmp.lengthSq() > 0.01 ? 10 : 2.2))); else P.vel.multiplyScalar(Math.max(0, 1 - dt * 2));
  P.pos.addScaledVector(P.vel, dt);
  P.pos.z = clamp(P.pos.z, ZMIN, ZMAX);
  const gy = floorY(P.pos.x, P.pos.z), fy = gy + 1.4; if (P.pos.y < fy) { P.pos.y = fy; if (P.vel.y < 0) P.vel.y = 0; }
  const wasWalk = P.walk; P.walk = gy > -1.5 && P.pos.y > gy + 0.5 && P.pos.y > -2.2;
  if (P.walk) { P.pos.y += (gy + 1.7 - P.pos.y) * Math.min(1, dt * 10); P.vel.y = 0; if (!wasWalk) tip('land', '육지에 올라왔습니다<small>조이스틱으로 걷고, 물에 들어가면 다시 헤엄칩니다</small>'); }
  // 바위 충돌
  for (const c of world.colliders) {
    const dx = P.pos.x - c[0], dy = P.pos.y - c[1], dz = P.pos.z - c[2], rx = c[3] + 0.7, ry = c[4] + 0.7;
    if (Math.abs(dx) > rx || Math.abs(dz) > rx || Math.abs(dy) > ry) continue;
    const q = Math.sqrt((dx * dx + dz * dz) / (rx * rx) + (dy * dy) / (ry * ry));
    if (q < 1 && q > 0.001) { P.pos.set(c[0] + dx / q, c[1] + dy / q, c[2] + dz / q); P.vel.multiplyScalar(0.9); }
  }
  if (!P.walk && P.pos.y > -0.6) { P.pos.y = -0.6; if (P.vel.y > 0) P.vel.y = 0; }
  const d = depthOf();
  // 수압
  const lim = HULL[save.up.hull];
  if (d > lim && d < lim + 3) tip('hull' + lim, `수압 한계 ${lim}m를 넘었습니다<small>지금은 선체가 버텨 줍니다</small>`);
  P.hurtT += dt; aggroCd -= dt;
  if (P.hurtT > 3 && P.hp < 100) P.hp = Math.min(100, P.hp + dt * 12);
  if (d > save.maxDepth) save.maxDepth = d;
  if (P.hp < 15) P.hp = 15; // 사용자는 죽지 않는다
  // 보물
  for (let i = world.treasures.length - 1; i >= 0; i--) {
    const t = world.treasures[i]; t.mesh.rotation.y += dt * 1.5;
    if (t.pos.distanceTo(P.pos) < 3.4) { save.got[t.id] = 1; save.rp += t.val; t.mesh.parent.remove(t.mesh); world.treasures.splice(i, 1); snd.fx('pickup'); toast(`${{ chest: '보물 상자', pearl: '진주', relic: '고대 유물', log: '일지 조각' }[t.type]} 발견! +${t.val}P`, 2200); mis('treasure'); if (t.type === 'log') { mis('log'); if (save.logs < JOURNAL.length) { const n = save.logs++; message(`낡은 일지 ${n + 1} / ${JOURNAL.length}`, JOURNAL[n], '닫기'); } } persist(); refreshHudStatic(); }
  }
  // 카메라
  P.shake = Math.max(0, P.shake - dt * 1.4);
  camera.position.copy(P.pos); camera.position.y += Math.sin(time * 1.3) * 0.06;
  camera.rotation.set(P.pitch + (Math.random() - 0.5) * P.shake * 0.08, P.yaw + (Math.random() - 0.5) * P.shake * 0.08, Math.sin(time * 0.7) * 0.012 - jx * 0.03 + (Math.random() - 0.5) * P.shake * 0.05);
  const lk = save.light === 'on' ? 1 : Math.max(clamp((d - 70) / 90, 0, 1), nightK); spot.intensity = lerp(spot.intensity, lk * 7, 0.1); fill.intensity = lerp(fill.intensity, lk * 1.8, 0.1);
}
function die() {
  P.dead = true; $('fade').style.opacity = 1; snd.fx('hit'); if (P.grabbed) { P.grabbed = null; $('grab').style.display = 'none'; }
  setTimeout(() => {
    P.pos.set(0, -5, -25); P.vel.set(0, 0, 0); P.yaw = P.yawT = PI; P.pitch = P.pitchT = 0; P.hp = 100; activeHunter = null; aggroCd = 25;
    if (ev) { const E = EVENTS[ev.id]; if (E.end) E.end(ev); ev = null; evT = 40; } bounty = null; for (const c of [...creatures]) removeCreature(c);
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
  if (P.walk) z = [[0, '해변', '파도 소리가 들리는 모래사장'], [0, '공룡의 숲', '거대한 발자국이 찍힌 정글'], [0, '빙하기 설원', '매머드가 걷는 얼어붙은 땅']][landZone(P.pos.x, P.pos.z)];
  if (d < 60 && zz > 90 && zz < 410) z = [60, '켈프 숲', '하늘까지 뻗은 해초의 숲'];
  if (z[1] !== zoneName) { zoneName = z[1]; showZone(z[1], z[2]); if (d > 150) snd.fx('ping'); }
  $('depth').firstChild.textContent = d < 0 ? '해발 ' + Math.round(-d) + 'm' : Math.round(d) + 'm'; $('depth').lastChild.textContent = zoneName; if ($('mis').textContent !== misText()) $('mis').textContent = misText();
  // 심장 박동
  heartT -= 0.12; const tense = P.hp < 35 || activeHunter || P.grabbed || (levi && levi.state === 'pass');
  if (tense && heartT <= 0) { snd.fx('heart'); heartT = activeHunter && activeHunter.state === 'charge' ? 0.45 : 0.85; }
  for (const om of [200, 400, 600]) if (d > om && !omen[om]) { omen[om] = 1; if (om !== 200) { snd.fx('roar', 0.35); toast('…깊은 곳에서 무언가 울부짖는다', 3500); } }
  snd.setDepth(d, tense);
  if (Math.random() < 0.004 && creatures.some((c) => c.sp.builder === 'whale' && c.sp.size > 6)) snd.fx('whale');
}

// ---------- 지루할 틈 없는 장치들: 의뢰, 돌발 사건, 현상금, 희귀 개체, 구조, 숨겨진 장소, 낮과 밤, 동료, 습격 ----------
save.rare = save.rare || {}; save.sites = save.sites || {}; save.logs = save.logs || 0;
const JOURNAL = [
  '1일째. 할아버지의 낡은 잠수 일지를 따라 이 바다에 왔다. 그는 "해구 아래에 잠든 것"을 보았다고 썼다.',
  '산호초의 물고기들은 사람을 겁내지 않는다. 하지만 켈프 숲 너머 절벽부터는 바다의 표정이 달라진다.',
  '절벽 아래에서 거대한 그림자를 봤다. 고래라고 하기엔 너무 길었다. 심장이 한참 동안 진정되지 않았다.',
  '난파선마다 같은 문양이 새겨져 있다. 뱀이 제 꼬리를 문 모양. 선원들은 무엇을 쫓아 여기까지 왔을까.',
  '황혼 지대의 침몰한 도시. 기둥에 새겨진 그림 속에서 사람들은 바다의 용에게 제물을 바치고 있었다.',
  '빛을 따라가지 말 것. 심해의 불빛은 대부분 누군가의 미끼다. 나는 그걸 비싼 값에 배웠다.',
  '분화구의 주인은 잠들어 있을 때가 가장 위험하다. 촉수가 먼저 깨어나기 때문이다.',
  '고래들의 무덤에 도착했다. 뼈에 남은 이빨 자국은 내 팔보다 길다. 이 바다에는 아직 고대의 것들이 산다.',
  '해구의 가장자리. 아래에서 올라오는 울음소리에 선체가 떨린다. 그것은 분명 살아 있다.',
  '마지막 기록. 나는 그것의 눈을 보았다. 붉고, 오래되고, 슬픈 눈. 누군가 이 일지를 읽는다면 — 부디 기록만 하고 돌아가라.',
];
const MISSIONS = [
  { t: 'scan', n: 3, txt: '새로운 생물 3종 스캔', r: 50 }, { t: 'scanShark', n: 2, txt: '상어 2종 새로 스캔', r: 60 }, { t: 'kill', n: 3, txt: '포식자 3마리 격퇴', r: 70 },
  { t: 'treasure', n: 3, txt: '보물 3개 회수', r: 50 }, { t: 'depth', n: 0, txt: '', r: 80 }, { t: 'rare', n: 1, txt: '희귀 개체(황금·알비노) 스캔', r: 90 },
  { t: 'log', n: 1, txt: '일지 조각 찾기 (난파선·유적)', r: 60 }, { t: 'rescue', n: 1, txt: '위험에 빠진 생물 구조', r: 70 }, { t: 'site', n: 1, txt: '숨겨진 장소 발견 (지도의 ?)', r: 90 },
];
function newMission() {
  let i; do { i = Math.floor(Math.random() * MISSIONS.length); } while (save.mission && i === save.mission.i);
  const m = MISSIONS[i]; save.mission = { i, p: 0, n: m.n };
  if (m.t === 'depth') { save.mission.n = Math.min(790, Math.ceil((save.maxDepth + 40) / 50) * 50); if (save.maxDepth > 760) return newMission(); }
  if (m.t === 'site' && SITES.every((s) => save.sites[s.id])) return newMission();
  persist();
}
function mis(type, amt = 1, abs = false) {
  const q = save.mission; if (!q) return; const m = MISSIONS[q.i]; if (m.t !== type) return;
  q.p = abs ? Math.max(q.p, amt) : q.p + amt;
  if (q.p >= q.n) { save.rp += m.r; toast(`의뢰 완료! +${m.r}P<small>새 의뢰가 도착했습니다</small>`, 3500); snd.fx('discover'); newMission(); refreshHudStatic(); }
}
const misText = () => { const q = save.mission, m = MISSIONS[q.i]; return m.t === 'depth' ? `의뢰: 수심 ${q.n}m 도달 (+${m.r}P)` : `의뢰: ${m.txt} ${Math.min(q.p, q.n)}/${q.n} (+${m.r}P)`; };
if (!save.mission || !MISSIONS[save.mission.i]) newMission();

function around(dist, ang = rand(-0.8, 0.8), dy = 0) {
  const a = P.yaw + PI + ang, x = P.pos.x + Math.sin(a) * dist, z = clamp(P.pos.z + Math.cos(a) * dist, ZMIN + 10, ZMAX - 10), fy = floorY(x, z);
  return V(x, clamp(P.pos.y + dy, fy + 4, -3), z);
}
function addTreasure(pos, type, val) {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), M.glow.clone()); m.material.vertexColors = false; m.material.color.set(type === 'relic' ? 0xff9a3a : 0xffe27a); m.position.copy(pos); scene.add(m);
  world.treasures.push({ id: 'ev' + Math.random(), chunk: 'ev', mesh: m, pos: m.position, type, val });
}
const hunterPool = (d) => SPECIES.filter((s) => s.beh === 'hunter' && !s.land && !s.legend && s.builder && d >= s.d0 - 20 && d <= s.d1 + 20);

// 낮과 밤 (6분 주기)
let nightK = 0, wasNight = false, bloomT = 0;
function updateDay() {
  const t = ((time + 40) % 360) / 360, ss = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  nightK = ss(0.55, 0.66, t) - ss(0.92, 1, t);
  const night = nightK > 0.5;
  if (night !== wasNight) { wasNight = night; toast(night ? '밤이 찾아왔다<small>발광 생물이 빛나고 포식자가 사나워집니다</small>' : '동이 튼다<small>바다에 다시 빛이 듭니다</small>', 4000); }
  bloomT -= 1 / 60;
  const glowK = Math.max(nightK, bloomT > 0 ? 1 : 0);
  pmat.color.setRGB(lerp(0.87, 0.3, glowK), lerp(0.96, 1, glowK), 1); pmat.size = lerp(0.16, 0.3, glowK); if (glowK > 0.3) pmat.opacity = 0.9;
}

// 동료 돌고래 '파도'
let pet = null, petFound = null;
function ensurePet() {
  if (pet && creatures.includes(pet)) return;
  pet = makeCreature({ ...SP.dolphin, traits: [] }, around(12, 0.5)); pet.pet = true; pet.sp = SP.dolphin;
}
function specialAI(c, dt) {
  const toP = tmp.copy(P.pos).sub(c.pos), dist = toP.length(); let target = tmp2, speed;
  if (c.trapped) { c.obj.rotation.z = Math.sin(time * 6) * 0.25; animate(c, time * 2, c.sp); return; }
  if (c.pet) {
    let best = null, bd = 90 * 90;
    for (const t of world.treasures) { const d = t.pos.distanceToSquared(P.pos); if (d < bd) { bd = d; best = t; } }
    if (P.walk) target.copy(c.pos).addScaledVector(c.dir, 3);
    else if (best) { target.copy(best.pos).setY(best.pos.y + 2.5 + Math.sin(time * 2) * 1); target.x += Math.cos(time * 1.2) * 3; target.z += Math.sin(time * 1.2) * 3; if (petFound !== best.id) { petFound = best.id; snd.fx('chirp'); toast('파도가 무언가를 찾았다! 돌고래를 따라가 보자', 2600); } }
    else { camera.getWorldDirection(fwd); target.copy(P.pos).addScaledVector(fwd, 7); target.x += Math.cos(time * 0.5) * 5; target.z += Math.sin(time * 0.5) * 5; target.y += 1.5 + Math.sin(time * 0.8) * 1.5; }
    if (dist > 170 && !P.walk) c.pos.copy(around(25, rand(-2, 2)));
  } else { // 새끼 고래: 가까이 있으면 따라온다
    if (dist < 55) target.copy(P.pos).addScaledVector(toP, -14 / (dist || 1)); else target.copy(c.pos).addScaledVector(c.dir, 5);
  }
  const d2 = target.distanceTo(c.pos); speed = c.pet ? (d2 > 30 ? 26 : d2 > 8 ? 11 : 3.5) : (dist < 55 ? (d2 > 6 ? 9 : 2) : 1);
  c.tdir.copy(target).sub(c.pos).normalize(); c.dir.lerp(c.tdir, Math.min(1, dt * 3)).normalize(); c.pos.addScaledVector(c.dir, speed * dt);
  const fy = floorY(c.pos.x, c.pos.z) + 2; if (c.pos.y < fy) c.pos.y = fy; if (c.pos.y > -1.5) c.pos.y = -1.5;
  tmp3.copy(c.pos).add(c.dir); c.obj.lookAt(tmp3); animate(c, time * (speed > 8 ? 1.7 : 1), c.sp);
}

// 현상금 포식자
let bounty = null, bountyT = 100;
function updateBounty(dt) {
  if (bounty) { if (!creatures.includes(bounty) || bounty.state === 'dead') bounty = null, bountyT = rand(120, 200); else if (bounty.pos.distanceTo(P.pos) > 700) { removeCreature(bounty); bounty = null; bountyT = 60; } return; }
  bountyT -= dt; if (bountyT > 0 || P.dead || P.walk) return;
  const pool = hunterPool(depthOf()); if (!pool.length || -floorY(P.pos.x, P.pos.z) < 40) { bountyT = 30; return; }
  const sp = pool[Math.floor(Math.random() * pool.length)], c = makeCreature(sp, around(170, rand(-PI, PI)));
  c.bounty = { name: ['외눈박이', '흉터투성이', '굶주린', '늙은 왕', '그림자'][Math.floor(Math.random() * 5)] + ' ' + sp.name, reward: 110 + sp.rar * 40 };
  c.hp *= 3; c.obj.scale.multiplyScalar(1.3); if (c.parts.mats) for (const m of c.parts.mats) if (m.emissive) { m.color.setRGB(0.75, 0.45, 0.45); m.emissive.set(0x3a0000); }
  bounty = c; snd.fx('warn'); toast(`현상금: ${c.bounty.name}<small>근처에 나타났습니다. 지도에서 위치 확인 · 보상 ${c.bounty.reward}P</small>`, 5500);
}

// 숨겨진 장소
function updateSites() {
  for (const s of SITES) if (!save.sites[s.id] && Math.hypot(P.pos.x - s.x, P.pos.z - s.z) < 45 && P.pos.y < floorY(s.x, s.z) + 45) {
    save.sites[s.id] = 1; save.rp += 100; persist(); refreshHudStatic(); showZone(s.name, '숨겨진 장소 발견 · +100P'); snd.fx('discover'); mis('site');
  }
}

// 돌발 사건
let ev = null, evT = 55;
const EVENTS = {
  frenzy: { ok: (d, f) => d < 200 && f > 25, start() {
    const p = around(55); makeCreature(SP.sardine, p); makeCreature(SP.mackerel, p.clone().add(V(6, 2, 4)));
    for (let i = 0; i < 4; i++) { const c = makeCreature({ ...SP.dolphin, curious: 0 }, p.clone().add(V(rand(-15, 15), rand(-5, 5), rand(-15, 15)))); c.home = p; }
    for (const id of ['reefshark', 'silky', 'whitetip']) makeCreature({ ...SP[id], beh: 'swim' }, p.clone().add(V(rand(-20, 20), rand(-6, 6), rand(-20, 20))));
    toast('먹이 소동이 벌어졌다!<small>정어리 떼를 돌고래와 상어가 함께 몰고 있습니다</small>', 4500); return { t: 20 };
  } },
  migration: { ok: (d, f) => f > 150 && d < 230 && d > 15, start() {
    const p = around(150, rand(-0.5, 0.5), -10), dir = V(-Math.cos(P.yaw), 0, Math.sin(P.yaw));
    for (let i = 0; i < 5; i++) { const c = makeCreature({ ...SP.humpback, traits: [] }, p.clone().addScaledVector(dir, (i - 2) * 95).add(V(0, rand(-12, 12), rand(-25, 25)))); c.dir.copy(dir).multiplyScalar(-1); c.tdir.copy(c.dir); c.turnT = 40; }
    snd.fx('whale'); setTimeout(() => snd.fx('whale'), 2500); toast('고래 떼의 대이동<small>거대한 혹등고래 무리가 지나갑니다</small>', 4500); return { t: 30 };
  } },
  volcano: { ok: (d) => d > 280, start() {
    const p = around(45); p.y = floorY(p.x, p.z) + 1; snd.fx('roar', 0.8); P.shake = 1; addTreasure(p.clone().setY(p.y + 1), 'relic', 70);
    toast('해저 화산이 분출했다!<small>분출구 근처에 유물이 드러났습니다</small>', 4500); return { t: 9, p, k: 0 };
  }, update(e, dt) { e.k -= dt; P.shake = Math.max(P.shake, 0.25); if (e.k <= 0) { e.k = 0.18; puff(e.p.clone().add(V(rand(-4, 4), rand(0, 14), rand(-4, 4))), Math.random() < 0.5 ? 0xff5a1a : 0x3a3030, rand(2, 5)); } } },
  vortex: { ok: (d, f) => d > 15 && f > 35, start() {
    toast('소용돌이다!<small>부스트로 바깥쪽으로 빠져나가세요</small>', 4000); snd.fx('creak'); return { t: 15, p: around(32, rand(-0.4, 0.4)), k: 0, a: 0 };
  }, update(e, dt) {
    const dx = e.p.x - P.pos.x, dz = e.p.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
    if (d < 70) { const pull = 11 * (1 - d / 70) + 3; P.vel.x += (dx / d * pull - dz / d * pull * 0.9) * dt * 2; P.vel.z += (dz / d * pull + dx / d * pull * 0.9) * dt * 2; if (d < 5 && P.hurtT > 0.8) hurt(8); }
    e.k -= dt; e.a += dt * 3; if (e.k <= 0) { e.k = 0.07; const r = rand(2, 26); puff(V(e.p.x + Math.cos(e.a + r) * r, e.p.y + rand(-12, 12), e.p.z + Math.sin(e.a + r) * r), 0xdff6ff, 1.2); }
  } },
  bloom: { ok: () => true, start() { bloomT = 45; toast('발광 플랑크톤이 피어오른다<small>바다가 푸른 별빛으로 물듭니다</small>', 4500); return { t: 45 }; }, update() { bloomT = Math.max(bloomT, 0.5); } },
  raid: { ok: (d, f) => f > 40 && d > 12 && P.hp > 55, start() { toast('포식자 떼의 습격!<small>세 차례의 공격을 버텨내세요</small>', 4500); snd.fx('warn'); return { t: 120, wave: 0, mob: [], k: 2 }; },
    update(e, dt) {
      e.mob = e.mob.filter((c) => creatures.includes(c) && c.state !== 'dead'); e.k -= dt;
      if (!e.mob.length || e.k < -32) {
        if (e.wave >= 3) { e.t = 0; save.rp += 130; refreshHudStatic(); toast('습격을 막아냈다! +130P', 3500); snd.fx('discover'); return; }
        if (e.k > 0) return; e.wave++; e.k = 0; const pool = hunterPool(depthOf()); if (!pool.length) { e.t = 0; return; }
        for (let i = 0; i < 2 + e.wave; i++) { const c = makeCreature(pool[Math.floor(Math.random() * pool.length)], around(75, rand(-PI, PI), rand(-10, 10))); c.angry = true; e.mob.push(c); }
        toast(`습격 ${e.wave}/3`, 1800); snd.fx('sting');
      }
    } },
  rescue: { ok: (d, f) => d < 150, start() {
    const p = around(60, rand(-0.6, 0.6)); p.y = Math.max(floorY(p.x, p.z) + 3, p.y - 5);
    const c = makeCreature({ ...SP.turtle, traits: [] }, p); c.trapped = true; c.keep = true;
    const net = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), new THREE.MeshBasicMaterial({ color: 0xe8e0c0, wireframe: true, transparent: true, opacity: 0.8 })); net.position.copy(p); scene.add(net);
    toast('그물에 걸린 바다거북이 있다<small>가까이 다가가 그물을 풀어 주세요</small>', 5000); snd.fx('chirp'); return { t: 150, c, net, k: 0, mark: p, label: '구조 요청' };
  }, update(e, dt) {
    if (e.c.pos.distanceTo(P.pos) < 5.5) { e.k += dt; e.net.scale.setScalar(1 - e.k / 2.5 * 0.5); if (e.k > 2.5) { e.t = 0; e.c.trapped = false; e.c.keep = false; e.c.fleeT = 0; save.rp += 70; refreshHudStatic(); toast('바다거북을 구했다! +70P', 3000); snd.fx('discover'); mis('rescue'); } } else e.k = Math.max(0, e.k - dt);
  }, end(e) { scene.remove(e.net); e.c.trapped = false; e.c.keep = false; } },
  calf: { ok: (d, f) => f > 130 && d < 240, start() {
    const calf = makeCreature({ ...SP.humpback, size: 16, traits: [] }, around(22, 0.3)); calf.calf = true; calf.keep = true; calf.sp = SP.humpback;
    const mp = V(P.pos.x + rand(-150, 150), clamp(P.pos.y, -150, -30), clamp(P.pos.z + (Math.random() < 0.5 ? 1 : -1) * rand(260, 340), 520, 1500)); mp.y = Math.max(mp.y, floorY(mp.x, mp.z) + 30);
    const mom = makeCreature({ ...SP.humpback, traits: [] }, mp); mom.keep = true; mom.home = mp.clone(); mom.sp = { ...SP.humpback, traits: ['hover'] };
    toast('길 잃은 새끼 고래<small>어미에게 데려다주세요. 지도에 어미의 위치가 표시됩니다</small>', 6000); snd.fx('whale'); return { t: 300, calf, mom, mark: mp, label: '어미 고래' };
  }, update(e) {
    if (!creatures.includes(e.calf) || !creatures.includes(e.mom)) { e.t = 0; return; }
    e.mark.copy(e.mom.pos);
    if (e.calf.pos.distanceTo(e.mom.pos) < 90) { e.t = 0; save.rp += 160; refreshHudStatic(); toast('새끼 고래가 어미를 만났다! +160P', 4000); snd.fx('whale'); snd.fx('discover'); mis('rescue'); }
  }, end(e) { for (const c of [e.calf, e.mom]) { c.keep = false; c.calf = false; } } },
};
function updateEvents(dt) {
  updateDay(); ensurePet(); updateBounty(dt); updateSites(); mis('depth', depthOf(), true);
  if (ev) { ev.t -= dt; const E = EVENTS[ev.id]; if (E.update && ev.t > 0) E.update(ev, dt); if (ev.t <= 0 || P.dead) { if (E.end) E.end(ev); ev = null; evT = rand(45, 80); } return; }
  evT -= dt; if (evT > 0 || P.dead || P.walk) return;
  const d = depthOf(), f = -floorY(P.pos.x, P.pos.z), ids = Object.keys(EVENTS).filter((k) => EVENTS[k].ok(d, f) && k !== updateEvents.last);
  if (!ids.length) { evT = 20; return; }
  const id = ids[Math.floor(Math.random() * ids.length)]; updateEvents.last = id; ev = { id, ...EVENTS[id].start() };
}

// ---------- 루프 ----------
let last = performance.now(), saveT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!running) { time += dt; uTime.value = time; camera.position.set(Math.sin(time * 0.1) * 6, -9, -25 + time * 0.6 % 40); camera.rotation.set(0.05, PI + Math.sin(time * 0.2) * 0.3, 0); world.update(camera.position.x, camera.position.z); applyEnv(9); envFollow(); renderer.render(scene, camera); return; }
  if (paused) return;
  frN++; frT += (now - (frame.prev || now)) / 1000; frame.prev = now;
  if (frT > 1.5) { const fps = frN / frT; frN = 0; frT = 0; const npr = fps < 40 ? Math.max(0.6, PR - 0.15) : fps > 56 ? Math.min(PR_MAX, PR + 0.1) : PR; if (npr !== PR) { PR = npr; renderer.setPixelRatio(PR); resize(); } }
  time += dt; uTime.value = time;
  updatePlayer(dt);
  world.update(P.pos.x, P.pos.z);
  spawnT -= dt; if (spawnT <= 0) { spawnT = 0.3; spawn(); }
  for (let i = creatures.length - 1; i >= 0; i--) updateCreature(creatures[i], dt);
  if (activeHunter && !creatures.includes(activeHunter)) activeHunter = null;
  updateKraken(dt); updateLevi(dt); updateShots(dt); updateEvents(dt);
  updateScan(dt); updateHud(dt);
  applyEnv(depthOf(), P.pos.y - floorY(P.pos.x, P.pos.z)); envFollow();
  saveT += dt; if (saveT > 20) { saveT = 0; persist(); }
  renderer.render(scene, camera);
}
function envFollow() {
  const c = camera.position; surface.position.set(c.x, 0, c.z); dome.position.copy(c); dome.material.color.copy(c.y > 0.05 ? scene.fog.color : cB.set(0)); surface.material.color.set(c.y > 0.05 ? 0x2f93b4 : 0xffffff); surface.material.opacity = c.y > 0.05 ? 0.88 : 1; world.R = c.y > 0.05 ? 3 : 2; glare.position.set(c.x + 25, -0.4, c.z + 15); glare.material.opacity = 0.9 * Math.max(0, 1 + c.y / 120) * (1 - nightK); scene.fog.near = time; TEX.surf.offset.set(time * 0.004 + c.x / 900 * 28, time * 0.003 - c.z / 900 * 28);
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
setWeapon(save.weapon);
requestAnimationFrame(frame);
window.__game = { startEv(id) { if (ev) { const E = EVENTS[ev.id]; if (E.end) E.end(ev); } ev = { id, ...EVENTS[id].start() }; }, get ev() { return ev; }, get bounty() { return bounty; }, setBountyT(v) { bountyT = v; }, P, save, creatures, world, SPECIES, makeCreature, discover, get kraken() { return kraken; }, get levi() { return levi; }, scene, camera };
