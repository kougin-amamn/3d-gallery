// エリミネーター400 の GLB を読み込み、車輪・チェーン・ハンドル・スタンド・灯火・メーターを動かす。形は写真から測って Blender で作ったもの(docs/design/bike.md)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { neutralAll } from './neutral.js';

const X = new THREE.Vector3(1, 0, 0), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Eliminator {
  static async load(url, rig, onProgress) {       // rig = data/rig.json; onProgress(bytes received)
    return new Eliminator(await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url, (e) => onProgress?.(e.loaded)), rig);
  }
  constructor(gltf, rig) {
    this.object = gltf.scene; this.rig = rig; this.speed = 0; this.distance = 0; this.last = 0; this.parked = 1; this.nod = 0; this.nodV = 0; this.brake = 0; this.blink = 0; this.signal = 'off'; this.lamp = 'off'; this.shake = 0; this.bank = 0; this.steering = 0;
    const get = (n) => gltf.scene.getObjectByName(n); this.lean = get('Lean'); this.steer = get('Steer'); this.front = get('WheelF'); this.rear = get('WheelR'); this.stand = get('Stand');
    const mats = new Map(), own = { LampLow: 'low', LampHigh: 'high', TailLamp: 'tail', SigFL: 'left', SigRL: 'left', SigFR: 'right', SigRR: 'right' }; this.materials = {};
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; const src = o.material; let key = src.name; for (let p = o; p; p = p.parent) if (own[p.name]) key = own[p.name];
      if (!mats.has(key)) { const m = src.clone(); m.name = key; shade(m); mats.set(key, m); this.materials[key] = m; } o.material = mats.get(key);
    });
    const m = this.materials; for (const k of ['low', 'high']) Object.assign(m[k], { transparent: true, opacity: .3, depthWrite: false, roughness: .05, metalness: 0 }); m.low.emissive.set('#eef4ff'); m.high.emissive.set('#eef4ff'); m.tail.emissive.set('#ff0a04'); for (const k of ['left', 'right']) { m[k].emissive.set('#ff8a10'); m[k].metalness = 0; }
    neutralAll(m);
    get('LampLow').traverse((o) => { o.castShadow = false; }); get('LampHigh').traverse((o) => { o.castShadow = false; });
    // chain: two link shapes repeated along the measured path
    this.chain = []; const at = this.path = makePath(rig.chain); gltf.scene.updateMatrixWorld(true);
    for (const k of [0, 1]) { const src = get('Link' + k); src.traverse((o) => { if (!o.isMesh) return; const q = new THREE.InstancedMesh(o.geometry, o.material, rig.chain.links / 2); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.frustumCulled = false; q.castShadow = q.receiveShadow = true; this.chain.push({ q, k, fit: o.matrixWorld.clone() }); }); src.removeFromParent(); }
    this.chain.forEach(({ q }) => this.lean.add(q));
    // stand: folded in the model, opened by turning from its folded line to a line that reaches the ground when the bike leans on it
    const s = rig.stand, a = new THREE.Vector3(...s.foot).sub(new THREE.Vector3(...s.pivot)), L = a.length(), t = Math.tan(s.lean * Math.PI / 180), out = .115, down = s.pivot[1] - (s.pivot[0] + out) * t - .006; this.open = new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), new THREE.Vector3(out, -down, Math.sqrt(Math.max(0, L * L - out * out - down * down))).normalize()); this.shut = new THREE.Quaternion();
    this.axis = new THREE.Vector3(...rig.steer.axis); this.meter = makeMeter(); this.steer.add(this.meter.mesh); this.lights = makeLights(); this.steer.add(this.lights.head); this.lean.add(this.lights.back); this.dark = 0; this.setDistance(0); this.pose(); this.setLights('off', 0);
  }
  setEnv(map, k) { for (const x of Object.values(this.materials)) { x.envMap = map; x.envMapIntensity = k; } }      // 黒い車体は映り込みで形が見えるので、背景より強く映す
  setDistance(d) {
    this.distance = d; const w = this.rig.wheel, c = this.rig.chain; this.front.quaternion.setFromAxisAngle(X, d / w.front % (Math.PI * 2)); this.rear.quaternion.setFromAxisAngle(X, d / w.rear % (Math.PI * 2));
    const m = new THREE.Matrix4(), p = new THREE.Matrix4(), run = d / w.rear * c.radius; for (const { q, k, fit } of this.chain) { for (let i = 0; i < c.links / 2; i++) { this.path((i * 2 + k + .5) * c.pitch - run, p); q.setMatrixAt(i, m.multiplyMatrices(p, fit)); } q.instanceMatrix.needsUpdate = true; }
  }
  turn(angle) { this.steer.quaternion.setFromAxisAngle(this.axis, clamp(angle, -.6, .6)); }       // radians, left is plus
  // bank: 走行中の傾き(左が +)、steering: 走行中のハンドルの角度
  pose() { const k = this.parked, e = k * k * (3 - 2 * k); this.lean.rotation.z = -(e * this.rig.stand.lean * Math.PI / 180 + this.bank * (1 - e)); this.stand.quaternion.slerpQuaternions(this.shut, this.open, e); this.turn(e * .16 + this.steering * (1 - e)); }
  // 毎フレーム呼ぶ。drive = drive.js の { rpm, gear }
  update(dt, drive) {
    if (this.speed) this.setDistance(this.distance + this.speed / 3.6 * dt); if (!dt) return;
    const acc = (this.speed - this.last) / 3.6 / dt; this.last = this.speed; this.parked = clamp(this.parked + (this.speed > .5 ? -dt * 2.2 : dt * 1.4), 0, 1); this.pose();
    for (let n = 0; n < 4; n++) { const h = dt / 4; this.nodV += ((-clamp(acc, -8, 5) * .0032 - this.nod) * 120 - this.nodV * 9) * h; this.nod += this.nodV * h; }
    const t = this.shake += dt * (drive?.rpm ?? 0) / 60 * 6.283, idle = drive?.rpm ? .00035 * clamp(2600 / Math.max(drive.rpm, 1300) - .6, .1, 1) : 0; this.lean.rotation.x = clamp(this.nod, -.03, .03); this.lean.position.y = Math.abs(this.nod) * -.25 + Math.sin(t) * idle;
    this.brake += ((acc < -.6 ? 1 : 0) - this.brake) * Math.min(1, dt * 18); this.blink = this.signal === 'off' ? 0 : this.blink + dt; const on = this.signal !== 'off' && this.blink % .7 < .37; this.lit = on; this.glow(on);
    this.meter.draw(this.speed, drive ?? { rpm: 0, gear: 0 }, this.lamp, on ? this.signal : 'off', dt);
  }
  setSignal(side) { this.signal = side; this.blink = 0; if (side === 'off') this.glow(false); }      // 'off' | 'left' | 'right'
  setLights(lamp, dark = this.dark) { this.lamp = lamp; this.dark = dark; this.glow(this.lit); }        // 'off' | 'low' | 'high'; dark 0 = day, 1 = night
  glow(on) {
    const m = this.materials, l = this.lights, low = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = low ? 9 : 0; m.low.opacity = low ? .95 : .3; m.high.emissiveIntensity = high ? 9 : 0; m.high.opacity = high ? .95 : .3;
    const tail = Math.max(low ? 1 : 0, this.brake * 7); m.tail.emissiveIntensity = tail; const L = on && this.signal === 'left', R = on && this.signal === 'right'; m.left.emissiveIntensity = L ? 7 : 0; m.right.emissiveIntensity = R ? 7 : 0; l.set({ low, high, tail: tail / 8, left: L, right: R, dark: this.dark });
  }
  dispose() { this.object.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); } }); this.lights.dispose(); this.meter.dispose(); Object.values(this.materials).forEach((m) => m.dispose()); }
}

