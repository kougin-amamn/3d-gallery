// D51 3Dモデル: 描画・光・カメラ・走行
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Loco } from './loco.js';
import { buildTrack, makeMaterials } from './track.js';
import { Headlight, Steam } from './effects.js';
import { LocoSound } from './sound.js';
import { GyroView } from './gyro.js';
import { Scenery } from './scenery.js';
import { loadValley } from './valley.js';
import { createStageUI } from '../../common/stage-ui.js';

const $ = (id) => document.getElementById(id);
// 読み込み画面: 進み具合は受け取ったデータの量
const loading = {
  at(v) { const n = Math.round(Math.min(1, v) * 100); $('fill').style.transform = `scaleX(${n / 100})`; $('pct').textContent = `${n}%`; $('barOuter').setAttribute('aria-valuenow', n); },
  say(t) { $('say').textContent = t; },
  done() { this.at(1); $('status').classList.add('done'); },
  fail(t) { $('status').className = 'fail'; this.say(t); $('pct').textContent = ''; },
};
const breathe = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 200); });   // 画面を描き直す間を空ける

// GPU で描くのにかかった時間(ミリ秒)。測れるブラウザだけ
function gpuTimer(gl) {
  const x = gl.getExtension('EXT_disjoint_timer_query_webgl2'), t = { ok: false, ms: 0, begin() {}, end() {} }; if (!x) return t;
  let q = null, open = false, n = 0;
  t.begin = () => {
    if (q && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
      const bad = gl.getParameter(x.GPU_DISJOINT_EXT), v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); q = null;
      if (!bad && v > 0 && v < 1000) { t.ms = t.ms ? t.ms * 0.8 + v * 0.2 : v; t.ok = true; }
    }
    if (!q && ++n % 4 === 0) { q = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, q); open = true; }
  };
  t.end = () => { if (open) { gl.endQuery(x.TIME_ELAPSED_EXT); open = false; } };
  return t;
}

