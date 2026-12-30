// ハヤブサ(3代目)の GLB を読み込み、車輪・チェーン・ハンドル・スタンド・灯火・針のメーター・車体色を動かす。形は写真から測って Blender で作ったもの(docs/design/bike.md)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { neutralAll } from './neutral.js';

const X = new THREE.Vector3(1, 0, 0), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Hayabusa {
  static async load(url, rig, onProgress) {       // rig = data/rig.json; onProgress(bytes received)
    return new this(await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url, (e) => onProgress?.(e.loaded)), rig);
  }
  constructor(gltf, rig) {
    this.object = gltf.scene; this.rig = rig; this.speed = 0; this.distance = 0; this.last = 0; this.parked = 1; this.nod = 0; this.nodV = 0; this.brake = 0; this.blink = 0; this.signal = 'off'; this.lamp = 'off'; this.shake = 0; this.bank = 0; this.steering = 0;
    const get = (n) => gltf.scene.getObjectByName(n); this.lean = get('Lean'); this.steer = get('Steer'); this.front = get('WheelF'); this.rear = get('WheelR'); this.stand = get('Stand');
    const mats = new Map(), own = { LampLow: 'low', LampHigh: 'high', LampPos: 'drl', HeadLens: 'lens', LampPane: 'pane', TailLamp: 'tail', SigFL: 'fl', SigRL: 'rl', SigFR: 'fr', SigRR: 'rr' }; this.materials = {};
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; const src = o.material; let key = src.name; for (let p = o; p; p = p.parent) if (own[p.name]) key = own[p.name];
      if (!mats.has(key)) { const m = src.clone(); m.name = key; shade(m); mats.set(key, m); this.materials[key] = m; } o.material = mats.get(key);
    });
    const m = this.materials, glass = (x, o) => Object.assign(x, { transparent: true, opacity: o, depthWrite: false, roughness: .04, metalness: 0 });
    this.finish(get, glass);
    m.low.emissive.set('#eef4ff'); m.high.emissive.set('#eef4ff'); m.tail.emissive.set('#ff0a04');
    for (const k of ['LampLow', 'LampHigh', 'HeadLens', 'LampPane']) get(k)?.traverse((o) => { o.castShadow = false; });
    // chain: two link shapes repeated along the measured path (none when the chain runs in a closed case)
    this.chain = []; const at = this.path = rig.chain && makePath(rig.chain); gltf.scene.updateMatrixWorld(true);
    for (const k of rig.chain ? [0, 1] : []) { const src = get('Link' + k); src.traverse((o) => { if (!o.isMesh) return; const q = new THREE.InstancedMesh(o.geometry, o.material, rig.chain.links / 2); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.frustumCulled = false; q.castShadow = q.receiveShadow = true; this.chain.push({ q, k, fit: o.matrixWorld.clone() }); }); src.removeFromParent(); }
    this.chain.forEach(({ q }) => this.lean.add(q));
    // stand: folded in the model, opened by turning from its folded line to a line that reaches the ground when the bike leans on it
    const s = rig.stand, a = new THREE.Vector3(...s.foot).sub(new THREE.Vector3(...s.pivot)), L = a.length(), t = Math.tan(s.lean * Math.PI / 180), out = .115, down = s.pivot[1] - (s.pivot[0] + out) * t - .006; this.open = new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), new THREE.Vector3(out, -down, Math.sqrt(Math.max(0, L * L - out * out - down * down))).normalize()); this.shut = new THREE.Quaternion();
    this.axis = new THREE.Vector3(...rig.steer.axis); this.meter = this.newMeter(); this.lean.add(this.meter.mesh); this.lights = this.newLights(); this.lean.add(this.lights.head); this.lean.add(this.lights.back); this.dark = 0; this.setDistance(0); this.pose(); this.setLights('off', 0);
  }
  // 車種ごとに違う所(cbr250rr.js が置き換える)
  finish(get, glass) {
    const m = this.materials;
    m.paint.roughness = .07; m.paint.metalness = .1; m.gold.roughness = m.trim.roughness = .22; Object.assign(m.decal, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -500 }); get('Decal').traverse((o) => { o.castShadow = false; });
    glass(m.lens, .16); glass(m.smoke, .52); glass(m.high, .55); for (const k of ['fl', 'fr', 'rl', 'rr']) { glass(m[k], .34); m[k].emissive.set('#ff8a10'); }
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights(); }
  setEnv(map, k) { for (const x of Object.values(this.materials)) { x.envMap = map; x.envMapIntensity = k; } }
  setColor(c) { const m = this.materials; for (const [k, v] of [['paint', c.paint], ['gold', c.accent], ['trim', c.trim ?? c.accent], ['decal', c.mark]]) { m[k].color.set(v.color); m[k].metalness = v.metal; m[k].roughness = v.rough; } }      // one entry of the colours in the settings
  setDistance(d) {
    this.distance = d; const w = this.rig.wheel, c = this.rig.chain; this.front.quaternion.setFromAxisAngle(X, d / w.front % (Math.PI * 2)); this.rear.quaternion.setFromAxisAngle(X, d / w.rear % (Math.PI * 2));
    const m = new THREE.Matrix4(), p = new THREE.Matrix4(), run = c ? d / w.rear * c.radius : 0; for (const { q, k, fit } of this.chain) { for (let i = 0; i < c.links / 2; i++) { this.path((i * 2 + k + .5) * c.pitch - run, p); q.setMatrixAt(i, m.multiplyMatrices(p, fit)); } q.instanceMatrix.needsUpdate = true; }
  }
  turn(angle) { this.steer.quaternion.setFromAxisAngle(this.axis, clamp(angle, -.6, .6)); }       // radians, left is plus
  pose() { const k = this.parked, e = k * k * (3 - 2 * k); this.lean.rotation.z = -(e * this.rig.stand.lean * Math.PI / 180 + this.bank * (1 - e)); this.stand.quaternion.slerpQuaternions(this.shut, this.open, e); this.turn(e * .16 + this.steering * (1 - e)); }
  // call every frame; drive = { rpm, gear } from drive.js
  update(dt, drive) {
    if (this.speed) this.setDistance(this.distance + this.speed / 3.6 * dt); if (!dt) return;
    const acc = (this.speed - this.last) / 3.6 / dt; this.last = this.speed; this.parked = clamp(this.parked + (this.speed > .5 ? -dt * 2.2 : dt * 1.4), 0, 1); this.pose();
    for (let n = 0; n < 4; n++) { const h = dt / 4; this.nodV += ((-clamp(acc, -8, 5) * .0032 - this.nod) * 120 - this.nodV * 9) * h; this.nod += this.nodV * h; }
    const t = this.shake += dt * (drive?.rpm ?? 0) / 60 * 6.283, idle = drive?.rpm ? .00035 * clamp(2200 / Math.max(drive.rpm, 1200) - .7, .06, 1) * .7 : 0; this.lean.rotation.x = clamp(this.nod, -.03, .03); this.lean.position.y = Math.abs(this.nod) * -.25 + Math.sin(t) * idle;
    this.brake += ((acc < -.6 ? 1 : 0) - this.brake) * Math.min(1, dt * 18); this.blink = this.signal === 'off' ? 0 : this.blink + dt; const on = this.signal !== 'off' && this.blink % .7 < .37; this.lit = on; this.glow(on);
    this.meter.draw(this.speed, drive ?? { rpm: 0, gear: 0 }, this.lamp, on ? this.signal : 'off', dt);
  }
  setSignal(side) { this.signal = side; this.blink = 0; if (side === 'off') this.glow(false); }      // 'off' | 'left' | 'right'
  setLights(lamp, dark = this.dark) { this.lamp = lamp; this.dark = dark; this.glow(this.lit); }        // 'off' | 'low' | 'high'; dark 0 = day, 1 = night
  glow(on) {
    const m = this.materials, l = this.lights, low = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = low ? 7 : .15; m.high.emissiveIntensity = high ? 9 : 0; m.high.opacity = high ? .95 : .55;
    const tail = Math.max(low ? 1 : 0, this.brake * 7); m.tail.emissiveIntensity = tail; const L = on && this.signal === 'left', R = on && this.signal === 'right';
    for (const [k, v, front] of [['fl', L, 1], ['rl', L, 0], ['fr', R, 1], ['rr', R, 0]]) { const pos = front && low && !v; m[k].emissive.set(pos ? '#fff1dc' : '#ff8a10'); m[k].emissiveIntensity = v ? 7 : pos ? 1.1 : 0; m[k].opacity = v ? .92 : pos ? .55 : .34; }       // the front signals double as position lamps
    l.set({ low, high, tail: tail / 8, left: L, right: R, dark: this.dark });
  }
  dispose() { this.object.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); } }); this.lights.dispose(); this.meter.dispose(); Object.values(this.materials).forEach((m) => m.dispose()); }
}