function makePath({ pts, x }) {            // closed chain line -> matrix of a link at arc length s
  const cum = [0]; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }); const total = cum.at(-1);
  const at = (s, o) => { s = ((s % total) + total) % total; let lo = 0, hi = pts.length; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (cum[c] <= s) lo = c; else hi = c; } const a = pts[lo], b = pts[(lo + 1) % pts.length], k = (s - cum[lo]) / Math.max(1e-9, cum[lo + 1] - cum[lo]); o[0] = a[0] + (b[0] - a[0]) * k; o[1] = a[1] + (b[1] - a[1]) * k; };
  const a = [0, 0], b = [0, 0], p = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  return (s, out) => { at(s - .0079, a); at(s + .0079, b); q.setFromAxisAngle(X, -Math.atan2(b[1] - a[1], b[0] - a[0])); return out.compose(p.set(x, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2), q, one); };
}

function makeMeter() {                     // round screen: tachometer arc, speed, gear
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map, toneMapped: true }), geo = new THREE.CircleGeometry(.0312, 40), mesh = new THREE.Mesh(geo, mat); mesh.name = 'Meter'; const n = new THREE.Vector3(0, .53, -.85).normalize(); mesh.position.set(.040, 1.036 - .9, .408 - .361385).addScaledVector(n, .0096); mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3().crossVectors(n, new THREE.Vector3(-1, 0, 0)), n));
  let wait = 1, seen = '';
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    wait += dt; const key = [Math.round(speed), Math.round(rpm / 250), gear, lamp, side].join(); if (wait < .08 || key === seen) return; wait = 0; seen = key; const ink = '#10160f'; g.fillStyle = '#c9d2c4'; g.fillRect(0, 0, S, S); g.lineCap = 'butt';
    for (let i = 0; i < 56; i++) { const v = i * 250, a = Math.PI * (.93 + 1.14 * i / 56); g.strokeStyle = v < rpm ? (v >= 11500 ? '#9c1510' : ink) : 'rgba(16,22,15,.13)'; g.lineWidth = 13; g.beginPath(); g.arc(128, 132, 100, a, a + .053); g.stroke(); }
    g.fillStyle = ink; g.textAlign = 'center'; g.font = '700 15px sans-serif'; for (let i = 0; i <= 14; i += 2) { const a = Math.PI * (.93 + 1.14 * i / 14); g.fillText(i, 128 + Math.cos(a) * 80, 137 + Math.sin(a) * 80); }
    g.textAlign = 'right'; g.font = '700 74px sans-serif'; g.fillText(Math.round(speed), 170, 158); g.font = '700 17px sans-serif'; g.fillText('km/h', 215, 158); g.textAlign = 'center'; g.font = '700 34px sans-serif'; g.fillText(gear ? gear : 'N', 196, 204); g.font = '700 14px sans-serif'; g.fillText('GEAR', 156, 200); if (lamp === 'high') { g.fillStyle = '#1546c8'; g.fillText('HIGH', 84, 200); } g.fillStyle = '#0c8a35'; g.font = '700 26px sans-serif'; if (side === 'left') g.fillText('◀', 64, 176); if (side === 'right') g.fillText('▶', 92, 176); map.needsUpdate = true; },
  dispose() { map.dispose(); mat.dispose(); geo.dispose(); } };
}

