// ホンダ CB400 SUPER FOUR(NC42 最終型・2019年発表の色) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(色ごとの塗り分け・丸いLEDのライト・二つの丸い計器と間の液晶)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], PAINT = /^(tankp|tailp|sidep|fendp|dwed|dpan|ewed|epan)$/;

export class Cb400sf extends Hayabusa {
  constructor(gltf, rig) {        // ライトと計器はハンドルと一緒に向く
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .10); m.lens.roughness = .02; m.tail.color.set('#8f9294'); glass(m.clear, .14); m.clear.color.set('#dfe3e5'); m.clear.roughness = .04; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) { glass(m[k], .8); m[k].roughness = .12; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); });
    for (const [k, x] of Object.entries(m)) neutral(x, ['chrome', 'mirror', 'barch', 'can', 'exh', 'camcap'].includes(k) ? .28 : .1, PAINT.test(k) ? (this.dims ??= {})[k] = { value: 1 } : 1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .884, .61], eyes: [[0, .884, .62]], eye: .62, tail: [0, .873, -1.02], tailSize: .42, front: [.172, .813, .56], rear: [.174, .749, -.985] }); }
  setColor(c) { for (const [k, [color, metal, rough, dim = 1]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); m.metalness = metal; m.roughness = rough; if (this.dims[k]) this.dims[k].value = dim; } }      // 4つ目は映り込みの強さ
  glow(on) {         // ロー: 中央の上の段、ハイ: 下の段も。外の輪と上の2つの灯りは昼も点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.0 : 0; m.high.emissiveIntensity = high ? 2.3 : lit ? .12 : 0; m.high.opacity = 1; m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 1.8 : on ? 1.3 : 0; m.clear.color.set(m.tail.emissiveIntensity > .05 ? '#b01218' : '#dfe3e5'); m.tail.color.set(m.tail.emissiveIntensity > .05 ? '#5a0a0c' : '#8f9294');
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].color.set(v ? '#ff8a2a' : '#d2540a'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['exh', '#8f8d89', 1, .09], ['can', '#96989a', 1, .07], ['exjoin', '#a19b92', .95, .24], ['galv', '#9a9fa2', .85, .32], ['steel', '#b4b7b9', .9, .28], ['fluid', '#b7b3a4', 0, .2], ['cover', '#242528', .35, .38], ['covr2', '#222326', .25, .44], ['pkring', '#606265', .6, .36], ['chaing', '#55524e', .8, .36], ['cases', '#151618', .2, .44], ['camcov', '#191a1c', .25, .42], ['airb', '#1a1b1e', .05, .5], ['fplast', '#16171a', .05, .5], ['frame', '#0b0c0e', .1, .2], ['black', '#121315', .05, .38], ['acb', '#17181a', .05, .42], ['hose', '#101113', 0, .55], ['forkb', '#17181a', .25, .38], ['rad', '#0a0b0c', .1, .7], ['discr', '#989794', .85, .32], ['swing', '#999b9c', .85, .36], ['hang', '#9fa1a3', .8, .38], ['shroud', '#a8aaac', .85, .3], ['forkin', '#8d9195', 1, .08], ['barch', '#b4b7ba', 1, .07], ['camcap', '#b5b7b9', 1, .05], ['resv', '#55575b', .7, .3], ['spr', '#a3a5a7', .85, .34], ['seat', '#1a1b1e', 0, .6], ['grab', '#17181a', .05, .5], ['carrier', '#141517', .3, .4], ['caliper', '#151618', .25, .42], ['amblens', '#c24a08', 0, .15], ['redl', '#8c0a0c', 0, .18]];

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'cb400sf-glow';
}

