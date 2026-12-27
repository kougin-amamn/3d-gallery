// 10式戦車の GLB を読み込み、転輪・左右の履帯・砲身の後退・ライトを動かす。形は写真から測って Blender で作ったもの(docs/design/tank.md)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const X = new THREE.Vector3(1, 0, 0), FLIP = new THREE.Quaternion(0, 1, 0, 0), LINK = new THREE.Quaternion(0, Math.SQRT1_2, Math.SQRT1_2, 0);

export class TankModel {
  static async load(url, track, onProgress) {     // track = data/track.json; onProgress(bytes received)
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url, (e) => onProgress?.(e.loaded));
    return new TankModel(gltf, track);
  }
  constructor(gltf, track) {
    this.object = gltf.scene;
    const get = (n) => gltf.scene.getObjectByName(n), seen = new Set(); this.body = get('Body'); this.turret = get('Turret'); this.gun = get('Gun'); this.barrel = get('Barrel');
    this.kick = 9; this.rock = { pitch: 0, roll: 0, vp: 0, vr: 0 }; this.brake = 0; this.level = 0; this.d = [0, 0];     // 左右の履帯の送り (m)
    this.wheels = []; for (const s of ['L', 'R']) for (const [n, r] of [...[1, 2, 3, 4, 5].map((i) => ['RoadWheel' + i, track.radius.road]), ['Idler', track.radius.idler], ['Sprocket', track.radius.sprocket]]) this.wheels.push({ o: get(n + s), r, right: s === 'R' });
    gltf.scene.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; if (!seen.has(o.material)) { seen.add(o.material); shade(o.material); } if (o.isInstancedMesh) o.frustumCulled = false; });
    this.materials = Object.fromEntries([...seen].map((m) => [m.name, m]));
    this.path = makePath(track); this.links = []; const pose = new THREE.Matrix4(), m0 = new THREE.Matrix4();
    gltf.scene.traverse((o) => { if (!o.isInstancedMesh) return; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.getMatrixAt(0, m0); this.path(0, 1, pose); this.links.push({ o, fit: pose.clone().invert().multiply(m0) }); });
    this.count = track.links; this.step = track.pitch; this.lights = null; this.setLights(0); this.setTracks(0, 0);
  }
  setTracks(left, right) {
    this.d = [left, right]; const q = new THREE.Quaternion(), m = new THREE.Matrix4(), p = new THREE.Matrix4();
    for (const { o, r, right: R } of this.wheels) { q.setFromAxisAngle(X, (R ? -right : left) / r % (Math.PI * 2)); R ? o.quaternion.copy(FLIP).multiply(q) : o.quaternion.copy(q); }
    for (let i = 0; i < this.count * 2; i++) { const L = i < this.count; this.path((i % this.count) * this.step - (L ? left : right), L ? 1 : -1, p); for (const { o, fit } of this.links) o.setMatrixAt(i, m.multiplyMatrices(p, fit)); }
    for (const { o } of this.links) o.instanceMatrix.needsUpdate = true;
  }
  advance(left, right) { if (left || right) this.setTracks(this.d[0] + left, this.d[1] + right); }
  fire() { const y = this.turret.rotation.y; this.kick = 0; this.rock.vp -= .16 * Math.cos(y); this.rock.vr += .13 * Math.sin(y); }   // 反動: 砲身が下がり、車体が撃った向きと逆へ揺れる
  muzzle(v = new THREE.Vector3()) { return this.gun.localToWorld(v.set(0, 0, 3.84)); }
  update(dt, braking = false) {
    if (!dt) return; const k = this.rock; this.kick += dt; this.barrel.position.z = this.kick < 1.2 ? -.34 * Math.min(1, this.kick / .035) * Math.exp(-Math.max(0, this.kick - .05) * 5) : 0;
    k.vp += (-k.pitch * 95 - k.vp * 7) * dt; k.pitch += k.vp * dt; k.vr += (-k.roll * 80 - k.vr * 6) * dt; k.roll += k.vr * dt;
    this.brake += ((braking ? 1 : 0) - this.brake) * Math.min(1, dt * 14); this.materials.red.emissiveIntensity = Math.max(this.level * 1.6, this.brake * 6);
  }
  setLights(level, dark = 1) {          // level 0 = off, 1 = on; dark: how much of the beam shows in the air (0 by day)
    const m = this.materials; m.lamp.emissive.set('#fff0d2'); m.lamp.emissiveIntensity = level * 7; m.red.emissive.set('#ff1c10'); m.red.emissiveIntensity = level * 1.6; this.level = level;
    if (!this.lights) { this.lights = makeLights(); this.body.add(this.lights); }     // always present, so switching needs no new shaders
    this.lights.userData.set(level, dark);
  }
  dispose() { this.object.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); } }); this.lights?.userData.dispose(); Object.values(this.materials).forEach((m) => { m.map?.dispose(); m.dispose(); }); }
}

