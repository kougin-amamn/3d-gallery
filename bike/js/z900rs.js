// Z900RS(2018年モデル) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(色ごとの塗り分け・丸いLEDのライト・二つの丸い計器と間の液晶)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], BAND = /^[abc]_/;

export class Z900rs extends Hayabusa {
  constructor(gltf, rig) {        // ライトと計器はハンドルと一緒に向く
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .10); m.lens.roughness = .02; glass(m.redlens, .5); m.redlens.color.set('#b00812'); m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) { glass(m[k], .4); m[k].roughness = .1; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    this.bands = []; get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) { this.bands.push(o); Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); } });
    for (const [k, x] of Object.entries(m)) neutral(x, ['chrome', 'mirror', 'barch', 'can', 'exh'].includes(k) ? .28 : .1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .879, .65], eyes: [[0, .879, .66]], eye: .62, tail: [0, .862, -.95], tailSize: .42, front: [.215, .884, .54], rear: [.225, .771, -.875] }); }
  setColor(c) {       // 塗り分けの帯は、その色の一覧に名前があるものだけを見せる
    for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); m.metalness = metal; m.roughness = rough; }
    for (const o of this.bands) o.visible = !BAND.test(o.material.name) || o.material.name in c.parts;
  }
  glow(on) {         // ロー: 上の段、ハイ: 下の段も。外の輪と中央の灯りは昼も点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.0 : 0; m.high.emissiveIntensity = high ? 2.2 : lit ? .15 : 0; m.high.opacity = 1; m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 2.0 : on ? 1.4 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .85 : .40; m[k].color.set(v ? '#ff8a2a' : '#cfd4d6'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['exh', '#a9a8a5', 1, .12], ['can', '#b4b6b8', 1, .15], ['skid', '#6d6e70', .8, .38], ['exjoin', '#94806f', .9, .28], ['galv', '#8b9194', .85, .34], ['steel', '#b4b7b9', .9, .28], ['fluid', '#6e4c10', 0, .2], ['cover', '#111214', .15, .27], ['cases', '#131416', .15, .44], ['finb', '#121315', .15, .42], ['frame', '#0c0d0f', .1, .24], ['trim2', '#1a1b1d', .05, .5], ['black', '#131416', .05, .36], ['acb', '#070708', .1, .09], ['hose', '#101113', 0, .55], ['forkt', '#0a0b0c', .2, .18], ['rad', '#08090a', .1, .7], ['disc', '#b3b6b8', .8, .32], ['swing', '#101113', .15, .36]];

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'z900rs-glow';
}

