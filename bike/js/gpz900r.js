// カワサキ GPZ900R(1984年・初期型 A1) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(2色の塗り分け・縦すじのガラスの四角いライト・大小4つの丸い計器)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], PAINT = /^(ca|grey|pinl)$/;

export class Gpz900r extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .16); m.lens.roughness = .03; glass(m.screenc, .20); m.screenc.color.set('#dfe5e8'); glass(m.redlens, .55); m.redlens.color.set('#b00812'); m.mirr.color.set('#b9c2c9'); m.mirr.roughness = .015;
    for (const k of SIG) { glass(m[k], .9); m[k].roughness = .12; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); });
    for (const [k, x] of Object.entries(m)) neutral(x, ['chrome', 'mirr', 'forkch', 'alus', 'rimp'].includes(k) ? .28 : .1, PAINT.test(k) ? (this.dims ??= {})[k] = { value: 1 } : 1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .858, .72], eyes: [[0, .858, .735]], eye: .66, tail: [0, .8185, -1.06], tailSize: .42, front: [.246, .858, .635], rear: [.225, .7655, -.985] }); }
  setColor(c) { for (const [k, [color, metal, rough, dim = 1, blue]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); if (blue !== undefined) m.color.b = blue; m.metalness = metal; m.roughness = rough; if (this.dims[k]) this.dims[k].value = dim; } }      // 4つ目は映り込みの強さ、5つ目は青の量
  glow(on) {         // 電球1つの反射板。ロー: 上半分、ハイ: 全体。小さな車幅灯はライトを点けると光る
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.1 : 0; m.high.emissiveIntensity = high ? 2.3 : lit ? .7 : 0; m.high.opacity = 1; m.drl.emissive.set('#fff1dc'); m.drl.emissiveIntensity = lit ? 1.6 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.6 : 0; m[k].color.set(v ? '#ff8a2a' : '#d9660c'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['inner', '#0b0b0c', 0, .8], ['seat', '#1b1d20', 0, .58], ['hoop', '#121315', .1, .36], ['plas', '#141517', .05, .5], ['rubb', '#121315', .05, .55], ['dash', '#1a1b1d', .05, .55], ['cap', '#121315', .2, .36], ['engb', '#141619', .25, .42], ['engs', '#08090a', .2, .10], ['exblk', '#0b0c0e', .3, .15], ['forkg', '#2b2d30', .45, .34], ['forkch', '#9a9ea2', 1, .07], ['whl', '#151618', .2, .45], ['rimp', '#b9bcbf', .95, .2], ['discr', '#aaa9a4', .85, .30], ['calg', '#6a685c', .6, .4], ['alud', '#a4a8ac', .8, .38], ['alus', '#c2c5c8', .9, .22], ['swing', '#a0a4a8', .8, .38], ['zinc', '#7e8388', .75, .4], ['galv', '#9fa4a7', .85, .30], ['bolt', '#a9adb0', .85, .28], ['fins', '#d4d6d8', .85, .22], ['chaing', '#6a655f', .8, .36], ['hose', '#101113', 0, .55], ['mesh', '#15161a', .2, .45], ['radf', '#0c0d0e', .1, .6], ['plate2', '#15161a', .05, .5], ['redl2', '#c4141c', 0, .3], ['redr', '#b00f16', 0, .15], ['amblens', '#d9660c', 0, .15], ['frame', '#0c0d0f', .1, .28]];

// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'gpz900r-glow';
}