function makePath({ pts, pitch, x }) {     // closed track line -> matrix of a link at arc length s
  const cum = [0]; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }); const total = cum.at(-1);
  const at = (s, o) => { s = ((s % total) + total) % total; let lo = 0, hi = pts.length; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (cum[c] <= s) lo = c; else hi = c; } const a = pts[lo], b = pts[(lo + 1) % pts.length], k = (s - cum[lo]) / Math.max(1e-9, cum[lo + 1] - cum[lo]); o[0] = a[0] + (b[0] - a[0]) * k; o[1] = a[1] + (b[1] - a[1]) * k; };
  const a = [0, 0], b = [0, 0], p = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  return (s, side, out) => { at(s - pitch * .35, a); at(s + pitch * .35, b); q.setFromAxisAngle(X, -Math.atan2(b[1] - a[1], b[0] - a[0])).multiply(LINK); return out.compose(p.set(side * x, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2), q, one); };
}

const BEAM = 16, LAMPS = [[.735, 1.2, 3.72], [-.735, 1.2, 3.72]];
function makeLights() {
  const g = new THREE.Group(), spots = [], bin = [];
  const c = document.createElement('canvas'); c.width = c.height = 128; const k = c.getContext('2d'), r = k.createRadialGradient(64, 64, 0, 64, 64, 64); [[0, 1], [.12, .7], [.3, .18], [.6, .04], [1, 0]].forEach(([s, a]) => r.addColorStop(s, `rgba(255,236,200,${a})`)); k.fillStyle = r; k.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c); bin.push(map);
  for (const p of LAMPS) {
    const s = new THREE.SpotLight('#ffeccb', 1, 90, .40, .8, 1.5); s.position.set(...p); s.target.position.set(p[0] * 1.6, -.4, p[2] + 15); g.add(s, s.target); spots.push(s); bin.push(s);
    const m = new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), o = new THREE.Sprite(m), d = new THREE.Vector3(), w = new THREE.Vector3(); o.position.set(p[0], p[1], p[2] + .1); g.add(o); bin.push(m);
    o.onBeforeRender = (_r, _s, cam) => { d.copy(cam.position).sub(o.getWorldPosition(w)).normalize(); const f = Math.max(0, d.dot(w.set(0, 0, 1).transformDirection(g.matrixWorld))); o.scale.setScalar(.3 + 1.1 * f * f); m.opacity = Math.min(1, .1 + f) * g.userData.level; };
  }
  const cone = new THREE.CylinderGeometry(1.9, .09, BEAM, 32, 1, true).translate(0, BEAM / 2, 0).rotateX(Math.PI / 2), air = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec3 n, e; varying float z; void main(){ z = position.z; vec4 p = modelViewMatrix * vec4(position, 1.); e = -p.xyz; n = normalMatrix * normal; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform float k; varying vec3 n, e; varying float z; void main(){ float f = pow(abs(dot(normalize(n), normalize(e))), 2.2), t = z / ${BEAM}.; gl_FragColor = vec4(vec3(1., .92, .76) * k * f * .11 * pow(1. - t, 1.8) / (.35 + t * 2.5), 1.); }` });
  const beams = LAMPS.map((p) => { const b = new THREE.Mesh(cone, air); b.position.set(...p); b.rotation.x = .055; b.rotation.y = p[0] * .04; g.add(b); return b; }); bin.push(cone, air);
  g.userData = { level: 1, set(v, dark = 1) { this.level = v; air.uniforms.k.value = v * dark; beams.forEach((b) => { b.visible = v * dark > .01; }); spots.forEach((s) => { s.intensity = 420 * v; }); }, dispose() { bin.forEach((x) => x.dispose()); } };
  return g;
}

// The vertex colours hold baked shade (ambient occlusion): used for reflections and sky light, not for the paint colour itself.
function shade(m) {
  if (!m.vertexColors) return;
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <aomap_fragment>', 'float shade = vColor.r; reflectedLight.indirectDiffuse *= shade; reflectedLight.indirectSpecular *= shade * mix(shade, 1.0, 0.35);'); };
  m.customProgramCacheKey = () => 'tank-shade';
}