function makePath({ pts, x }) {            // closed chain line -> matrix of a link at arc length s
  const cum = [0]; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }); const total = cum.at(-1);
  const at = (s, o) => { s = ((s % total) + total) % total; let lo = 0, hi = pts.length; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (cum[c] <= s) lo = c; else hi = c; } const a = pts[lo], b = pts[(lo + 1) % pts.length], k = (s - cum[lo]) / Math.max(1e-9, cum[lo + 1] - cum[lo]); o[0] = a[0] + (b[0] - a[0]) * k; o[1] = a[1] + (b[1] - a[1]) * k; };
  const a = [0, 0], b = [0, 0], p = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  return (s, out) => { at(s - .0079, a); at(s + .0079, b); q.setFromAxisAngle(X, -Math.atan2(b[1] - a[1], b[0] - a[0])); return out.compose(p.set(x, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2), q, one); };
}

// two dials with needles and a colour screen between them, on the slanted dash
const DASH = { c: [0, .944, .645], n: [0, .5, -.866], u: [0, .866, .5] };
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n), u = new THREE.Vector3(...DASH.u), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); paint?.(g); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; bin.push(map); return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const A = (f) => -Math.PI / 2 - f, dial = (g, S, list) => { const c = S / 2; g.fillStyle = '#08090b'; g.fillRect(0, 0, S, S); g.textAlign = 'center'; g.textBaseline = 'middle'; for (const { f, r0, r1, w, color, text } of list) { const a = -A(f); g.strokeStyle = g.fillStyle = color ?? '#eef1f4'; g.lineWidth = w; g.beginPath(); g.moveTo(c + Math.cos(a) * r0 * c, c + Math.sin(a) * r0 * c); g.lineTo(c + Math.cos(a) * r1 * c, c + Math.sin(a) * r1 * c); g.stroke(); if (text) { g.font = `italic 700 ${S * .078}px sans-serif`; g.fillText(text, c + Math.cos(a) * .66 * c, c + Math.sin(a) * .66 * c); } } };
  const TA = Math.PI / 8, SA = Math.PI * 1.72 / 300, tach = [], spd = [];                    // clockwise from straight down: 8,000 rpm and about 160 km/h point up
  for (let i = 0; i <= 52; i++) { const v = i / 4, big = i % 4 === 0; tach.push({ f: v * TA, r0: big ? .80 : .88, r1: .96, w: big ? 7 : 3, color: v >= 11 ? '#e23a30' : v >= 9 ? '#aab0b6' : undefined, text: big ? String(v) : '' }); }
  for (let v = 0; v <= 300; v += 10) { const big = v % 20 === 0; spd.push({ f: v * SA, r0: big ? .80 : .88, r1: .96, w: big ? 7 : 3, text: v % 40 === 0 ? String(v) : '' }); }
  const note = (g, S, t) => { g.fillStyle = '#9aa0a6'; g.font = `600 ${S * .055}px sans-serif`; g.fillText(t, S / 2, S * .70); };
  const face = (x, list, t) => put(new THREE.CircleGeometry(.0392, 48), new THREE.MeshBasicMaterial({ map: canvas(512, 512, (g) => { dial(g, 512, list); note(g, 512, t); }).map }), x, 0, .0046), lamp = [face(-.068, tach, '×1000 r/min'), face(.068, spd, 'km/h')];
  const small = (x, lab) => { const list = []; for (let i = 0; i <= 8; i++) list.push({ f: Math.PI * (.62 + i * .095), r0: .78, r1: .93, w: 8, color: (lab === 'H' ? i > 6 : i < 1) ? '#e23a30' : undefined }); const f = put(new THREE.CircleGeometry(.0310, 40), new THREE.MeshBasicMaterial({ map: canvas(256, 256, (g) => { dial(g, 256, list); g.fillStyle = '#eef1f4'; g.font = '700 34px sans-serif'; g.fillText(lab, 128, 92); }).map }), x, -.004, .0022); lamp.push(f); return f; }; small(-.128, 'F'); small(.128, 'H');
  const red = new THREE.MeshBasicMaterial({ color: '#f3f5f7' }), blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0011, -.007, 0, .0011, -.007, 0, .0004, .0335, 0, -.0004, .0335, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), needle = (x) => { const o = put(blade, red, x, 0, .0078); put(new THREE.CircleGeometry(.0052, 24), new THREE.MeshBasicMaterial({ color: '#1b1d20' }), x, 0, .0084); return o; }, nt = needle(-.068), ns = needle(.068), spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
  const tft = canvas(220, 300), screen = put(new THREE.PlaneGeometry(.0425, .058), new THREE.MeshBasicMaterial({ map: tft.map }), 0, -.003, .0038); lamp.push(screen); let wait = 1, seen = '', a = 0, b = 0;
  return { mesh, draw(speed, { rpm, gear }, lampId, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); b += (speed - b) * Math.min(1, dt * 10); nt.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, Math.PI - a * TA)); ns.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, Math.PI - b * SA));
    wait += dt; const key = [Math.round(speed), gear, lampId, side].join(); if (wait < .08 || key === seen) return; wait = 0; seen = key; const { g, map } = tft; g.fillStyle = '#05070a'; g.fillRect(0, 0, 220, 300); g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = '#c99640'; g.lineWidth = 5; g.beginPath(); g.arc(110, 118, 74, 0, 7); g.stroke();
    g.fillStyle = gear ? '#f3f5f7' : '#35d26a'; g.font = '700 92px sans-serif'; g.fillText(gear || 'N', 110, 124); g.fillStyle = '#9aa0a6'; g.font = '600 19px sans-serif'; g.fillText('GEAR', 110, 64); g.fillStyle = '#f3f5f7'; g.font = '700 44px sans-serif'; g.fillText(Math.round(speed), 96, 238); g.font = '600 18px sans-serif'; g.fillText('km/h', 166, 246);
    if (lampId === 'high') { g.fillStyle = '#4f8dff'; g.fillText('HIGH', 110, 284); } g.fillStyle = '#35d26a'; g.font = '700 30px sans-serif'; if (side === 'left') g.fillText('◀', 26, 24); if (side === 'right') g.fillText('▶', 194, 24); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}

