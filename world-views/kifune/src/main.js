import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { makeMaterial, noiseTexture, shared } from './materials.js';
import { makeLight, lampVolume } from './light.js';
import { makePlants } from './plants.js';
const $ = i => document.getElementById(i), T = {}; window.kifune = T;
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, .15, 600), orbit = new OrbitControls(camera, renderer.domElement); scene.add(camera);
orbit.enableDamping = true; orbit.maxDistance = 120; orbit.minDistance = .5; orbit.addEventListener('start', () => press($('views'), null));
Object.assign(T, { renderer, scene, camera, orbit, THREE });

// 画質: 自動のときは速さを見て、画面の細かさと木の細かさを上げ下げする
const STEPS = [[.6, .55], [.75, .7], [1, .85], [1.25, 1], [1.6, 1.25]]; let step = 2, auto = true, light, plants, defs;
const size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, STEPS[step][0])); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (light) light.G.px.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); };
addEventListener('resize', size); size();
const cache = new Map(), material = (name, fan, bake = false) => { const k = [name, fan, bake].join(); if (!cache.has(k)) cache.set(k, makeMaterial({ ...defs.get(name), fan }, bake)); return cache.get(k); };
async function bytes(url, on) {
  const r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status); const rd = r.body.getReader(), a = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; a.push(value); got += value.length; on(got); }
  const b = new Uint8Array(got); let o = 0; for (const c of a) { b.set(c, o); o += c.length; } return b.buffer;
}
function fans(geo, q) {          // 葉は「q角形」の並び。三角形の番号はここで作る
  const n = geo.attributes.position.count / q, ix = new Uint32Array(n * (q - 2) * 3); let k = 0;
  for (let i = 0; i < n; i++) for (let j = 1; j < q - 1; j++) { ix[k++] = i * q; ix[k++] = i * q + j; ix[k++] = i * q + j + 1; }
  geo.setIndex(new THREE.BufferAttribute(ix, 1));
}
async function load(url, on) {
  const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder); const { scene: g } = await L.parseAsync(await bytes(url, on), ''); g.updateMatrixWorld(true);
  g.traverse(o => { if (!o.isMesh) return; const q = o.geometry.userData.fan; if (q) fans(o.geometry, q); o.material = material(o.material.name, q); o.castShadow = o.receiveShadow = true; }); return g;
}
const say = (t, p) => { $('say').textContent = t; $('fill').style.width = p + '%'; $('bar').setAttribute('aria-valuenow', Math.round(p)); };
const press = (box, n) => { for (const b of box.children) b.setAttribute('aria-pressed', b.textContent === n); };
const buttons = (box, L, f) => box.append(...L.map(n => { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = () => f(n); return b; }));
let views = [];
T.look = n => { const v = views.find(v => v.name === n); camera.position.set(...v.eye); orbit.target.set(...v.look); camera.fov = innerWidth < innerHeight ? 68 : v.fov; size(); orbit.update(); press($('views'), n); };
T.time = n => { const t = light.set(n, cache.values()); press($('times'), n); if (plants) { plants.setLight(t); plants.shadow(camera, STEPS[step][1]); } else renderer.shadowMap.needsUpdate = true; };
T.quality = n => { auto = n === '自動'; if (n === '軽い') step = 1; if (n === 'きれい') step = 4; if (auto) step = 2; press($('quality'), n); size(); };
let frames = 0, t0 = performance.now(), good = 0, bad = 0;
let resize = false;
T.frame = () => {
  if (resize) { resize = false; size(); }
  orbit.update(); if (plants) plants.update(camera, STEPS[step][1]); renderer.render(scene, camera); frames++; const now = performance.now();
  if (now - t0 < 1000) return; const fps = frames * 1000 / (now - t0); frames = 0; t0 = now; $('fps').textContent = `${Math.round(fps)}枚/秒・${Math.round(renderer.info.render.triangles / 1e4)}万ポリゴン`;
  if (!auto || !plants || document.hidden) return; bad = fps < 40 ? bad + 1 : 0; good = fps > 57 ? good + 1 : 0;
  if (bad >= 2 && step > 0) { step--; bad = 0; T.cap = step; resize = true; } else if (good >= 5 && step < Math.min(3, T.cap ?? 3)) { step++; good = 0; resize = true; }
};
renderer.domElement.addEventListener('webglcontextlost', () => { $('wait').hidden = false; say('描画が止まりました。ページを読み込み直してください', 100); });
try {
  const J = u => fetch('data/' + u).then(r => { if (!r.ok) throw Error(u + ' ' + r.status); return r.json(); }), [M, V, H, L, P] = await Promise.all(['materials.json', 'views.json', 'times.json', 'lamps.json', 'plants.json'].map(J)); await lampVolume();
  defs = new Map(M.map(m => [m.name, m])); views = V; shared.noise.value = noiseTexture(); light = makeLight(scene, renderer, H, L);
  buttons($('times'), H.map(t => t.name), T.time); buttons($('views'), V.map(v => v.name), T.look); buttons($('quality'), ['自動', '軽い', 'きれい'], T.quality); press($('quality'), '自動');
  scene.add(await load('models/base.glb', g => say('社殿と石段を読み込んでいます', Math.min(70, 70 * g / 11.5e6)))); T.look('石段'); T.time('昼'); renderer.setAnimationLoop(T.frame); $('wait').hidden = true; $('ui').hidden = false;
  const model = await load('models/plants.glb', () => {}); plants = T.plants = makePlants(scene, renderer, model, P, material, defs, light); T.time(light.now.name); T.ready = true;
} catch (e) { $('wait').hidden = false; say('読み込めませんでした: ' + e.message, 0); console.error(e); }
