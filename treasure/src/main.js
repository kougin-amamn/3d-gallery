import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ChestEffect } from './chest-effect.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);

// 金属に映り込む空と光の板
function environment(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 p;void main(){float y=p.y;vec3 c=mix(vec3(.62,.60,.58),vec3(.20,.26,.36),smoothstep(0.,.7,y));c=mix(vec3(.10,.085,.07),c,smoothstep(-.06,.05,y));gl_FragColor=vec4(c,1.);}' })));
  for (const [x, y, z, w, h, i] of [[-7, 6, 5, 5, 5, 7], [8, 4, 2, 2.5, 6, 3.5], [0, 9, -3, 8, 3, 4], [2, 3, 9, 6, 1.6, 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i * .96, i * .9), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  }
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .02).texture; p.dispose(); return t;
}

// 砂まじりの地面。縁は背景に溶ける
function ground() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), h = document.createElement('canvas'); h.width = h.height = S; const y = h.getContext('2d');
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#8b8175'; x.fillRect(0, 0, S, S); y.fillStyle = '#808080'; y.fillRect(0, 0, S, S);
  const blob = (ctx, px, py, r, col) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const X = px + ox, Y = py + oy; if (X < -r || Y < -r || X > S + r || Y > S + r) continue; const g = ctx.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); ctx.fillStyle = g; ctx.fillRect(X - r, Y - r, r * 2, r * 2); } };
  for (let i = 0; i < 150; i++) { const d = R() < .5; blob(x, R() * S, R() * S, 40 + R() * 130, d ? 'rgba(70,60,50,.16)' : 'rgba(178,166,148,.15)'); }
  const im = x.getImageData(0, 0, S, S), d = im.data; for (let i = 0; i < d.length; i += 4) { const n = (R() - .5) * 34; d[i] += n; d[i + 1] += n; d[i + 2] += n; } x.putImageData(im, 0, 0);
  for (let i = 0; i < 1500; i++) { const px = R() * S, py = R() * S, r = 1 + R() ** 6 * 8, v = 90 + R() * 95 | 0; x.fillStyle = 'rgba(30,24,18,.35)'; x.beginPath(); x.ellipse(px + r * .35, py + r * .4, r * 1.05, r * .85, 0, 0, 7); x.fill(); x.fillStyle = `rgb(${v},${v * .95 | 0},${v * .87 | 0})`; x.beginPath(); x.ellipse(px, py, r, r * .8, R() * 3, 0, 7); x.fill(); blob(y, px, py, r * 1.5, 'rgba(255,255,255,.8)'); }
  const tex = (k, srgb) => { const t = new THREE.CanvasTexture(k); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(11, 11); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const m = new THREE.MeshStandardMaterial({ map: tex(c, true), bumpMap: tex(h), bumpScale: 1.6, roughness: .95, metalness: 0, envMapIntensity: .55 });
  const g = new THREE.Mesh(new THREE.CircleGeometry(14, 64).rotateX(-Math.PI / 2), m); g.receiveShadow = true; return g;
}

