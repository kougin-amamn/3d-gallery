// 木漏れ日の水中林: 起動、描画の流れ、カメラ、画質、操作。設計は docs/design/forest.md
import * as THREE from 'three';
import { createStageUI } from '../../common/stage-ui.js';
import { loadAssets, loadTex } from './assets.js';
import { createWorld } from './world.js';
import { createFish } from './fish.js';
import { createCaustics } from './caustics.js';
import { createPost } from './post.js';
import { createSound } from './sound.js';

const statusEl = document.getElementById('status'), bar = document.getElementById('bar'), params = new URLSearchParams(location.search);
const json = async (n) => { const r = await fetch(`./data/${n}.json`); if (!r.ok) throw new Error(`data/${n}.json を読めませんでした (${r.status})`); return r.json(); };

async function main() {
  const [cfg, Q, A, ...T] = await Promise.all([json('scene'), json('quality'), loadAssets((p) => { bar.style.transform = `scaleX(${p})`; }), loadTex('detail.webp', { repeat: true }), loadTex('grain.webp', { repeat: true }), loadTex('canopy.webp'), loadTex('tetra.webp'), loadTex('tetra_mask.webp'), loadTex('angel.webp'), loadTex('angel_mask.webp')]);
  const tex = { detail: T[0], grain: T[1], canopy: T[2], tetra: T[3], tetraMask: T[4], angel: T[5], angelMask: T[6] };
  const canvas = document.getElementById('c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); renderer.autoClear = false; renderer.info.autoReset = false;
  const W = cfg.water, k0 = Math.PI * 2 / W.tileL, sun = new THREE.Vector3(...A.M.sun).negate().normalize(), hs = Math.hypot(sun.x, sun.z), sa = Math.min(hs * W.ior, .95), v3 = () => ({ value: new THREE.Vector3() });
  const U = { uWaves: { value: W.waves.map((w) => new THREE.Vector4(w[0] * k0, w[1] * k0, w[2], w[3])) }, uWaveT: { value: 0 }, uWaveAmp: { value: W.amp }, uIor: { value: W.ior }, uSun: { value: sun }, uSunAir: { value: new THREE.Vector3(sun.x / hs * sa, Math.sqrt(1 - sa * sa), sun.z / hs * sa) },
    uSunCol: v3(), uAmbTop: v3(), uAmbBot: v3(), uPanel: v3(), uHaze: v3(), uExt: { value: new THREE.Vector3(...W.extinction) }, uCaust: { value: null }, uCanopy: { value: tex.canopy }, uShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() },
    uWaterY: { value: A.M.waterY }, uTileL: { value: W.tileL }, uDepth: { value: W.depth }, uTime: { value: 0 }, uPx: { value: 500 } };
  const scene = new THREE.Scene(), world = createWorld(U, cfg, A, tex), fish = createFish(U, cfg, A, tex); scene.add(world.group, fish.group);
  const camera = new THREE.PerspectiveCamera(60, 1, .03, 30), caustics = createCaustics(renderer, U), post = createPost(renderer, U, cfg), sound = createSound();
  const coarse = matchMedia('(pointer: coarse)').matches, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- 時間帯(選んだ色へ、なめらかに移る) ----
  const cur = {}, KEYS = ['ambTop', 'ambBot', 'panel', 'haze', 'sun']; let timeIdx = Math.max(0, cfg.times.findIndex((t) => t.id === (params.get('time') ?? cfg.startTime)));
  function stepTime(k) { const t = cfg.times[timeIdx]; for (const n of KEYS) { const m = n === 'sun' ? t.sunI : n === 'panel' ? t.panelI : 1; cur[n] ??= t[n].map((x) => x * m); cur[n] = cur[n].map((x, i) => x + (t[n][i] * m - x) * k); } cur.exposure = (cur.exposure ?? t.exposure) + (t.exposure - (cur.exposure ?? t.exposure)) * k;
    U.uSunCol.value.fromArray(cur.sun); U.uAmbTop.value.fromArray(cur.ambTop); U.uAmbBot.value.fromArray(cur.ambBot); U.uPanel.value.fromArray(cur.panel); U.uHaze.value.fromArray(cur.haze); }
  stepTime(1);

  // ---- 操作 ----
  const C = cfg.ui, ui = createStageUI({ title: C.title, en: C.en, accent: C.accent, back: '../', intro: { ...C.intro, seconds: C.introSeconds }, idleSeconds: C.idleSeconds,
    actions: [{ id: 'sound', label: '音', icon: 'soundOff', primary: true, toggle: true, title: '水の音を鳴らす / 止める (M)', onClick: () => toggleSound() }],
    nav: { label: '見る場所', items: cfg.views.map((v) => ({ id: v.id, label: v.label })), value: 'all', onChange: (id) => setView(id) },
    sections: [{ en: 'Light', items: [{ id: 'time', label: '時間帯', en: 'Time of day', options: cfg.times.map((t) => t.label), value: timeIdx, onChange: (i) => { timeIdx = i; } }] },
      { en: 'Display', items: [{ id: 'quality', label: '画質', en: 'Quality', options: Q.options.map((o) => o.label), value: 0, onChange: (i) => setQuality(Q.options[i].id) }] }], fullscreen: true });
  function toggleSound() { const on = sound.toggle(); ui.setAction('sound', { pressed: on, icon: on ? 'sound' : 'soundOff' }); }
  addEventListener('keydown', (e) => { if (e.target.closest?.('button, input')) return; if (e.key.toLowerCase() === 'm') toggleSound(); });

  // ---- カメラ: 場所を選び、その場で見まわす。前後にも少し動ける ----
  const V = cfg.camera, view = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60 }, goal = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60 }, look = { yaw: 0, pitch: 0, zoom: 0, y: 0, p: 0, z: 0 }, dv = new THREE.Vector3();
  function setView(id, instant) { const v = cfg.views.find((x) => x.id === id) ?? cfg.views[0]; goal.pos.fromArray(v.pos); dv.fromArray(v.target).sub(goal.pos).normalize(); goal.yaw = Math.atan2(-dv.x, -dv.z); goal.pitch = Math.asin(dv.y); goal.fov = v.fov; look.yaw = look.pitch = look.zoom = 0; ui.navSet(v.id); if (instant || reduced) { view.pos.copy(goal.pos); view.yaw = goal.yaw; view.pitch = goal.pitch; view.fov = goal.fov; } }
  setView(params.get('view') ?? 'all', true);
  const clamp = THREE.MathUtils.clamp, rad = Math.PI / 180, ptr = new Map(); let pinch = 0, moved = 0;
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; });
  canvas.addEventListener('pointermove', (e) => { const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 1) { moved += Math.abs(dx) + Math.abs(dy); if (moved > 6) ui.dragStart(); const k = V.sensitivity * view.fov / 60; look.yaw = clamp(look.yaw + dx * k, -V.yaw * rad, V.yaw * rad); look.pitch = clamp(look.pitch + dy * k, -V.pitchDown * rad, V.pitchUp * rad); }
    else { const a = [...ptr.values()], d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); if (pinch) look.zoom = clamp(look.zoom + (d - pinch) * .006, ...V.zoom); pinch = d; moved = 99; } });
  const end = (e) => { if (!ptr.delete(e.pointerId)) return; ui.dragEnd(); pinch = 0; if (e.type === 'pointerup' && moved <= 6) touchFish(e); }; canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); look.zoom = clamp(look.zoom - e.deltaY * .0012, ...V.zoom); }, { passive: false });
  const rc = new THREE.Raycaster();
  function touchFish(e) { rc.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera); const n = fish.scatter(rc.ray); if (n) for (let i = 0; i < 3; i++) setTimeout(() => sound.bubble(.006 + Math.random() * .008, 2), i * 70); return n; }
  function stepCam(t, dt) {
    const k = 1 - Math.exp(-dt * 2.2), kl = 1 - Math.exp(-dt * 7); view.pos.lerp(goal.pos, k); view.yaw += (goal.yaw - view.yaw) * k; view.pitch += (goal.pitch - view.pitch) * k; view.fov += (goal.fov - view.fov) * k; look.y += (look.yaw - look.y) * kl; look.p += (look.pitch - look.p) * kl; look.z += (look.zoom - look.z) * kl;
    const m = reduced ? 0 : V.drift, y = view.yaw + look.y, p = clamp(view.pitch + look.p, -1.2, 1.35); dv.set(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
    camera.position.copy(view.pos).addScaledVector(dv, look.z); camera.position.x += m * Math.sin(t * .31); camera.position.y += m * .35 * Math.sin(t * .23 + 1); camera.position.z -= m * .5 * (1 - Math.cos(t * .19)); for (const [i, a] of ['x', 'y', 'z'].entries()) camera.position[a] = clamp(camera.position[a], V.box[0][i], V.box[1][i]);
    camera.rotation.set(p, y, 0, 'YXZ'); const f = camera.aspect < 1 ? Math.min(view.fov * 1.12, 72) : view.fov; if (Math.abs(camera.fov - f) > .01) { camera.fov = f; camera.updateProjectionMatrix(); } camera.updateMatrixWorld(); U.uPx.value = post_h / 2 / Math.tan(camera.fov * rad / 2);
  }

  // ---- 画質と大きさ ----
  let mode = params.get('q') ?? 'auto', level = Q.levels[mode] ? mode : Q.start[coarse ? 'mobile' : 'desktop'], post_h = 1;
  function apply() { const q = Q.levels[level], pr = Math.min(devicePixelRatio, q.dpr); renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); const s = renderer.getDrawingBufferSize(new THREE.Vector2()); post_h = s.y; camera.aspect = s.x / s.y; camera.updateProjectionMatrix(); world.setQuality(q); fish.setQuality(q); caustics.build(q.caustRes, q.caustGrid); post.setup(q, s.x, s.y); }
  const qNote = () => ui.note('quality', mode === 'auto' ? `今は${Q.options.find((o) => o.id === level).label}` : '');
  function setQuality(id) { mode = id; level = id === 'auto' ? Q.start[coarse ? 'mobile' : 'desktop'] : id; apply(); qNote(); ft = 0; fn = 0; }
  let ft = 0, fn = 0, rz = 0, good = coarse ? -99 : 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(apply, 120); });
  world.setQuality(Q.levels.high); caustics.build(256, 32); world.bakeShadow(renderer); apply(); qNote(); ui.set('quality', Math.max(0, Q.options.findIndex((o) => o.id === mode)));
  function watch(dt) { if (mode !== 'auto' || document.hidden || dt > .25) return; ft += dt; fn++; if (ft < 2.5) return; const fps = fn / ft; ft = fn = 0; const L = ['low', 'medium', 'high'], i = L.indexOf(level);
    if (fps < Q.downFps && i > 0) { level = L[i - 1]; good = -99; apply(); qNote(); } else if (fps > Q.upFps && i < 2 && ++good >= 2) { level = L[i + 1]; good = 0; apply(); qNote(); } }

  // ---- 1コマ ----
  let t = 0, frame = 0, paused = false, last = performance.now(); const mt = reduced ? .5 : 1;
  function draw(dt) {
    t += dt * mt; frame++; U.uTime.value = t; U.uWaveT.value = t * W.speed; renderer.info.reset(); stepTime(1 - Math.exp(-dt * 1.6)); fish.update(t, dt * mt); stepCam(t, dt); caustics.render();
    if (frame % 2 || !world.surfU.uRefl.value) post.reflect(world, scene, camera, A.M.waterY); post.render(scene, camera, cur.exposure, reduced ? 0 : frame);
  }
  function loop(now) { requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; if (paused || document.hidden) return; watch(raw); draw(Math.min(raw, .05)); }
  for (let i = 0; i < 2; i++) draw(.016); statusEl.classList.add('done'); requestAnimationFrame(loop);
  window.__forest = { ready: true, scene, camera, renderer, world, fish, U, cfg, ui, setView, setQuality, touchFish, get level() { return level; }, set time(i) { timeIdx = i; stepTime(1); }, pause(v = true) { paused = v; }, advance(s) { for (let x = s; x > 0; x -= .05) draw(Math.min(x, .05)); }, info: () => ({ ...renderer.info.render, textures: renderer.info.memory.textures }) };
}
main().catch((e) => { console.error(e); statusEl.classList.remove('done'); statusEl.innerHTML = '<p></p><button type="button">もう一度読み込む</button>'; statusEl.firstChild.textContent = `読み込めませんでした。${e.message}`; statusEl.lastChild.onclick = () => location.reload(); });
