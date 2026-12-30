// CBX400F(1981・NC07) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(二色の塗り分け・針の計器・ハンドルと一緒に向く丸いライト)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';

const PAINT = ['paint', 'accent', 'stripe', 'pin'], SIG = ['fl', 'fr', 'rl', 'rr'];

export class Cbx400f extends Hayabusa {
  constructor(gltf, rig) {        // ライトと計器はフォークに付いているので、ハンドルを切ると一緒に向く
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .20); m.lens.roughness = .03; m.tail.color.set('#8e0a10'); m.tail.roughness = .2;
    for (const k of SIG) { m[k].color.set('#c8620c'); m[k].roughness = .22; } for (const k of ['low', 'high', 'tail', ...SIG]) grade(m[k]);
    m.chrome.color.set('#dfe2e4'); m.chrome.roughness = .07; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015; m.comstar.color.set('#a9acae'); m.seat.roughness = .62;
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .925, .56], eyes: [[0, .925, .57]], eye: .62, tail: [0, .782, -1.05], tailSize: .46, front: [.1365, .80, .53], rear: [.068, .782, -1.05] }); }
  setColor(c) { for (const k of PAINT) { const v = c[k] ?? c.paint, m = this.materials[k]; m.color.set(v.color); m.metalness = v.metal; m.roughness = v.rough; } }
  glow(on) {
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? (high ? 2.6 : 1.7) : 0; m.high.emissiveIntensity = lit ? 2.4 : 0; m.high.opacity = 1;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = 1; } const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? .7 + t * .45 : 0;
  }
}

// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'cbx-glow';
}

