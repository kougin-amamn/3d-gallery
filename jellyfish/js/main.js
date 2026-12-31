// 海月の灯: 起動、描画、光の色、UI、カメラ。設計は docs/design/jellyfish.md
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStageUI } from '../../common/stage-ui.js';
import { createJellies } from './jelly.js';
import { createTank } from './tank.js';
import { createSound } from './sound.js';

const statusEl = document.getElementById('status'), params = new URLSearchParams(location.search);
const json = async (n) => { const r = await fetch(`./data/${n}.json`); if (!r.ok) throw new Error(`data/${n}.json を読めませんでした (${r.status})`); return r.json(); };

async function main() {
  const [cfg, Q] = await Promise.all([json('scene'), json('quality')]);
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), C = cfg.camera;
  const camera = new THREE.PerspectiveCamera(C.fov, 1, 0.03, 100);
  const jellies = await createJellies(cfg), tank = createTank(cfg, jellies.U);
  scene.add(tank.group, jellies.group);
  const sound = createSound();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.06, enablePan: false, minDistance: C.minDistance, maxDistance: C.maxDistance, autoRotate: !reduced, autoRotateSpeed: C.autoRotate, rotateSpeed: 0.5 });
  controls.target.fromArray(C.target);
  camera.position.set(0, 0.25, C.distance).add(controls.target);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), cfg.bloom.strength, cfg.bloom.radius, cfg.bloom.threshold);
  composer.addPass(bloom); composer.addPass(new OutputPass());

  // ---- 光の色: 選んだ色へ、なめらかに移る。「移ろう」では順に巡る ----
  const P = cfg.palettes.map((p) => ({ ...p, A: new THREE.Color(p.a[0]).multiplyScalar(p.a[1]), B: new THREE.Color(p.b[0]).multiplyScalar(p.b[1]), BG: new THREE.Color(p.bg) }));
  let mode = 0, cycleIdx = Math.max(0, P.findIndex((p) => p.id === params.get('light'))), cycleT = 0;
  if (params.has('light')) mode = cycleIdx + 1;
  const cur = { A: P[cycleIdx].A.clone(), B: P[cycleIdx].B.clone(), BG: P[cycleIdx].BG.clone(), uv: P[cycleIdx].uv };
  function stepLight(dt) {
    if (mode === 0) { cycleT += dt; if (cycleT > cfg.cycle.hold + cfg.cycle.fade) { cycleT = 0; cycleIdx = (cycleIdx + 1) % P.length; } }
    const tgt = P[mode === 0 ? cycleIdx : mode - 1], k = dt > 0 ? 1 - Math.exp(-dt * 3 / cfg.cycle.fade) : 1;
    cur.A.lerp(tgt.A, k); cur.B.lerp(tgt.B, k); cur.BG.lerp(tgt.BG, k); cur.uv += (tgt.uv - cur.uv) * k;
    jellies.U.uColA.value.copy(cur.A); jellies.U.uColB.value.copy(cur.B); jellies.U.uUV.value = cur.uv; tank.uBg.value.copy(cur.BG);
    return tgt.label;
  }

  // ---- UI ----
  const J = cfg.jelly, UIc = cfg.ui;
  const ui = createStageUI({ title: UIc.title, en: UIc.en, accent: UIc.accent, back: '../', intro: { ...UIc.intro, seconds: UIc.introSeconds }, idleSeconds: UIc.idleSeconds,
    nav: { label: '視点', items: [{ id: 'out', label: '水槽越し' }, { id: 'in', label: '水槽の中' }], value: 'out', onChange: (id) => toggleView(id === 'in') },
    actions: [{ id: 'info', label: 'ミズクラゲ', title: 'ミズクラゲの解説を開く (I)', onClick: () => toggleInfo() },
      { id: 'sound', label: '音', icon: 'soundOff', primary: true, toggle: true, title: '水の音を鳴らす / 止める (M)', onClick: () => toggleSound() }],
    sections: [
      { en: 'Light', items: [
        { id: 'light', label: '光の色', en: 'Light', options: ['移ろう', ...P.map((p) => p.label)], value: mode, onChange: (i) => { mode = i; cycleT = 0; } },
        { id: 'count', label: 'クラゲの数', en: 'Jellies', options: J.countLabels, value: J.startCount, onChange: (i) => jellies.setCount(J.counts[i]) },
      ] },
      { en: 'Display', items: [{ id: 'quality', label: '画質', en: 'Quality', options: Q.options.map((o) => o.label), value: 0, onChange: (i) => setQuality(Q.options[i].id) }] },
    ], fullscreen: true });
  ui.status.innerHTML = '<div class="tag"><span class="dot"></span><b></b></div>';
  const tagName = ui.status.querySelector('b');
  function toggleSound() { const on = sound.toggle(); ui.setAction('sound', { pressed: on, icon: on ? 'sound' : 'soundOff' }); }
  // ---- ミズクラゲの解説(data/info.json) ----
  const info = await json('info').catch(() => null), esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const box = document.createElement('aside'); box.id = 'jelly-info'; box.hidden = true; box.setAttribute('aria-label', 'ミズクラゲの解説');
  if (info) box.innerHTML = `<button class="x" aria-label="閉じる">×</button><h2>${esc(info.title)}</h2>
    <dl>${info.names.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${info.sections.map((x) => `<h3>${esc(x.h)}</h3><p>${esc(x.p)}</p>`).join('')}
    <h3>出典</h3><ul>${info.sources.map(([t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ul>`;
  document.body.appendChild(box); box.querySelector('.x')?.addEventListener('click', () => toggleInfo(false));
  function toggleInfo(on = box.hidden) { if (!info) return; box.hidden = !on; ui.setAction('info', { pressed: on }); }
  addEventListener('keydown', (e) => { if (e.target.closest?.('button, input')) return; const k = e.key.toLowerCase();
    if (k === 'm') toggleSound(); else if (k === 'i') toggleInfo(); else if (k === 'v') toggleView(); else if (k === 'escape') toggleInfo(false); });
  jellies.setCount(J.counts[J.startCount]);

  // ---- 画質 ----
  let qMode = params.get('q') || 'auto', qLevel = Q.start; const fps = [];
  function applyLevel(id) { qLevel = id; const L = Q.levels[id]; renderer.setPixelRatio(Math.min(devicePixelRatio, L.dpr)); jellies.setStrands(L.strands); resize(); ui.note('quality', qMode === 'auto' ? '今は ' + L.name : ''); }
  function setQuality(id) { qMode = id; fps.length = 0; applyLevel(id === 'auto' ? qLevel : id); }
  function autoQuality(dt) {
    if (qMode !== 'auto') return; fps.push(dt); if (fps.length < 120) return;
    const avg = fps.reduce((a, b) => a + b) / fps.length, order = ['low', 'medium', 'high'], i = order.indexOf(qLevel); fps.length = 0;
    if (avg > 1 / Q.downFps && i > 0) applyLevel(order[i - 1]); else if (avg < 1 / Q.upFps && i < 2) applyLevel(order[i + 1]);
  }
  let inside = false, move = null;   // 視点(下の「視点」で使う。resize より先に要る)
  function resize() {
    const w = innerWidth, h = innerHeight, asp = w / h;
    renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = asp; camera.updateProjectionMatrix();
    if (!inside) controls.maxDistance = C.maxDistance * (asp < 1 ? C.portraitPull : 1);
    if (!inside && asp < 1 && camera.position.distanceTo(controls.target) < C.distance * C.portraitPull * 0.9) camera.position.sub(controls.target).setLength(C.distance * C.portraitPull).add(controls.target);
    tank.uPx.value = h * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }
  addEventListener('resize', resize);
  ui.set('quality', Math.max(0, Q.options.findIndex((o) => o.id === qMode)));
  applyLevel(qMode === 'auto' ? Q.start : qMode);

  // ---- 視点: 水槽越し / 水槽の中 ----
  // 中では水槽の中心のまわりを回り、クラゲに囲まれて見る。切り替えは 1.4 秒かけて動かす
  const views = { out: { target: new THREE.Vector3().fromArray(C.target), dist: C.distance, min: C.minDistance, max: C.maxDistance, fov: C.fov, rot: C.autoRotate },
    in: { target: new THREE.Vector3().fromArray(C.inside.target), dist: C.inside.distance, min: C.inside.minDistance, max: C.inside.maxDistance, fov: C.inside.fov, rot: C.inside.autoRotate } };
  function toggleView(on = !inside) {
    inside = on; const v = inside ? views.in : views.out;
    const dir = camera.position.clone().sub(controls.target).setY(0).normalize(); if (!dir.lengthSq()) dir.set(0, 0, 1);
    const dist = v.dist * (!inside && camera.aspect < 1 ? C.portraitPull : 1);
    move = { k: 0, p0: camera.position.clone(), t0: controls.target.clone(), f0: camera.fov, p1: v.target.clone().addScaledVector(dir, dist).add(new THREE.Vector3(0, inside ? 0.02 : 0.25, 0)), t1: v.target, f1: v.fov, v };
    controls.minDistance = 0; controls.maxDistance = Infinity; controls.autoRotateSpeed = v.rot;
    ui.navSet(inside ? 'in' : 'out');
  }
  function stepMove(dt) {
    if (!move) return; move.k = Math.min(1, move.k + dt / 1.4); const e = move.k * move.k * (3 - 2 * move.k);
    camera.position.lerpVectors(move.p0, move.p1, e); controls.target.lerpVectors(move.t0, move.t1, e);
    camera.fov = move.f0 + (move.f1 - move.f0) * e; camera.updateProjectionMatrix();
    tank.uPx.value = innerHeight * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    if (move.k === 1) { controls.minDistance = move.v.min; controls.maxDistance = move.v.max * (!inside && camera.aspect < 1 ? C.portraitPull : 1); move = null; }
  }

  // ---- 1コマ ----
  let t = 0, paused = false;
  function frame(dt) {
    t += dt;
    const name = stepLight(dt);
    if (tagName.textContent !== name) tagName.textContent = name;
    jellies.update(t, Math.min(dt, 0.05));
    stepMove(dt);
    controls.update(dt);
    composer.render(dt);
  }
  let last = performance.now();
  function loop(now) { requestAnimationFrame(loop); const dt = Math.min((now - last) / 1000, 0.1); last = now; if (paused) return; frame(dt); autoQuality(dt); }
  // 最初の位置を落ち着かせる(数秒ぶん進める)
  for (let i = 0; i < 300; i++) jellies.update(i / 30, 1 / 30);
  t = 10; stepLight(0); frame(0);
  statusEl.hidden = true;
  requestAnimationFrame(loop);
  addEventListener('pagehide', () => { jellies.dispose(); tank.dispose(); composer.dispose(); sound.dispose?.(); renderer.dispose(); });

  window.__jelly = {
    ready: true, toggleView, renderer, scene, camera, controls, composer, bloom, jellies,
    pause() { paused = true; }, resume() { paused = false; last = performance.now(); },
    advance(sec, step = 1 / 30) { let s = sec; while (s > 1e-6) { const d = Math.min(step, s); t += d; stepLight(d); jellies.update(t, d); stepMove(d); s -= d; } controls.update(0); composer.render(0); },
    setPalette(i) { mode = i; stepLight(0); frame(0); }, setCount: (n) => jellies.setCount(n), setQuality,
  };
}
main().catch((e) => { console.error(e); statusEl.textContent = '表示できませんでした: ' + e.message; });
