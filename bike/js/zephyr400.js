// ゼファー400(1991年型・ZR400C) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(二つの丸い計器・琥珀色のウインカー・ハンドルと一緒に向く丸いライト)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';

const PAINT = ['accent'], SIG = ['fl', 'fr', 'rl', 'rr'];

export class Zephyr400 extends Hayabusa {
  constructor(gltf, rig) {        // ライトと計器はフォークに付いているので、ハンドルを切ると一緒に向く
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .20); m.lens.roughness = .03; m.tail.color.set('#8e0a10'); m.tail.roughness = .2;
    for (const k of SIG) { m[k].color.set('#c8620c'); m[k].roughness = .22; } for (const k of ['low', 'high', 'tail', ...SIG]) grade(m[k]);
    m.chrome.color.set('#dfe2e4'); m.chrome.roughness = .07; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015; m.comstar.color.set('#b4b7b9'); m.seat.roughness = .58; m.alu.roughness = .42; m.alu.metalness = .45; m.alu.color.set('#cfd1d2'); m.covr.color.set('#d2d4d5');
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .888, .56], eyes: [[0, .888, .575]], eye: .62, tail: [0, .834, -1.045], tailSize: .46, front: [.231, .889, .52], rear: [.18, .7395, -.955] }); }
  setColor(c) { for (const k of PAINT) { const v = c[k] ?? c.paint, m = this.materials[k]; m.color.set(v.color); m.metalness = v.metal; m.roughness = v.rough; } }
  glow(on) {
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? (high ? 2.6 : 1.7) : 0; m.high.emissiveIntensity = lit ? 2.4 : 0; m.high.opacity = 1;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = 1; } const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? .7 + t * .45 : 0;
  }
}

// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'zephyr-glow';
}