// 左に速度計、右に回転計、間に青い液晶。目盛り・警告灯の並びは2018年型の計器の写真から読んだ。水温・燃料・時計の下の数字は飾り
const DASH = { c: [0, 1.062, .4846], n: [0, .5219, -.853], u: [0, .853, .5219], x: .0655, r: .0418 }, INK = '#eceae2', RED = '#e02420', LCD = '#16245a', LIT = '#f1f5ff';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textAlign = 'center'; g.textBaseline = 'middle'; return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const KMH = (v) => (v - 120) * .983 * Math.PI / 180, RPM = (v) => (v - 6) * 19.67 * Math.PI / 180, at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512];      // 真上から時計回り
  const text = (g, t, x, y, s, c = INK) => { g.fillStyle = c; g.font = `600 ${s}px "Arial Narrow", "Roboto Condensed", sans-serif`; g.fillText(t, x, y); }, tick = (g, a, k0, k1, w, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, k0)); g.lineTo(...at(a, k1)); g.stroke(); };
  const dots = (g) => { for (const x of [330, 694]) { g.fillStyle = '#55585c'; g.beginPath(); g.arc(x, 512, 15, 0, 7); g.fill(); } };
  const sp = canvas(1024, 1024), ta = canvas(1024, 1024), lc = canvas(512, 740), face = (c) => new THREE.MeshBasicMaterial({ map: c.map });
  put(new THREE.CircleGeometry(DASH.r, 80), face(sp), -DASH.x, 0, -.0078); put(new THREE.CircleGeometry(DASH.r, 80), face(ta), DASH.x, 0, -.0078); put(new THREE.PlaneGeometry(.0455, .0658), face(lc), 0, -.0075, -.0092);
  const cap = new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: .5 }), hand = new THREE.MeshBasicMaterial({ color: '#f4f2ea' }), blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0011, -.004, 0, .0011, -.004, 0, .0005, .0335, 0, -.0005, .0335, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]);
  const needle = (x) => { const o = put(blade, hand, x, 0, -.0055); put(new THREE.CircleGeometry(.0072, 36), cap, x, 0, -.0050); return o; }, ns = needle(-DASH.x), nt = needle(DASH.x), spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), aim = (o, a) => o.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -a));
  const tell = [-1, 1].map((s) => put(new THREE.ShapeGeometry(new THREE.Shape([[0, .0042], [.0052, 0], [0, -.0042], [0, -.0017], [-.0042, -.0017], [-.0042, .0017], [0, .0017]].map(([x, y]) => new THREE.Vector2(x * s, y)))), new THREE.MeshBasicMaterial({ color: '#12301f' }), s * .0330, -.0475, -.0088));
  let wait = 1, seen = '', a = 0, b = 0, trip = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); b += (speed - b) * Math.min(1, dt * 10); aim(ns, KMH(Math.min(b, 244))); aim(nt, RPM(Math.min(a, 12.2))); trip += speed * dt / 3600; wait += dt;
    const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [gear, lamp, side, run, speed < 5, clock, trip.toFixed(1)].join(); if (wait < .08 || key === seen) return; wait = 0; seen = key;
    { const g = sp.g; g.fillStyle = '#0d0e10'; g.fillRect(0, 0, 1024, 1024); for (let v = 0; v <= 240; v += 5) { const big = v % 20 === 0, mid = v % 10 === 0; tick(g, KMH(v), big ? .84 : mid ? .87 : .90, .95, big ? 12 : mid ? 8 : 5); if (big) text(g, v, ...at(KMH(v), .71), 74); } dots(g); text(g, 'km/h', 512, 690, 62);
      [['FI', !run, '#ffa21e'], ['ABS', speed < 5, '#ffa21e'], ['!', !run, '#ffa21e'], ['KTRC', false, '#ffa21e']].forEach(([t, on, c], i) => text(g, t, 300 + i * 142, 850 - (i === 0 || i === 3 ? 34 : 0), 48, on ? c : '#303236')); sp.map.needsUpdate = true; }
    { const g = ta.g; g.fillStyle = '#0d0e10'; g.fillRect(0, 0, 1024, 1024); g.strokeStyle = RED; g.lineWidth = 34; g.beginPath(); g.arc(512, 512, 478, RPM(10) - Math.PI / 2, RPM(12) - Math.PI / 2); g.stroke(); for (let i = 0; i <= 48; i++) { const v = i / 4, big = i % 4 === 0, mid = i % 2 === 0; tick(g, RPM(v), big ? .84 : mid ? .87 : .90, .95, big ? 12 : mid ? 8 : 5); if (big) text(g, v, ...at(RPM(v), .70), 78); } dots(g); text(g, '×1000r/min', 512, 690, 58);
      text(g, 'N', 360, 850, 76, gear ? '#1f3326' : '#35e07a'); text(g, '≡D', 660, 850, 66, lamp === 'high' ? '#4f9dff' : '#1f2a3d'); ta.map.needsUpdate = true; }
    { const g = lc.g, t = (s, x, y, z, c = LIT) => text(g, s, x, y, z, c); g.fillStyle = '#0a0b0e'; g.fillRect(0, 0, 512, 740); g.fillStyle = run ? '#3a1014' : '#ff3a4e'; g.beginPath(); g.ellipse(256, 52, 130, 30, 0, 0, 7); g.fill(); g.fillStyle = LCD; g.beginPath(); g.roundRect(18, 110, 476, 612, 22); g.fill();
      for (let i = 0; i < 6; i++) { g.fillStyle = LIT; g.fillRect(48, 250 + i * 34, 30, 26); } t('F', 104, 262, 40); t('E', 104, 434, 40); g.strokeStyle = LIT; g.lineWidth = 7; g.beginPath(); g.moveTo(440, 240); g.lineTo(462, 255); g.lineTo(462, 430); g.lineTo(440, 445); g.stroke(); t('H', 412, 262, 40); t('C', 412, 434, 40); g.fillStyle = LIT; g.fillRect(470, 350, 14, 84); t('KTRC 1', 256, 172, 42); t('GEAR', 256, 236, 40); t(gear || 'N', 256, 345, 168); t(clock, 256, 520, 96);
      g.fillRect(36, 578, 440, 4); t('TRIP A', 110, 650, 40); t(trip.toFixed(1), 360, 630, 84); t('km', 440, 694, 34); lc.map.needsUpdate = true; }
    tell.forEach((o, i) => o.material.color.set(side === (i ? 'right' : 'left') ? '#35f08a' : '#12301f')); },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
