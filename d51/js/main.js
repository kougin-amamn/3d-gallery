// D51 3Dモデル: 描画・光・カメラ・走行
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildD51, buildTrack, makeMaterials, makePlate } from './model.js';
import { Headlight, Steam } from './effects.js';
import { LocoSound } from './sound.js';
import { GyroView } from './gyro.js';
import { Scenery } from './scenery.js';

const $ = (id) => document.getElementById(id);

/** 選択肢を全部並べ、1回押せば選べる部品(押すたびに次へ進む方式をやめた) */
function segmented(el, labels, onPick) {
  const btns = labels.map((label, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'radio'); b.textContent = label;
    b.addEventListener('click', () => onPick(i));
    el.appendChild(b); return b;
  });
  return (i) => btns.forEach((b, k) => b.setAttribute('aria-checked', String(k === i)));
}
const status = $('status');

async function main() {
  const cfg = await (await fetch('data/d51.json')).json();
  try { await Promise.race([document.fonts.load('600 120px Oswald'), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* 代替フォントで続行 */ }

  const R = cfg.render;
  const canvas = $('c');
  // 画面密度の高い端末(スマホ)では MSAA を使わない(解像度が高いのでギザギザが目立たず、負荷は大きい)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, R.dprStart));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = R.toneMapping === 'ACES' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
  renderer.toneMappingExposure = R.exposure;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  // 空・霧・映り込み(環境)は背景(scenery.js)が選んだ時間帯に合わせて作る

  const M = makeMaterials(cfg);
  const plate = makePlate(cfg.numbers[0], cfg.plate);
  plate.mat = new THREE.MeshStandardMaterial({ map: plate.tex, roughness: cfg.plate.roughness, metalness: cfg.plate.metalness, name: 'plate' });
  const loco = buildD51(cfg, M, plate); scene.add(loco.root);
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
  const camera = new THREE.PerspectiveCamera(V.fovStart, 1, 0.1, 3000);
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
  const gBtn = $('gyro'), toast = $('toast');
  let toastT = 0;
  const say = (msg) => { toast.textContent = msg; toast.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toast.hidden = true; }, 5000); };
  const showGyro = () => { gBtn.textContent = gyro.on ? 'ON' : 'OFF'; gBtn.setAttribute('aria-pressed', gyro.on); };
  gBtn.addEventListener('click', async () => {
    if (gyro.on) { gyro.disable(); showGyro(); return; }
    gBtn.textContent = '…';
    const err = await gyro.enable();
    if (err) say(err); else { tween = null; say('スマホを傾けると視点が回ります。ドラッグした位置が新しい基準になります'); }
    showGyro();
  });
  showGyro();
  controls.addEventListener('start', () => { tween = null; }); // 触ったら戻す動きを止める
  setView(null, true);

  // 設定パネル: 歯車で開け閉め。3Dを触る・Esc で閉じる
  const panel = $('panel'), setBtn = $('settings');
  function setPanel(open) { panel.hidden = !open; setBtn.setAttribute('aria-expanded', String(open)); }
  setBtn.addEventListener('click', () => setPanel(panel.hidden));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') setPanel(false); });
  // 説明文は最初だけ出し、しばらくしたら消す(3Dの邪魔をしない)
  setTimeout(() => $('intro').classList.add('quiet'), cfg.ui?.introSeconds * 1000 || 7000);

  // 走行
  let running = false, dist = 0, paused = false; const speed = cfg.run.speed;
  const runBtn = $('run');
  const setRun = (on) => { running = on; runBtn.textContent = on ? '■ 止める' : '▶ 走らせる'; runBtn.setAttribute('aria-pressed', on); renderer.shadowMap.needsUpdate = true; };
  runBtn.addEventListener('click', () => { if (!running && sound.on) sound.whistle(cfg.sound.whistle.depart); setRun(!running); });

  // 効果: 前照灯と蒸気(独立して切り替え)
  const headlight = new Headlight(cfg.effects.headlight, M); scene.add(headlight.group);
  const steam = new Steam(cfg.effects.steam); scene.add(steam.mesh);
  // 蒸気は常に出す。前照灯は背景に合わせて自動(昼は消灯、夕暮れ・夜は点灯)

  // 背景(青空・夕暮れ・夜)
  const scenery = new Scenery(renderer, scene, cfg.scenery, sun, M, headlight);
  const lit0 = steam.mat.uniforms.litColor.value.clone(), shade0 = steam.mat.uniforms.shadeColor.value.clone();
  let bgIdx = 0;
  const markBg = segmented($('seg-bg'), scenery.names, (i) => { bgIdx = i; showBg(); });
  const showBg = () => {
    const n = scenery.names[bgIdx]; scenery.apply(n);
    headlight.set(cfg.scenery.presets[n].headlight);   // 昼は消灯(光の計算ごと外す)、夕暮れ・夜は点灯
    const k = cfg.scenery.presets[n].smokeLight;   // 暗い背景では煙も暗く
    steam.mat.uniforms.litColor.value.copy(lit0).multiplyScalar(k); steam.mat.uniforms.shadeColor.value.copy(shade0).multiplyScalar(k);
    markBg(bgIdx);
  };
  showBg();

  // 季節
  const seasonNames = Object.keys(cfg.scenery.seasons); let seIdx = seasonNames.indexOf(cfg.scenery.defaultSeason);
  const showSeason = () => { scenery.applySeason(seasonNames[seIdx]); markSeason(seIdx); };
  const markSeason = segmented($('seg-season'), seasonNames, (i) => { seIdx = i; showSeason(); });
  showSeason();
  const R0 = cfg.wheels.find((w) => w.kind === 'driver').d / 2;
  let clock = 0;

  // 音(押したときに初めて鳴らせる)
  const sound = new LocoSound(cfg.sound, cfg.wheels.map((w) => w.x));
  sound.onWhistle = (on) => steam.gate('whistle', on);
  // 音は常に鳴らす。ブラウザの決まりで、最初に画面に触れた(押した)ときに鳴り始める
  const startSound = async () => {
    if (sound.on) return true;
    try { await sound.start(); } catch (e) { console.warn('音を出せません', e); return false; }
    return true;
  };
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { startSound(); }, { capture: true });
  // 汽笛: 押している間鳴る。短く押したときは一定の長さ鳴らす
  const wBtn = $('whistle'); let wh = null, wDown = 0;
  wBtn.addEventListener('pointerdown', async (e) => {
    e.preventDefault(); wBtn.setPointerCapture?.(e.pointerId); wDown = performance.now();
    if (!sound.on && !(await startSound())) return;
    sound.whistleStop(wh); wh = sound.whistleStart(); wBtn.setAttribute('aria-pressed', 'true');
  });
  const wUp = () => {
    if (!wh) return; const h = wh; wh = null; wBtn.setAttribute('aria-pressed', 'false');
    const held = (performance.now() - wDown) / 1000, tap = cfg.sound.whistle.tap;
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
  const Q = cfg.quality, coarse = matchMedia('(pointer: coarse)').matches;
  const modes = ['自動', ...Q.levels.map((l) => l.name)];
  let qMode = 0, qLevel = coarse ? Q.mobileStart : 0, shadowFrame = 0;
  const qNow = $('q-now');
  function applyQuality() {
    const L = Q.levels[qLevel];
    renderer.setPixelRatio(Math.min(devicePixelRatio, L.dpr)); resize();
    sun.castShadow = L.shadow > 0;
    if (L.shadow > 0 && sun.shadow.mapSize.x !== L.shadow) { sun.shadow.mapSize.set(L.shadow, L.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    steam.rateScale = L.steam; scenery.setSnowAmount(L.steam); scenery.terrain.lodDirty = true;
    renderer.shadowMap.needsUpdate = true;
    markQuality(qMode); qNow.textContent = qMode === 0 ? '今は「' + L.name + '」' : '';
  }
  const markQuality = segmented($('seg-quality'), modes, (i) => {
    qMode = i;
    if (qMode > 0) qLevel = qMode - 1; else qLevel = coarse ? Q.mobileStart : 0;
    slowT = 0; applyQuality();
  });
  let dragging = false, ema = 1000 / Q.fpsActive, slowT = 0;
  controls.addEventListener('start', () => { dragging = true; document.body.classList.add('dragging'); setPanel(false); });
  controls.addEventListener('end', () => { dragging = false; document.body.classList.remove('dragging'); });
  applyQuality();

  function step(dt) {
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / V.tweenSeconds); const e = 1 - Math.pow(1 - tween.t, 3);
      camera.position.lerpVectors(tween.from.p, tween.to.p, e); controls.target.lerpVectors(tween.from.t, tween.to.t, e);
      camera.fov = tween.from.f + (tween.to.f - tween.from.f) * e; camera.updateProjectionMatrix();
      if (tween.t >= 1) tween = null;
    }
    if (running) {
      dist += speed * dt; loco.update(dist); track.scroll(dist); scenery.scroll(dist);
      const every = Q.levels[qLevel].shadowEvery;   // 影は数フレームに1回だけ描き直す
      if (every > 0 && ++shadowFrame % every === 0) renderer.shadowMap.needsUpdate = true;
    }
    clock += dt;
    steam.update(dt, running ? speed : 0, dist / R0, camera);
    sound.update(dt, running, speed, dist / R0, dist);
    headlight.update(camera, clock);
    scenery.tick(clock, dist, camera, controls.target, canvas.height);
    // 街路樹: 近くは細かい形、遠くは軽い形(数フレームおきに振り分け直す)
    if (scenery.terrain.lodDirty || ++lodFrame % 8 === 0) scenery.terrain.updateLod(camera.position, Q.levels[qLevel].treeFull);
    if (!tween) gyro.update(dt);
    controls.update();
    renderer.render(scene, camera);
  }
  let last = performance.now();
  renderer.shadowMap.needsUpdate = true;
  renderer.setAnimationLoop((now) => {
    if (paused || document.hidden) { last = now; return; }
    // 毎秒の描画枚数の上限: 動いている間 60、止まって触っていない間 30(120Hz の画面でも 60 まで)
    const active = running || dragging || tween || gyro.on;
    const target = 1000 / (active ? Q.fpsActive : Q.fpsIdle);
    const iv = now - last;
    if (iv < target - 2) return;
    const dt = Math.min(0.05, iv / 1000); last = now;
    step(dt);
    // 自動: 目標より大幅に遅い状態が2秒続いたら1段下げる
    if (active) {
      ema = ema * 0.9 + Math.min(iv, 200) * 0.1;
      if (qMode === 0 && ema > target * 1.4 && qLevel < Q.levels.length - 1) {
        slowT += iv; if (slowT > 2000) { qLevel++; slowT = 0; ema = target; applyQuality(); }
      } else slowT = 0;
    }
  });

  status.hidden = true;
  window.__d51 = {
    ready: true, camera, controls, renderer, scene,
    pause() { paused = true; }, resume() { paused = false; },
    advance(sec) {
      for (let t = 0; t < sec; t += 1 / 30) { if (running) dist += speed / 30; clock += 1 / 30; steam.update(1 / 30, running ? speed : 0, dist / R0, camera); }
      loco.update(dist); track.scroll(dist); scenery.scroll(dist); headlight.update(camera, clock); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
    },
    headlight, steam, sound, gyro, scenery,
    view: setView,
    triangles: () => scenery.terrain.triangles(),
    quality: () => ({ mode: modes[qMode], level: Q.levels[qLevel].name, frameMs: +ema.toFixed(1) }),
    info() { const i = renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs?.length }; },
  };

  addEventListener('pagehide', () => {
    renderer.setAnimationLoop(null);
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) { for (const k of ['map', 'roughnessMap', 'bumpMap']) m[k]?.dispose(); m.dispose(); }
    });
    gyro.disable(); scenery.dispose(); headlight.dispose(); steam.dispose(); sound.dispose();
    scene.environment?.dispose(); renderer.dispose();
  });
}

main().catch((e) => {
  console.error(e);
  status.hidden = false;
  status.textContent = '読み込みに失敗しました: ' + (e && e.message ? e.message : e);
});