async function boot() {
  const cfg = await fetch('./data/effects.json').then((r) => { if (!r.ok) throw new Error('effects.json'); return r.json(); });
  const canvas = $('#view'), coarse = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const dpr = Math.min(devicePixelRatio, coarse ? 1.75 : 2); renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.AgXToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), bg = new THREE.Color('#aaa297'), night = new THREE.Color('#0b0a0c'); scene.background = bg.clone(); scene.fog = new THREE.Fog(bg.clone(), 4.5, 12);
  scene.environment = environment(renderer);
  const camera = new THREE.PerspectiveCamera(32, 1, .05, 40), controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: .08, enablePan: false, minDistance: 1.5, maxDistance: 5, maxPolarAngle: 1.5 });
  const sun = new THREE.DirectionalLight('#ffe9cf', 3.4); sun.position.set(2.0, 3.2, 1.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = .006; sun.shadow.bias = -.0004; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 1.6, bottom: -1.4, near: .5, far: 8 }); scene.add(sun);
  const floor = ground(); scene.add(floor);

  const loader = new GLTFLoader(); loader.register((p) => { p.textureLoader = new THREE.TextureLoader(p.options.manager); return { name: 'plain-images' }; });
  const cache = {}, load = (id) => cache[id] ??= loader.loadAsync(cfg.models.find((m) => m.id === id).url).then((g) => {
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.envMapIntensity = 1; for (const k of ['map', 'normalMap', 'roughnessMap']) if (o.material[k]) o.material[k].anisotropy = 8; } }); return g; });

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera)); const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0, .5, 1.0); composer.addPass(bloom); composer.addPass(new OutputPass());

  let model = params.get('chest') || 'old', rank = params.get('rank') || 'jackpot';
  const chest = new ChestEffect({ scene, gltf: await load(model), timing: cfg.timing, calm });
  const home = new THREE.Vector3(1.38, 1.16, 2.34), target = new THREE.Vector3(0, .38, 0);
  function resize() {
    const w = innerWidth, h = innerHeight, a = w / h; renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h);
    camera.aspect = a; camera.fov = a < 1 ? Math.min(60, 2 * Math.atan(Math.tan(16 * Math.PI / 180) * Math.min(1.9, 1.12 / a)) * 180 / Math.PI) : 32; const ph = $('#panel').getBoundingClientRect().height + 14; camera.setViewOffset(w, h, 0, Math.round(ph * .5), w, h); camera.updateProjectionMatrix(); chest.setPixelHeight(h * dpr, camera.fov);
  }
  camera.position.copy(home); controls.target.copy(target); addEventListener('resize', resize); resize();

  // ---- 操作 ----
  const open = $('#open'), say = $('#say');
  const radios = (box, list, cur, fn) => { box.replaceChildren(...list.map((it) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = it.label; b.setAttribute('aria-pressed', it.id === cur); b.onclick = () => { for (const x of box.children) x.setAttribute('aria-pressed', x === b); fn(it.id); }; return b; })); };
  const lock = (v) => { for (const b of document.querySelectorAll('.pick button')) b.disabled = v; open.disabled = v; };
  radios($('#models'), cfg.models, model, async (id) => { model = id; lock(true); try { chest.setModel(await load(id)); } finally { lock(false); } });
  radios($('#ranks'), [...cfg.ranks, { id: 'draw', label: '抽選' }], rank, (id) => { rank = id; });
  const draw = () => { let r = Math.random() * cfg.ranks.reduce((s, x) => s + x.weight, 0); return cfg.ranks.find((x) => (r -= x.weight) < 0) ?? cfg.ranks[0]; };
  function toggle() {
    if (chest.state === 'open') { chest.close(); lock(true); say.textContent = ''; return; }
    if (chest.play(rank === 'draw' ? draw() : cfg.ranks.find((x) => x.id === rank))) { lock(true); say.textContent = ''; }
  }
  chest.on('opened', (r) => { lock(false); for (const b of document.querySelectorAll('.pick button')) b.disabled = true; open.textContent = 'もう一度'; say.textContent = r.label; }).on('closed', () => { lock(false); open.textContent = '開ける'; });
  open.onclick = toggle; let down = null; canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 7 && !open.disabled) toggle(); down = null; });

  const jitter = new THREE.Vector3(), look = target.clone(); let pull = 1;
  function step(dt, draw = true) {
    chest.update(dt); const d = chest.dim;
    sun.intensity = 3.4 * d; scene.environmentIntensity = .75 * (.12 + .88 * d); scene.background.lerpColors(night, bg, d ** 1.9); scene.fog.color.copy(scene.background); renderer.toneMappingExposure = 1.3;
    bloom.strength = .40 * (1 - d); bloom.enabled = d < .97;
    // フタが開くと少し引いて見上げる(視点の向きは利用者の操作のまま)
    const up = chest.state === 'closed' || chest.state === 'closing' ? 0 : Math.min(1, Math.max(0, (chest.t - 1.0) / .7)); look.y = target.y + .20 * up; controls.target.lerp(look, Math.min(1, dt * 4));
    const want = 1 + .32 * up, next = pull + (want - pull) * Math.min(1, dt * 4); camera.position.sub(controls.target).multiplyScalar(next / pull).add(controls.target); pull = next; controls.update();
    const a = chest.shake * .011, q = performance.now() / 1000; if (!draw) return; jitter.set(Math.sin(q * 71) * a, Math.sin(q * 93 + 1) * a, 0).applyQuaternion(camera.quaternion);
    camera.position.add(jitter); composer.render(dt); camera.position.sub(jitter);
  }
  let last = performance.now(), run = !params.has('test');
  const loop = (n) => { if (run) { step(Math.min(.05, (n - last) / 1000)); requestAnimationFrame(loop); } last = n; };
  $('#wait').remove(); lock(false); requestAnimationFrame(loop);
  window.chestDemo = { chest, cfg, step, camera, controls, renderer, load, setModel: async (id) => chest.setModel(await load(id)), reset() { chest.state = 'closed'; chest.seek(0); chest.dim = 1; } };
  load(model === 'old' ? 'new' : 'old');
}
boot().catch((e) => { console.error(e); const w = $('#wait'); if (w) w.textContent = '宝箱を読み込めませんでした。https で開いているか確かめて、再読み込みしてください。'; });
