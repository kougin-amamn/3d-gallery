// ジェットコースター(夜の遊園地): 描画・光・ブルーム・視点(乗る/追いかける/外から)・画質・操作UI。
// 調整値はすべて data/coaster.json。設計は docs/design/coaster.md。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStageUI } from '../../common/stage-ui.js';
import { buildCenterline } from './track.js';
import { buildTrack } from './trackMesh.js';
import { buildTrain } from './train.js';
import { buildPark } from './park.js';
import { createRide } from './ride.js';
import { createSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const status = $('status');
const params = new URLSearchParams(location.search);

async function main() {
  const cfg = await (await fetch('./data/coaster.json')).json();
  const V = cfg.view, Q = cfg.quality;

  // ---------- 描画 ----------
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.render.exposure;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(cfg.sky.horizon);
  scene.fog = new THREE.FogExp2(cfg.sky.fog, cfg.sky.fogDensity);
  const camera = new THREE.PerspectiveCamera(V.outside.fov, innerWidth / innerHeight, 0.08, 4000);

  const Lc = cfg.light;
  scene.add(new THREE.HemisphereLight(Lc.sky, Lc.ground, Lc.hemi));
  const moon = new THREE.DirectionalLight(Lc.moonColor, Lc.moon);
  moon.position.set(...Lc.moonDir).multiplyScalar(200);
  scene.add(moon);

  // ---------- コース・車両・遊園地 ----------
  status.textContent = 'コースを組み立てています…';
  await new Promise((r) => setTimeout(r, 0));
  const line = buildCenterline(cfg.track, cfg.ride);
  const track = buildTrack(line, cfg, () => 0);
  scene.add(track.group);
  const park = buildPark(line, cfg);
  scene.add(park.group);
  const train = buildTrain(cfg);
  scene.add(train.group);
  const ride = createRide(line, cfg.ride);
  const sound = createSound(cfg.sound);

  // ---------- ブルーム ----------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const B = cfg.render.bloom;
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), B.strength, B.radius, B.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- 視点 ----------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = V.outside.minDistance; controls.maxDistance = V.outside.maxDistance;
  controls.maxPolarAngle = THREE.MathUtils.degToRad(V.outside.maxPolarDeg);
  controls.target.set(...V.outside.target);
  camera.position.set(...V.outside.home);

  let view = 'outside';
  let blend = 1;                 // 視点を切り替えた直後の、前の姿勢からのつなぎ(0→1)
  const fromPos = new THREE.Vector3(), fromQuat = new THREE.Quaternion();
  const chasePos = new THREE.Vector3(), chaseQuat = new THREE.Quaternion();
  let look = { yaw: 0, pitch: 0, drag: false };
  const comfort = { vignette: true, slow: false, still: false };

  function setView(v, instant = false) {
    if (v === view && !instant) return;
    fromPos.copy(camera.position); fromQuat.copy(camera.quaternion);
    blend = instant ? 1 : 0;
    view = v;
    controls.enabled = v === 'outside';
    look.yaw = look.pitch = 0;
    if (v === 'outside') { controls.target.set(...V.outside.target); if (!instant) { camera.position.copy(fromPos); } else camera.position.set(...V.outside.home); }
    if (v === 'chase') { chaseInit = false; }
    ui.navSet(v);
    $('vig').style.opacity = 0;
  }
  let chaseInit = false;

  // 乗っている間の見回し(ドラッグ。離すと前に戻る)
  let last = null;
  canvas.addEventListener('pointerdown', (e) => { if (view !== 'ride') return; look.drag = true; last = [e.clientX, e.clientY]; ui.dragStart(); });
  addEventListener('pointermove', (e) => {
    if (!look.drag) return;
    const k = V.ride.lookSpeed / Math.min(innerWidth, innerHeight);
    look.yaw = THREE.MathUtils.clamp(look.yaw - (e.clientX - last[0]) * k, -V.ride.lookYaw, V.ride.lookYaw);
    look.pitch = THREE.MathUtils.clamp(look.pitch - (e.clientY - last[1]) * k, -V.ride.lookPitch, V.ride.lookPitch);
    last = [e.clientX, e.clientY];
  });
  const endLook = () => { if (look.drag) { look.drag = false; ui.dragEnd(); } };
  addEventListener('pointerup', endLook); addEventListener('pointercancel', endLook);
  controls.addEventListener('start', () => ui.dragStart());
  controls.addEventListener('end', () => ui.dragEnd());

  // ---------- 操作UI(3d-gallery 共通の Stage UI) ----------
  const U = cfg.ui;
  const ui = createStageUI({
    title: U.title, en: U.en, accent: U.accent, back: '../',
    intro: { ...U.intro, seconds: U.introSeconds }, idleSeconds: U.idleSeconds,
    nav: { label: '視点', items: U.views, value: 'outside', onChange: (id) => setView(id) },
    actions: [{ id: 'go', label: '乗る', icon: 'play', primary: true, toggle: true, title: '乗る (Space)', onClick: () => toggleRide() }],
    sections: [
      { en: 'Comfort', items: [
        { id: 'vignette', type: 'toggle', label: '視野を狭める', en: 'Vignette', value: true, onChange: (on) => { comfort.vignette = on; ui.set('vignette', on); } },
        { id: 'slow', type: 'toggle', label: 'ゆっくり', en: 'Slow', value: false, onChange: (on) => { comfort.slow = on; ride.state.speedScale = on ? cfg.ride.slowScale : 1; ui.set('slow', on); } },
        { id: 'still', type: 'toggle', label: '揺れなし', en: 'Steady', value: false, onChange: (on) => { comfort.still = on; ui.set('still', on); } },
      ] },
      { en: 'Sound', items: [{ id: 'sound', type: 'toggle', label: '音', en: 'Sound', value: false, onChange: (on) => { sound.setOn(on); ui.set('sound', on); } }] },
      { en: 'Display', items: [{ id: 'quality', label: '画質', en: 'Quality', options: Q.options.map((o) => o.label), value: 0, onChange: (i) => setQuality(Q.options[i].id) }] },
    ],
  });
  ui.status.innerHTML = '<div class="readout" hidden><b class="spd">0</b><small>km/h</small><span class="alt">0 m</span></div>';
  const readout = ui.status.querySelector('.readout'), spdEl = readout.querySelector('.spd'), altEl = readout.querySelector('.alt');

  let firstRide = true;
  function toggleRide() {
    const on = !ride.state.running;
    ride.setRunning(on);
    ui.setAction('go', { label: on ? '降りる' : '乗る', icon: on ? 'stop' : 'play', pressed: on });
    if (on) {
      setView('ride');
      if (firstRide) {
        firstRide = false;
        if (!sound.on) { sound.setOn(true); ui.set('sound', true); }
        if (matchMedia('(pointer: coarse)').matches) toast(U.comfortNote);
      }
    } else setView('outside');
  }
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('button, input')) return;
    if (e.key === ' ') { e.preventDefault(); toggleRide(); }
    if (e.key === '1') setView('ride'); if (e.key === '2') setView('chase'); if (e.key === '3') setView('outside');
  });
  let toastT = 0;
  function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4500); }

  // ---------- 画質 ----------
  let qMode = params.get('q') || 'auto', qLevel = 'medium';
  function applyLevel(id) {
    qLevel = id;
    const L = Q.levels[id];
    renderer.setPixelRatio(Math.min(devicePixelRatio, L.dpr));
    bloom.enabled = L.bloom;
    track.setBulbFraction(L.bulbs);
    train.head.visible = L.headlight;
    resize();
    ui.note('quality', qMode === 'auto' ? '今は ' + Q.levels[id].name : '');
  }
  function setQuality(id) { qMode = id; ui.set('quality', Q.options.findIndex((o) => o.id === id)); applyLevel(id === 'auto' ? qLevel : id); fps.length = 0; }
  const fps = [];
  function autoQuality(dt) {
    if (qMode !== 'auto') return;
    fps.push(dt); if (fps.length < 90) return;
    const avg = fps.reduce((a, b) => a + b) / fps.length; fps.length = 0;
    const order = ['low', 'medium', 'high'], i = order.indexOf(qLevel);
    if (avg > 1 / Q.downFps && i > 0) applyLevel(order[i - 1]);
    else if (avg < 1 / Q.upFps && i < 2) applyLevel(order[i + 1]);
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  applyLevel(qMode === 'auto' ? Q.start : qMode);
  ui.set('quality', Q.options.findIndex((o) => o.id === qMode));

  // ---------- 毎フレーム ----------
  const f = {}, f2 = {};
  const seatW = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4();
  let t = 0, paused = false, shakeT = 0;

  function cameraTarget(dt, outPos, outQuat) {
    const s = ride.state.s, v = ride.state.v;
    if (view === 'ride') {
      const car = train.cars[0];
      outPos.copy(train.seat).applyMatrix4(car.matrixWorld);
      outQuat.copy(car.quaternion);
      if (!look.drag) { const k = 1 - Math.exp(-dt * V.ride.lookReturn); look.yaw *= 1 - k; look.pitch *= 1 - k; }
      shakeT += dt * (6 + v);
      const sh = comfort.still ? 0 : Math.min(1, v / 20) * V.ride.shake;
      e.set(look.pitch + V.ride.pitch + Math.sin(shakeT * 1.7) * sh * 0.4, look.yaw + Math.sin(shakeT * 1.1) * sh * 0.3, Math.sin(shakeT * 0.8) * sh * 0.5, 'YXZ');
      outQuat.multiply(tmpQ.setFromEuler(e));
      return;
    }
    if (view === 'chase') {
      line.frameAt(s - V.chase.back, f);
      line.frameAt(s + V.chase.ahead, f2);
      const want = f.pos.clone().addScaledVector(f.nor, V.chase.up);
      m4.lookAt(want, f2.pos.clone().addScaledVector(f2.nor, 1), f.nor);
      const wantQ = new THREE.Quaternion().setFromRotationMatrix(m4);
      if (!chaseInit) { chasePos.copy(want); chaseQuat.copy(wantQ); chaseInit = true; }
      const k = 1 - Math.exp(-dt * V.chase.follow);
      chasePos.lerp(want, k); chaseQuat.slerp(wantQ, k);
      outPos.copy(chasePos); outQuat.copy(chaseQuat);
    }
  }

  const camPos = new THREE.Vector3(), camQuat = new THREE.Quaternion();
  function frame(dt) {
    t += dt;
    ride.update(dt);
    train.place(line, ride.state.s);
    track.update(t, cfg.ride.liftSpeed);
    park.update(t);
    const s = ride.state.s, v = ride.state.v;
    line.frameAt(s, f);

    if (view === 'outside') {
      controls.update();
      if (blend < 1) { blend = Math.min(1, blend + dt / V.blend); const k = blend * blend * (3 - 2 * blend); camera.position.lerpVectors(fromPos, new THREE.Vector3(...V.outside.home), k); camera.lookAt(controls.target); if (blend >= 1) controls.update(); }
      camera.fov += (V.outside.fov - camera.fov) * Math.min(1, dt * 4);
    } else {
      cameraTarget(dt, camPos, camQuat);
      if (blend < 1) { blend = Math.min(1, blend + dt / V.blend); const k = blend * blend * (3 - 2 * blend); camera.position.lerpVectors(fromPos, camPos, k); camera.quaternion.slerpQuaternions(fromQuat, camQuat, k); }
      else { camera.position.copy(camPos); camera.quaternion.copy(camQuat); }
      const fv = view === 'ride' ? V.ride.fov + Math.min(V.ride.fovBoost, v * V.ride.fovPerSpeed) : V.chase.fov;
      camera.fov += (fv - camera.fov) * Math.min(1, dt * 3);
    }
    camera.updateProjectionMatrix();

    // 酔い対策: 速いときだけ周りを暗く
    const vig = view === 'ride' && comfort.vignette ? THREE.MathUtils.clamp((v - V.vignette.from) / (V.vignette.to - V.vignette.from), 0, 1) * V.vignette.max : 0;
    $('vig').style.opacity = vig.toFixed(3);

    // 右上: 走っている間だけ速さと高さ
    const moving = ride.state.phase === 'moving';
    readout.hidden = !moving;
    if (moving) { spdEl.textContent = Math.round(v * 3.6); altEl.textContent = Math.round(f.pos.y) + ' m'; }

    // 音: 乗っていれば大きく、外からは距離で小さく
    const near = view === 'ride' ? 1 : view === 'chase' ? 0.8 : Math.min(1, 40 / camera.position.distanceTo(f.pos));
    sound.update(dt, v, f.tag, near, f.tag === 'brake' && v > cfg.ride.brakeSpeed + 0.3);

    composer.render(dt);
  }

  let prev = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (paused) { composer.render(0); return; }
    frame(dt);
    autoQuality(dt);
  });

  status.hidden = true;
  setView('outside', true);
  if (params.has('ride')) toggleRide();

  // 確認用の入口
  window.__coaster = {
    ready: true, renderer, scene, camera, controls, line, ride, train, track, park, ui, cfg,
    pause() { paused = true; }, resume() { paused = false; prev = performance.now(); },
    advance(sec, step = 1 / 60) { for (let k = 0; k < sec / step; k++) frame(step); },
    setView, toggleRide, setQuality,
    place(s, v = 0) { ride.state.s = line.wrap(s); ride.state.v = v; ride.state.phase = 'moving'; ride.state.running = true; },
  };
}

main().catch((err) => { console.error(err); status.textContent = '読み込めませんでした: ' + err.message; });
