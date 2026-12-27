// 10式戦車(演習場): 読み込み・描画・時間帯・視点・画質・操作UI・狙う・撃つ・音。
// 調整値はすべて data/tank.json。設計は docs/design/tank.md。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStageUI } from '../../common/stage-ui.js';
import { TankModel } from './model.js';
import { TankSound } from './sound.js';
import { Shot } from './smoke.js';
import { Range } from './range.js';
import { buildField } from './field.js';
import { createDrive } from './drive.js';

const $ = (id) => document.getElementById(id);
const status = $('status');
const loading = {
  at(v) { const n = Math.round(Math.min(1, v) * 100); $('fill').style.transform = `scaleX(${n / 100})`; $('pct').textContent = n + '%'; $('barOuter').setAttribute('aria-valuenow', n); },
  say(t) { $('say').textContent = t; }, done() { this.at(1); status.classList.add('done'); }, fail(t) { status.className = 'fail'; this.say(t); $('pct').textContent = ''; },
};
const breathe = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 200); });   // 画面の更新を待つ
const params = new URLSearchParams(location.search);

async function main() {
  const [cfg, line, soundCfg] = await Promise.all(['tank', 'track', 'sound'].map(async (n) => (await fetch(`./data/${n}.json`)).json()));
  const V = cfg.view, Q = cfg.quality, Lc = cfg.light;
  let qMode = params.get('q') || 'auto', qLevel = Q.levels[qMode] ? qMode : Q.start;
  const loadModel = (name, on) => TankModel.load(cfg.models[name].file, line, (n) => on?.(n / cfg.models[name].bytes));
  const parts = { root: new THREE.Group(), tank: await loadModel(Q.levels[qLevel].model, (v) => loading.at(v * .75)) };
  loading.at(.78); loading.say('演習場を用意しています'); await breathe();

  // ---------- 描画 ----------
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.fog = new THREE.FogExp2('#fff', 0);
  const camera = new THREE.PerspectiveCamera(V.fov, innerWidth / innerHeight, 0.1, 6000);

  // 曇りの光: 空の環境光(PMREM)+ 弱い日差し
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ gl_FragColor = vec4(mix(bot, top, smoothstep(-0.2, 0.6, vP.y)), 1.); }',
  })); envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight(); scene.add(hemi);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  const sc = sun.shadow.camera; sc.left = sc.bottom = -Lc.shadowRange; sc.right = sc.top = Lc.shadowRange; sc.near = 1; sc.far = 80;
  scene.add(sun, sun.target);

  // ---------- 戦車と演習場 ----------
  const root = parts.root; root.name = 'tank'; root.add(parts.tank.object); scene.add(root);
  // 走る道(閉じた曲線)。地面のわだちと走りの両方で使う
  const path = new THREE.CatmullRomCurve3(cfg.drive.path.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  const field = buildField(cfg, path);
  scene.add(field.group);
  const drive = createDrive(cfg, field, path, parts);
  drive.place(cfg.drive.startS);
  const shot = new Shot(scene), range = new Range(scene, cfg.range, shot.map, field.heightAt);

  // ---------- 時間帯とライト ----------
  const envs = {}, saved = (() => { try { return localStorage.getItem('tank-time'); } catch { return null; } })();
  let time = params.get('time') || saved; if (!cfg.times[time]) time = 'day';
  let lamp = false;
  function setLamp(on) { lamp = on; parts.tank.setLights(on ? (time === 'night' ? .8 : .5) : 0, time === 'night' ? 1 : 0); ui?.setAction('lamp', { pressed: on }); }
  function setTime(id) {
    time = id; const t = cfg.times[id]; try { localStorage.setItem('tank-time', id); } catch { /* 保存できなくてもよい */ }
    if (!envs[id]) { envSky.material.uniforms.top.value.set(t.envTop); envSky.material.uniforms.bot.value.set(t.envBottom); envs[id] = pmrem.fromScene(envScene, 0.04).texture; }
    scene.environment = envs[id]; scene.environmentIntensity = t.envIntensity; scene.background.set(t.horizon); scene.fog.color.set(t.fog); scene.fog.density = t.fogDensity;
    hemi.color.set(t.sky); hemi.groundColor.set(t.ground); hemi.intensity = t.hemi; sun.color.set(t.sunColor); sun.intensity = t.sun; renderer.toneMappingExposure = t.exposure; field.setTime(t); document.querySelector('.sui')?.classList.toggle('sui--light', id === 'day'); setLamp(!!t.lamps);
  }

  // ---------- 視点 ----------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = V.minDistance; controls.maxDistance = V.maxDistance;
  controls.maxPolarAngle = THREE.MathUtils.degToRad(V.maxPolarDeg);
  const views = Object.fromEntries(V.list.map((v) => [v.id, v]));
  let tween = null, ui = null;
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

  // ---------- 的や地面をタップして狙う・撃つ ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, performance.now()]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]), dt = performance.now() - down[2];
    down = null;
    if (moved > 8 || dt > 450) return;
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (range.pick(ndc, camera)) return;
    const hit = ray.intersectObject(field.ground, false)[0];
    if (hit && hit.point.distanceTo(root.position) > 8) aim(hit.point);
  });
  const aim = (p) => { range.aim = p ? { point: p.clone() } : null; wanted = p ? wanted : false; label(); };
  const aimed = new THREE.Vector3(), at = new THREE.Vector3(), way = new THREE.Vector3(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let wanted = false, ready = 0, clock = 0, shake = 0, shown = '';
  function label() { const t = ready ? '装填中' : wanted ? '照準中' : '発砲'; if (t !== shown) { shown = t; ui.setAction('fire', { label: t }); ui.action('fire').toggleAttribute('data-wait', t !== '発砲'); } }
  const choose = () => { const t = range.nearest(root, drive.state.yaw + drive.state.turretYaw); if (t) { range.aim = { target: t }; drive.state.aimed = false; } };
  function fire() { if (ready || wanted) return; if (!range.aim) choose(); else if (range.aim.target?.down) choose(); wanted = true; label(); }     // 何も狙っていなければ近い的へ。向き終わったら撃つ
  function shoot() {
    wanted = false; ready = clock + soundCfg.gun.reload; label(); root.updateMatrixWorld(true); parts.tank.muzzle(at); way.set(0, 0, 1).transformDirection(parts.tank.gun.matrixWorld);
    shot.go(at, way); parts.tank.fire(); range.fire(at, way); shake = calm ? 0 : 1; if (sound?.on) sound.fire();
  }

  // ---------- 音(ボタンを押してから鳴らす) ----------
  let sound = null, pull = 0, before = 0;
  async function setSound(on) {
    try { if (on && !sound) sound = new TankSound(new AudioContext(), soundCfg); if (sound) { sound.on = on; await (on ? sound.ctx.resume() : sound.ctx.suspend()); if (on) sound.start(); } } catch (e) { console.warn('音を出せません', e); if (sound) sound.on = false; }
    const now = !!sound?.on; ui.setAction('sound', { icon: now ? 'sound' : 'soundOff', pressed: now });
  }
  document.addEventListener('visibilitychange', () => { if (sound?.on) document.hidden ? sound.ctx.suspend() : sound.ctx.resume(); });

  // ---------- 操作UI(3d-gallery 共通の Stage UI) ----------
  const U = cfg.ui;
  ui = createStageUI({
    title: U.title, en: U.en, accent: U.accent, accentInk: U.accentInk, tone: U.tone, back: '../',
    intro: { ...U.intro, seconds: U.introSeconds }, idleSeconds: U.idleSeconds,
    nav: { label: '視点', items: V.list.map((v) => ({ id: v.id, label: v.label })), value: V.start, onChange: (id) => setView(id) },
    actions: [
      { id: 'center', label: '砲塔を正面へ', icon: 'aim', iconOnly: true, title: '砲塔を正面へ (C)', onClick: () => aim(null) },
      { id: 'lamp', label: 'ライト', icon: 'lamp', iconOnly: true, toggle: true, title: 'ライト (L)', onClick: () => setLamp(!lamp) },
      { id: 'sound', label: '音', icon: 'soundOff', iconOnly: true, toggle: true, title: '音 (M)', onClick: () => setSound(!sound?.on) },
      { id: 'fire', label: '発砲', title: '発砲 (F)', onClick: () => fire() },
      { id: 'drive', label: '走る', icon: 'play', primary: true, toggle: true, title: '走る / 止まる (Space)', onClick: () => toggleDrive() },
    ],
    sections: [
      { en: 'Posture', items: [{ id: 'posture', label: '姿勢', en: 'Posture', options: cfg.posture.list.map((p) => p.label), value: 0, onChange: (i) => drive.setPosture(cfg.posture.list[i].id) }] },
      { en: 'Scene', items: [{ id: 'time', label: '時間帯', en: 'Time', options: Object.values(cfg.times).map((t) => t.label), value: Object.keys(cfg.times).indexOf(time), onChange: (i) => setTime(Object.keys(cfg.times)[i]) }] },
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
    if (e.key === 'c' || e.key === 'C') aim(null);
    if (e.key === 'f' || e.key === 'F') fire();
    if (e.key === 'l' || e.key === 'L') setLamp(!lamp);
    if (e.key === 'm' || e.key === 'M') setSound(!sound?.on);
    const i = Number(e.key) - 1;
    if (i >= 0 && i < cfg.posture.list.length) { drive.setPosture(cfg.posture.list[i].id); ui.set('posture', i); }
  });

  // ---------- 画質 ----------
  let using = Q.levels[qLevel].model, asked = using;
  async function useModel(name) {     // 読み込めたら、向きや光を引き継いで入れ替える
    asked = name; if (name === using) return;
    try {
      const next = await loadModel(name); if (asked !== name) { next.dispose(); return; } const old = parts.tank;
      next.setTracks(...old.d); next.kick = old.kick; next.rock = old.rock; parts.tank = next; setLamp(lamp); root.add(next.object); drive.update(0); await renderer.compileAsync(scene, camera); root.remove(old.object); old.dispose(); using = name;
    } catch (e) { console.warn('モデルを切り替えられません', e); asked = using; }
  }
  function applyLevel(id) {
    qLevel = id;
    const L = Q.levels[id];
    renderer.setPixelRatio(Math.min(devicePixelRatio, L.dpr));
    sun.shadow.mapSize.set(L.shadow, L.shadow);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    resize(); useModel(L.model);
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
  applyLevel(qLevel);
  ui.set('quality', Q.options.findIndex((o) => o.id === qMode));

  // ---------- 毎フレーム ----------
  let paused = false;
  lastRoot.copy(root.position);
  function frame(dt) {
    clock += dt; if (ready && clock >= ready) { ready = 0; label(); }
    drive.aimAt(range.aimPoint(aimed)); drive.update(dt);
    const v = drive.state.v, gain = dt ? (v - before) / dt : 0; before = v; pull += (THREE.MathUtils.clamp(gain / cfg.drive.accel, -1, 1) - pull) * Math.min(1, dt * 5);
    parts.tank.update(dt, gain < -.4);
    if (dt && wanted && drive.state.aimed) shoot();
    const day = time === 'day', land = range.update(dt, day); shot.update(dt, day); if (land) { shot.flashAt(land.at); if (sound?.on) sound.impact(land.at.distanceTo(camera.position), land.target); if (land.target) range.aim = null; }
    if (sound?.on) { sound.update(drive.state.dist, v * 3.6, pull); sound.place(camera, at.copy(root.position).setY(root.position.y + 1.4)); sound.turn(drive.state.turretV / THREE.MathUtils.degToRad(cfg.aim.traverse)); }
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
    const moving = drive.state.v > 0.05;
    readout.hidden = !moving;
    if (moving) spdEl.textContent = Math.round(drive.state.v * 3.6);
    if (shake > .01) { shake *= Math.exp(-dt * 9); const k = shake * .012 * Math.min(1, 14 / camera.position.distanceTo(root.position)); camera.rotateX((Math.random() - .5) * k); camera.rotateY((Math.random() - .5) * k); }
    renderer.render(scene, camera);
  }
  setTime(time); setView(params.get('view') || V.start, true);
  loading.at(.94); await breathe(); await renderer.compileAsync(scene, camera); frame(0); loading.done();
  let prev = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (paused) { renderer.render(scene, camera); return; }
    frame(dt); autoQuality(dt);
  });

  window.__tank = {
    ready: true, renderer, scene, camera, controls, drive, root, ui, cfg, range, get tank() { return parts.tank; }, get sound() { return sound; }, TankSound, soundCfg, setTime, setLamp, fire, useModel, get using() { return using; }, get wanted() { return wanted; },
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

main().catch((err) => { console.error(err); loading.fail('読み込めませんでした'); });