// 左に速度計、右に回転計(燃料計つき)。目盛りの角度・数字・赤い印は1991年型の計器の写真から読んだ
const DASH = { c: [0, 1.0651, .4417], n: [0, .622, -.783], u: [0, .783, .622], x: .0575, r: .0411 }, INK = '#e9e9e2', RED = '#d8262b';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textAlign = 'center'; g.textBaseline = 'middle'; return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const KMH = (v) => (v - 90) * 1.3 * Math.PI / 180, RPM = (v) => (v - 7) * 16.6 * Math.PI / 180, at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512];      // 真上から時計回り
  const back = (g) => { g.fillStyle = '#0b0c0d'; g.fillRect(0, 0, 1024, 1024); }, tick = (g, a, k0, k1, w, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, k0)); g.lineTo(...at(a, k1)); g.stroke(); }, word = (g, t, x, y, s, c = INK) => { g.fillStyle = c; g.font = `600 ${s}px sans-serif`; g.fillText(t, x, y); };
  const arc = (g, a, b, k, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(512, 512, k * 512, a - Math.PI / 2, b - Math.PI / 2); g.stroke(); };
  const sp = canvas(1024, 1024); back(sp.g); for (let v = 0; v <= 180; v += 5) { const big = v % 20 === 0, mid = v % 10 === 0; tick(sp.g, KMH(v), big ? .79 : mid ? .83 : .87, .94, big ? 15 : mid ? 11 : 6); if (big) word(sp.g, v, ...at(KMH(v), .655), 76); } word(sp.g, 'km/h', 512, 850, 74);
  for (const [y, w, t, l] of [[388, 300, '0 0 0 0 0', '0'], [700, 230, '0 0 0', '0']]) { sp.g.fillStyle = '#191a1c'; sp.g.fillRect(512 - w / 2 - 8, y - 38, w + 16, 76); word(sp.g, t, 490, y + 3, 56, '#e6e5de'); sp.g.fillStyle = '#e6e5de'; sp.g.fillRect(512 + w / 2 - 40, y - 34, 44, 68); word(sp.g, l, 512 + w / 2 - 18, y + 3, 54, '#111'); }
  const ta = canvas(1024, 1024); back(ta.g); for (let i = 0; i <= 28; i++) { const v = i / 2, big = i % 2 === 0; tick(ta.g, RPM(v), big ? .79 : .85, .94, big ? 15 : 8, v > 11.4 ? RED : INK); if (big) word(ta.g, v, ...at(RPM(v), .66), 74); } arc(ta.g, RPM(11.9), RPM(14), .505, 15, RED); arc(ta.g, RPM(12.1), RPM(13.8), .455, 9, RED); word(ta.g, '×1000 r/min', 512, 700, 58);
  ta.g.save(); ta.g.beginPath(); ta.g.moveTo(400, 775); ta.g.lineTo(624, 775); ta.g.lineTo(690, 905); ta.g.lineTo(334, 905); ta.g.closePath(); ta.g.fillStyle = '#18191b'; ta.g.fill(); ta.g.restore(); ta.g.strokeStyle = INK; ta.g.lineWidth = 9; ta.g.beginPath(); ta.g.arc(512, 1010, 150, -Math.PI * .72, -Math.PI * .28); ta.g.stroke(); ta.g.strokeStyle = RED; ta.g.lineWidth = 16; ta.g.beginPath(); ta.g.arc(512, 1010, 150, -Math.PI * .76, -Math.PI * .69); ta.g.stroke(); word(ta.g, 'E', 372, 880, 40); word(ta.g, 'F', 652, 880, 40); word(ta.g, 'FUEL', 512, 805, 34);
  const lamp = (c) => new THREE.MeshStandardMaterial({ map: c.map, emissiveMap: c.map, emissive: '#ffffff', emissiveIntensity: .42, roughness: .5 }), faces = [put(new THREE.CircleGeometry(DASH.r, 72), lamp(sp), -DASH.x, 0, -.0024), put(new THREE.CircleGeometry(DASH.r, 72), lamp(ta), DASH.x, 0, -.0024)];
  const cap = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: .5 }), hand = new THREE.MeshBasicMaterial({ color: '#f1efe6' }), blade = (w, l, b) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-w, -b, 0, w, -b, 0, w * .6, l, 0, -w * .6, l, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]);
  const needle = (x) => { const o = put(blade(.0011, .0330, .0085), hand, x, 0, -.0002); put(new THREE.CircleGeometry(.0062, 32), cap, x, 0, -.0008); return o; }, ns = needle(-DASH.x), nt = needle(DASH.x), nf = put(blade(.0006, .0105, 0), hand, DASH.x, -.0310, -.0016), spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), aim = (o, a) => o.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -a)); aim(nf, .5);
  const tell = [canvas(384, 192), canvas(384, 192)]; tell.forEach((c, i) => put(new THREE.PlaneGeometry(.044, .0210), new THREE.MeshBasicMaterial({ map: c.map, transparent: true }), i ? .0455 : -.0455, -.0690, -.0148)); let wait = 1, seen = '', a = 0, b = 0;
  const box = (g, x, on, c, t) => { g.fillStyle = on ? c : '#2a2b2e'; g.beginPath(); g.roundRect(x, 34, 150, 124, 30); g.fill(); g.fillStyle = on ? '#0c0d0f' : '#8a8c8f'; g.font = '700 60px sans-serif'; g.fillText(t, x + 75, 100); };
  return { mesh, draw(speed, { rpm, gear }, lampId, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); b += (speed - b) * Math.min(1, dt * 10); aim(ns, KMH(Math.min(b, 182))); aim(nt, RPM(Math.min(a, 14.2)));
    wait += dt; const run = rpm > 200, key = [gear, lampId, side, run].join(); if (wait < .05 || key === seen) return; wait = 0; seen = key; for (const { g } of tell) g.clearRect(0, 0, 384, 192);
    box(tell[0].g, 24, !run, '#ff3b2e', 'OIL'); box(tell[0].g, 210, side !== 'off', '#ffb02e', '⇔'); box(tell[1].g, 24, !gear, '#39d36d', 'N'); box(tell[1].g, 210, lampId === 'high', '#4f8dff', '≡D'); tell.forEach(({ map }) => { map.needsUpdate = true; }); for (const f of faces) f.material.emissiveIntensity = lampId === 'off' ? .22 : .75; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