// 左に速度計、右に回転計、間に橙の液晶。目盛りと数字の位置は実車の計器の写真から読んだ。警告灯の一部と、燃料・走行距離の数字は飾り
const DASH = { c: [0, 1.0451, .4737], n: [0, .4789, -.8779], u: [0, .8779, .4789], x: .0735, r: .0424 }, INK = '#e9e9e4', RED = '#d8201c', LCD = '#ff8a1e', OFF = '#2b1c10';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textAlign = 'center'; g.textBaseline = 'middle'; return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const KMH = (v) => (v - 96.5) * 1.355 * Math.PI / 180, RPM = (v) => (v - 7.93) * 15.7 * Math.PI / 180, at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512];      // 真上から時計回り
  const text = (g, t, x, y, s, c = INK) => { g.fillStyle = c; g.font = `600 ${s}px "Arial Narrow", "Roboto Condensed", sans-serif`; g.fillText(t, x, y); }, tick = (g, a, k0, k1, w, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, k0)); g.lineTo(...at(a, k1)); g.stroke(); };
  const dots = (g) => { for (const x of [330, 694]) { g.fillStyle = '#55585c'; g.beginPath(); g.arc(x, 512, 15, 0, 7); g.fill(); } };
  const sp = canvas(1024, 1024), ta = canvas(1024, 1024), lc = canvas(512, 592), face = (c) => new THREE.MeshBasicMaterial({ map: c.map });
  put(new THREE.CircleGeometry(DASH.r, 80), face(sp), -DASH.x, 0, -.0086); put(new THREE.CircleGeometry(DASH.r, 80), face(ta), DASH.x, 0, -.0086); put(new THREE.PlaneGeometry(.0519, .0600), new THREE.MeshBasicMaterial({ map: lc.map, transparent: true }), 0, -.0110, -.0109);
  const cap = new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: .5 }), hand = new THREE.MeshBasicMaterial({ color: '#f4f2ea' }), blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0011, -.004, 0, .0011, -.004, 0, .0005, .0335, 0, -.0005, .0335, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]);
  const needle = (x) => { const o = put(blade, hand, x, 0, -.0062); put(new THREE.CircleGeometry(.0072, 36), cap, x, 0, -.0056); return o; }, ns = needle(-DASH.x), nt = needle(DASH.x), spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), aim = (o, a) => o.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -a));
  let wait = 1, seen = '', a = 0, b = 0, trip = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); b += (speed - b) * Math.min(1, dt * 10); aim(ns, KMH(Math.min(b, 184))); aim(nt, RPM(Math.min(a, 15.2))); trip += speed * dt / 3600; wait += dt;
    const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [gear, lamp, side, run, speed < 5, clock, trip.toFixed(1)].join(); if (wait < .08 || key === seen) return; wait = 0; seen = key;
    { const g = sp.g; g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, 1024, 1024); for (let v = 0; v <= 180; v += 2) { const big = v % 20 === 0, mid = v % 10 === 0; tick(g, KMH(v), big ? .84 : mid ? .86 : .89, .95, big ? 11 : mid ? 8 : 4); if (big) text(g, v, ...at(KMH(v), .69), 78); } dots(g); text(g, 'km/h', 512, 330, 62);
      text(g, 'N', 440, 760, 66, gear ? '#1a2a20' : '#35e07a'); text(g, '≡D', 540, 760, 58, lamp === 'high' ? '#4f9dff' : '#1a2230'); text(g, '!', 630, 760, 62, run ? '#2a1a10' : '#ff3a2a'); g.strokeStyle = speed < 5 ? '#e8a01c' : '#2b2210'; g.lineWidth = 7; g.beginPath(); g.arc(512, 860, 40, 0, 7); g.stroke(); text(g, 'ABS', 512, 862, 34, speed < 5 ? '#e8a01c' : '#2b2210'); sp.map.needsUpdate = true; }
    { const g = ta.g; g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, 1024, 1024); g.strokeStyle = RED; g.lineWidth = 46; g.beginPath(); g.arc(512, 512, 462, RPM(12.5) - Math.PI / 2, RPM(15) - Math.PI / 2); g.stroke(); for (let i = 0; i <= 60; i++) { const v = i / 4, big = i % 4 === 0, mid = i % 2 === 0; tick(g, RPM(v), big ? .84 : mid ? .86 : .89, .95, big ? 11 : mid ? 8 : 4, v > 12.5 ? '#0b0c0e' : INK); if (big) text(g, v, ...at(RPM(v), .71), 70); } dots(g); text(g, '×1000 r/min', 512, 330, 50);
      for (const s of [-1, 1]) { g.fillStyle = side === (s > 0 ? 'right' : 'left') ? '#35f08a' : '#16241b'; g.beginPath(); [[78, 0], [34, -40], [34, -16], [0, -16], [0, 16], [34, 16], [34, 40]].forEach(([x, y]) => g.lineTo(512 + s * (x + 20), 790 + y)); g.fill(); } text(g, 'OIL', 512, 880, 40, run ? '#2a1210' : '#ff3a2a'); ta.map.needsUpdate = true; }
    { const g = lc.g, t = (s, x, y, z, c = LCD) => text(g, s, x, y, z, c); g.clearRect(0, 0, 512, 592); t(clock, 256, 96, 74); g.strokeStyle = LCD; g.lineWidth = 7; g.beginPath(); g.roundRect(188, 146, 136, 176, 16); g.stroke(); t(gear || 'N', 256, 240, 150); t(trip.toFixed(1), 300, 390, 84); t('TRIP', 130, 396, 40);
      t('E', 92, 512, 44); t('F', 420, 512, 44); for (let i = 0; i < 7; i++) { g.fillStyle = i < 5 ? LCD : OFF; g.fillRect(122 + i * 39, 490, 33, 40); } lc.map.needsUpdate = true; } },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
