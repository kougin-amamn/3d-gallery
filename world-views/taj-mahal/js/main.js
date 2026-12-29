import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as S from './shaders.js';
import { createPost } from './post.js';
import { Sound } from './audio.js';

const $ = s => document.querySelector(s), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), DEG = Math.PI / 180, params = new URLSearchParams(location.search);
const table = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return lerp(T[i - 1][1], T[i][1], (x - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T[T.length - 1][1]; };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

async function boot() {
  const D = await (await fetch('data/scene.json')).json();
  if (location.pathname.includes('/world-views/')) $('#back').hidden = false; // 一覧の中で開いたときだけ
  const mobile = params.get('q') ? params.get('q') === 'mobile' : (matchMedia('(pointer:coarse)').matches || innerWidth < 700), Q = mobile ? D.quality.mobile : D.quality.high, T = D.tuning, KEY = 'taj-dpr-2';
  const canvas = $('#view'); let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch (e) { $('#load').textContent = 'この端末では3D表示(WebGL)を使えないようです。'; return; }
  let dpr = Math.min(devicePixelRatio || 1, Q.maxDpr); if (!params.has('test')) try { const v = +localStorage.getItem(KEY); if (v >= T.minDpr) dpr = Math.min(dpr, Math.max(v, T.restoreDpr)); /* 前回下げた解像度を引きずりすぎない */ } catch { }
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, .15, 14000);

  // ---------- 読み込み
  let done = 0; const total = 42, step = p => p.then(v => { const k = Math.round(++done / total * 100); $('#bar').style.width = k + '%'; $('#pct').textContent = k + '%'; return v; });
  const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder); const tl = new THREE.TextureLoader();
  const tex = (f, o = {}) => step(tl.loadAsync('assets/' + f).then(t => { if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace; if (o.rep !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = mobile ? 4 : 12; if (o.mirror) t.wrapS = THREE.MirroredRepeatWrapping; if (mobile && !o.keep && t.image.width >= 1500) { const c = document.createElement('canvas'); c.width = t.image.width >> 1; c.height = t.image.height >> 1; c.getContext('2d').drawImage(t.image, 0, 0, c.width, c.height); t.image = c; } return t; })); // スマホでは大きな絵を半分にして記憶量を抑える
  const names = ['marble', 'block', 'joint', 'floor', 'red', 'redplain', 'pave', 'walk', 'dado', 'jali', 'surr', 'strips', 'panel', 'script', 'spana', 'spanb', 'spand', 'orn', 'redstrip', 'redpanel', 'rednet', 'spang', 'spanw', 'scriptg'], carved = ['block', 'floor', 'pave', 'walk', 'dado', 'jali', 'surr', 'strips', 'panel', 'orn', 'redstrip', 'redpanel'];
  const [gT, gTree, trees, tDet, tGar, ...maps] = await Promise.all([step(gl.loadAsync('assets/taj.glb')), step(gl.loadAsync('assets/trees.glb')), step(fetch('data/trees.json').then(r => r.json())), tex('detail.png', { srgb: false }), tex(`garden${Q.suffix}.jpg`, { rep: false, keep: true }), ...names.map(n => tex(n + '.jpg')), ...carved.map(n => tex(n + '_n.jpg', { srgb: false }))]);
  const tStone = await tex('stone.jpg', { srgb: false }); const flatN = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); flatN.needsUpdate = true;

  // ---------- 共通の値
  const C3 = () => ({ value: new THREE.Color() }), U = { uZen: C3(), uMid: C3(), uHor: C3(), uGlow: C3(), uAmb: C3(), uSunC: C3(), uGnd: C3(), uSunD: { value: V3(1, 0, 0) }, uGlowD: { value: V3(1, 0, 0) }, uMoonD: { value: V3(0, -1, 0) }, uMoonK: { value: 0 }, uHaze: { value: 1 }, uMist: { value: 1 }, uTime: { value: 0 }, uGlowK: { value: 1 }, uDisc: { value: 1 }, uStar: { value: 0 }, uNight: { value: 0 }, uClipY: { value: -1e5 }, uDet: { value: tDet }, uSA: { value: null }, uSB: { value: null }, uMA: { value: new THREE.Matrix4() }, uMB: { value: new THREE.Matrix4() }, uTx: { value: new THREE.Vector2(1 / Q.shadowNear, 1 / Q.shadowFar) }, uRef: { value: null }, uMir: { value: new THREE.Matrix4() }, uMirY: { value: -.06 } };
  const DS = THREE.DoubleSide, mat = (v, f, u = {}, o = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...u }, vertexShader: v, fragmentShader: f, side: DS, ...o });
  const M = {}, red = /red|pave|walk/; names.forEach((n, i) => { const k = carved.indexOf(n), R = D.relief[n]; M[n] = mat(S.stoneV, S.stoneF, { uMap: { value: maps[i] }, uNrm: { value: k < 0 ? flatN : maps[names.length + k] }, uRelief: { value: k < 0 ? 0 : R }, uStone: { value: tStone }, uMeter: { value: new THREE.Vector2(...(D.meters[n] || [0, 0])) }, uMarble: { value: red.test(n) ? 0 : 1 }, uPolish: { value: n === 'floor' ? .5 : red.test(n) ? .04 : n === 'surr' ? .15 : .30 } }); });
  M.trim = mat(S.stoneV, S.stoneF, { uMap: { value: maps[0] }, uNrm: { value: flatN }, uRelief: { value: 0 }, uStone: { value: tStone }, uMeter: { value: new THREE.Vector2(8, 8) }, uMarble: { value: 1 }, uPolish: { value: .28 } });
  M.gold = mat(S.stoneV, S.goldF); M.water = mat(S.waterV, S.waterF); M.land = mat(S.landV, S.landF); const mTree = mat(S.treeV, S.treeF);
  const casters = [], water = [], all = [];
  gT.scene.traverse(o => { if (!o.isMesh) return; const k = o.name.split(/[|_]/)[0].replace(/\d+$/, ''); const m = M[k]; if (!m) { console.warn('素材なし', o.name); return; } if (k === 'land') o.geometry.computeVertexNormals(); o.material = m; if (k === 'water') water.push(o); else if (!/^(land|walk|surr|orn|trim)$/.test(k)) { casters.push(o); if (/^(dado|panel|strips|script|spana|spanb|spand|jali|gold)$/.test(k)) o.userData.nearOnly = true; } // 薄い飾りは影の計算から外して軽くする
    all.push(o); }); scene.add(gT.scene);
  const plane = (w, h, x, y, z, m, seg = 1) => { const g = new THREE.PlaneGeometry(w, h, seg, seg); g.rotateX(-Math.PI / 2); g.translate(x, y, z); const o = new THREE.Mesh(g, m); scene.add(o); return o; };
  plane(300, 300, 0, 0, 205.9, mat(S.waterV.replace('uniform mat4 uMir;', '').replace('varying vec4 vR;', '').replace('vR=uMir*w;', ''), S.groundF, { uMap: { value: tGar } }), 4);
  water.push(plane(12000, 400, 0, -7.6, -240, M.water, 8));
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat(S.skyV, S.skyF, {}, { side: THREE.BackSide, depthWrite: false })); sky.frustumCulled = false; sky.renderOrder = 5; scene.add(sky);
  const flat = o => { const g = o.geometry.clone(), p = g.attributes.position, f = new Float32Array(p.count * 3), v = V3(); o.updateMatrixWorld(); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(f, i * 3); const n = new THREE.BufferGeometry(); n.setAttribute('position', new THREE.BufferAttribute(f, 3)); n.setIndex(g.index); n.computeVertexNormals(); return n; };
  const TG = [['broad', 'broad_lo'], ['cyp', 'cyp_lo'], ['shrub', 'shrub_lo']].map(a => a.map(n => flat(gTree.scene.getObjectByName(n)))), cells = new Map(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), UP = V3(0, 1, 0), treeCells = [];
  for (const t of trees) { const s = Math.abs(t[0]) > 200 || t[2] < -200 ? 220 : 50, k = [s, Math.floor(t[0] / s), Math.floor(t[2] / s), t[4]].join(); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(t); }
  for (const L of cells.values()) {
    const kind = L[0][4], c = V3(); L.forEach(t => c.add(V3(t[0], t[1], t[2]))); c.divideScalar(L.length); const lods = TG[kind].map(g0 => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', g0.attributes.position); g.setAttribute('normal', g0.attributes.normal); g.setIndex(g0.index); const m = new THREE.InstancedMesh(g, mTree, L.length), it = new Float32Array(L.length * 2); L.forEach((t, i) => { m4.compose(V3(t[0], t[1], t[2]), q4.setFromAxisAngle(UP, t[5]), V3(t[3], t[3] * (.9 + t[6] * .2), t[3])); m.setMatrixAt(i, m4); it[i * 2] = kind; it[i * 2 + 1] = t[6]; }); g.setAttribute('iT', new THREE.InstancedBufferAttribute(it, 2)); m.computeBoundingSphere(); m.visible = false; scene.add(m); return m; });
    treeCells.push({ c, lods, kind, inside: Math.abs(c.x) < 150 && c.z > 40 && c.z < 360 });
  }

  // ---------- 影(廟のまわりを細かく、庭全体を粗く)
  const depthMat = new THREE.MeshBasicMaterial({ side: DS, colorWrite: false });
  const shadow = (n, cfg) => { const t = new THREE.WebGLRenderTarget(n, n, { depthTexture: new THREE.DepthTexture(n, n, THREE.UnsignedIntType) }); t.depthTexture.compareFunction = THREE.LessEqualCompare; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.LinearFilter; const r = cfg.radius, c = new THREE.OrthographicCamera(-r, r, r, -r, 1, 900); return { t, c, n: 0, ctr: V3(...cfg.center) }; };
  const sA = shadow(Q.shadowNear, D.shadow.near), sB = shadow(Q.shadowFar, D.shadow.far), BIAS = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1); U.uSA.value = sA.t.depthTexture; U.uSB.value = sB.t.depthTexture;
  let shadowN = 0;
  function shadows(force) {
    const due = [sA, sB].filter(s => force || !s.last || s.last.distanceToSquared(U.uSunD.value) > 1.2e-5); if (!due.length) return;
    const now = force || due.length < 2 ? due : [due.sort((a, b) => a.n - b.n)[0]]; // 太陽が動くときは、2枚の影の地図を1コマに1枚ずつ描き直して軽くする
    for (const s of now) { s.last = (s.last || V3()).copy(U.uSunD.value); s.n = ++shadowN; } const vis = []; scene.traverse(o => { if (o.isMesh) vis.push([o, o.visible]); });
    for (const [o] of vis) o.visible = false; for (const o of casters) o.visible = true; for (const t of treeCells) if (t.inside) t.lods[1].visible = true; scene.overrideMaterial = depthMat;
    for (const [s, u] of [[sA, U.uMA], [sB, U.uMB]]) { if (!now.includes(s)) continue;  for (const o of casters) if (o.userData.nearOnly) o.visible = s === sA; s.c.position.copy(s.ctr).addScaledVector(U.uSunD.value, 450); s.c.up.set(0, 1, 0); s.c.lookAt(s.ctr); s.c.updateMatrixWorld(); u.value.copy(BIAS).multiply(s.c.projectionMatrix).multiply(s.c.matrixWorldInverse); renderer.setRenderTarget(s.t); renderer.clear(); renderer.render(scene, s.c); }
    scene.overrideMaterial = null; renderer.setRenderTarget(null); for (const [o, v] of vis) o.visible = v;
  }
  // ---------- 水面の映り込み
  const mir = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), mCam = new THREE.PerspectiveCamera(); U.uRef.value = mir.texture; const tv = V3(), tw = V3();
  const frustum = new THREE.Frustum(), box = new THREE.Box3();
  function mirror() {
    const y = U.uMirY.value; frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); if (!water.some(o => { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); return Math.abs((box.min.y + box.max.y) / 2 - y) < 2 && frustum.intersectsBox(box); })) return;
    mCam.copy(camera); mCam.position.y = 2 * y - camera.position.y; camera.getWorldDirection(tv); tw.copy(mCam.position).add(V3(tv.x, -tv.y, tv.z)); mCam.up.set(0, 1, 0); mCam.lookAt(tw); mCam.updateMatrixWorld(); U.uMir.value.multiplyMatrices(mCam.projectionMatrix, mCam.matrixWorldInverse);
    U.uClipY.value = y - .02; water.forEach(o => o.visible = false); renderer.setRenderTarget(mir); renderer.clear(); renderer.render(scene, mCam); water.forEach(o => o.visible = true); U.uClipY.value = -1e5; renderer.setRenderTarget(null);
  }
  const post = createPost(renderer, scene, camera, { msaa: Q.msaa, bloomScale: Q.bloom });
  const baseFov = () => (innerWidth / innerHeight < .8 ? 74 : innerWidth / innerHeight < 1.3 ? 66 : 58) / st.zoom;
  function size() { const w = innerWidth, h = innerHeight; camera.aspect = w / h; camera.fov = baseFov(); camera.updateProjectionMatrix(); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w * dpr, h * dpr); mir.setSize(Math.round(w * dpr * Q.mirror), Math.round(h * dpr * Q.mirror)); }

  // ---------- 順路
  const legs = D.legs.map(l => { const c = new THREE.CatmullRomCurve3(l.nodes.map(n => V3(n[0], n[2], -n[1])), false, 'centripetal'); c.arcLengthDivisions = 1200; return { ...l, c, len: c.getLength() }; });
  const at = (k, s, o) => legs[k].c.getPointAt(clamp(s, 0, 1), o); // s: 0..1
  for (const p of D.places) if (p.near) { let b = 1e9; for (let i = 0; i <= 2000; i++) { at(p.leg, i / 2000, tv); const d = (tv.x - p.near[0]) ** 2 + (-tv.z - p.near[1]) ** 2; if (d < b) { b = d; p.at = i / 2000; } } }
  const st = { leg: 0, s: 0, walk: true, speed: D.speeds[1], started: false, yaw: 90 * DEG, ty: 90 * DEG, pitch: .06, tp: .06, free: false, zoom: 1, t: 0, dwell: 0, sky: 'auto', time: 5.95, jump: true, dist: 0, busy: false, v: 0 };
  size(); addEventListener('resize', size);

  // ---------- 太陽と月(アーグラの緯度での動き)
  const cel = (t, dec, out) => { const f = D.place.latitude * DEG, d = dec * DEG, h = (t - 12) * 15 * DEG; return out.set(-Math.cos(d) * Math.sin(h), Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(h), -(Math.cos(f) * Math.sin(d) - Math.sin(f) * Math.cos(d) * Math.cos(h))); };
  const KS = ['skyMorning', 'skyEvening'].map(k => D[k].map(e => ({ ...e, c: Object.fromEntries(['zenith', 'mid', 'horizon', 'glow', 'ambient', 'sun', 'ground'].map(n => [n, new THREE.Color(e[n])])) }))), sunD = V3(), moonD = V3(), col = new THREE.Color(), moonC = new THREE.Color(D.moon.color), moonG = new THREE.Color(D.moon.glow);
  function light(time) {
    const t = ((time % 24) + 24) % 24; cel(t, D.place.declination, sunD); cel(t - 12, D.place.moonDeclination, moonD); const el = Math.asin(sunD.y) / DEG, K = KS[t < 12 ? 0 : 1];
    let i = 0; while (i < K.length - 2 && el > K[i + 1].el) i++; const a = K[i], b = K[i + 1], k = clamp((el - a.el) / (b.el - a.el), 0, 1), mx = (n, o) => o.value.copy(a.c[n]).lerp(b.c[n], k), n = p => lerp(a[p], b[p], k), night = 1 - ss(-12, -5, el), mk = night * ss(.02, .2, moonD.y);
    mx('zenith', U.uZen); mx('mid', U.uMid); mx('horizon', U.uHor); mx('glow', U.uGlow); mx('ground', U.uGnd); mx('ambient', U.uAmb); U.uAmb.value.multiplyScalar(n('amb')); mx('sun', U.uSunC); U.uSunC.value.multiplyScalar(n('sunI') * ss(-1.5, 1.5, el));
    U.uHaze.value = n('haze'); U.uMist.value = n('mist'); renderer.toneMappingExposure = n('exposure'); U.uGlowK.value = ss(-13, -1, el) * lerp(1, .5, ss(8, 40, el)); U.uDisc.value = ss(-1, .4, el); U.uStar.value = 1 - ss(-12, -7, el); U.uNight.value = night; U.uMoonK.value = mk; U.uMoonD.value.copy(moonD); U.uGlowD.value.copy(sunD);
    if (mk > .001) { U.uSunC.value.add(col.copy(moonC).multiplyScalar(D.moon.intensity * mk)); } U.uSunD.value.copy(el > -3 ? sunD : moonD); if (el <= -3 && mk < .001) U.uSunC.value.setScalar(0); if (U.uSunD.value.y < .015) { U.uSunD.value.y = .015; U.uSunD.value.normalize(); } st.el = el;
  }

  // ---------- 毎フレーム
  const P = V3(), P2 = V3(), sound = new Sound(); let shown = '', dist = 0;
  const gaze = () => { // 自動の視線
    const n = -P.z; if (st.leg > 0) { const g = legs[st.leg].id === 'air' ? [0, 20, 100] : legs[st.leg].id === 'bank' ? [-14, 44, 0] : [0, 24, 0]; return [Math.atan2(-(g[2] - P.z), g[0] - P.x), Math.atan2(g[1] - camera.position.y, Math.hypot(g[0] - P.x, g[2] - P.z))]; }
    if (n < -58) { const d = Math.hypot(P.x, P.z); return [Math.atan2(P.z, -P.x), Math.atan2(20 - camera.position.y, d)]; }
    at(0, st.s + .012, P2); const h = Math.atan2(-(P2.z - P.z), P2.x - P.x); if (P.y > 6 && Math.abs(P.x) < 6 && n < -30) return [90 * DEG, .55]; if (n > 36) return [115 * DEG, -.04]; if (P.x > 37) return [(1 - ss(-34, -12, n)) * h, .03]; return [h, .04]; };
  function update(dt) {
    st.t += dt; U.uTime.value = st.t; const L = legs[st.leg];
    if (st.started && !st.busy) {
      if (st.dwell > 0) st.dwell -= dt; const go = (st.walk && st.dwell <= 0) || st.key ? 1 : 0; st.v = damp(st.v, go * (st.key < 0 ? -1 : 1), 2.5, dt); const ds = st.v * st.speed * L.speed * dt, before = st.s; st.s = clamp(st.s + ds / L.len, 0, 1); dist += Math.abs(st.s - before) * L.len;
      if (st.walk && !st.free) for (const p of D.places) if (p.leg === st.leg && p.id !== 'gate' && before < p.at && st.s >= p.at) { st.dwell = 6; }
      if (st.s >= 1 && st.walk) { st.busy = true; fade(() => { enter((st.leg + 1) % legs.length, 0); }); }
    }
    const want = st.sky === 'auto' ? table(L.time, st.s) : +st.sky; st.time = st.jump ? want : damp(st.time, want, 1.4, dt); light(st.time);
    at(st.leg, st.s, P); const bob = L.id === 'boat' ? .07 * Math.sin(st.t * .9) : L.id === 'walk' ? .018 * Math.sin(dist * 8.7) * Math.abs(st.v) : 0; const eye = L.id === 'air' ? 0 : L.id === 'boat' ? 1.5 : 1.62;
    camera.position.set(P.x, P.y + eye + bob, P.z);
    if (!st.free) { const [y, p] = gaze(); if (st.jump) { st.ty = y; st.tp = p; } else { st.ty += wrap(y - st.ty) * (1 - Math.exp(-dt * .7)); st.tp = damp(st.tp, p, .7, dt); } }
    if (st.jump) { st.yaw = st.ty; st.pitch = st.tp; } st.yaw = damp(st.yaw, st.ty, 7, dt); st.pitch = damp(st.pitch, st.tp, 7, dt);
    if (!st.started) { camera.position.set(-1.5 + Math.sin(st.t * .05) * 1.0, 3.1, 173); const a = Math.atan2(173, 1.5), s = innerWidth > innerHeight ? 11 * DEG : 0; st.yaw = a + s; st.pitch = innerWidth > innerHeight ? .085 : .02; }
    camera.lookAt(camera.position.x + Math.cos(st.yaw) * Math.cos(st.pitch), camera.position.y + Math.sin(st.pitch), camera.position.z - Math.sin(st.yaw) * Math.cos(st.pitch));
    const fv = baseFov(); if (Math.abs(fv - camera.fov) > .02) { camera.fov = damp(camera.fov, fv, 8, dt); camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
    const n = -camera.position.z, inTank = Math.abs(camera.position.x) < 14.2 && Math.abs(n + 204) < 14.4; U.uMirY.value = n > 30 ? -7.6 : inTank ? 1.55 : -.06;
    for (const t of treeCells) { const d = camera.position.distanceTo(t.c), nr = L.id === 'air' ? Q.nearTrees * 2.6 : Q.nearTrees; t.lods[0].visible = d < nr; t.lods[1].visible = d >= nr && d < Q.farTrees; }
    sound.update(L.id === 'walk' ? dist : 0, L.id === 'walk' && n < -58 ? 1 - ss(3, 12, Math.abs(camera.position.x)) : 0, L.id === 'boat' ? 1 : L.id === 'bank' ? .5 : 0, U.uNight.value > .5 ? .05 : L.id === 'air' ? .3 : .9);
    st.jump = false; hud();
  }
  let forceShadow = true; const render = () => { renderer.info.reset(); shadows(forceShadow); forceShadow = false; mirror(); post.render(); };

  // ---------- 表示
  const ui = document.body, places = D.places, nav = $('#nav'), box2 = $('#place'); nav.style.gridTemplateColumns = `repeat(${places.length},1fr)`; nav.innerHTML = places.map(p => `<button data-id="${p.id}" aria-label="${p.name}"><i></i><span class="l">${p.name}</span><span class="s" aria-hidden="true">${p.short}</span></button>`).join(''); const btns = [...nav.children]; let hudT = -1, capT = 0;
  function hud() {
    if (st.t - hudT < .2 && hudT <= st.t) return; hudT = st.t; const m = Math.round((((st.time % 24) + 24) % 24) * 60); $('#clock').textContent = `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`; $('#far').textContent = Math.round(Math.max(0, Math.hypot(camera.position.x, camera.position.z) - 28));
    let cur = places[0]; for (const p of places) if (p.leg < st.leg || (p.leg === st.leg && st.s >= p.at - .02)) cur = p; const i = places.indexOf(cur), nx = places[i + 1]; btns.forEach((b, k) => b.classList.toggle('on', k === i)); const e = nx && nx.leg === cur.leg ? nx.at : 1; $('#fill').style.width = (i + clamp((st.s - cur.at) / Math.max(e - cur.at, .01), 0, 1) * (nx ? 1 : .5)) / (places.length - .5) * 100 + '%';
    if (st.started && cur.id !== shown) { shown = cur.id; box2.classList.remove('show'); setTimeout(() => { $('#pname').textContent = cur.name; $('#ptext').textContent = cur.text; box2.classList.add('show'); clearTimeout(capT); capT = setTimeout(() => box2.classList.remove('show'), 14000); }, 450); }
  }
  const fade = f => { $('#fade').classList.add('on'); setTimeout(() => { f(); setTimeout(() => $('#fade').classList.remove('on'), 160); }, 560); };
  function enter(leg, s, p) { st.leg = leg; st.s = s; st.busy = false; st.jump = true; st.free = false; st.v = 0; st.zoom = 1; st.dwell = p ? 4 : 0; forceShadow = true; if (p) { at(leg, s, tv); const e = tv.y + (legs[leg].id === 'air' ? 0 : 1.6); if (p.target) { const [x, n, h] = p.target; st.ty = Math.atan2(n + tv.z, x - tv.x); st.tp = Math.atan2(h - e, Math.hypot(x - tv.x, n + tv.z)); } else { st.ty = (90 + p.look[0]) * DEG; st.tp = p.look[1] * DEG; } st.yaw = st.ty; st.pitch = st.tp; } }
  function goto(id) { const p = places.find(p => p.id === id); enter(p.leg, p.at, p); shown = ''; const y = st.ty, t = st.tp; st.hold = [y, t]; }
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !st.busy) { st.busy = true; fade(() => { st.jump = false; goto(b.dataset.id); }); } });
  function begin() { if (st.started) return; sound.set(true); $('#snd').classList.add('on'); $('#snd').setAttribute('aria-pressed', 'true'); fade(start); }
  function start() { st.started = true; ui.classList.add('fly'); $('#title').inert = true; $('#hud').inert = false; goto('gate'); }
  $('#go').addEventListener('click', begin);
  const setWalk = v => { st.walk = v; $('#walk span').textContent = v ? 'とまる' : 'すすむ'; $('#walk').classList.toggle('stop', !v); }; $('#walk').addEventListener('click', () => { setWalk(!st.walk); st.dwell = 0; });
  $('#snd').addEventListener('click', () => { sound.set(!sound.on); $('#snd').classList.toggle('on', sound.on); $('#snd').setAttribute('aria-pressed', sound.on); }); $('#hide').addEventListener('click', () => ui.classList.add('clean')); $('#full').addEventListener('click', () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => { }); });
  $('#spd').addEventListener('click', () => { const i = (D.speeds.indexOf(st.speed) + 1) % 3; st.speed = D.speeds[i]; $('#spd span').textContent = ['歩み ゆっくり', '歩み ふつう', '歩み はやい'][i]; }); $('#skysel').addEventListener('change', e => { st.sky = e.target.value; });
  const touches = new Map();
  canvas.addEventListener('pointerdown', e => { ui.classList.remove('clean'); touches.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); $('#tip').classList.add('gone'); });
  canvas.addEventListener('pointermove', e => { if (!touches.has(e.pointerId)) return; const o = touches.get(e.pointerId); if (touches.size === 2) { const q = [...touches].find(([k]) => k !== e.pointerId)[1]; st.zoom = clamp(st.zoom * Math.hypot(e.clientX - q[0], e.clientY - q[1]) / Math.max(Math.hypot(o[0] - q[0], o[1] - q[1]), 1), .8, 5); } else if (st.started) { const k = .0034 / st.zoom * (innerWidth < 700 ? 1.3 : 1); st.ty += (e.clientX - o[0]) * k; st.tp = clamp(st.tp + (e.clientY - o[1]) * k, -1.3, 1.45); st.free = true; } touches.set(e.pointerId, [e.clientX, e.clientY]); });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, e => touches.delete(e.pointerId)); canvas.addEventListener('wheel', e => { e.preventDefault(); st.zoom = clamp(st.zoom * Math.exp(-e.deltaY * .0012), .8, 5); }, { passive: false }); canvas.addEventListener('dblclick', () => { st.free = false; st.zoom = 1; });
  addEventListener('keydown', e => { if (!st.started || e.target.matches('button,select,a')) return; if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { st.key = e.key === 'ArrowUp' ? 1 : -1; st.dwell = 0; e.preventDefault(); } if (e.code === 'Space') { setWalk(!st.walk); e.preventDefault(); } if (e.key === 'ArrowLeft') { st.ty += .12; st.free = true; } if (e.key === 'ArrowRight') { st.ty -= .12; st.free = true; } if (e.key === 'Escape') ui.classList.remove('clean'); }); addEventListener('keyup', e => { if (/ArrowUp|ArrowDown/.test(e.key)) st.key = 0; });

  // ---------- 準備と実行
  async function warmUp() { const back = []; scene.traverse(o => { if (o.isMesh) { back.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } }); render(); for (const [o, v, f] of back) { o.visible = v; o.frustumCulled = f; } const g = renderer.getContext(); renderer.setRenderTarget(null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); forceShadow = true; }
  let last = 0, manual = params.has('test'), win = [], skip = T.settleFrames, eased = false, before = null;
  function setDpr(v) { dpr = v; size(); skip = T.settleFrames; win = []; try { localStorage.setItem(KEY, dpr.toFixed(3)); } catch { } }
  function tune(ms) { // 重さに合わせて解像度を選ぶ。下げても速くならなければ戻す
    if (ms > 400 || eased) return; if (skip-- > 0) return; skip = 0; win.push(ms); if (win.length < T.window) return; const m = win.sort((a, b) => a - b)[win.length >> 1]; win = [];
    if (before) { const b = before; before = null; if (m > b.m * T.gain) { eased = true; setDpr(b.dpr); return; } } const heavy = m > T.heavyMs, floor = heavy ? T.minDpr : T.easeDpr; if (m <= T.smoothMs || dpr - floor < .02) return; before = { dpr, m }; setDpr(Math.max(floor, dpr * (heavy ? Math.max(.6, Math.sqrt(T.targetMs / m)) : .85))); }
  function loop(now) { if (!manual) requestAnimationFrame(loop); const raw = now - last; last = now; update(Math.min(raw / 1000, .1)); render(); tune(raw); }
  document.addEventListener('visibilitychange', () => { last = performance.now(); if (sound.ctx) document.hidden ? sound.ctx.suspend() : sound.on && sound.ctx.resume(); });
  st.time = 6.75; st.sky = 'auto'; const title = table; light(6.75); legs[0].timeTitle = 6.75; update(.016); await warmUp(); render(); ui.classList.add('ready'); $('#hud').inert = true; if (matchMedia('(pointer:coarse)').matches) $('#tip').textContent = 'なぞって見まわす・つまんで拡大';
  window.__taj = { ready: true, renderer, scene, camera, state: st, legs, places, begin, start, goto, light, pause() { manual = true; }, advance(s) { for (let i = 0; i < Math.ceil(s / .05); i++) update(.05); }, render, U, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: renderer.info.memory.textures }) };
  if (!manual) requestAnimationFrame(t => { last = t; loop(t); });
}
boot().catch(e => { console.error(e); $('#load').textContent = '読み込みに失敗しました。通信を確かめて、もう一度開いてください。'; });