const BEAM = 9;
function makeLights() {                    // always present, so switching never recompiles shaders
  const head = new THREE.Group(), back = new THREE.Group(), bin = [], O = [0, .8742 - .9, .60 - .361385];
  const c = document.createElement('canvas'); c.width = c.height = 128; const k = c.getContext('2d'), r = k.createRadialGradient(64, 64, 0, 64, 64, 64); [[0, 1], [.1, .7], [.28, .2], [.6, .045], [1, 0]].forEach(([s, a]) => r.addColorStop(s, `rgba(255,255,255,${a})`)); k.fillStyle = r; k.fillRect(0, 0, 128, 128); const map = new THREE.CanvasTexture(c); bin.push(map);
  const spot = (angle, soft, y, z) => { const s = new THREE.SpotLight('#eaf1ff', 0, 140, angle, soft, 1.35); s.position.set(...O); s.target.position.set(0, O[1] + y, O[2] + z); head.add(s, s.target); bin.push(s); return s; }; const low = spot(.46, 1, -1.9, 14), high = spot(.27, .8, -.35, 14);
  const glow = (color, p, dir, size, par) => { const m = new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0 }), o = new THREE.Sprite(m), d = new THREE.Vector3(), w = new THREE.Vector3(); o.position.set(...p); par.add(o); bin.push(m); o.userData.v = 0; o.onBeforeRender = (_r, _s, cam) => { d.copy(cam.position).sub(o.getWorldPosition(w)).normalize(); const f = Math.max(0, d.dot(w.set(0, 0, dir).transformDirection(par.matrixWorld))); o.scale.setScalar(size * (.35 + .65 * f * f)); m.opacity = o.userData.v * Math.min(1, .08 + f); }; return o; };
  const gh = glow('#e6eeff', [0, O[1], O[2] + .045], 1, .85, head), gt = glow('#ff2a18', [0, .706, -1.085], -1, .55, back), S = .361385, sig = { left: [glow('#ff9418', [.196, .029, .492 - S], 1, .30, head), glow('#ff9418', [.195, .704, -1.01], -1, .30, back)], right: [glow('#ff9418', [-.196, .029, .492 - S], 1, .30, head), glow('#ff9418', [-.195, .704, -1.01], -1, .30, back)] };
  const red = new THREE.PointLight('#ff2010', 0, 2.6, 2); red.position.set(0, .62, -1.45); back.add(red); const amber = { left: new THREE.PointLight('#ff8c14', 0, 2.2, 2), right: new THREE.PointLight('#ff8c14', 0, 2.2, 2) }; amber.left.position.set(.62, .62, -1.1); amber.right.position.set(-.62, .62, -1.1); back.add(amber.left, amber.right); bin.push(red, amber.left, amber.right);
  const cone = new THREE.CylinderGeometry(1.7, .07, BEAM, 32, 1, true).translate(0, BEAM / 2, 0).rotateX(Math.PI / 2), air = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec3 n, e; varying float z; void main(){ z = position.z; vec4 p = modelViewMatrix * vec4(position, 1.); e = -p.xyz; n = normalMatrix * normal; gl_Position = projectionMatrix * p; }', fragmentShader: `uniform float k; varying vec3 n, e; varying float z; void main(){ float f = pow(abs(dot(normalize(n), normalize(e))), 2.2), t = z / ${BEAM}.; gl_FragColor = vec4(vec3(.86, .92, 1.) * k * f * .10 * pow(1. - t, 1.8) / (.35 + t * 2.5), 1.); }` }), beam = new THREE.Mesh(cone, air); beam.position.set(...O); head.add(beam); bin.push(cone, air);
  return { head, back, set({ low: l, high: h, tail, left, right, dark }) {
    low.intensity = l ? 4 + 130 * dark : 0; high.intensity = h ? 8 + 520 * dark : 0; gh.userData.v = l ? (h ? 1 : .75) * (.35 + .65 * dark) : 0; gt.userData.v = tail * (.35 + .65 * dark); red.intensity = tail * .9 * dark; for (const [k2, v] of [['left', left], ['right', right]]) { sig[k2].forEach((s) => { s.userData.v = v ? .45 + .55 * dark : 0; }); amber[k2].intensity = v ? .5 * dark : 0; } air.uniforms.k.value = l ? dark * (h ? 1.35 : 1) : 0; beam.visible = l && dark > .01; beam.rotation.x = h ? .03 : .15;
  }, dispose() { bin.forEach((x) => x.dispose()); } };
}

// The vertex colours hold baked shade (ambient occlusion): used for reflections and sky light, not for the paint colour itself.
function shade(m) {
  if (!m.vertexColors) return;
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <aomap_fragment>', 'float shade = vColor.r; reflectedLight.indirectDiffuse *= shade; reflectedLight.indirectSpecular *= mix(shade * shade, 1.0, 0.18);'); };
  m.customProgramCacheKey = () => 'eliminator-shade';
}
