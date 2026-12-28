// エリミネーター(島の一周道路): 読み込み・描画・視点・画質・操作UI・音。調整値は data/*.json、設計は docs/design/bike.md。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStageUI } from '../../common/stage-ui.js';
import { Eliminator } from './model.js';
import { Drive } from './drive.js';
import { EliminatorSound } from './sound.js';
import { makeRoute, buildIsland } from './island.js';
import { createRide } from './ride.js';
import { createSpec } from './spec.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, $ = (id) => document.getElementById(id), status = $('status'), params = new URLSearchParams(location.search);
const loading = {
  at(v) { const n = Math.round(Math.min(1, v) * 100); $('fill').style.transform = `scaleX(${n / 100})`; $('pct').textContent = n + '%'; $('barOuter').setAttribute('aria-valuenow', n); },
  say(t) { $('say').textContent = t; }, done() { this.at(1); status.classList.add('done'); }, fail(t) { status.className = 'fail'; this.say(t); $('pct').textContent = ''; },
};
const breathe = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 200); });   // 画面の更新を待つ
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 保存できなくてもよい */ } } };

async function main() {
  const [cfg, rig, soundCfg, specData] = await Promise.all(['bike', 'rig', 'sound', 'spec'].map(async (n) => (await fetch(`./data/${n}.json`)).json()));
  const V = cfg.view, Q = cfg.quality, R = cfg.ride, times = cfg.island.times;
  let qMode = params.get('q') || 'auto', qLevel = Q.levels[qMode] ? qMode : matchMedia('(pointer: coarse)').matches ? 'medium' : Q.start;
  const loadModel = (name, on) => Eliminator.load(cfg.models[name].file, rig, (n) => on?.(n / cfg.models[name].bytes));
  let bike = await loadModel(Q.levels[qLevel].model, (v) => loading.at(v * .7)), using = Q.levels[qLevel].model, asked = using;
  loading.at(.74); loading.say('島の道を用意しています'); await breathe();

  // ---------- 描画・道・バイク ----------
  const canvas = $('c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(V.fov, innerWidth / innerHeight, .08, 4000);
  const route = makeRoute(cfg.island.route); route.far = cfg.island.route.radius + 130;
  const island = buildIsland({ renderer, scene, route, cfg: cfg.island }), ride = createRide(cfg, route), root = ride.root, drive = new Drive(cfg.drive);
  root.add(bike.object); scene.add(root);

  // ---------- 視点 ----------
  let tilt = 0;
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.dampingFactor = .08; controls.enablePan = false; controls.minDistance = V.minDistance; controls.maxDistance = V.maxDistance; controls.maxPolarAngle = THREE.MathUtils.degToRad(V.maxPolarDeg);
  const views = Object.fromEntries(V.list.map((v) => [v.id, v])), flat = new THREE.Matrix4(); let tween = null, viewId = V.start, ui = null;
  function viewPose(id) { const v = views[id], k = camera.aspect < 1 && id !== 'cockpit' ? Math.min(V.portraitMax, V.portraitK / camera.aspect) : 1; flat.makeRotationY(root.rotation.y).setPosition(root.position); const target = new THREE.Vector3(...v.target), pos = new THREE.Vector3(...v.pos).sub(target).multiplyScalar(k).add(target); return { pos: pos.applyMatrix4(flat), target: target.applyMatrix4(flat) }; }
  function setView(id, instant = false) { viewId = id; tilt = 0; controls.minDistance = id === 'cockpit' ? .3 : V.minDistance; if (instant) { const to = viewPose(id); camera.position.copy(to.pos); controls.target.copy(to.target); controls.update(); tween = null; } else tween = { t: 0, id, fromPos: camera.position.clone(), fromTarget: controls.target.clone() }; ui?.navSet(id); }

  // ---------- 灯火と時間帯 ----------
  const LAMPS = ['off', 'low', 'high'], LAMP_NAMES = ['消灯', 'ロー', 'ハイ'], SIGNALS = ['off', 'left', 'right'];
  let time = params.get('time') || store.get('bike-time'); if (!times[time]) time = 'day'; let lamp = 'low', signal = 'off';
  const darkness = () => ({ day: 0, dusk: .55, night: 1 }[time]);
  function setLamp(id) { lamp = id; bike.setLights(lamp, darkness()); bike.setEnv(island.environment, times[time].bikeEnv); ui?.set('lampSel', LAMPS.indexOf(id)); ui?.setAction('lamp', { pressed: id !== 'off', label: `ヘッドライト ${LAMP_NAMES[LAMPS.indexOf(id)]}` }); }
  function setSignal(id) { signal = id; bike.setSignal(id); ui?.set('signal', SIGNALS.indexOf(id)); }
  function setTime(id) { time = id; store.set('bike-time', id); island.setTime(id); document.querySelector('.sui')?.classList.toggle('sui--light', times[id].tone === 'light'); if (id !== 'day' && lamp === 'off') lamp = 'low'; setLamp(lamp); }

  // ---------- 音(ボタンを押してから鳴らす) ----------
  let sound = null, on = false; const exhaust = new THREE.Vector3();
  async function setSound(next) { try { if (next && !sound) { sound = new EliminatorSound(new AudioContext(), soundCfg); if (!ride.state.running) drive.running = false; } on = next; if (sound) await (on ? sound.ctx.resume() : sound.ctx.suspend()); if (on && !drive.running) { drive.start(); sound.start(); } } catch (e) { console.warn('音を出せません', e); on = false; } ui.setAction('sound', { icon: on ? 'sound' : 'soundOff', pressed: on }); }
  document.addEventListener('visibilitychange', () => { if (on && sound) document.hidden ? sound.ctx.suspend() : sound.ctx.resume(); });

  // ---------- 操作UI(3d-gallery 共通の Stage UI) ----------
  const U = cfg.ui; let speedAt = Number(store.get('bike-speed') ?? R.speed); if (!(R.speeds[speedAt] > 0)) speedAt = R.speed; ride.setSpeed(R.speeds[speedAt]);
  function setSpeed(i) { speedAt = i; ride.setSpeed(R.speeds[i]); store.set('bike-speed', i); ui.set('speed', i); }
  function toggleRide() { const go = !ride.state.running; ride.setRunning(go); if (go) { drive.start(); if (viewId !== 'cockpit' && viewId !== 'side') setView('rear'); } ui.setAction('ride', { label: go ? '止まる' : '走る', icon: go ? 'stop' : 'play', pressed: go }); }
  ui = createStageUI({
    title: U.title, en: U.en, accent: U.accent, back: '../', intro: { ...U.intro, seconds: U.introSeconds }, idleSeconds: U.idleSeconds,
    nav: { label: '視点', items: V.list.map((v) => ({ id: v.id, label: v.label })), value: V.start, onChange: (id) => setView(id) },
    actions: [
      { id: 'lamp', label: 'ヘッドライト', icon: 'lamp', iconOnly: true, toggle: true, title: 'ヘッドライト: ロー → ハイ → 消灯 (L)', onClick: () => nextLamp() },
      { id: 'sound', label: '音', icon: 'soundOff', iconOnly: true, toggle: true, title: '音 (M)', onClick: () => setSound(!on) },
      { id: 'rev', label: '空ぶかし', title: '押している間、回転を上げる (R)' },
      { id: 'ride', label: '走る', icon: 'play', primary: true, toggle: true, title: '走る / 止まる (Space)', onClick: () => toggleRide() },
    ],
    sections: [
      { en: 'Ride', items: [{ id: 'speed', label: '時速', en: 'km/h', options: R.speeds.map(String), value: speedAt, onChange: (i) => setSpeed(i) }] },
      { en: 'Lights', items: [{ id: 'lampSel', label: 'ヘッドライト', en: 'Headlight', options: LAMP_NAMES, value: 1, onChange: (i) => setLamp(LAMPS[i]) }, { id: 'signal', label: 'ウインカー', en: 'Signal', options: ['切', '左', '右'], value: 0, onChange: (i) => setSignal(SIGNALS[i]) }] },
      { en: 'Scene', items: [{ id: 'time', label: '時間帯', en: 'Time', options: Object.values(times).map((t) => t.label), value: Object.keys(times).indexOf(time), onChange: (i) => setTime(Object.keys(times)[i]) }] },
      { en: 'Display', items: [{ id: 'quality', label: '画質', en: 'Quality', options: Q.options.map((o) => o.label), value: 0, onChange: (i) => setQuality(Q.options[i].id) }] },
    ],
  });
  const nextLamp = () => setLamp({ off: 'low', low: 'high', high: 'off' }[lamp]);
  ui.status.innerHTML = '<div class="readout"><b class="spd">0</b><small>km/h</small><span class="gear">N</span></div>'; const specButton = document.createElement('button'); specButton.type = 'button'; specButton.id = 'spec'; specButton.className = 'sui-glass'; specButton.textContent = '諸元'; specButton.title = '諸元(スペック)の表 (I)'; ui.status.append(specButton);
  const spdEl = ui.status.querySelector('.spd'), gearEl = ui.status.querySelector('.gear');
  let aside = 0; const spec = createSpec(specData, specButton, (open) => { aside = open ? 200 : 0; resize(); });      // 表を開いている間は、絵を左へ寄せる
  const rev = ui.action('rev'), hold = (v) => { if (v) drive.start(); drive.hold = v; rev.setAttribute('aria-pressed', String(v)); };
  rev.addEventListener('pointerdown', (e) => { try { rev.setPointerCapture(e.pointerId); } catch { /* 合成した操作 */ } hold(true); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) rev.addEventListener(k, () => hold(false)); rev.addEventListener('contextmenu', (e) => e.preventDefault());
  rev.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(true); } }); rev.addEventListener('keyup', () => hold(false));
  controls.addEventListener('start', () => { tween = null; ui.dragStart(); }); controls.addEventListener('end', () => ui.dragEnd());
  addEventListener('keydown', (e) => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('button, input')) return; const k = e.key.toLowerCase(); if (e.key === ' ') { e.preventDefault(); toggleRide(); } else if (k === 'l') nextLamp(); else if (k === 'm') setSound(!on); else if (k === 'r') hold(true); else if (k === 'i') spec.toggle(); });
  addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'r') hold(false); });

  // ---------- 画質 ----------
  async function useModel(name) { asked = name; if (name === using) return; try { const next = await loadModel(name); if (asked !== name) { next.dispose(); return; } const old = bike; for (const k of ['speed', 'last', 'parked', 'bank', 'steering']) next[k] = old[k]; next.setDistance(old.distance); bike = next; setLamp(lamp); setSignal(signal); root.add(next.object); await renderer.compileAsync(scene, camera); root.remove(old.object); old.dispose(); using = name; } catch (e) { console.warn('モデルを切り替えられません', e); asked = using; } }
  function applyLevel(id) { qLevel = id; const L = Q.levels[id]; renderer.setPixelRatio(Math.min(devicePixelRatio, L.dpr)); const s = island.sun.shadow; s.mapSize.set(L.shadow, L.shadow); if (s.map) { s.map.dispose(); s.map = null; } island.setDetail(id); resize(); useModel(L.model); ui.note('quality', qMode === 'auto' ? '今は ' + L.name : ''); }
  function setQuality(id) { qMode = id; ui.set('quality', Q.options.findIndex((o) => o.id === id)); applyLevel(id === 'auto' ? qLevel : id); fps.length = 0; }
  const fps = []; function autoQuality(dt) { if (qMode !== 'auto') return; fps.push(dt); if (fps.length < 90) return; const avg = fps.reduce((a, b) => a + b) / fps.length; fps.length = 0; const order = ['low', 'medium', 'high'], i = order.indexOf(qLevel); if (avg > 1 / Q.downFps && i > 0) applyLevel(order[i - 1]); }
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; if (aside && innerWidth > 900) camera.setViewOffset(innerWidth, innerHeight, aside, 0, innerWidth, innerHeight); else camera.clearViewOffset(); camera.updateProjectionMatrix(); } addEventListener('resize', resize);
  setTime(time); applyLevel(qLevel); ui.set('quality', Math.max(0, Q.options.findIndex((o) => o.id === qMode)));

  // ---------- 毎フレーム ----------
  const last = root.position.clone(), UP = new THREE.Vector3(0, 1, 0), rel = new THREE.Vector3(); let lastYaw = root.rotation.y, paused = false, shown = '';
  function follow() {       // バイクが動いた分・向きが変わった分だけ、カメラも一緒に動く
    const turn = Math.atan2(Math.sin(root.rotation.y - lastYaw), Math.cos(root.rotation.y - lastYaw)); for (const p of [camera.position, controls.target]) p.copy(rel.copy(p).sub(last).applyAxisAngle(UP, turn).add(root.position)); if (tween) for (const p of [tween.fromPos, tween.fromTarget]) p.copy(rel.copy(p).sub(last).applyAxisAngle(UP, turn).add(root.position)); last.copy(root.position); lastYaw = root.rotation.y;
    const b = viewId === 'cockpit' && !tween ? ride.state.bank : 0, side = Math.sin(b), c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y); if (side !== tilt) { const d = side - tilt; tilt = side; for (const [p, h] of [[camera.position, 1.4], [controls.target, 1.0]]) { p.x += c * d * h; p.z -= s * d * h; } }      // 運転席では、頭も車体と一緒に傾く
  }
  function frame(dt) {
    ride.update(dt); const st = ride.state, kmh = st.v * 3.6; bike.speed = kmh; bike.bank = st.bank; bike.steering = st.steer; drive.update(dt, kmh, st.pull); bike.update(dt, drive); follow();
    if (tween) { tween.t = Math.min(1, tween.t + dt / V.blend); const k = tween.t * tween.t * (3 - 2 * tween.t), to = viewPose(tween.id); camera.position.lerpVectors(tween.fromPos, to.pos, k); controls.target.lerpVectors(tween.fromTarget, to.target, k); if (tween.t >= 1) tween = null; }
    controls.update(); const floor = island.heightAt(camera.position.x, camera.position.z, Math.round(st.s / route.step)) + .14; if (camera.position.y < floor) { camera.position.y = floor; camera.lookAt(controls.target); }
    if (viewId === 'cockpit' && !tween && !calm) camera.rotateZ(st.bank * .45);
    island.update(dt, st.s, root.position, camera); if (on && sound) { sound.update(kmh, drive, signal !== 'off' && !!bike.lit); sound.place(camera, exhaust.set(-.2, .35, -.7).applyMatrix4(root.matrixWorld)); }
    const text = Math.round(kmh) + '|' + (drive.gear || 'N'); if (text !== shown) { shown = text; spdEl.textContent = Math.round(kmh); gearEl.textContent = drive.gear ? drive.gear + '速' : 'N'; }
    renderer.render(scene, camera);
  }
  setView(params.get('view') in views ? params.get('view') : V.start, true);
  loading.at(.93); await breathe(); await renderer.compileAsync(scene, camera); frame(0); loading.done();
  let prev = performance.now(); renderer.setAnimationLoop((now) => { const dt = Math.min(.05, Math.max(0, (now - prev) / 1000)); prev = now; if (paused || document.hidden) return; frame(dt); autoQuality(dt); });
  addEventListener('pagehide', (e) => { if (e.persisted) return; renderer.setAnimationLoop(null); sound?.ctx.close(); island.dispose(); bike.dispose(); renderer.dispose(); });

  window.__bike = { ready: true, renderer, scene, camera, controls, ride, route, island, drive, root, ui, cfg, frame, setView, setTime, setLamp, setSignal, setSpeed, toggleRide, useModel, get bike() { return bike; }, get sound() { return sound; }, spec, get using() { return using; }, pause() { paused = true; }, resume() { paused = false; prev = performance.now(); },
    advance(sec, step = 1 / 40, draw = true) { const r = renderer.render; if (!draw) renderer.render = () => {}; for (let k = 0; k < sec / step; k++) frame(step); renderer.render = r; },
    look(pos, target) { tween = null; flat.makeRotationY(root.rotation.y).setPosition(root.position); camera.position.set(...pos).applyMatrix4(flat); controls.target.set(...target).applyMatrix4(flat); controls.update(); } };
}
main().catch((err) => { console.error(err); loading.fail('読み込めませんでした'); });