// 左に速度計、右に回転計、間に燃料計。目盛りの角度・数字・赤い帯は実車の計器の写真を参考にした
const DASH = { c: [0, 1.0369, .4421], n: [0, .7, -.714], u: [0, .714, .7], x: .0714, r: .0438, fy: -.034, fr: .0257 }, INK = '#ff8a2a', RED = '#e5262a';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n), u = new THREE.Vector3(...DASH.u), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textAlign = 'center'; g.textBaseline = 'middle'; return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const KMH = (v) => (v - 90) * 1.36 * Math.PI / 180, RPM = (v) => (v - 6) * 20.5 * Math.PI / 180, at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512];      // 真上から時計回り
  const back = (g) => { g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, 1024, 1024); }, tick = (g, a, k0, k1, w, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, k0)); g.lineTo(...at(a, k1)); g.stroke(); }, word = (g, t, x, y, s, c = INK) => { g.fillStyle = c; g.font = `600 ${s}px sans-serif`; g.fillText(t, x, y); };
  const arc = (g, a, b, k, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(512, 512, k * 512, a - Math.PI / 2, b - Math.PI / 2); g.stroke(); };
  const sp = canvas(1024, 1024); back(sp.g); for (let v = 0; v <= 180; v += 10) { const big = v % 20 === 0; tick(sp.g, KMH(v), big ? .82 : .86, .92, big ? 13 : 8); if (big) word(sp.g, v, ...at(KMH(v), .685), 84); } arc(sp.g, KMH(80), KMH(180), .935, 16, RED); word(sp.g, 'km/h', 512, 868, 78);
  for (const [y, w] of [[372, 300], [690, 230]]) { sp.g.fillStyle = '#17181a'; sp.g.fillRect(512 - w / 2 - 8, y - 42, w + 16, 84); } word(sp.g, '0 0 0 0 0', 494, 375, 62, '#e9e7e0'); word(sp.g, '0 0 0', 490, 693, 58, '#e9e7e0'); sp.g.fillStyle = '#e9e7e0'; sp.g.fillRect(612, 334, 48, 76); sp.g.fillRect(582, 652, 42, 76); word(sp.g, '0', 636, 375, 60, '#111'); word(sp.g, '0', 603, 693, 56, '#111');
  const ta = canvas(1024, 1024); back(ta.g); ta.g.fillStyle = RED; ta.g.beginPath(); ta.g.moveTo(...at(RPM(11.5), .26)); ta.g.lineTo(...at(RPM(11.0), .58)); ta.g.lineTo(...at(RPM(11.9), .58)); ta.g.fill(); for (let i = 0; i <= 24; i++) { const v = i / 2, big = i % 2 === 0; tick(ta.g, RPM(v), big ? .82 : .86, .92, big ? 13 : 8); if (big) word(ta.g, v, ...at(RPM(v), .70), 84); } arc(ta.g, RPM(11), RPM(12.4), .935, 16, RED); word(ta.g, '×1000 r/min', 512, 850, 64);
  const fu = canvas(1024, 1024); back(fu.g); arc(fu.g, -1.25, 1.05, .74, 62, INK); arc(fu.g, -1.25, -.80, .74, 62, RED); fu.g.fillStyle = '#0b0c0e'; for (let i = 1; i < 6; i++) tick(fu.g, -1.25 + i * .383, .64, .84, 16, '#0b0c0e'); word(fu.g, 'RES', 230, 600, 96); word(fu.g, 'F', 800, 600, 110); word(fu.g, 'FUEL', 512, 780, 104);
  const lamp = (c) => new THREE.MeshStandardMaterial({ map: c.map, emissiveMap: c.map, emissive: '#ffffff', emissiveIntensity: .42, roughness: .5 }), faces = [put(new THREE.CircleGeometry(DASH.r, 64), lamp(sp), -DASH.x, 0, -.0032), put(new THREE.CircleGeometry(DASH.r, 64), lamp(ta), DASH.x, 0, -.0032), put(new THREE.CircleGeometry(DASH.fr, 48), lamp(fu), 0, DASH.fy, -.0052)];
  const cap = new THREE.MeshStandardMaterial({ color: '#141517', roughness: .5 }), hand = new THREE.MeshBasicMaterial({ color: '#ff4a22' }), blade = (w, l) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, w * .45, l, 0, -w * .45, l, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]);
  const needle = (x, y, l, k) => { const o = put(blade(.0010 * (l > .02 ? 1.2 : 1), l), hand, x, y, k); put(new THREE.CircleGeometry(l * .20, 28), cap, x, y, k + .0006); return o; }, ns = needle(-DASH.x, 0, .0335, -.0016), nt = needle(DASH.x, 0, .0335, -.0016), nf = needle(0, DASH.fy, .0165, -.0038), spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), aim = (o, a) => o.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -a)); aim(nf, .55);
  const tell = [canvas(384, 256), canvas(384, 256)]; tell.forEach((c, i) => put(new THREE.PlaneGeometry(.045, .030), new THREE.MeshBasicMaterial({ map: c.map, transparent: true }), i ? .0555 : -.0555, -.0655, -.0068)); let wait = 1, seen = '', a = 0, b = 0;
  const box = (g, x, y, w, h, on, c, t) => { g.fillStyle = on ? c : '#1c1d20'; g.fillRect(x, y, w, h); g.fillStyle = on ? '#0c0d0f' : '#77797c'; g.font = '600 32px sans-serif'; g.fillText(t, x + w / 2, y + h / 2); };
  return { mesh, draw(speed, { rpm, gear }, lampId, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); b += (speed - b) * Math.min(1, dt * 10); aim(ns, KMH(Math.min(b, 182))); aim(nt, RPM(Math.min(a, 12.6)));
    wait += dt; const run = rpm > 200, key = [gear, lampId, side, run, speed > 80].join(); if (wait < .05 || key === seen) return; wait = 0; seen = key; for (const { g } of tell) g.clearRect(0, 0, 384, 256);
    box(tell[0].g, 14, 60, 150, 90, side === 'left', '#39d36d', 'TURN'); box(tell[0].g, 176, 24, 190, 86, !run, '#ff3b2e', 'OIL'); box(tell[0].g, 176, 122, 190, 86, speed > 80, '#ff3b2e', '速度警告'); box(tell[1].g, 14, 24, 190, 86, !gear, '#39d36d', 'NEUTRAL'); box(tell[1].g, 14, 122, 190, 86, lampId === 'high', '#4f8dff', 'HIGH BEAM'); box(tell[1].g, 216, 60, 150, 90, side === 'right', '#39d36d', 'TURN'); tell.forEach(({ map }) => { map.needsUpdate = true; }); for (const f of faces) f.material.emissiveIntensity = lampId === 'off' ? .22 : .75; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
