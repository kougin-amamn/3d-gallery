// エリミネーター(夜の街角): 描画・光・視点・画質・操作UI。調整値は data/bike.json、設計は docs/design/bike.md。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStageUI } from '../../common/stage-ui.js';
import { buildBike } from './bike.js';
import { buildStreet, buildEnvScene, makePath } from './street.js';
import { createRide } from './ride.js';
import { createEngineSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const status = $('status');
const params = new URLSearchParams(location.search);

async function main() {
  const cfg = await (await fetch('./data/bike.json')).json();
  const V = cfg.view, Q = cfg.quality, S = cfg.street;

  // ---------- 描画 ----------
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.render.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(S.sky);
  scene.fog = new THREE.FogExp2(S.fog, S.fogDensity);
  const camera = new THREE.PerspectiveCamera(V.fov, innerWidth / innerHeight, 0.05, 400);

  // 映り込み: ネオンと街灯の色の環境
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(buildEnvScene(cfg), 0.02).texture;
  scene.environmentIntensity = 1.0;
  scene.add(new THREE.HemisphereLight('#3b4d8a', '#0c0d12', 0.9));
  const moon = new THREE.DirectionalLight(S.moon.color, S.moon.intensity);
  moon.castShadow = true; moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.02;
  const sc = moon.shadow.camera; sc.left = sc.bottom = -5; sc.right = sc.top = 5; sc.near = 1; sc.far = 40;
  scene.add(moon, moon.target);

  // ---------- 街とバイク ----------
  status.textContent = '組み立てています…';
  await new Promise((r) => setTimeout(r, 0));
  const pathInfo = makePath(cfg);
  const street = buildStreet(cfg, pathInfo);
  scene.add(street.group);
  const bike = buildBike(cfg);
  scene.add(bike.root);
  const sound = createEngineSound();
  const ride = createRide(cfg, bike, pathInfo.curve, sound);

  // ---------- 視点 ----------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = V.minDistance; controls.maxDistance = V.maxDistance;
  controls.maxPolarAngle = THREE.MathUtils.degToRad(V.maxPolarDeg);
  const views = Object.fromEntries(V.list.map((v) => [v.id, v]));
  let tween = null, viewId = V.start;
  function viewPose(id) {
    const v = views[id];
    bike.root.updateMatrixWorld();
    const k = camera.aspect < 1 ? Math.min(V.portraitMax, V.portraitK / camera.aspect) : 1;
    const tg = new THREE.Vector3(...v.target), ps = new THREE.Vector3(...v.pos).sub(tg).multiplyScalar(id === 'cockpit' ? 1 : k).add(tg);
    return { pos: ps.applyMatrix4(bike.root.matrixWorld), target: tg.applyMatrix4(bike.root.matrixWorld) };
  }
  function setView(id, instant = false) {
    viewId = id;
    controls.minDistance = id === 'cockpit' ? 0.3 : V.minDistance;
    const to = viewPose(id);
    if (instant) { camera.position.copy(to.pos); controls.target.copy(to.target); controls.update(); }
    else tween = { t: 0, id, fromPos: camera.position.clone(), fromTarget: controls.target.clone() };
    ui?.navSet(id);
  }

  // ---------- 操作UI ----------
  const U = cfg.ui;
  const steerOpts = [['左いっぱい', 1], ['左', 0.5], ['まっすぐ', 0], ['右', -0.5], ['右いっぱい', -1]];
  const ui = createStageUI({
    title: U.title, en: U.en, accent: U.accent, back: '../',
    intro: { ...U.intro, seconds: U.introSeconds }, idleSeconds: U.idleSeconds,
    nav: { label: '視点', items: V.list.map((v) => ({ id: v.id, label: v.label })), value: V.start, onChange: (id) => setView(id) },
    actions: [
      { id: 'engine', label: 'エンジン', toggle: true, title: 'エンジンを掛ける / 止める (E)', onClick: () => toggleEngine() },
      { id: 'light', label: 'ライト', toggle: true, title: 'ライト (L)', onClick: () => toggleLight() },
      { id: 'ride', label: '走る', icon: 'play', primary: true, toggle: true, title: '走る / 止まる (Space)', onClick: () => toggleRide() },
    ],
    sections: [
      { en: 'Bike', items: [{ id: 'standSel', label: 'サイドスタンド', en: 'Stand', options: ['出す', '払う'], value: 0, onChange: (i) => { if (ride.state.v > 0.3) { ui.set('standSel', 1); return; } ride.setStand(i === 0); syncUI(); } }, { id: 'steer', label: 'ハンドル', en: 'Steer', options: steerOpts.map((o) => o[0]), value: 2, onChange: (i) => ride.setSteer(steerOpts[i][1]) }] },
      { en: 'Display', items: [{ id: 'quality', label: '画質', en: 'Quality', options: Q.options.map((o) => o.label), value: 0, onChange: (i) => setQuality(Q.options[i].id) }] },
    ],
  });
  ui.status.innerHTML = '<div class="readout" hidden><b class="spd">0</b><small>km/h</small></div>';
  const readout = ui.status.querySelector('.readout'), spdEl = readout.querySelector('.spd');
  controls.addEventListener('start', () => { tween = null; ui.dragStart(); });
  controls.addEventListener('end', () => ui.dragEnd());
  function syncUI() {
    const s = ride.state;
    ui.setAction('engine', { pressed: s.engine });
    ui.setAction('light', { pressed: s.light });
    ui.set('standSel', s.standTarget > 0.5 ? 0 : 1);
    ui.setAction('ride', { label: s.running ? '止まる' : '走る', icon: s.running ? 'stop' : 'play', pressed: s.running });
  }
  const toggleEngine = () => { ride.setEngine(!ride.state.engine); syncUI(); };
  const toggleLight = () => { ride.setLight(!ride.state.light); syncUI(); };
  const toggleStand = () => { if (ride.state.v > 0.3) return; ride.setStand(ride.state.standTarget < 0.5); syncUI(); };
  const toggleRide = () => { ride.setRunning(!ride.state.running); if (ride.state.running && viewId !== 'cockpit') setView('rear'); syncUI(); };
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('button, input')) return;
    const k = e.key.toLowerCase();
    if (e.key === ' ') { e.preventDefault(); toggleRide(); }
    else if (k === 'e') toggleEngine(); else if (k === 'l') toggleLight(); else if (k === 's') toggleStand();
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const i = Math.max(0, Math.min(4, steerOpts.findIndex((o) => o[1] === ride.state.steerTarget) + (e.key === 'ArrowLeft' ? -1 : 1)));
      ride.setSteer(steerOpts[i][1]); ui.set('steer', i);
    }
  });
  syncUI();

  // ---------- 画質 ----------
  let qMode = params.get('q') || 'auto', qLevel = Q.start;
  function applyLevel(id) {
    qLevel = id; const Lv = Q.levels[id];
    renderer.setPixelRatio(Math.min(devicePixelRatio, Lv.dpr));
    for (const l of [moon, bike.headSpot]) { l.shadow.mapSize.set(Lv.shadow, Lv.shadow); if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; } }
    resize(); ui.note('quality', qMode === 'auto' ? '今は ' + Lv.name : '');
  }
  function setQuality(id) { qMode = id; ui.set('quality', Q.options.findIndex((o) => o.id === id)); applyLevel(id === 'auto' ? qLevel : id); fps.length = 0; }
  const fps = [];
  function autoQuality(dt) {
    if (qMode !== 'auto') return;
    fps.push(dt); if (fps.length < 90) return;
    const avg = fps.reduce((a, b) => a + b) / fps.length; fps.length = 0;
    const order = ['low', 'medium', 'high'], i = order.indexOf(qLevel);
    if (avg > 1 / Q.downFps && i > 0) applyLevel(order[i - 1]); else if (avg < 1 / Q.upFps && i < 2) applyLevel(order[i + 1]);
  }
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize);
  applyLevel(qMode === 'auto' ? Q.start : qMode);
  ui.set('quality', Q.options.findIndex((o) => o.id === qMode));

  // ---------- 毎フレーム ----------
  let paused = false;
  const last = new THREE.Vector3().copy(bike.root.position);
  let lastYaw = bike.root.rotation.y;
  function frame(dt) {
    ride.update(dt);
    // バイクが動いた分、カメラも一緒に動く(向きが変わったら、バイクのまわりに回す)
    const d = bike.root.position.clone().sub(last), dyaw = bike.root.rotation.y - lastYaw;
    last.copy(bike.root.position); lastYaw = bike.root.rotation.y;
    if (d.lengthSq() > 0 || dyaw !== 0) {
      camera.position.add(d); controls.target.add(d);
      const rel = camera.position.clone().sub(bike.root.position).applyAxisAngle(new THREE.Vector3(0, 1, 0), dyaw);
      camera.position.copy(bike.root.position).add(rel);
      const relT = controls.target.clone().sub(bike.root.position).applyAxisAngle(new THREE.Vector3(0, 1, 0), dyaw);
      controls.target.copy(bike.root.position).add(relT);
    }
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / V.blend);
      const k = tween.t * tween.t * (3 - 2 * tween.t), to = viewPose(tween.id);
      camera.position.lerpVectors(tween.fromPos, to.pos, k); controls.target.lerpVectors(tween.fromTarget, to.target, k);
      if (tween.t >= 1) tween = null;
    }
    controls.update();
    moon.position.copy(bike.root.position).add(new THREE.Vector3(...S.moon.dir).multiplyScalar(15)); moon.target.position.copy(bike.root.position);
    const moving = ride.state.v > 0.1;
    readout.hidden = !moving; if (moving) spdEl.textContent = Math.round(ride.state.v * 3.6);
    if (ride.state.running !== lastRun) { lastRun = ride.state.running; syncUI(); }
    applyRef();
    renderer.render(scene, camera);
  }
  let lastRun = false;
  let refName = null;
  function applyRef() {
    if (!refName) return;
    const R = cfg.refCameras[refName];
    bike.root.updateMatrixWorld(true);
    const rv = new THREE.Vector3(...R.rotvec), ang = rv.length(), q = new THREE.Quaternion().setFromAxisAngle(rv.normalize(), ang);
    const rq = new THREE.Quaternion(); bike.root.getWorldQuaternion(rq);
    camera.position.set(...R.pos).applyMatrix4(bike.root.matrixWorld); camera.quaternion.copy(rq.multiply(q));
    camera.fov = R.fov; camera.aspect = renderer.domElement.width / renderer.domElement.height; camera.updateProjectionMatrix();
  }
  let prev = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (paused) { applyRef(); renderer.render(scene, camera); return; }
    frame(dt); autoQuality(dt);
  });

  status.hidden = true;
  setView(params.get('view') || V.start, true);
  addEventListener('pagehide', () => { sound.stop(); renderer.dispose(); pmrem.dispose(); });

  window.__bike = { THREE,
    ready: true, renderer, scene, camera, controls, ride, bike, ui, cfg,
    pause() { paused = true; }, resume() { paused = false; prev = performance.now(); },
    advance(sec, step = 1 / 60) { for (let k = 0; k < sec / step; k++) frame(step); },
    setView,
    look(pos, target, fov) {   // 確認用: バイクの座標(前 +Z、左 +X)で視点を決める
      tween = null; bike.root.updateMatrixWorld();
      camera.position.set(...pos).applyMatrix4(bike.root.matrixWorld); controls.target.set(...target).applyMatrix4(bike.root.matrixWorld);
      if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); } controls.update();
    },
    // 確認用: 写真のカメラ(バイクの座標の位置・回転ベクトル・縦の画角)
    refCam(name) {   // 写真のカメラ。描くたびに合わせ直す(バイクの位置や画面の大きさが後で変わっても、ずれない)
      refName = name; tween = null; controls.enabled = false; controls.update = () => {}; applyRef();
    },
    gray(on) {   // 灰色の形(色なし)で見る
      bike.root.traverse((o) => { if (!o.isMesh) return; if (on) { o.userData.m ??= o.material; o.material = grayMat; } else if (o.userData.m) o.material = o.userData.m; });
    },
  };
  const grayMat = new THREE.MeshStandardMaterial({ color: '#9a9a9a', roughness: 0.7 });
}

main().catch((err) => { console.error(err); status.textContent = '読み込めませんでした: ' + err.message; });
