// バイク(エリミネーター・ハヤブサ・CBR250RR・CBX400F)で走る島の一周道路: 読み込み・描画・視点・画質・操作UI・音。調整値は data/bike.json と data/<バイク>/*.json、設計は docs/design/bike.md。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStageUI } from '../../common/stage-ui.js';
import { Eliminator } from './model.js';
import { Hayabusa } from './hayabusa.js';
import { Cbr250rr } from './cbr250rr.js';
import { Cbx400f } from './cbx400f.js';
import { Dragstar250 } from './dragstar250.js';
import { Zephyr400 } from './zephyr400.js';
import { Ninja1000 } from './ninja1000.js';
import { StarVenture } from './starventure.js';
import { Niken } from './niken.js';
import { Nightster } from './nightster.js';
import { Cb750four } from './cb750four.js';
import { Nm4 } from './nm4.js';
import { Drive } from './drive.js';
import { BikeSound } from './sound.js';
import { makeRoute, buildIsland } from './island.js';
import { loadTsunoshima, buildTsunoshima } from './tsunoshima.js';
import { loadNishiizu, buildNishiizu } from './nishiizu.js';
import { loadNichinan, buildNichinan } from './nichinan.js';
import { loadAmagi, buildAmagi } from './amagi.js';
import { createRide } from './ride.js';
import { makeContact } from './contact.js';
import { createSpec } from './spec.js';
import { createMetal } from './metal.js';
import { createVapor } from './vapor.js';
import { createGarage } from './garage.js';
import { fitLenses } from './lens.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, $ = (id) => document.getElementById(id), status = $('status'), params = new URLSearchParams(location.search);
const loading = {
  at(v) { const n = Math.round(Math.min(1, v) * 100); $('fill').style.transform = `scaleX(${n / 100})`; $('pct').textContent = n + '%'; $('barOuter').setAttribute('aria-valuenow', n); },
  say(t) { $('say').textContent = t; }, done() { this.at(1); status.classList.add('done'); }, fail(t) { status.className = 'fail'; this.say(t); $('pct').textContent = ''; },
};
const breathe = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 200); });   // 画面の更新を待つ
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 保存できなくてもよい */ } } };

