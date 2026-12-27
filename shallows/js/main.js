// 光の浅瀬: 起動、描画の流れ、時間、画質、UI。設計は docs/design/shallows.md
import * as THREE from 'three';
import { createStageUI } from '../../common/stage-ui.js';
import { createCaustics } from './caustics.js';
import { createWorld } from './world.js';
import { createLife } from './life.js';
import { createPost } from './post.js';
import { createDayCycle } from './daycycle.js';
import { createAutoCamera } from './camera.js';
import { createSound } from './sound.js';

const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);

async function load(name) {
  const r = await fetch(`./data/${name}.json`);
  if (!r.ok) throw new Error(`data/${name}.json を読めませんでした (${r.status})`);
  return r.json();
}

async function main() {
  const [cfg, time, Q] = await Promise.all([load('scene'), load('time'), load('quality')]);
  const W = cfg.water;

  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.autoClear = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(cfg.camera.fov, innerWidth / innerHeight, 0.05, 200);

  // ---- 共有の uniform(すべての素材と後処理が同じ物を見る) ----
  const L = W.tileL, k0 = (Math.PI * 2) / L;
  const U = {
    uWaves: { value: W.waves.map((w) => new THREE.Vector4(w[0] * k0, w[1] * k0, w[2], w[3])) },
    uWaveT: { value: 0 }, uWaveAmp: { value: W.waveAmp }, uIor: { value: W.ior },
    uSunAir: { value: new THREE.Vector3(0, 1, 0) }, uSunW: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
    uBodyCol: { value: new THREE.Color() }, uBody: { value: 1 }, uSkyZen: { value: new THREE.Color() }, uSkyHor: { value: new THREE.Color() }, uStars: { value: 0 },
    uAmbTop: { value: new THREE.Color() }, uAmbBot: { value: new THREE.Color() },
    uWaterUp: { value: new THREE.Color() }, uWaterHor: { value: new THREE.Color() }, uWaterDeep: { value: new THREE.Color() },
    uExt: { value: new THREE.Vector3(...W.extinction) },
    uSurfY: { value: W.surfaceY }, uFloorY: { value: W.floorY }, uTileL: { value: L },
    uCaustStr: { value: 1 }, uDisp: { value: W.dispersion }, uCloudAmt: { value: W.cloudAmount }, uTime: { value: 0 }, uGlow: { value: 0.5 },
    uCaust: { value: null }, uPx: { value: 500 }, uPlankton: { value: 0 },
  };

  const caustics = createCaustics(renderer, U, W);
  const world = createWorld(U, cfg);
  scene.add(world.group);
  const life = createLife(U, cfg, world);
  scene.add(life.group);
  const post = createPost(renderer, U, cfg.shafts, cfg.bloom, cfg.post);
  const day = createDayCycle(U, time.keys, W.ior);
  const autoCam = createAutoCamera(camera, cfg.camera, world.heightAt, W.surfaceY, U.uSunW.value);
  const sound = createSound();
  life.onBubble = (s, d) => sound.bubble(s, d);

  // ---- 時間 ----
  const CY = cfg.cycle;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let view = null;
  let t = 0, phase = params.has('phase') ? parseFloat(params.get('phase')) : CY.start, fixedIdx = 0, speedIdx = 1, paused = false;
  function stepTime(dt) {
    t += dt;
    const fx = CY.fixed[fixedIdx].phase;
    if (fx == null) phase = (phase + dt / CY.seconds * CY.speeds[speedIdx]) % 1;
    else {
      let d = ((fx - phase + 1.5) % 1) - 0.5;            // 近い向きへ
      const step = Math.sign(d) * Math.min(Math.abs(d), dt * 0.06);
      phase = (phase + step + 1) % 1;
    }
  }

  // ---- UI ----
  const UIc = cfg.ui;
  const ui = createStageUI({
    title: UIc.title, en: UIc.en, accent: UIc.accent, back: '../',
    intro: { ...UIc.intro, seconds: UIc.introSeconds }, idleSeconds: UIc.idleSeconds,
    actions: [{ id: 'sound', label: '音', icon: 'sound', primary: true, toggle: true, title: '水の音を鳴らす / 止める (M)', onClick: () => toggleSound() }],
    sections: [
      { en: 'Time', items: [
        { id: 'time', label: '時間', en: 'Time of day', options: CY.fixed.map((f) => f.label), value: 0, onChange: (i) => { fixedIdx = i; } },
        { id: 'speed', label: '移ろう速さ', en: 'Pace', options: CY.speedLabels, value: 1, onChange: (i) => { speedIdx = i; } },
      ] },
      { en: 'Display', items: [{ id: 'quality', label: '画質', en: 'Quality', options: Q.options.map((o) => o.label), value: 0, onChange: (i) => setQuality(Q.options[i].id) }] },
    ],
    fullscreen: true,
  });
  ui.status.innerHTML = '<div class="clock"><span class="clock-dot"></span><b></b></div>';
  const clockName = ui.status.querySelector('b');
  function toggleSound() { const on = sound.toggle(); ui.setAction('sound', { pressed: on, icon: on ? 'sound' : 'soundOff' }); }
  ui.setAction('sound', { pressed: false, icon: 'soundOff' });
  addEventListener('keydown', (e) => { if (e.target.closest?.('button, input')) return; if (e.key.toLowerCase() === 'm') toggleSound(); });

  // ---- 画質 ----
  let qMode = params.get('q') || 'auto', qLevel = Q.start;
  function applyLevel(id) {
    qLevel = id; const Lv = Q.levels[id];
    renderer.setPixelRatio(Math.min(devicePixelRatio, Lv.dpr));
    caustics.build(Lv.caustRes, Lv.caustGrid);
    post.setQuality(Lv);
    world.setGrassCount(Lv.grass); life.setMoteCount(Lv.particles);
    resize();
    ui.note('quality', qMode === 'auto' ? '今は ' + Lv.name : '');
  }
  function setQuality(id) { qMode = id; ui.set('quality', Q.options.findIndex((o) => o.id === id)); applyLevel(id === 'auto' ? qLevel : id); fps.length = 0; }
  const fps = [];
  function autoQuality(dt) {
    if (qMode !== 'auto') return;
    fps.push(dt); if (fps.length < 120) return;
    const avg = fps.reduce((a, b) => a + b) / fps.length; fps.length = 0;
    const order = ['low', 'medium', 'high'], i = order.indexOf(qLevel);
    if (avg > 1 / Q.downFps && i > 0) applyLevel(order[i - 1]); else if (avg < 1 / Q.upFps && i < 2) applyLevel(order[i + 1]);
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    const asp = innerWidth / innerHeight;
    camera.aspect = asp;
    camera.fov = asp < 1 ? Math.min(cfg.camera.fov * 1.3, 75) : cfg.camera.fov;
    camera.updateProjectionMatrix();
    autoCam.setPull(asp < 1 ? cfg.camera.portraitPull : 1);
    const b = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.setSize(b.x, b.y);
    U.uPx.value = b.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }
  addEventListener('resize', resize);
  applyLevel(qMode === 'auto' ? Q.start : qMode);
  ui.set('quality', Q.options.findIndex((o) => o.id === qMode));

  // ---- 1コマ ----
  function frame(dt) {
    stepTime(dt);
    const cur = day.evaluate(phase);
    U.uTime.value = t; U.uWaveT.value = t * W.waveSpeed;
    if (view) { camera.position.fromArray(view[0]); camera.lookAt(...view[1]); } else autoCam.update(t * (reduced ? 0.6 : 1));
    camera.updateMatrixWorld();
    life.update(t, dt, camera.position);
    if (clockName.textContent !== cur.name) clockName.textContent = cur.name;
    sound.setDay(cur.day);
    caustics.render();
    post.render(scene, camera, cur.exposure);
  }
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    if (paused) return;
    frame(dt);
    autoQuality(dt);
  }
  frame(0.016);
  statusEl.hidden = true;
  requestAnimationFrame(loop);

  addEventListener('pagehide', () => { caustics.dispose(); post.dispose(); world.dispose(); life.dispose(); sound.dispose(); renderer.dispose(); });

  // 確認用の入口
  window.__shallows = {
    ready: true, renderer, scene, camera, U,
    pause() { paused = true; }, resume() { paused = false; last = performance.now(); },
    advance(sec, step = 1 / 30) { let s = sec; while (s > 1e-6) { const d = Math.min(step, s); stepTime(d); s -= d; if (s > 1e-6) { day.evaluate(phase); U.uTime.value = t; autoCam.update(t); life.update(t, d, camera.position); } } frame(0); },
    setPhase(p) { phase = p; frame(0); }, view(pos, target) { view = pos ? [pos, target] : null; frame(0); }, setTime(x) { t = x; frame(0); },
    setQuality, get phase() { return phase; }, get t() { return t; },
  };
}

main().catch((e) => { console.error(e); statusEl.textContent = '表示できませんでした: ' + e.message; });