const BEAM = 9;
const PLACES = { lamp: [0, .82, .91], eyes: [[0, .82, .97]], eye: .85, tailSize: .60, tail: [0, .775, -1.09], front: [.235, .80, .82], rear: [.165, .735, -.93] };      // 灯りの場所。左右は front と rear の x を反転
export function makeLights({ lamp: O, eyes, eye, tail: T, tailSize, front: F, rear: B } = PLACES) {      // always present, so switching never recompiles shaders
  const head = new THREE.Group(), back = new THREE.Group(), bin = [], flip = ([x, y, z]) => [-x, y, z];
  const c = document.createElement('canvas'); c.width = c.height = 128; const k = c.getContext('2d'), r = k.createRadialGradient(64, 64, 0, 64, 64, 64); [[0, 1], [.1, .7], [.28, .2], [.6, .045], [1, 0]].forEach(([s, a]) => r.addColorStop(s, `rgba(255,255,255,${a})`)); k.fillStyle = r; k.fillRect(0, 0, 128, 128); const map = new THREE.CanvasTexture(c); bin.push(map);
  const spot = (angle, soft, y, z) => { const s = new THREE.SpotLight('#eaf1ff', 0, 140, angle, soft, 1.35); s.position.set(...O); s.target.position.set(0, O[1] + y, O[2] + z); head.add(s, s.target); bin.push(s); return s; }; const low = spot(.46, 1, -1.9, 14), high = spot(.27, .8, -.35, 14);
  const glow = (color, p, dir, size, par) => { const m = new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0 }), o = new THREE.Sprite(m), d = new THREE.Vector3(), w = new THREE.Vector3(); o.position.set(...p); par.add(o); bin.push(m); o.userData.v = 0; o.onBeforeRender = (_r, _s, cam) => { d.copy(cam.position).sub(o.getWorldPosition(w)).normalize(); const f = Math.max(0, d.dot(w.set(0, 0, dir).transformDirection(par.matrixWorld))); o.scale.setScalar(size * (.35 + .65 * f * f)); m.opacity = o.userData.v * Math.min(1, .08 + f); }; return o; };
  const gh = eyes.map((p) => glow('#e6eeff', p, 1, eye, head)), gt = glow('#ff2a18', T, -1, tailSize, back), sig = { left: [glow('#ff9418', F, 1, .34, head), glow('#ff9418', B, -1, .30, back)], right: [glow('#ff9418', flip(F), 1, .34, head), glow('#ff9418', flip(B), -1, .30, back)] };
  const red = new THREE.PointLight('#ff2010', 0, 2.6, 2); red.position.set(0, .66, -1.5); back.add(red); const amber = { left: new THREE.PointLight('#ff8c14', 0, 2.2, 2), right: new THREE.PointLight('#ff8c14', 0, 2.2, 2) }; amber.left.position.set(.62, .62, -1.1); amber.right.position.set(-.62, .62, -1.1); back.add(amber.left, amber.right); bin.push(red, amber.left, amber.right);
  const cone = new THREE.CylinderGeometry(1.7, .07, BEAM, 32, 1, true).translate(0, BEAM / 2, 0).rotateX(Math.PI / 2), air = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec3 n, e; varying float z; void main(){ z = position.z; vec4 p = modelViewMatrix * vec4(position, 1.); e = -p.xyz; n = normalMatrix * normal; gl_Position = projectionMatrix * p; }', fragmentShader: `uniform float k; varying vec3 n, e; varying float z; void main(){ float f = pow(abs(dot(normalize(n), normalize(e))), 2.2), t = z / ${BEAM}.; gl_FragColor = vec4(vec3(.86, .92, 1.) * k * f * .10 * pow(1. - t, 1.8) / (.35 + t * 2.5), 1.); }` }), beam = new THREE.Mesh(cone, air); beam.position.set(...O); head.add(beam); bin.push(cone, air);
  return { head, back, set({ low: l, high: h, tail, left, right, dark }) {
    low.intensity = l ? 4 + 130 * dark : 0; high.intensity = h ? 8 + 520 * dark : 0; gh.forEach((g) => { g.userData.v = l ? (h ? 1 : .75) * (.35 + .65 * dark) : 0; }); gt.userData.v = tail * (.35 + .65 * dark); red.intensity = tail * .9 * dark; for (const [k2, v] of [['left', left], ['right', right]]) { sig[k2].forEach((s) => { s.userData.v = v ? .45 + .55 * dark : 0; }); amber[k2].intensity = v ? .5 * dark : 0; } air.uniforms.k.value = l ? dark * (h ? 1.35 : 1) : 0; beam.visible = l && dark > .01; beam.rotation.x = h ? .03 : .15;
  }, dispose() { bin.forEach((x) => x.dispose()); } };
}

// The vertex colours hold baked shade (ambient occlusion): used for reflections and sky light, not for the paint colour itself.
function shade(m) {
  if (!m.vertexColors) return;
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <aomap_fragment>', 'float shade = vColor.r; reflectedLight.indirectDiffuse *= shade; reflectedLight.indirectSpecular *= mix(shade * shade, 1.0, 0.18);'); };
  m.customProgramCacheKey = () => 'hayabusa-shade';
}