async function main() {
  const cfg = await (await fetch('data/d51.json')).json();
  let speedAt = cfg.run.start; try { const k = localStorage.getItem('d51-speed'); if (k !== null && cfg.run.speeds[k] > 0) speedAt = Number(k); } catch { /* 読めなければ最初の値 */ }
  let speed = cfg.run.speeds[speedAt] / 3.6;   // 走るときの速さ(m/s)
const soundCfg = await (await fetch('data/sound.json')).json();
  const coarse = matchMedia('(pointer: coarse)').matches, Q = cfg.quality;
  // 機関車と景色を同時に読む
  const part = [0, 0], load = (i, k) => (v) => { part[i] = v * k; loading.at(part[0] + part[1]); };
  let [loco, valleyData] = await Promise.all([Loco.load(cfg.loco, Q.levels[coarse ? Q.mobileStart : 0].model, load(0, .3)), loadValley(cfg.scenery.valley, coarse, load(1, .5))]);
  loading.at(.84); loading.say('線路と景色を用意しています'); await breathe();

  // 操作と設定(3d-gallery 共通の Stage UI)。選んだときの処理は下で作る関数を呼ぶ
  const seasonNames = Object.keys(cfg.scenery.seasons);
  const qModes = ['自動', ...cfg.quality.levels.map((l) => l.name)];
  const ui = createStageUI({
    title: cfg.ui.title, en: cfg.ui.en, accent: cfg.ui.accent, back: '../',
    intro: { ...cfg.ui.intro, seconds: cfg.ui.introSeconds }, idleSeconds: cfg.ui.idleSeconds,
    actions: [
      { id: 'whistle', label: '汽笛', icon: 'whistle', title: '押している間鳴ります' },
      { id: 'run', label: '走らせる', icon: 'play', primary: true, toggle: true },
    ],
    sections: [
      { en: 'Run', items: [{ id: 'speed', label: '時速', en: 'km/h', options: cfg.run.speeds.map(String), value: speedAt, onChange: (i) => pickSpeed(i) }] },
      { en: 'Scene', items: [
        { id: 'bg', label: '背景', en: 'Sky', options: Object.keys(cfg.scenery.presets), value: 0, onChange: (i) => pickBg(i) },
        { id: 'season', label: '季節', en: 'Season', options: seasonNames, value: seasonNames.indexOf(cfg.scenery.defaultSeason), onChange: (i) => pickSeason(i) },
      ] },
      { en: 'Display', items: [
        { id: 'quality', label: '画質', en: 'Quality', options: qModes, value: 0, onChange: (i) => pickQuality(i) },
        { id: 'gyro', type: 'toggle', label: 'ジャイロ', en: 'Tilt to look', value: false, onChange: (on) => pickGyro(on) },
      ] },
    ],
  });

  const R = cfg.render;
  const canvas = $('c');
  // MSAA は葉や草の縁の透け具合にも使うので、どの端末でも使う
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, R.dprStart));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = R.toneMapping === 'ACES' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
  renderer.toneMappingExposure = R.exposure;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  // 空・霧・映り込み(環境)は背景(scenery.js)が選んだ時間帯に合わせて作る

  const M = makeMaterials(cfg);
  scene.add(loco.root);
  const track = buildTrack(cfg, M); scene.add(track.group);

  const L = cfg.light;
  const sun = new THREE.DirectionalLight(L.color, L.intensity);
  const SH = cfg.shadow;
  const tgt = new THREE.Object3D(); tgt.position.set(...SH.target); scene.add(tgt); sun.target = tgt;
  sun.position.set(SH.target[0] + L.dir[0], L.dir[1], L.dir[2]);
  Object.assign(sun.shadow.camera, SH.camera);
  sun.shadow.mapSize.set(SH.mapSize, SH.mapSize);
  sun.shadow.bias = SH.bias; sun.shadow.normalBias = SH.normalBias; sun.shadow.radius = SH.radius;
  sun.castShadow = true; scene.add(sun);

  const V = cfg.view;
  const camera = new THREE.PerspectiveCamera(V.fovStart, 1, 0.15, 4000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = V.damping;
  controls.minDistance = V.minDistance; controls.maxDistance = V.maxDistance; controls.maxPolarAngle = V.maxPolarDeg * Math.PI / 180;
  // 1本指/左ドラッグ=回転、2本指=拡大と移動、右ドラッグ=移動
  controls.enablePan = true; controls.screenSpacePanning = true; controls.rotateSpeed = V.rotateSpeed; controls.zoomSpeed = V.zoomSpeed;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  // 注視点が線路から離れすぎないようにする
  controls.addEventListener('change', () => {
    const t = controls.target, B = V.targetBox;
    t.x = Math.min(B.x[1], Math.max(B.x[0], t.x)); t.y = Math.min(B.y[1], Math.max(B.y[0], t.y)); t.z = Math.min(B.z[1], Math.max(B.z[0], t.z));
  });

  // 視点: ドラッグで自由に動かす。「視点を戻す」で最初の位置へ
  let tween = null, lodFrame = 0;
  const home = V.home;
  function setView(_name, instant) {
    resize();
    const to = { p: new THREE.Vector3(...home.pos), t: new THREE.Vector3(...home.target), f: home.fov };
    if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      camera.position.copy(to.p); controls.target.copy(to.t); camera.fov = to.f; camera.updateProjectionMatrix(); return;
    }
    tween = { t: 0, from: { p: camera.position.clone(), t: controls.target.clone(), f: camera.fov }, to };
  }

  // ジャイロ: 傾けると視点が回る
  const gyro = new GyroView(camera, controls, cfg.gyro);
  const toast = $('toast');
  let toastT = 0;
  const say = (msg) => { toast.textContent = msg; toast.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toast.hidden = true; }, 5000); };
  const showGyro = () => { ui.set('gyro', gyro.on); ui.note('gyro', ''); };
  async function pickGyro(on) {
    if (!on) { gyro.disable(); showGyro(); return; }
    ui.note('gyro', '準備中…');
    const err = await gyro.enable();
    if (err) say(err); else { tween = null; say('スマホを傾けると視点が回ります。ドラッグした位置が新しい基準になります'); }
    showGyro();
  }
  showGyro();
  controls.addEventListener('start', () => { tween = null; }); // 触ったら戻す動きを止める
  setView(null, true);

  // 走行
  let running = false, dist = 0, v = 0, paused = false; const RUN = cfg.run, rate = RUN.speeds[RUN.start] / 3.6;   // v = 今の速さ(m/s)。なめらかに上げ下げする
  const runBtn = ui.action('run');
  function pickSpeed(i) { speed = RUN.speeds[i] / 3.6; ui.set('speed', i); try { localStorage.setItem('d51-speed', i); } catch { /* 保存できなくてもよい */ } }
  ui.status.innerHTML = '<div class="readout"><b class="spd">0</b><small>km/h</small></div>'; const spdEl = ui.status.querySelector('.spd'); let spdShown = 0;
  const setRun = (on) => { running = on; ui.setAction('run', { label: on ? '止める' : '走らせる', icon: on ? 'stop' : 'play', pressed: on }); renderer.shadowMap.needsUpdate = true; };
  runBtn.addEventListener('click', () => { if (!running && sound.on) sound.whistle(soundCfg.whistle.depart); setRun(!running); });

  // 効果: 前照灯と蒸気(独立して切り替え)
  const lamp = () => ({ bulb: loco.materials.lamp, lens: loco.materials.lens });
  loco.materials.lamp.emissive.set(cfg.effects.headlight.color);
  const headlight = new Headlight(cfg.effects.headlight, lamp()); scene.add(headlight.group);
  const steam = new Steam(cfg.effects.steam); scene.add(steam.mesh);
  // 蒸気は常に出す。前照灯は背景に合わせて自動(昼は消灯、夕暮れ・夜は点灯)

  // 背景(青空・夕暮れ・夜)
  const scenery = new Scenery(renderer, scene, cfg.scenery, sun, M, headlight, valleyData);
  const lit0 = steam.mat.uniforms.litColor.value.clone(), shade0 = steam.mat.uniforms.shadeColor.value.clone();
  let bgIdx = 0;
  function pickBg(i) { bgIdx = i; showBg(); }
  const showBg = () => {
    const n = scenery.names[bgIdx]; scenery.apply(n);
    headlight.set(cfg.scenery.presets[n].headlight);   // 昼は消灯(光の計算ごと外す)、夕暮れ・夜は点灯
    loco.setEnv(scene.environment, cfg.scenery.presets[n].locoEnv);
    loco.setCabin(cfg.scenery.presets[n].fire > 0 ? .6 : 0);
    const k = cfg.scenery.presets[n].smokeLight;   // 暗い背景では煙も暗く
    steam.mat.uniforms.litColor.value.copy(lit0).multiplyScalar(k); steam.mat.uniforms.shadeColor.value.copy(shade0).multiplyScalar(k);
    ui.set('bg', bgIdx);
  };
  showBg();

  // 季節
  let seIdx = seasonNames.indexOf(cfg.scenery.defaultSeason);
  const showSeason = () => { scenery.applySeason(seasonNames[seIdx]); ui.set('season', seIdx); };
  function pickSeason(i) { seIdx = i; showSeason(); }
  showSeason();
  const R0 = cfg.loco.wheelDiameter / 2;
  let clock = 0;

  // 音(押したときに初めて鳴らせる)
  const sound = new LocoSound(soundCfg, { wheels: cfg.loco.wheels, source: new THREE.Vector3(...cfg.loco.chimney) });
  sound.onWhistle = (on) => steam.gate('whistle', on);
  // 音は常に鳴らす。ブラウザの決まりで、最初に画面に触れた(押した)ときに鳴り始める
  const startSound = async () => {
    if (sound.on) return true;
    try { await sound.start(); } catch (e) { console.warn('音を出せません', e); return false; }
    return true;
  };
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { startSound(); }, { capture: true });
  // 汽笛: 押している間鳴る。短く押したときは一定の長さ鳴らす
  const wBtn = ui.action('whistle'); let wh = null, wDown = 0;
  wBtn.addEventListener('pointerdown', async (e) => {
    e.preventDefault(); wBtn.setPointerCapture?.(e.pointerId); wDown = performance.now();
    if (!sound.on && !(await startSound())) return;
    sound.whistleStop(wh); wh = sound.whistleStart(); wBtn.setAttribute('aria-pressed', 'true');
  });
  const wUp = () => {
    if (!wh) return; const h = wh; wh = null; wBtn.setAttribute('aria-pressed', 'false');
    const held = (performance.now() - wDown) / 1000, tap = soundCfg.whistle.tap;
    if (held < 0.4) setTimeout(() => sound.whistleStop(h), (tap - held) * 1000); else sound.whistleStop(h);
  };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) wBtn.addEventListener(ev, wUp);
  wBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (!sound.ctx) return;
    if (document.hidden) sound.ctx.suspend(); else if (sound.on) sound.ctx.resume();
  });


  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    // 縦長の画面では画角を広げて全体を収める
    const pz = home.portraitZoom ?? 0.55;
    camera.zoom = w / h < 0.9 ? pz : w / h < 1.3 ? Math.max(pz, 0.8) : 1; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas); resize();

  // 画質: 自動(重いと段階的に下げる)か手動。解像度・影・煙の量を変える
  const modes = qModes;
  let qMode = 0, qLevel = coarse ? Q.mobileStart : 0;
  function applyQuality() {
    const L = Q.levels[qLevel];
    renderer.setPixelRatio(Math.min(devicePixelRatio, L.dpr)); resize();
    sun.castShadow = L.shadow > 0;
    if (L.shadow > 0 && sun.shadow.mapSize.x !== L.shadow) { sun.shadow.mapSize.set(L.shadow, L.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    steam.rateScale = L.steam; scenery.setSnowAmount(L.steam); scenery.terrain.setDetail(L);
    renderer.shadowMap.needsUpdate = true; useModel(L.model);
    ui.set('quality', qMode); ui.note('quality', qMode === 0 ? '今は ' + L.name : '');
  }
  // 画質に合わせて機関車のモデル(標準・軽量)を入れ替える。読み込みが終わるまでは今のモデルのまま
  let wanted = loco.name;
  async function useModel(name) {
    if (name === wanted) return; wanted = name;
    try {
      const next = await Loco.load(cfg.loco, name); if (wanted !== name) { next.dispose(); return; }
      scene.remove(loco.root); loco.dispose(); loco = next; loco.materials.lamp.emissive.set(cfg.effects.headlight.color); scene.add(loco.root); loco.update(dist);
      headlight.M = lamp(); showBg();
    } catch (e) { console.warn('モデルを切り替えられません', e); wanted = loco.name; }
  }
  function pickQuality(i) {
    qMode = i;
    if (qMode > 0) qLevel = qMode - 1; else qLevel = coarse ? Q.mobileStart : 0;
    slowT = calmT = 0; applyQuality();
  }
  let dragging = false, ema = 1000 / Q.fpsActive, slowT = 0, calmT = 0, retryAt = -1e9, wait = Q.retrySeconds;
  const gpu = gpuTimer(renderer.getContext());
  controls.addEventListener('start', () => { dragging = true; ui.dragStart(); });
  controls.addEventListener('end', () => { dragging = false; ui.dragEnd(); });
  applyQuality();

  function step(dt) {
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / V.tweenSeconds); const e = 1 - Math.pow(1 - tween.t, 3);
      camera.position.lerpVectors(tween.from.p, tween.to.p, e); controls.target.lerpVectors(tween.from.t, tween.to.t, e);
      camera.fov = tween.from.f + (tween.to.f - tween.from.f) * e; camera.updateProjectionMatrix();
      if (tween.t >= 1) tween = null;
    }
    const goal = running ? speed : 0;
    v += Math.sign(goal - v) * Math.min(Math.abs(goal - v), rate * dt / (running && goal > v ? RUN.accelSeconds : RUN.brakeSeconds));
    const kmh = Math.round(v * 3.6); if (kmh !== spdShown) { spdShown = kmh; spdEl.textContent = kmh; }
    if (v > 0) {
      dist += v * dt; loco.update(dist); track.scroll(dist); scenery.scroll(dist);
    }
    clock += dt;
    steam.update(dt, v, dist / R0, camera);
    sound.update(dt, v, dist, camera);
    headlight.update(camera, clock);
    scenery.tick(clock, dist, camera, controls.target, canvas.height);
    // 木: 近くは立体、遠くは絵の板(数フレームおきに振り分け直す)
    if (scenery.terrain.lodDirty || ++lodFrame % 8 === 0) scenery.terrain.updateLod(camera.position, Q.levels[qLevel].treeFull);
    if (!tween) gyro.update(dt);
    controls.update();
    renderer.render(scene, camera);
  }
  let last = performance.now(), cpuMs = 0;
  // 影を落とすのは車体だけで、車体は原点から動かない。だから影は、時間帯・画質・形が変わったときだけ描けばよい
  renderer.shadowMap.needsUpdate = true;
  renderer.setAnimationLoop((now) => {
    if (paused || document.hidden) { last = now; return; }
    // 毎秒の描画枚数の上限: 動いている間 60、止まって触っていない間 30(120Hz の画面でも 60 まで)
    const active = running || v > 0 || dragging || tween || gyro.on;
    const target = 1000 / (active ? Q.fpsActive : Q.fpsIdle);
    const iv = now - last;
    if (iv < target - 2) return;
    const dt = Math.min(0.05, iv / 1000); last = now;
    const cpu0 = performance.now(); gpu.begin(); step(dt); gpu.end(); cpuMs = cpuMs * 0.9 + (performance.now() - cpu0) * 0.1;
    // 自動: 描くのにかかった時間で決める。重い状態が続いたら1段下げ、余裕が続いたら1段戻す
    // ブラウザの都合で描画の間隔だけが空いたときは下げない(GPU の時間が測れない端末では、間隔で代用)
    if (active && iv < 250) {
      ema = ema * 0.9 + iv * 0.1; const work = gpu.ok ? Math.max(gpu.ms, cpuMs) : ema;
      if (qMode === 0) {
        slowT = work > Q.slowMs ? slowT + iv : 0; calmT = work < (gpu.ok ? Q.calmMs : 1000 / Q.fpsActive * 1.15) ? calmT + iv : 0;
        const top = coarse ? Q.mobileStart : 0;
        if (slowT > 2500 && qLevel < Q.levels.length - 1) { if (now - retryAt < 20000) wait *= 3; qLevel++; slowT = calmT = 0; gpu.ms = 0; ema = target; applyQuality(); }   // 戻してすぐ重くなったら、次に戻すまでを長くする
        else if (calmT > wait * 1000 && qLevel > top) { qLevel--; slowT = calmT = 0; retryAt = now; gpu.ms = 0; applyQuality(); }
      }
    }
  });

  loading.at(.95); await breathe(); await renderer.compileAsync(scene, camera); renderer.render(scene, camera); loading.done();
  // 草・稲・近くの立体の木は、画面が出てから読んで足す
  valleyData.near().then(async () => { scenery.terrain.addNear(); await renderer.compileAsync(scene, camera); window.__d51.nearReady = true; }).catch((e) => console.error(e));
  window.__d51 = {
    ready: true, get loco() { return loco; }, useModel, camera, controls, renderer, scene,
    pause() { paused = true; }, resume() { paused = false; },
    advance(sec) {
      for (let t = 0; t < sec; t += 1 / 30) { if (running) dist += speed / 30; clock += 1 / 30; steam.update(1 / 30, running ? speed : 0, dist / R0, camera); }
      loco.update(dist); track.scroll(dist); scenery.scroll(dist); headlight.update(camera, clock); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
    },
    headlight, steam, sound, gyro, scenery,
    view: setView,
    jump(m) { dist = m; loco.update(dist); track.scroll(dist); scenery.scroll(dist); scenery.terrain.lodDirty = true; scenery.terrain.fit(camera, canvas.height); },   // 確認用: 沿線の好きな所へ移る(m)
    triangles: () => scenery.terrain.triangles(),
    quality: () => ({ mode: modes[qMode], level: Q.levels[qLevel].name, frameMs: +ema.toFixed(1), gpuMs: gpu.ok ? +gpu.ms.toFixed(1) : null, cpuMs: +cpuMs.toFixed(1), size: [canvas.width, canvas.height] }),
    info() { const i = renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs?.length }; },
  };

  addEventListener('pagehide', () => {
    renderer.setAnimationLoop(null);
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) { for (const k of ['map', 'roughnessMap', 'bumpMap']) m[k]?.dispose(); m.dispose(); }
    });
    loco.dispose(); gyro.disable(); scenery.dispose(); headlight.dispose(); steam.dispose(); sound.dispose();
    scene.environment?.dispose(); renderer.dispose();
  });
}

main().catch((e) => {
  console.error(e);
  loading.fail('読み込めませんでした');
});