async function main() {
  const json = async (u) => (await fetch(u)).json(), cfg = await json('./data/bike.json'), lenses = await json('./data/lens.json'), KINDS = { eliminator: Eliminator, hayabusa: Hayabusa, cbr250rr: Cbr250rr, cbx400f: Cbx400f, dragstar250: Dragstar250, zephyr400: Zephyr400, ninja1000: Ninja1000, starventure: StarVenture, niken: Niken, nightster: Nightster, cb750four: Cb750four, nm4: Nm4 }, IDS = Object.keys(cfg.bikes), kits = {};
  const kit = async (id) => kits[id] ??= Object.fromEntries(await Promise.all(['rig', 'sound', 'spec'].map(async (n) => [n, await json(`${cfg.bikes[id].data}${n}.json`)])));      // 動く部品・音・諸元
  let bikeId = params.get('bike') || store.get('bike-id'); if (!cfg.bikes[bikeId]) bikeId = cfg.start; let B = cfg.bikes[bikeId], K = await kit(bikeId);
  const V = cfg.view, Q = cfg.quality, R = cfg.ride, COURSES = Object.keys(cfg.courses); let course = params.get('course') || store.get('bike-course'); if (!cfg.courses[course]) course = cfg.startCourse; const C = cfg.courses[course], SCENES = { tsunoshima: [loadTsunoshima, buildTsunoshima], nishiizu: [loadNishiizu, buildNishiizu], nichinan: [loadNichinan, buildNichinan], amagi: [loadAmagi, buildAmagi] }[course], pack = SCENES ? await SCENES[0](C.data) : null, times = (pack?.cfg ?? cfg.island).times;      // コース: 角島大橋 / 西伊豆スカイライン / 日南海岸 / 旧天城トンネル / 架空の島
  let qMode = params.get('q') || 'auto', qLevel = Q.levels[qMode] ? qMode : matchMedia('(pointer: coarse)').matches ? 'medium' : Q.start;
  const loadModel = async (name, on, id = bikeId) => fitLenses(await KINDS[id].load(cfg.bikes[id].models[name].file, (await kit(id)).rig, (n) => on?.(n / cfg.bikes[id].models[name].bytes)), lenses[id]);
  let bike = await loadModel(Q.levels[qLevel].model, (v) => loading.at(v * .7)), using = Q.levels[qLevel].model, asked = `${bikeId}/${using}`;
  loading.at(.74); loading.say(C.loading); await breathe();

  // ---------- 描画・道・バイク ----------
  const canvas = $('c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(V.fov, innerWidth / innerHeight, .08, pack?.cfg.far ?? 4000);
  const route = pack ? pack.route : makeRoute(cfg.island.route); if (pack) route.start = pack.cfg.start; else route.far = cfg.island.route.radius + 130;
  const island = pack ? SCENES[1]({ renderer, scene, route, pack }) : buildIsland({ renderer, scene, route, cfg: cfg.island }), ride = createRide(cfg, route), root = ride.root, drive = new Drive(B.drive); ride.tune(B.ride);
  const contact = makeContact(cfg.contact); contact.fit(bike); root.add(bike.object, contact.group); scene.add(root);
  const metal = createMetal(renderer, cfg.metal, root), vapor = createVapor({ renderer, scene, root, cfg: cfg.vapor }); metal.fit(bike, B.heat); vapor.use(B);      // 金属の映り込みと、排気の湯気・かげろう

  // ---------- 視点 ----------
  let tilt = 0;
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.dampingFactor = .08; controls.enablePan = false; controls.minDistance = V.minDistance; controls.maxDistance = V.maxDistance; controls.maxPolarAngle = THREE.MathUtils.degToRad(V.maxPolarDeg);
  const views = Object.fromEntries(V.list.map((v) => [v.id, v])), viewOf = (id) => B.views?.[id] ?? pack?.cfg.views?.[id] ?? views[id], flat = new THREE.Matrix4(); let tween = null, viewId = V.start, ui = null;
  function viewPose(id) { const v = viewOf(id), k = camera.aspect < 1 && id !== 'cockpit' ? Math.min(V.portraitMax, V.portraitK / camera.aspect) : 1; flat.makeRotationY(root.rotation.y).setPosition(root.position); const target = new THREE.Vector3(...v.target), pos = new THREE.Vector3(...v.pos).sub(target).multiplyScalar(k).add(target); return { pos: pos.applyMatrix4(flat), target: target.applyMatrix4(flat) }; }
  function setView(id, instant = false) { viewId = id; tilt = 0; controls.minDistance = id === 'cockpit' ? .3 : V.minDistance; if (instant) { const to = viewPose(id); camera.position.copy(to.pos); controls.target.copy(to.target); controls.update(); tween = null; } else tween = { t: 0, id, fromPos: camera.position.clone(), fromTarget: controls.target.clone() }; ui?.navSet(id); }

  // ---------- 灯火と時間帯 ----------
  const LAMPS = ['off', 'low', 'high'], LAMP_NAMES = ['消灯', 'ロー', 'ハイ'], SIGNALS = ['off', 'left', 'right'];
  let time = params.get('time') || store.get('bike-time'); if (!times[time]) time = 'day'; let lamp = 'low', signal = 'off';
  const darkness = () => Math.max({ day: 0, dusk: .55, night: 1 }[time], indoor * .30); let indoor = 0;      // indoor: トンネルの中(1)か外(0)か
  function setLamp(id) { lamp = id; bike.setLights(lamp, darkness()); bike.setEnv(island.environment, times[time].bikeEnv); metal.light(bike, time, times[time]); shadeBike(); ui?.set('lampSel', LAMPS.indexOf(id)); ui?.setAction('lamp', { pressed: id !== 'off', label: `ヘッドライト ${LAMP_NAMES[LAMPS.indexOf(id)]}` }); }
  // トンネルの中では、空の映り込みを消し、灯火を夜と同じ明るさにする
  function shadeBike() { if (!indoor) return; const k = 1 - indoor * .985; for (const m of Object.values(bike.materials)) m.envMapIntensity *= k; }
  function goIndoor(v) { if (v === undefined || (Math.abs(v - indoor) < .04 && (v > 0 || indoor === 0) && (v < 1 || indoor === 1))) return; indoor = v; setLamp(lamp); vapor.dim(1 - v * .88); sound?.echo(v); }
  function setSignal(id) { signal = id; bike.setSignal(id); ui?.set('signal', SIGNALS.indexOf(id)); }
  function setTime(id) { time = id; store.set('bike-time', id); island.setTime(id); vapor.setTime(id); document.querySelector('.sui')?.classList.toggle('sui--light', times[id].tone === 'light'); if (id !== 'day' && lamp === 'off') lamp = 'low'; setLamp(lamp); }

  // ---------- 音(ボタンを押してから鳴らす) ----------
  let sound = null, on = false; const exhaust = new THREE.Vector3();
  async function setSound(next) { try { if (next && !sound) { sound = new BikeSound(new AudioContext(), { sea: pack?.cfg.ambience ?? cfg.sea, ...K.sound }); sound.echo(indoor); if (!ride.state.running) drive.running = false; } on = next; if (sound) await (on ? sound.ctx.resume() : sound.ctx.suspend()); if (on && !drive.running) { drive.start(); sound.start(); } } catch (e) { console.warn('音を出せません', e); on = false; } ui.setAction('sound', { icon: on ? 'sound' : 'soundOff', pressed: on }); }
  document.addEventListener('visibilitychange', () => { if (on && sound) document.hidden || garage.isOpen ? sound.ctx.suspend() : sound.ctx.resume(); });

  // ---------- 操作UI(3d-gallery 共通の Stage UI) ----------
  const colorKey = (id) => id === 'hayabusa' ? 'bike-color' : 'bike-color-' + id, colorOf = (id) => { const i = Number(store.get(colorKey(id)) ?? 0); return cfg.bikes[id].colors?.[i] ? i : 0; }, dress = (x, id = bikeId) => { const c = cfg.bikes[id].colors; if (c) x.setColor(c[colorOf(id)]); }; dress(bike);      // 色はバイクごとに覚える
  function setColor(i) { store.set(colorKey(bikeId), i); colorRow(); dress(bike); }
  const U = cfg.ui; let speedAt = Number(store.get('bike-speed') ?? B.ride.speed); if (!(B.ride.speeds[speedAt] > 0)) speedAt = B.ride.speed; ride.setSpeed(B.ride.speeds[speedAt]);
  function setSpeed(i) { speedAt = i; ride.setSpeed(B.ride.speeds[i]); store.set('bike-speed', i); ui.set('speed', i); }
  function useCourse(id) { if (id === course) return; store.set('bike-course', id); store.set('bike-id', bikeId); const u = new URL(location.href); u.searchParams.delete('course'); location.replace(u); }      // 景色ごと入れ替えるので、読み込み直す
  function toggleRide() { const go = !ride.state.running; ride.setRunning(go); if (go) { drive.start(); if (viewId !== 'cockpit' && viewId !== 'side') setView('rear'); } ui.setAction('ride', { label: go ? '止まる' : '走る', icon: go ? 'stop' : 'play', pressed: go }); }
  ui = createStageUI({
    title: U.title, en: B.title, accent: U.accent, back: '../', intro: { ...C.intro, seconds: U.introSeconds }, idleSeconds: U.idleSeconds,
    nav: { label: '視点', items: V.list.map((v) => ({ id: v.id, label: v.label })), value: V.start, onChange: (id) => setView(id) },
    actions: [
      { id: 'lamp', label: 'ヘッドライト', icon: 'lamp', iconOnly: true, toggle: true, title: 'ヘッドライト: ロー → ハイ → 消灯 (L)', onClick: () => nextLamp() },
      { id: 'sound', label: '音', icon: 'soundOff', iconOnly: true, toggle: true, title: '音 (M)', onClick: () => setSound(!on) },
      { id: 'rev', label: '空ぶかし', title: '押している間、回転を上げる (R)' },
      { id: 'ride', label: '走る', icon: 'play', primary: true, toggle: true, title: '走る / 止まる (Space)', onClick: () => toggleRide() },
    ],
    sections: [
      { en: 'Course', items: [{ id: 'course', label: 'コース', en: 'Course', options: COURSES.map((k) => cfg.courses[k].label), value: COURSES.indexOf(course), onChange: (i) => useCourse(COURSES[i]) }] },
      { en: 'Bike', items: [...IDS.filter((k) => cfg.bikes[k].colors).map((k) => ({ id: 'color-' + k, label: '車体の色', en: 'Colour', options: cfg.bikes[k].colors.map((c) => c.label), value: colorOf(k), onChange: (i) => setColor(i) }))] },
      { en: 'Ride', items: [{ id: 'speed', label: '時速', en: 'km/h', options: B.ride.speeds.map(String), value: speedAt, onChange: (i) => setSpeed(i) }] },
      { en: 'Lights', items: [{ id: 'lampSel', label: 'ヘッドライト', en: 'Headlight', options: LAMP_NAMES, value: 1, onChange: (i) => setLamp(LAMPS[i]) }, { id: 'signal', label: 'ウインカー', en: 'Signal', options: ['切', '左', '右'], value: 0, onChange: (i) => setSignal(SIGNALS[i]) }] },
      { en: 'Scene', items: [{ id: 'time', label: '時間帯', en: 'Time', options: Object.values(times).map((t) => t.label), value: Object.keys(times).indexOf(time), onChange: (i) => setTime(Object.keys(times)[i]) }] },
      { en: 'Display', items: [{ id: 'quality', label: '画質', en: 'Quality', options: Q.options.map((o) => o.label), value: 0, onChange: (i) => setQuality(Q.options[i].id) }] },
    ],
  });
  const nextLamp = () => setLamp({ off: 'low', low: 'high', high: 'off' }[lamp]);
  ui.status.innerHTML = '<div class="readout"><b class="spd">0</b><small>km/h</small><span class="gear">N</span></div>'; const specButton = document.createElement('button'); specButton.type = 'button'; specButton.id = 'spec'; specButton.className = 'sui-glass'; specButton.textContent = '諸元'; specButton.title = '諸元(スペック)の表 (I)'; const swap = document.createElement('button'); swap.type = 'button'; swap.id = 'swap'; swap.className = 'sui-glass'; swap.textContent = '乗り換え'; swap.title = 'バイクを選ぶ (B)'; swap.onclick = () => garage.open(bikeId); const pair = document.createElement('div'); pair.className = 'pair'; pair.append(swap, specButton); ui.status.append(pair);
  const spdEl = ui.status.querySelector('.spd'), gearEl = ui.status.querySelector('.gear');
  let aside = 0; const makeSpec = () => createSpec(K.spec, specButton, (open) => { aside = open ? 200 : 0; resize(); }); let spec = makeSpec();      // 表を開いている間は、絵を左へ寄せる
  const rev = ui.action('rev'), hold = (v) => { if (v) drive.start(); drive.hold = v; rev.setAttribute('aria-pressed', String(v)); };
  rev.addEventListener('pointerdown', (e) => { try { rev.setPointerCapture(e.pointerId); } catch { /* 合成した操作 */ } hold(true); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) rev.addEventListener(k, () => hold(false)); rev.addEventListener('contextmenu', (e) => e.preventDefault());
  rev.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(true); } }); rev.addEventListener('keyup', () => hold(false));
  controls.addEventListener('start', () => { tween = null; ui.dragStart(); }); controls.addEventListener('end', () => ui.dragEnd());
  addEventListener('keydown', (e) => { if (garage.isOpen || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input') || ([' ', 'Enter'].includes(e.key) && e.target.closest?.('button'))) return; const k = e.key.toLowerCase(); if (e.key === ' ') { e.preventDefault(); toggleRide(); } else if (k === 'l') nextLamp(); else if (k === 'm') setSound(!on); else if (k === 'r') hold(true); else if (k === 'i') spec.toggle(); else if (k === 'b') swap.click(); });
  addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'r') hold(false); });

  // ---------- 画質 ----------
  async function useModel(name, id = bikeId) {      // 画質かバイクが変わったら、読み終えてから入れ替える
    const want = asked = `${id}/${name}`; if (want === `${bikeId}/${using}`) return;
    try {
      const next = await loadModel(name, null, id), nextKit = await kit(id); if (asked !== want) { next.dispose(); return; }
      const old = bike, other = id !== bikeId; for (const k of ['speed', 'last', 'parked', 'bank', 'steering']) next[k] = old[k]; next.setDistance(old.distance); next.pose(); dress(next, id); metal.fit(next, cfg.bikes[id].heat); next.setEnv(island.environment, times[time].bikeEnv); metal.light(next, time, times[time]); next.setLights(lamp, darkness());
      root.add(next.object); root.remove(old.object); try { await renderer.compileAsync(scene, camera); } finally { old.dispose(); } bike = next; contact.fit(bike); using = name; if (other) board(id, nextKit); setLamp(lamp); setSignal(signal);
    } catch (e) { console.warn('モデルを切り替えられません', e); asked = `${bikeId}/${using}`; }
  }
  function board(id, nextKit) {      // 乗り換え: 走り・音・諸元・題をそのバイクのものにする
    bikeId = id; B = cfg.bikes[id]; K = nextKit; vapor.use(B); store.set('bike-id', id); drive.use(B.drive); ride.tune(B.ride);
    document.querySelectorAll('[aria-labelledby="sui-speed-l"] button').forEach((b, i) => { b.textContent = B.ride.speeds[i]; }); setSpeed(speedAt);
    document.querySelector('.sui-title small').textContent = B.title; const shown = spec.shown; spec.remove(); spec = makeSpec(); if (shown) spec.open(); colorRow();
    if (sound) { sound.ctx.close(); sound = null; if (on) { sound = new BikeSound(new AudioContext(), { sea: pack?.cfg.ambience ?? cfg.sea, ...K.sound }); sound.started = true; sound.echo(indoor); } } if (viewId === 'cockpit') setView('cockpit');
  }
  const colorRow = () => { for (const k of IDS) if (cfg.bikes[k].colors) { ui.set('color-' + k, colorOf(k)); document.getElementById(`sui-color-${k}-l`).closest('.sui-item').style.display = k === bikeId ? '' : 'none'; } };
  let changing = false; async function useBike(id) { if (changing || id === bikeId) return; changing = true; await useModel(Q.levels[qLevel].model, id); changing = false; if (using !== Q.levels[qLevel].model) useModel(Q.levels[qLevel].model); }
  // 乗り換えの画面。開いている間は、走る景色の計算と音を止める
  const garage = createGarage({ renderer, cfg, calm, load: (id) => loadModel(Q.levels[qLevel].model, null, id), colorOf,
    async onPick(id, i) { store.set(colorKey(id), i); if (id === bikeId) setColor(i); else await useBike(id); },
    onToggle(open) { document.querySelector('.sui').inert = open; document.documentElement.classList.toggle('in-garage', open); controls.enabled = !open; if (open) { hold(false); spec.close(); } if (on && sound) open ? sound.ctx.suspend() : sound.ctx.resume(); fps.length = 0; prev = performance.now(); } });
  function applyLevel(id) { qLevel = id; const L = Q.levels[id]; renderer.setPixelRatio(Math.min(devicePixelRatio, L.dpr)); const s = island.sun.shadow; s.mapSize.set(L.shadow, L.shadow); if (s.map) { s.map.dispose(); s.map = null; } island.setDetail(id); vapor.setDetail(id); resize(); if (!changing) useModel(L.model); ui.note('quality', qMode === 'auto' ? '今は ' + L.name : ''); }
  function setQuality(id) { qMode = id; ui.set('quality', Q.options.findIndex((o) => o.id === id)); applyLevel(id === 'auto' ? qLevel : id); fps.length = 0; }
  const fps = []; function autoQuality(dt) { if (qMode !== 'auto') return; fps.push(dt); if (fps.length < 90) return; const avg = fps.reduce((a, b) => a + b) / fps.length; fps.length = 0; const order = ['low', 'medium', 'high'], i = order.indexOf(qLevel); if (avg > 1 / Q.downFps && i > 0) applyLevel(order[i - 1]); }
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; if (aside && innerWidth > 900) camera.setViewOffset(innerWidth, innerHeight, aside, 0, innerWidth, innerHeight); else camera.clearViewOffset(); camera.updateProjectionMatrix(); } addEventListener('resize', resize);
  setTime(time); applyLevel(qLevel); colorRow(); ui.set('quality', Math.max(0, Q.options.findIndex((o) => o.id === qMode)));

  // ---------- 毎フレーム ----------
  const last = root.position.clone(), UP = new THREE.Vector3(0, 1, 0), rel = new THREE.Vector3(); let lastYaw = root.rotation.y, paused = false, shown = '', prev = 0;
  function follow() {       // バイクが動いた分・向きが変わった分だけ、カメラも一緒に動く
    const turn = Math.atan2(Math.sin(root.rotation.y - lastYaw), Math.cos(root.rotation.y - lastYaw)); for (const p of [camera.position, controls.target]) p.copy(rel.copy(p).sub(last).applyAxisAngle(UP, turn).add(root.position)); if (tween) for (const p of [tween.fromPos, tween.fromTarget]) p.copy(rel.copy(p).sub(last).applyAxisAngle(UP, turn).add(root.position)); last.copy(root.position); lastYaw = root.rotation.y;
    const b = viewId === 'cockpit' && !tween ? ride.state.bank : 0, side = Math.sin(b), c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y); if (side !== tilt) { const d = side - tilt, drop = Math.sqrt(1 - side * side) - Math.sqrt(1 - tilt * tilt); tilt = side; for (const [p, h] of [[camera.position, 1.4], [controls.target, 1.0]]) { p.x += c * d * h; p.z -= s * d * h; p.y += drop * h; } }      // 運転席では、頭も車体と一緒に傾く
  }
  function frame(dt) {
    ride.update(dt); const st = ride.state, kmh = st.v * 3.6; bike.speed = kmh; bike.bank = st.bank; bike.steering = st.steer; drive.update(dt, kmh, st.pull); bike.update(dt, drive); follow();
    if (tween) { tween.t = Math.min(1, tween.t + dt / V.blend); const k = tween.t * tween.t * (3 - 2 * tween.t), to = viewPose(tween.id); camera.position.lerpVectors(tween.fromPos, to.pos, k); controls.target.lerpVectors(tween.fromTarget, to.target, k); if (tween.t >= 1) tween = null; }
    metal.update(); vapor.update(dt, bike, drive); controls.update(); island.fit?.(camera, controls.target); const floor = island.heightAt(camera.position.x, camera.position.z, Math.round(st.s / route.step)) + .14; if (camera.position.y < floor) { camera.position.y = floor; camera.lookAt(controls.target); }
    if (viewId === 'cockpit' && !tween && !calm) camera.rotateZ(st.bank * .45);
    island.update(dt, st.s, root.position, camera); goIndoor(island.indoor); if (on && sound) { sound.update(kmh, drive, signal !== 'off' && !!bike.lit); sound.place(camera, exhaust.set(...B.exhaust).applyMatrix4(root.matrixWorld)); }
    const text = Math.round(kmh) + '|' + (drive.gear || 'N'); if (text !== shown) { shown = text; spdEl.textContent = Math.round(kmh); gearEl.textContent = drive.gear ? drive.gear + '速' : 'N'; }
    island.render ? island.render(camera) : renderer.render(scene, camera); vapor.after(camera, bike); island.unfit?.(camera);
  }
  setView(params.get('view') in views ? params.get('view') : V.start, true);
  loading.at(.93); await breathe(); await renderer.compileAsync(scene, camera); frame(0); loading.done();
  prev = performance.now(); renderer.setAnimationLoop((now) => { const dt = Math.min(.05, Math.max(0, (now - prev) / 1000)); prev = now; if (paused || document.hidden) return; if (garage.isOpen) { garage.frame(dt); return; } frame(dt); autoQuality(dt); });
  addEventListener('pagehide', (e) => { if (e.persisted) return; renderer.setAnimationLoop(null); sound?.ctx.close(); island.dispose(); metal.dispose(); vapor.dispose(); bike.dispose(); renderer.dispose(); });

  window.__bike = { ready: true, renderer, scene, camera, controls, ride, route, island, metal, vapor, drive, root, ui, cfg, frame, setView, setTime, setLamp, setSignal, setSpeed, setColor, toggleRide, useModel, useBike, garage, get bike() { return bike; }, get sound() { return sound; }, get spec() { return spec; }, get bikeId() { return bikeId; }, get using() { return using; }, pause() { paused = true; }, resume() { paused = false; prev = performance.now(); },
    advance(sec, step = 1 / 40, draw = true) { const r = renderer.render; if (!draw) renderer.render = () => {}; for (let k = 0; k < sec / step; k++) frame(step); renderer.render = r; },
    look(pos, target) { tween = null; flat.makeRotationY(root.rotation.y).setPosition(root.position); camera.position.set(...pos).applyMatrix4(flat); controls.target.set(...target).applyMatrix4(flat); controls.update(); } };
}
main().catch((err) => { console.error(err); loading.fail('読み込めませんでした'); });
