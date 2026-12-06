// 10式戦車(演習場): 描画・光・視点・画質・操作UI・地面をタップして砲塔を向ける。
// 調整値はすべて data/tank.json。設計は docs/design/tank.md。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStageUI } from '../../common/stage-ui.js';
import { buildHull } from './hull.js';
import { buildTurret } from './turret.js';
import { buildRunning } from './running.js';
import { buildField } from './field.js';
import { createDrive } from './drive.js';

const $ = (id) => document.getElementById(id);
const status = $('status');
const params = new URLSearchParams(location.search);

async function main() {
  const cfg = await (await fetch('./data/tank.json')).json();
  const V = cfg.view, Q = cfg.quality, Lc = cfg.light;

  // ---------- 描画 ----------
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.render.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(cfg.sky.horizon);
  scene.fog = new THREE.FogExp2(cfg.sky.fog, cfg.sky.fogDensity);
  const camera = new THREE.PerspectiveCamera(V.fov, innerWidth / innerHeight, 0.1, 6000);

  // 曇りの光: 空の環境光(PMREM)+ 弱い日差し
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { top: { value: new THREE.Color(Lc.envTop) }, bot: { value: new THREE.Color(Lc.envBottom) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ gl_FragColor = vec4(mix(bot, top, smoothstep(-0.2, 0.6, vP.y)), 1.); }',
  })));
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = Lc.envIntensity;
  scene.add(new THREE.HemisphereLight(Lc.sky, Lc.ground, Lc.hemi));
  const sun = new THREE.DirectionalLight(Lc.sunColor, Lc.sun);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  const sc = sun.shadow.camera; sc.left = sc.bottom = -Lc.shadowRange; sc.right = sc.top = Lc.shadowRange; sc.near = 1; sc.far = 80;
  scene.add(sun, sun.target);

  // ---------- 戦車と演習場 ----------
  status.textContent = '組み立てています…';
  await new Promise((r) => setTimeout(r, 0));
  const root = new THREE.Group(); root.name = 'tank';
  const hullB = buildHull(cfg);
  const hull = hullB.group;
  const tur = buildTurret(cfg);
  tur.turret.position.set(0, cfg.hull.deckY, cfg.turret.z);
  hull.add(tur.turret);
  const run = buildRunning(cfg);
  root.add(run.group, hull);
  scene.add(root);
  // 走る道(閉じた曲線)。地面のわだちと走りの両方で使う
  const path = new THREE.CatmullRomCurve3(cfg.drive.path.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  const field = buildField(cfg, path);
  scene.add(field.group);
  const drive = createDrive(cfg, field, path, { root, hull, turret: tur.turret, gun: tur.gun, running: run });
  drive.place(cfg.drive.startS);

  // ---------- 視点 ----------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = V.minDistance; controls.maxDistance = V.maxDistance;
  controls.maxPolarAngle = THREE.MathUtils.degToRad(V.maxPolarDeg);
  const views = Object.fromEntries(V.list.map((v) => [v.id, v]));
  let tween = null;
  const lastRoot = new THREE.Vector3();
  function viewPose(id) {
    const v = views[id];
    const m = new THREE.Matrix4().makeRotationY(drive.state.yaw).setPosition(root.position);
    // 縦長の画面では、戦車が収まるように後ろへ下がる
    const k = camera.aspect < 1 ? Math.min(V.portraitMax, V.portraitK / camera.aspect) : 1;
    const tg = new THREE.Vector3(...v.target), ps = new THREE.Vector3(...v.pos).sub(tg).multiplyScalar(k).add(tg);
    return { pos: ps.applyMatrix4(m), target: tg.applyMatrix4(m) };
  }
  function setView(id, instant = false) {
    const to = viewPose(id);
    if (instant) { camera.position.copy(to.pos); controls.target.copy(to.target); controls.update(); }
    else tween = { t: 0, id, fromPos: camera.position.clone(), fromTarget: controls.target.clone() };
    ui?.navSet(id);
  }

  // ---------- 地面をタップして砲塔を向ける ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.7, 32), new THREE.MeshBasicMaterial({ color: cfg.aim.markerColor, transparent: true, opacity: 0, depthWrite: false }));
  marker.rotation.x = -Math.PI / 2; scene.add(marker);
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, performance.now()]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]), dt = performance.now() - down[2];
    down = null;
    if (moved > 8 || dt > 450) return;
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(field.ground, false)[0];
    if (!hit) return;
    aim(hit.point);
  });
  function aim(p) {
    drive.aimAt(p);
    marker.position.copy(p).add(new THREE.Vector3(0, 0.05, 0));
    marker.material.opacity = 0.9; marker.scale.setScalar(1);
  }

  // ---------- 操作UI(3d-gallery 共通の Stage UI) ----------
  const U = cfg.ui;
  const ui = createStageUI({
    title: U.title, en: U.en, accent: U.accent, accentInk: U.accentInk, tone: U.tone, back: '../',
    intro: { ...U.intro, seconds: U.introSeconds }, idleSeconds: U.idleSeconds,
    nav: { label: '視点', items: V.list.map((v) => ({ id: v.id, label: v.label })), value: V.start, onChange: (id) => setView(id) },
    actions: [
      { id: 'center', label: '砲塔を正面へ', icon: 'aim', iconOnly: true, title: '砲塔を正面へ (C)', onClick: () => { drive.aimAt(null); marker.material.opacity = 0; } },
      { id: 'drive', label: '走る', icon: 'play', primary: true, toggle: true, title: '走る / 止まる (Space)', onClick: () => toggleDrive() },
    ],
    sections: [
      { en: 'Posture', items: [{ id: 'posture', label: '姿勢', en: 'Posture', options: cfg.posture.list.map((p) => p.label), value: 0, onChange: (i) => drive.setPosture(cfg.posture.list[i].id) }] },
      { en: 'Display', items: [{ id: 'quality', label: '画質', en: 'Quality', options: Q.options.map((o) => o.label), value: 0, onChange: (i) => setQuality(Q.options[i].id) }] },
    ],
  });
  ui.status.innerHTML = '<div class="readout" hidden><b class="spd">0</b><small>km/h</small></div>';
  const readout = ui.status.querySelector('.readout'), spdEl = readout.querySelector('.spd');
  controls.addEventListener('start', () => { tween = null; ui.dragStart(); });
  controls.addEventListener('end', () => ui.dragEnd());

  function toggleDrive() {
    const on = !drive.state.running;
    drive.setRunning(on);
    ui.setAction('drive', { label: on ? '止まる' : '走る', icon: on ? 'stop' : 'play', pressed: on });
  }
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('button, input')) return;
    if (e.key === ' ') { e.preventDefault(); toggleDrive(); }
    if (e.key === 'c' || e.key === 'C') { drive.aimAt(null); marker.material.opacity = 0; }
    const i = Number(e.key) - 1;
    if (i >= 0 && i < cfg.posture.list.length) { drive.setPosture(cfg.posture.list[i].id); ui.set('posture', i); }
  });

  // ---------- 画質 ----------
  let qMode = params.get('q') || 'auto', qLevel = Q.start;
  function applyLevel(id) {
    qLevel = id;
    const L = Q.levels[id];
    renderer.setPixelRatio(Math.min(devicePixelRatio, L.dpr));
    sun.shadow.mapSize.set(L.shadow, L.shadow);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    resize();
    ui.note('quality', qMode === 'auto' ? '今は ' + L.name : '');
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
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize);
  applyLevel(qMode === 'auto' ? Q.start : qMode);
  ui.set('quality', Q.options.findIndex((o) => o.id === qMode));

  // ---------- 毎フレーム ----------
  let paused = false;
  lastRoot.copy(root.position);
  function frame(dt) {
    drive.update(dt);
    // 戦車が動いた分だけ、カメラと注視点も一緒に動かす
    const d = root.position.clone().sub(lastRoot); lastRoot.copy(root.position);
    camera.position.add(d); controls.target.add(d);
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / V.blend);
      const k = tween.t * tween.t * (3 - 2 * tween.t), to = viewPose(tween.id);
      camera.position.lerpVectors(tween.fromPos, to.pos, k); controls.target.lerpVectors(tween.fromTarget, to.target, k);
      if (tween.t >= 1) tween = null;
    }
    controls.update();
    // 影は戦車のまわりだけ
    sun.position.copy(root.position).add(new THREE.Vector3(...Lc.sunDir).multiplyScalar(40));
    sun.target.position.copy(root.position);
    marker.material.opacity = Math.max(0, marker.material.opacity - dt * 0.6);
    marker.scale.setScalar(1 + (0.9 - marker.material.opacity) * 0.6);
    const moving = drive.state.v > 0.05;
    readout.hidden = !moving;
    if (moving) spdEl.textContent = Math.round(drive.state.v * 3.6);
    renderer.render(scene, camera);
  }
  let prev = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (paused) { renderer.render(scene, camera); return; }
    frame(dt); autoQuality(dt);
  });

  status.hidden = true;
  setView(params.get('view') || V.start, true);

  window.__tank = {
    ready: true, renderer, scene, camera, controls, drive, root, hull, turret: tur.turret, gun: tur.gun, ui, cfg,
    pause() { paused = true; }, resume() { paused = false; prev = performance.now(); },
    advance(sec, step = 1 / 60) { for (let k = 0; k < sec / step; k++) frame(step); },
    setView, aim(x, y, z) { aim(new THREE.Vector3(x, y, z)); }, toggleDrive,
    // 確認用: 戦車の座標(前 +Z、左 +X)で視点を決める
    look(pos, target, fov) {
      tween = null; root.updateMatrixWorld();
      camera.position.set(...pos).applyMatrix4(root.matrixWorld); controls.target.set(...target).applyMatrix4(root.matrixWorld);
      if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); } controls.update();
    },
  };
}

main().catch((err) => { console.error(err); status.textContent = '読み込めませんでした: ' + err.message; });