// 左に回転計(内側に電圧計)、右に速度計、下の左右に燃料計と水温計、その間に警告灯。目盛りの角度と数字は km/h 表示の実車の写真から読んだ
const DASH = { c: [0, 1.010, .541], n: [0, .545, -.838], u: [0, .838, .545], x: .0505, y: .030, r: .0410, sx: .0950, sy: -.045, sr: .0222 }, INK = '#eceae2', RED = '#dc2a26';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textAlign = 'center'; g.textBaseline = 'middle'; return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const D = Math.PI / 180, KMH = (v) => (-122 + v * 240 / 260) * D, RPM = (v) => (-120 + v * 240 / 13) * D, VOLT = (v) => (-62 + (v - 8) * 15.5) * D, at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512];      // 真上から時計回り
  const tick = (g, a, k0, k1, w, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, k0)); g.lineTo(...at(a, k1)); g.stroke(); }, word = (g, t, x, y, s, c = INK) => { g.fillStyle = c; g.font = `600 ${s}px "Roboto Condensed", "Arial Narrow", sans-serif`; g.fillText(t, x, y); }, arc = (g, a, b, k, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(512, 512, k * 512, a - Math.PI / 2, b - Math.PI / 2); g.stroke(); }, back = (g) => { g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, 1024, 1024); };
  const ta = canvas(1024, 1024); back(ta.g); for (let i = 0; i <= 26; i++) { const v = i / 2, big = i % 2 === 0; tick(ta.g, RPM(v), big ? .82 : .87, .95, big ? 15 : 8, v > 10.6 ? RED : INK); if (big) word(ta.g, v, ...at(RPM(v), .69), 78); } arc(ta.g, RPM(10.5), RPM(13), .935, 15, RED);
  arc(ta.g, VOLT(8), VOLT(16), .47, 5, INK); for (let v = 8; v <= 16; v++) { tick(ta.g, VOLT(v), .42, v % 2 ? .46 : .47, 6); if (v % 2 === 0) word(ta.g, v, ...at(VOLT(v), .54), 40); } word(ta.g, 'VOLT', 512, 372, 42); word(ta.g, '×1000 r/min', 512, 820, 58);
  const sp = canvas(1024, 1024); back(sp.g); for (let v = 0; v <= 260; v += 10) { const big = v % 20 === 0; tick(sp.g, KMH(v), big ? .82 : .87, .95, big ? 15 : 8); if (big) word(sp.g, v, ...at(KMH(v), .68), v > 99 ? 66 : 72); } word(sp.g, 'km/h', 512, 860, 62);
  for (const [y, w, t] of [[330, 290, '0 0 0 0 0'], [690, 230, '0 0 0']]) { sp.g.fillStyle = '#17181a'; sp.g.fillRect(512 - w / 2 - 8, y - 36, w + 16, 72); word(sp.g, t, 490, y + 3, 54, '#e6e5de'); sp.g.fillStyle = '#e6e5de'; sp.g.fillRect(512 + w / 2 - 40, y - 32, 42, 64); word(sp.g, '0', 512 + w / 2 - 19, y + 3, 52, '#111'); }
  const small = (a, b, icon) => { const c = canvas(512, 512), g = c.g; g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, 512, 512); g.strokeStyle = INK; for (let i = 0; i <= 4; i++) { const t = (-62 + i * 31) * D; g.lineWidth = i % 2 ? 9 : 16; g.beginPath(); g.moveTo(256 + Math.sin(t) * 176, 300 - Math.cos(t) * 176); g.lineTo(256 + Math.sin(t) * 222, 300 - Math.cos(t) * 222); g.stroke(); } word(g, a, 92, 262, 62); word(g, b, 420, 262, 62); icon(g); return c; };
  const fu = small('E', 'F', (g) => { g.lineWidth = 9; g.strokeRect(226, 176, 44, 62); g.beginPath(); g.moveTo(270, 196); g.lineTo(290, 206); g.lineTo(290, 232); g.stroke(); }), wt = small('C', 'H', (g) => { g.lineWidth = 9; g.beginPath(); g.moveTo(256, 168); g.lineTo(256, 226); g.moveTo(256, 186); g.lineTo(282, 186); g.moveTo(256, 206); g.lineTo(282, 206); g.moveTo(214, 240); g.quadraticCurveTo(235, 226, 256, 240); g.quadraticCurveTo(277, 254, 298, 240); g.stroke(); });
  const face = (c) => new THREE.MeshStandardMaterial({ map: c.map, emissiveMap: c.map, emissive: '#ffffff', emissiveIntensity: .42, roughness: .5 }), faces = [put(new THREE.CircleGeometry(DASH.r, 72), face(ta), -DASH.x, DASH.y, -.0012), put(new THREE.CircleGeometry(DASH.r, 72), face(sp), DASH.x, DASH.y, -.0012), put(new THREE.CircleGeometry(DASH.sr, 48), face(fu), -DASH.sx, DASH.sy, -.0012), put(new THREE.CircleGeometry(DASH.sr, 48), face(wt), DASH.sx, DASH.sy, -.0012)];
  const cap = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: .5 }), hand = new THREE.MeshBasicMaterial({ color: '#ff4a22' }), blade = (w, l, b) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-w, -b, 0, w, -b, 0, w * .5, l, 0, -w * .5, l, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]);
  const needle = (x, y, l, w, c) => { const o = put(blade(w, l, l * .18), hand, x, y, .0012); put(new THREE.CircleGeometry(c, 32), cap, x, y, .0018); return o; }, nt = needle(-DASH.x, DASH.y, .0330, .0010, .0060), ns = needle(DASH.x, DASH.y, .0330, .0010, .0060), nf = needle(-DASH.sx, DASH.sy - .0038, .0165, .0008, .0048), nw = needle(DASH.sx, DASH.sy - .0038, .0165, .0008, .0048), spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), aim = (o, a) => o.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -a)); aim(nf, 30 * D);
  const tell = canvas(1024, 192), tm = new THREE.MeshBasicMaterial({ map: tell.map }), strip = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0605, -.0090, 0, .0605, -.0090, 0, .0472, .0090, 0, -.0472, .0090, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, .89, 1, .11, 1], 2)).setIndex([0, 1, 2, 0, 2, 3]); put(strip, tm, 0, -.0585, .0022); let wait = 1, seen = '', a = 0, b = 0, hot = .1;
  return { mesh, draw(speed, { rpm, gear }, lampId, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); b += (speed - b) * Math.min(1, dt * 10); hot += ((rpm > 200 ? .5 : .1) - hot) * Math.min(1, dt * .05); aim(ns, KMH(Math.min(b, 262))); aim(nt, RPM(Math.min(a, 13.1))); aim(nw, (-62 + hot * 124) * D);
    wait += dt; const run = rpm > 200, key = [gear, lampId, side, run].join(); if (wait < .05 || key === seen) return; wait = 0; seen = key; const g = tell.g; g.fillStyle = '#101113'; g.fillRect(0, 0, 1024, 192);
    [['TURN', side !== 'off', '#ffa22e'], ['HI BEAM', lampId === 'high', '#4f8dff'], ['NEUTRAL', !gear, '#39d36d'], ['OIL', !run, '#ff3b2e']].forEach(([t, on, c], i) => { const x = 190 + i * 215; g.fillStyle = on ? c : '#1f2124'; g.fillRect(x - 92, 52, 184, 92); word(g, t, x, 101, 38, on ? '#0c0d0f' : '#5d6064'); }); tell.map.needsUpdate = true; for (const f of faces) f.material.emissiveIntensity = lampId === 'off' ? .22 : .75; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
