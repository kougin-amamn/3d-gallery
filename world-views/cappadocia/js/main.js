import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as S from './shaders.js';
import { createPost } from './post.js';
import { Sound } from './audio.js';

const $ = s => document.querySelector(s), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const params = new URLSearchParams(location.search);
const table = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return lerp(T[i - 1][1], T[i][1], (x - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T[T.length - 1][1]; };

async function boot() {
  const D = await (await fetch('data/scene.json')).json();
  const mobile = params.get('q') ? params.get('q') === 'mobile' : (matchMedia('(pointer:coarse)').matches || innerWidth < 700);
  const Q = mobile ? D.quality.mobile : D.quality.high;
  if (location.pathname.includes('/world-views/')) $('#back').hidden = false; // 一覧の中で開いたときだけ
  const canvas = $('#view');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
  catch (e) { $('#load').textContent = 'この端末では3D表示(WebGL)を使えないようです。'; return; }
  let dpr = Math.min(devicePixelRatio || 1, Q.maxDpr);
  if (!params.has('test')) try { const v = +localStorage.getItem('cappadocia-dpr'); if (v >= D.tuning.minDpr) dpr = Math.min(dpr, v); } catch { }
  renderer.setPixelRatio(dpr); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(64, 1, .08, 40000);

  // ---------- 読み込み
  let done = 0; const total = 13, step = p => p.then(v => { done++; const k = Math.round(done / total * 100); $('#bar').style.width = k + '%'; $('#pct').textContent = k + '%'; return v; });
  const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder); const tl = new THREE.TextureLoader();
  const glb = f => step(gl.loadAsync('assets/' + f)), tex = (f, srgb, rep) => step(tl.loadAsync('assets/' + f).then(t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = mobile ? 4 : 12; return t; }));
  const img = f => step(new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = 'assets/' + f; }));
  const x = Q.suffix;
  const [gTer, gRock, gTree, gBal, tAlb, tL1, tL2, tDet, tWick, iPat, iH, trees] = await Promise.all([
    glb(`terrain${x}.glb`), glb('rocks.glb'), glb('trees.glb'), glb('balloon.glb'), tex(`albedo${x}.jpg`, true), tex(`light1${x}.jpg`), tex(`light2${x}.jpg`),
    tex('detail.png', false, true), tex('wicker.jpg', true, true), img('envelopes.webp'), img('height.png'), step(fetch('data/trees.json').then(r => r.json()))]);
  const pix = i => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
  const nPat = 12, pd = pix(iPat), tPat = new THREE.DataArrayTexture(new Uint8Array(pd.buffer), iPat.width, iPat.height / nPat, nPat);
  tPat.generateMipmaps = true; tPat.minFilter = THREE.LinearMipmapLinearFilter; tPat.magFilter = THREE.LinearFilter; tPat.wrapS = THREE.RepeatWrapping; tPat.anisotropy = 4; tPat.needsUpdate = true;
  const hd = pix(iH), HN = iH.width, SZ = D.world.size;
  const hAt = (i, j) => { const k = (clamp(j, 0, HN - 1) * HN + clamp(i, 0, HN - 1)) * 4; return (hd[k] * 256 + hd[k + 1]) / 65535 * D.world.heightRange + D.world.heightMin; };
  const ground = (X, Z) => { const u = (X / SZ + .5) * HN - .5, v = (Z / SZ + .5) * HN - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return lerp(lerp(hAt(i, j), hAt(i + 1, j), a), lerp(hAt(i, j + 1), hAt(i + 1, j + 1), a), b); };

  // ---------- 共通の光
  const C3 = () => ({ value: new THREE.Color() });
  const U = { uZen: C3(), uMid: C3(), uHor: C3(), uGlow: C3(), uAmb: C3(), uSunC: C3(), uSunD: { value: new THREE.Vector3(1, 0, 0) }, uSunW: { value: new THREE.Vector4() }, uHaze: { value: 1 }, uMist: { value: 1 }, uTime: { value: 0 }, uGlowK: { value: 1 }, uDet: { value: tDet }, uAlb: { value: tAlb }, uL1: { value: tL1 }, uL2: { value: tL2 }, uLamp: { value: 0 }, uDisc: { value: 1 }, uPat: { value: tPat }, uWick: { value: tWick }, uFire: { value: 0 }, uOwn: { value: new THREE.Vector4(D.balloons.own, 0, 0, 0) }, uOwnF: { value: 0 } };
  const mat = (v, f, o = {}, u = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...u }, vertexShader: v, fragmentShader: f, ...o });
  const DS = THREE.DoubleSide;
  const mTer = mat(S.terrainV, S.terrainF), mRock = mat(S.rockV, S.rockF, { side: DS }), mFar = mat(S.farV, S.farF), mTree = mat(S.treeV, S.treeF);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat(S.skyV, S.skyF, { side: THREE.BackSide, depthWrite: false })); sky.frustumCulled = false; sky.renderOrder = 5; scene.add(sky);

  gTer.scene.traverse(o => { if (o.isMesh) { o.material = mTer; } }); scene.add(gTer.scene);
  gRock.scene.traverse(o => { if (!o.isMesh) return; if (o.name === 'far') { o.geometry.computeVertexNormals(); o.material = mFar; o.renderOrder = 3; } else o.material = mRock; }); scene.add(gRock.scene);

  // ---------- 木(350m 角ごとにまとめ、近くだけ細かい形)
  const tg = n => { const m = gTree.scene.getObjectByName(n), g = m.geometry.clone(); m.updateMatrixWorld(); const p = g.attributes.position, f = new Float32Array(p.count * 3), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(f, i * 3); } g.setAttribute('position', new THREE.BufferAttribute(f, 3)); g.computeVertexNormals(); return g; };
  const TG = [['bush', 'bush_lo'], ['poplar', 'poplar_lo'], ['bush', 'bush_lo']].map(a => a.map(tg)), cells = new Map(), M4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V3 = (a, b, c) => new THREE.Vector3(a, b, c);
  for (const t of trees) { const k = Math.floor((t[0] + 1400) / 350) + '_' + Math.floor((t[2] + 1400) / 350) + '_' + t[4]; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(t); }
  const treeCells = [];
  for (const [k, L] of cells) {
    const kind = +k.split('_')[2], c = V3(0, 0, 0); L.forEach(t => c.add(V3(t[0], t[1], t[2]))); c.divideScalar(L.length);
    const lods = TG[kind].map(g0 => { const g = new THREE.InstancedBufferGeometry(); for (const n of ['position', 'normal']) g.setAttribute(n, g0.attributes[n]); g.setIndex(g0.index); const m = new THREE.InstancedMesh(g, mTree, L.length), it = new Float32Array(L.length * 2); L.forEach((t, i) => { M4.compose(V3(t[0], t[1], t[2]), q4.setFromAxisAngle(UP, t[5]), V3(t[3], t[3] * (.85 + t[6] * .3), t[3])); m.setMatrixAt(i, M4); it[i * 2] = kind; it[i * 2 + 1] = t[6]; }); g.setAttribute('iT', new THREE.InstancedBufferAttribute(it, 2)); m.computeBoundingSphere(); m.visible = false; scene.add(m); return m; });
    treeCells.push({ c, lods });
  }

  // ---------- 飛行ルート
  const R = D.flight, cp = R.route.map(p => { const X = p.x, Z = -p.y; return V3(X, ground(X, Z) + p.above, Z); });
  const curve = new THREE.CatmullRomCurve3(cp, true, 'centripetal'), NS = 900, pts = curve.getSpacedPoints(NS).slice(0, NS), len = curve.getLength();
  let ys = pts.map(p => p.y); const gs = pts.map(p => { let m = -1e9; for (let a = 0; a < 8; a++) for (const r of [0, 12, 24]) m = Math.max(m, ground(p.x + Math.cos(a * .785) * r, p.z + Math.sin(a * .785) * r)); return m; });
  const need = gs.map((g, i) => { let m = -1e9; for (let k = -6; k <= 6; k++) m = Math.max(m, gs[(i + k + NS) % NS]); return m + (i < 16 || i > NS - 8 ? 2 : R.minClearance + 6); });
  ys = ys.map((y, i) => Math.max(y, need[i])); for (let r = 0; r < 50; r++) ys = ys.map((y, i) => (ys[(i + NS - 1) % NS] + y * 2 + ys[(i + 1) % NS]) / 4);
  ys = ys.map((y, i) => i < 9 ? gs[i] + 1.2 + i * i * .35 : y);
  const at = (p, out) => { const f = ((p % 1) + 1) % 1 * NS, i = Math.floor(f), t = f - i, a = pts[i % NS], b = pts[(i + 1) % NS]; return out.set(lerp(a.x, b.x, t), lerp(ys[i % NS], ys[(i + 1) % NS], t), lerp(a.z, b.z, t)); };

  // ---------- 自分の気球
  const own = new THREE.Group(), g = n => gBal.scene.getObjectByName(n); scene.add(own);
  const take = (n, m) => { const o = g(n); o.updateMatrixWorld(); const r = new THREE.Mesh(o.geometry, m); r.applyMatrix4(o.matrixWorld); return r; };
  const ownB = take('own_basket', mat(S.bskV, S.bskF, { side: DS }, { uIsOwn: { value: 1 } })), ownE = take('own_env', mat(S.envV, S.envF, { side: DS }, { uIsOwn: { value: 1 } }));
  own.add(ownB, ownE);
  const fg = new THREE.PlaneGeometry(1, 1); fg.translate(0, .5, 0);
  const fMat = own => mat(S.flameV, S.flameF, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: DS });
  const flames = [[-.2, -.24], [.2, -.24], [-.2, .24], [.2, .24]].map(([a, b], i) => { const p = fg.clone(); p.scale(.95, 3.3, 1); p.translate(0, 0, i * .37); const m = new THREE.Mesh(p, fMat(true)); m.position.set(a, 2.6, b); m.frustumCulled = false; m.renderOrder = 9; own.add(m); return m; });

  // ---------- ほかの気球
  const B = D.balloons; let seed = B.seed; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list = [], start = at(.004, V3(0, 0, 0)).clone();
  const farFromRoute = (X, Z, Y, r) => pts.every((p, i) => (p.x - X) ** 2 + (p.z - Z) ** 2 > r * r || Math.abs(ys[i] - Y) > 60);
  for (let tries = 0; list.length < B.count && tries < 6000; tries++) {
    const L = list.length < B.launchCount; let X, Z, alt;
    if (L) { const a = rnd() * 6.283, r = 48 + rnd() * 250; X = start.x + Math.cos(a) * r; Z = start.z + Math.sin(a) * r; alt = 40 + rnd() * 190; if (Math.abs(ground(X, Z) - start.y) > 10) continue; }
    else { const p = pts[Math.floor(rnd() * NS)], a = rnd() * 6.283, r = 85 + rnd() ** 1.5 * 620; X = p.x + Math.cos(a) * r; Z = p.z + Math.sin(a) * r; alt = 30 + rnd() ** 1.6 * 330; if (Math.abs(X) > 1340 || Math.abs(Z) > 1340) continue; }
    const gy = ground(X, Z); if (!farFromRoute(X, Z, gy + alt, L ? 38 : 62)) continue;
    if (list.some(b => (b.x - X) ** 2 + (b.z - Z) ** 2 < (L ? 1100 : 1700))) continue;
    list.push({ x: X, z: Z, g: gy, alt, L, pat: Math.floor(rnd() * nPat), ph: rnd() * 100, t0: L ? .006 + rnd() * .075 : -1 + rnd() * .0, s: .86 + rnd() * .28, y: 0, glow: 0, rot: rnd() * 6.28 });
  }
  const inst = (geo, m, n) => { const G = new THREE.InstancedBufferGeometry(); for (const k in geo.attributes) G.setAttribute(k, geo.attributes[k]); G.setIndex(geo.index); const iB = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); iB.setUsage(THREE.DynamicDrawUsage); G.setAttribute('iB', iB); const r = new THREE.InstancedMesh(G, m, n); r.frustumCulled = false; r.instanceMatrix.setUsage(THREE.DynamicDrawUsage); r.iB = iB; r.base = null; scene.add(r); return r; };
  const nB = list.length, mEnv = mat(S.envV, S.envF, { side: DS }, { uIsOwn: { value: 0 } }), mBsk = mat(S.bskV, S.bskF, { side: DS }, { uIsOwn: { value: 0 } });
  const base = n => { const o = g(n); o.updateMatrixWorld(); return o.matrixWorld.clone(); };
  const iEnv = inst(g('env').geometry, mEnv, nB), iLo = inst(g('env_lo').geometry, mEnv, nB), iBsk = inst(g('basket').geometry, mBsk, nB); iEnv.base = base('env'); iLo.base = base('env_lo'); iBsk.base = base('basket');
  const fg2 = fg.clone(); fg2.scale(1.5, 4.2, 1); const iFl = inst(fg2, fMat(false), nB); const iF = new THREE.InstancedBufferAttribute(new Float32Array(nB * 2), 2); iFl.geometry.setAttribute('iF', iF); iFl.renderOrder = 9;

  // ---------- 画面効果
  const post = createPost(renderer, scene, camera, { msaa: Q.msaa, bloomScale: Q.bloom });
  function size() { const w = innerWidth, h = innerHeight; camera.aspect = w / h; camera.fov = baseFov(); camera.updateProjectionMatrix(); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w * dpr, h * dpr); }
  const st = { prog: .004, lap: 0, speed: R.speed, off: 0, voff: 0, fire: 0, autoFire: 0, burn: false, vent: false, yaw: 0, pitch: -.03, ty: 0, tp: -.03, free: false, idle: 99, outside: false, started: false, paused: false, sky: 'auto', el: -5.5, zoom: 1, basketYaw: 0, t: 0, place: null, orbit: .6, orbitP: .12 };
  const baseFov = () => (innerWidth / innerHeight < .8 ? 78 : innerWidth / innerHeight < 1.3 ? 70 : 62) / st.zoom;
  addEventListener('resize', size); size();

  // ---------- 空の色
  const K = D.sky.map(k => ({ ...k, c: Object.fromEntries(['zenith', 'mid', 'horizon', 'glow', 'ambient', 'sun'].map(n => [n, new THREE.Color(k[n])])) }));
  function light(el) {
    let i = 0; while (i < K.length - 2 && el > K[i + 1].el) i++; const a = K[i], b = K[i + 1], t = clamp((el - a.el) / (b.el - a.el), 0, 1), mx = (n, o) => o.value.copy(a.c[n]).lerp(b.c[n], t), n = k => lerp(a[k], b[k], t);
    mx('zenith', U.uZen); mx('mid', U.uMid); mx('horizon', U.uHor); mx('glow', U.uGlow); mx('ambient', U.uAmb); U.uAmb.value.multiplyScalar(n('amb')); mx('sun', U.uSunC); U.uSunC.value.multiplyScalar(n('sunI'));
    U.uHaze.value = n('haze'); U.uMist.value = n('mist'); renderer.toneMappingExposure = n('exposure'); U.uGlowK.value = ss(-9, -1, el) * lerp(1, .55, ss(8, 30, el)); U.uDisc.value = ss(-.8, .4, el); U.uLamp.value = 1.6 * (1 - ss(-1, 6, el));
    const E = D.sun.bakedElevations, w = [0, 0, 0, 0]; if (el <= E[0]) w[0] = ss(0, 5, el); else for (let k = 0; k < 3; k++) if (el <= E[k + 1] || k === 2) { const f = clamp((el - E[k]) / (E[k + 1] - E[k]), 0, 1); w[k] = 1 - f; w[k + 1] = f; break; }
    U.uSunW.value.set(...w); const az = table(D.sun.azimuth, el) * Math.PI / 180, e = el * Math.PI / 180; U.uSunD.value.set(Math.cos(e) * Math.cos(az), Math.sin(e), -Math.cos(e) * Math.sin(az));
  }

  // ---------- 毎フレーム
  const P = V3(0, 0, 0), P2 = V3(0, 0, 0), tmp = V3(0, 0, 0), E3 = new THREE.Euler(), sound = new Sound(), mI = new THREE.Matrix4();
  let clear = 0, head = 0;
  const elAuto = () => st.lap > 0 ? 28 : table(D.sun.timeline, st.prog);
  function update(dt) {
    st.t += dt; U.uTime.value = st.t;
    if (st.started && !st.paused) { const v = st.speed * ss(0, .012, st.prog + (st.lap ? 1 : 0)) + .7; st.prog += v * dt / len; if (st.prog >= 1) { st.prog -= 1; st.lap++; st.prog = Math.max(st.prog, .02); } }
    const want = st.sky === 'auto' ? elAuto() : +st.sky; st.el = Math.abs(want - st.el) > .02 ? damp(st.el, want, st.jump ? 99 : 1.1, dt) : want; light(st.el);
    // 高さ:バーナーで上がり、放っておくと元の風に戻る
    at(st.prog, P); at(st.prog + .004, P2); const climb = (P2.y - P.y) / (.004 * len) * st.speed;
    const acc = (st.burn ? 5.2 : 0) - (st.vent ? 5.2 : 0); st.voff = damp(st.voff, acc, .55, dt); if (!st.burn && !st.vent) st.off *= Math.exp(-dt * .018); st.off += st.voff * dt;
    clear = ground(P.x, P.z); const gmax = Math.max(clear, ground(P2.x, P2.z), ground(P.x + 14, P.z), ground(P.x - 14, P.z), ground(P.x, P.z + 14), ground(P.x, P.z - 14));
    let y = P.y + st.off; if (st.started && st.prog > .02) { const lo = gmax + R.minClearance * ss(.012, .035, st.prog + st.lap); if (y < lo) { st.off += lo - y; st.voff = Math.max(st.voff, 0); y = lo; } } if (y > R.maxAltitude) { st.off -= y - R.maxAltitude; y = R.maxAltitude; }
    own.position.set(P.x, own.userData.y === undefined || st.jump ? y : damp(own.userData.y, y, 2.2, dt), P.z); own.userData.y = own.position.y;
    const cyc = (st.t + 3) % 15; st.autoFire = !st.vent && (cyc < 2.1 || (climb > 1.2 && cyc > 6 && cyc < 8.6)) ? 1 : 0; const fw = st.burn || (st.autoFire && st.started) || (!st.started && cyc < 4) ? 1 : 0; st.fire = damp(st.fire, fw, fw ? 9 : 6, dt);
    const fl = st.fire * (.88 + .12 * Math.sin(st.t * 31) * Math.sin(st.t * 17)); U.uFire.value = fl; U.uOwnF.value = fl; const night = 1 - ss(-2, 9, st.el); U.uOwn.value.y = fl * (.35 + .75 * night) + .10 * night; flames.forEach(f => f.visible = st.fire > .02);
    head = Math.atan2(-(P2.z - P.z), P2.x - P.x);
    if (!st.basketInit || st.jump) { st.basketYaw = st.started ? st.yaw + .12 : head; st.basketInit = 1; } let dh = head - st.basketYaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); if (!st.free) st.basketYaw += dh * (1 - Math.exp(-dt * .12));
    // かごの長い辺(-z)を進む向きへ
    own.rotation.set(Math.sin(st.t * .43) * .006, st.basketYaw - Math.PI / 2, Math.sin(st.t * .31 + 1) * .007);
    own.updateMatrixWorld();
    // 視線
    st.idle += dt; if (st.started && !st.free && !st.outside) { let d = head - st.ty; d = Math.atan2(Math.sin(d), Math.cos(d)); st.ty += d * (1 - Math.exp(-dt * .25)); st.tp = damp(st.tp, -.13, .2, dt); }
    st.yaw = damp(st.yaw, st.ty, 7, dt); st.pitch = damp(st.pitch, st.tp, 7, dt);
    const dir = tmp.set(Math.cos(st.yaw) * Math.cos(st.pitch), Math.sin(st.pitch), -Math.sin(st.yaw) * Math.cos(st.pitch));
    if (st.outside || !st.started) {
      const o = !st.started, r = (o ? 60 : 62) / Math.min(st.zoom, 2), a = o ? 3.05 + Math.sin(st.t * .03) * .22 : st.yaw + Math.PI, p = o ? .02 : clamp(-st.pitch + .02, -.5, 1.3), cy = own.position.y + (o ? 15 : 14);
      camera.position.set(own.position.x + Math.cos(a) * Math.cos(p) * r, cy + Math.sin(p) * r, own.position.z - Math.sin(a) * Math.cos(p) * r); const gy = ground(camera.position.x, camera.position.z) + 3; if (camera.position.y < gy) camera.position.y = gy;
      const side = o && innerWidth > innerHeight ? 15 : 0; camera.lookAt(own.position.x + Math.sin(a) * side, cy + (o ? (innerWidth > innerHeight ? 3 : -9) : 0), own.position.z + Math.cos(a) * side);
    } else {
      // 見ている向きの縁へ少し寄る
      const rel = st.yaw - st.basketYaw, lx = -Math.sin(rel), lz = -Math.cos(rel); // かごの中の向き
      const ex = clamp(.44 + lx * .16, .26, .64), ez = clamp(-1.28 + lz * .22, -1.6, -1.0), ey = 1.64 + .012 * Math.sin(st.t * .9);
      camera.position.set(ex, ey, ez).applyMatrix4(own.matrixWorld); camera.lookAt(camera.position.x + dir.x, camera.position.y + dir.y, camera.position.z + dir.z);
    }
    const fv = baseFov(); if (Math.abs(fv - camera.fov) > .02) { camera.fov = damp(camera.fov, fv, 8, dt); camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    // ほかの気球
    let a = 0, b = 0, c = 0; const pr = st.prog + st.lap;
    for (const o of list) {
      const up = o.L ? ss(o.t0, o.t0 + .075, pr) : ss(-6.2, -1.5, st.el + (o.ph % 3) - 1.2), bob = Math.sin(st.t * .05 + o.ph) * 9 * up, dr = up * 26;
      const X = o.x + Math.sin(st.t * .011 + o.ph) * dr, Z = o.z + Math.cos(st.t * .009 + o.ph * 1.7) * dr, Y = o.g + .3 + Math.max(0, o.alt * up + bob);
      const f = (st.t * .11 + o.ph) % 1, on = f < (up < .95 ? .42 : .15 + .12 * night) ? 1 : 0; o.fire = damp(o.fire || 0, on, 7, dt); const glow = o.fire * (.45 + .75 * night) + .13 * night;
      M4.compose(tmp.set(X, Y, Z), q4.setFromEuler(E3.set(Math.sin(st.t * .3 + o.ph) * .012, o.rot + st.t * .006, 0)), P2.setScalar(o.s)); const d = camera.position.distanceTo(tmp); const m = d < Q.nearBalloon ? iEnv : iLo, k = d < Q.nearBalloon ? a++ : b++;
      m.setMatrixAt(k, mI.multiplyMatrices(M4, m.base)); m.iB.setXYZW(k, o.pat, glow, 0, 0);
      if (d < 1300) { iBsk.setMatrixAt(c, mI.multiplyMatrices(M4, iBsk.base)); if (o.fire > .02) { } M4.elements[13] += 2.8 * o.s; iFl.setMatrixAt(c, M4); iF.setXY(c, o.fire, o.ph % 7); c++; }
    }
    iEnv.count = a; iLo.count = b; iBsk.count = c; iFl.count = c; for (const m of [iEnv, iLo, iBsk, iFl]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; } iEnv.iB.needsUpdate = iLo.iB.needsUpdate = iF.needsUpdate = true;
    for (const t of treeCells) { const d = camera.position.distanceTo(t.c); t.lods[0].visible = d < Q.nearTrees; t.lods[1].visible = d >= Q.nearTrees && d < Q.farTrees; }
    st.jump = false; clear = own.position.y - clear; sound.update(st.fire, clear); hud();
  }
  const render = () => { renderer.info.reset(); post.render(); };

  // ---------- 表示
  const ui = document.body, places = D.places, elp = { name: $('#pname'), text: $('#ptext'), box: $('#place') }; let shown = '', hudT = 0;
  const nav = $('#nav'); nav.innerHTML = places.map(p => `<button data-id="${p.id}" aria-label="${p.name}"><i></i><span class="l">${p.name}</span><span class="s" aria-hidden="true">${p.short}</span></button>`).join(''); const btns = [...nav.children];
  function hud() {
    if (st.t - hudT < .2 && hudT <= st.t) return; hudT = st.t; const m = Math.round(table(D.sun.clock, Math.max(st.el, -5.5)));
    $('#clock').textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; $('#alt').textContent = Math.round(own.position.y + D.world.seaLevelOffset).toLocaleString('ja-JP'); $('#agl').textContent = Math.max(0, Math.round(clear - 1));
    let cur = places[0]; for (const p of places) if (st.prog >= p.at - .012) cur = p; const next = places[places.indexOf(cur) + 1]; btns.forEach((b, i) => b.classList.toggle('on', places[i] === cur));
    $('#fill').style.width = (places.indexOf(cur) + (next ? clamp((st.prog - cur.at) / (next.at - cur.at), 0, 1) : clamp((st.prog - cur.at) / (1 - cur.at), 0, 1) * .5)) / (places.length - .5 + .0) * 100 + '%';
    if (st.started && cur.id !== shown) { shown = cur.id; elp.box.classList.remove('show'); setTimeout(() => { elp.name.textContent = cur.name; elp.text.textContent = cur.text; elp.box.classList.add('show'); clearTimeout(elp.t); elp.t = setTimeout(() => elp.box.classList.remove('show'), 13000); }, 500); }
    ui.classList.toggle('firing', st.fire > .3);
  }
  const fade = f => { $('#fade').classList.add('on'); setTimeout(() => { f(); setTimeout(() => $('#fade').classList.remove('on'), 120); }, 520); };
  function goto(id) { const p = places.find(p => p.id === id); st.prog = p.at; st.lap = 0; st.off = st.voff = 0; st.jump = true; at(p.at, P2); st.yaw = st.ty = p.target ? Math.atan2(p.target[1] + P2.z, p.target[0] - P2.x) : p.look[0] * Math.PI / 180; st.pitch = st.tp = (p.target ? p.pitch : p.look[1]) * Math.PI / 180; st.free = id !== 'love' && id !== 'launch'; st.idle = 0; shown = ''; }
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b) fade(() => goto(b.dataset.id)); });
  function begin() { if (st.started) return; sound.set(true); $('#snd').classList.add('on'); $('#snd').setAttribute('aria-pressed', 'true'); fade(() => { st.started = true; st.jump = true; ui.classList.add('fly'); goto('launch'); at(.01, P2); st.yaw = st.ty = 22 * Math.PI / 180; $('#title').inert = true; $('#hud').inert = false; }); }
  $('#go').addEventListener('click', begin);
  const hold = (el, k) => { const on = e => { e.preventDefault(); st[k] = true; el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch { } }, off = () => { st[k] = false; el.classList.remove('on'); }; el.addEventListener('pointerdown', on); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) el.addEventListener(n, off); el.addEventListener('contextmenu', e => e.preventDefault()); el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { st[k] = true; el.classList.add('on'); e.preventDefault(); } }); el.addEventListener('keyup', off); };
  hold($('#burn'), 'burn'); hold($('#vent'), 'vent');
  const tog = (id, f) => $(id).addEventListener('click', () => { const v = f(); $(id).classList.toggle('on', v); $(id).setAttribute('aria-pressed', v); });
  tog('#snd', () => { sound.set(!sound.on); return sound.on; }); tog('#out', () => { st.outside = !st.outside; st.free = true; st.zoom = 1; $('#out span').textContent = st.outside ? 'かごに戻る' : '外から見る'; if (st.outside) { st.tp = -.12; } return st.outside; });
  tog('#hide', () => { ui.classList.add('clean'); return false; }); $('#full').addEventListener('click', () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => { }); });
  $('#spd').addEventListener('click', () => { const i = (R.speeds.indexOf(st.speed) + 1) % 3; st.speed = R.speeds[i]; $('#spd span').textContent = ['風 ゆっくり', '風 ふつう', '風 はやい'][i]; });
  $('#skysel').addEventListener('change', e => { st.sky = e.target.value; });
  let drag = null, touches = new Map();
  canvas.addEventListener('pointerdown', e => { if (ui.classList.contains('clean')) ui.classList.remove('clean'); touches.set(e.pointerId, [e.clientX, e.clientY]); drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); $('#tip').classList.add('gone'); });
  canvas.addEventListener('pointermove', e => { if (!touches.has(e.pointerId)) return; const old = touches.get(e.pointerId); if (touches.size === 2) { const o = [...touches].find(([k]) => k !== e.pointerId)[1], d0 = Math.hypot(old[0] - o[0], old[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]); st.zoom = clamp(st.zoom * d1 / Math.max(d0, 1), .8, 4); } else if (st.started) { const k = .0036 / st.zoom * (innerWidth < 700 ? 1.3 : 1); st.ty += (e.clientX - old[0]) * k; st.tp = clamp(st.tp + (e.clientY - old[1]) * k, -1.35, 1.45); st.free = true; st.idle = 0; } touches.set(e.pointerId, [e.clientX, e.clientY]); });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, e => touches.delete(e.pointerId));
  canvas.addEventListener('wheel', e => { e.preventDefault(); st.zoom = clamp(st.zoom * Math.exp(-e.deltaY * .0012), .8, 4); }, { passive: false });
  canvas.addEventListener('dblclick', () => { st.free = false; st.zoom = 1; });
  addEventListener('keydown', e => { if (!st.started || e.target.matches('button,select')) return; if (e.code === 'Space' || e.key === 'ArrowUp') { st.burn = true; $('#burn').classList.add('on'); e.preventDefault(); } if (e.key === 'ArrowDown') { st.vent = true; $('#vent').classList.add('on'); e.preventDefault(); } if (e.key === 'ArrowLeft') { st.ty += .12; st.free = true; } if (e.key === 'ArrowRight') { st.ty -= .12; st.free = true; } if (e.key === 'Escape') ui.classList.remove('clean'); });
  addEventListener('keyup', e => { if (e.code === 'Space' || e.key === 'ArrowUp') { st.burn = false; $('#burn').classList.remove('on'); } if (e.key === 'ArrowDown') { st.vent = false; $('#vent').classList.remove('on'); } });

  // ---------- 準備:全部の形・素材・画像を先に1回描いて、飛びはじめてからの引っかかりをなくす
  async function warmUp() {
    const back = []; scene.traverse(o => { if (o.isMesh) { back.push([o, o.visible, o.frustumCulled, o.count]); o.visible = true; o.frustumCulled = false; if (o.isInstancedMesh && o.count === 0) o.count = 1; } });
    render(); for (const [o, v, f, n] of back) { o.visible = v; o.frustumCulled = f; if (o.isInstancedMesh) o.count = n; }
    const g = renderer.getContext(), px = new Uint8Array(4); renderer.setRenderTarget(null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); // 描き終わるまで待つ
  }
  // ---------- 実行(重さに合わせて解像度を選ぶ。タイトル画面のうちに決め、次に開いたときも使う)
  const T = D.tuning, KEY = 'cappadocia-dpr'; let last = 0, manual = params.has('test'), win = [], skip = T.settleFrames, eased = false;
  function setDpr(v) { dpr = v; size(); skip = T.settleFrames; win = []; try { localStorage.setItem(KEY, dpr.toFixed(3)); } catch { } }
  let before = null; // 下げる前の値。下げても速くならなければ戻す(表示側の上限で遅いだけのとき、画質だけ落とさないため)
  function tune(ms) {
    if (ms > 400 || eased) return; if (skip-- > 0) return; skip = 0; win.push(ms); if (win.length < T.window) return;
    const m = win.sort((a, b) => a - b)[win.length >> 1]; win = [];
    if (before) { const b = before; before = null; if (m > b.m * T.gain) { eased = true; setDpr(b.dpr); return; } }
    const heavy = m > T.heavyMs, floor = heavy ? T.minDpr : T.easeDpr; if (m <= T.smoothMs || dpr - floor < .02) return;
    before = { dpr, m }; setDpr(Math.max(floor, dpr * (heavy ? Math.max(.6, Math.sqrt(T.targetMs / m)) : .85)));
  }
  function loop(now) { if (!manual) requestAnimationFrame(loop); const raw = now - last; last = now; update(Math.min(raw / 1000, .1)); render(); tune(raw); }
  document.addEventListener('visibilitychange', () => { last = performance.now(); if (sound.ctx) document.hidden ? sound.ctx.suspend() : sound.on && sound.ctx.resume(); });
  light(st.el); st.jump = true; update(.016); await warmUp(); st.jump = true; update(.016); render(); ui.classList.add('ready'); $('#hud').inert = true;
  if (matchMedia('(pointer:coarse)').matches) $('#tip').textContent = 'なぞって見まわす・つまんで拡大';
  window.__cappadocia = { ready: true, renderer, scene, camera, state: st, list, len, begin, goto, start() { st.started = true; ui.classList.add('fly'); $('#hud').inert = false; }, pause() { manual = true; }, advance(s) { for (let i = 0; i < Math.ceil(s / .05); i++) update(.05); }, render, own, ground, ys, gs, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: renderer.info.memory.textures }) };
  if (!manual) requestAnimationFrame(t => { last = t; loop(t); });
}
boot().catch(e => { console.error(e); const l = document.querySelector('#load'); l.textContent = '読み込みに失敗しました。通信を確かめて、もう一度開いてください。'; });
