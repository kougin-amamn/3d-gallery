// ホンダ モンキー125(2026年・JB05) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(丸い LED ライト・丸い液晶の計器・チェック柄の座席)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], PAINT = /^(ca|tankp|forkp|sprp)$/;

export class Monkey125 extends Hayabusa {
  constructor(gltf, rig) {        // ライトと計器はハンドルと一緒に向く
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .16); m.lens.roughness = .03; glass(m.clear, .42); m.clear.color.set('#d3dadf'); m.clear.roughness = .08; glass(m.redlens, .55); m.redlens.color.set('#b00812'); m.mirr.color.set('#b9c2c9'); m.mirr.roughness = .015;
    for (const k of SIG) { glass(m[k], .8); m[k].roughness = .12; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    for (const [k, x] of Object.entries(m)) neutral(x, ['chrome', 'mirr', 'forkch', 'alus', 'rimp'].includes(k) ? .28 : .1, PAINT.test(k) ? (this.dims ??= {})[k] = { value: 1 } : 1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .761, .50], eyes: [[0, .761, .51]], eye: .52, tail: [0, .723, -.69], tailSize: .36, front: [.169, .7675, .43], rear: [.120, .704, -.69] }); }
  setColor(c) { for (const [k, [color, metal, rough, dim = 1, blue]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); if (blue !== undefined) m.color.b = blue; m.metalness = metal; m.roughness = rough; if (this.dims[k]) this.dims[k].value = dim; } }      // 4つ目は映り込みの強さ、5つ目は青の量
  glow(on) {         // 丸の中の上半分がロー、下半分がハイ、左右の弧が車幅灯
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.1 : 0; m.high.emissiveIntensity = high ? 2.3 : 0; m.high.opacity = 1; m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 1.8 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.6 : 0; m[k].color.set(v ? '#ff7d14' : '#8b9196'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['inner', '#0b0b0c', 0, .8], ['seat', '#1d1e1f', 0, .55], ['plas', '#141517', .05, .5], ['rubb', '#121315', .05, .55], ['cap', '#121315', .2, .36], ['engs', '#131415', .2, .34], ['whl', '#121314', .15, .45], ['discr', '#8b8a86', .85, .3], ['alus', '#a2a5a8', .9, .24], ['galv', '#9fa4a7', .85, .3], ['chaing', '#6a655f', .8, .36], ['hose', '#101113', 0, .55], ['amblens', '#d9660c', 0, .15], ['engl', '#8b8e90', .92, .27], ['engg', '#7c7f82', .9, .30], ['exm', '#17181a', .1, .6], ['yoke', '#85888b', .85, .30], ['silver', '#c4c7c9', .85, .28], ['dark', '#141517', .05, .55], ['plw', '#c6c5c2', 0, .6], ['pl0', '#9b9a99', 0, .85], ['pl1', '#666567', 0, .85], ['pl2', '#38373b', 0, .85], ['piping', '#e4e3df', 0, .5], ['badge', '#7a060d', 0, .42], ['gold', '#b08a3c', .7, .35], ['redsw', '#c8141c', 0, .35]];

// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'monkey125-glow';
}

// 丸い液晶1つ。上に燃料、中央に速さ、下に走った距離、縁の下に警告灯。並びと大きさは計器の写真から読んだ
const DASH = { c: [0, .8960, .3900], n: [0, .690, -.724], u: [0, .724, .690], r: .0405 }, INK = '#eceef2', GHOST = '#2b3a5c';
const SEG = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'], BAR = { a: [.12, 0, .88, 0], b: [1, .05, 1, .47], c: [1, .53, 1, .95], d: [.12, 1, .88, 1], e: [0, .53, 0, .95], f: [0, .05, 0, .47], g: [.12, .5, .88, .5] };
function makeMeter() {
  const mesh = new THREE.Group(), n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; g.textAlign = 'center'; g.textBaseline = 'middle';
  const word = (t, x, y, s, col = INK) => { g.fillStyle = col; g.font = `600 ${s}px sans-serif`; g.fillText(t, x, y); }, path = (w, col, pts) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); g.stroke(); };
  const digit = (v, x, y, w, h, t) => { for (const k in BAR) { const [a, b, d, e] = BAR[k]; path(t, v !== '' && SEG[v].includes(k) ? INK : GHOST, [[x + a * w, y + b * h], [x + d * w, y + e * h]]); } }, digits = (s, size, x, y, w, h, t, gap) => String(s).padStart(size, ' ').split('').forEach((v, i) => digit(v.trim(), x + i * gap, y, w, h, t));
  const lamp = (x, y, on, col, draw) => { g.fillStyle = on ? col : '#15171a'; g.beginPath(); g.arc(x, y, 50, 0, 7); g.fill(); g.strokeStyle = on ? '#101113' : '#5b5f65'; g.fillStyle = g.strokeStyle; g.lineWidth = 7; draw(x, y); };
  const arrow = (x, y, s) => { g.beginPath(); [[-24, 0], [-4, -20], [-4, -8], [16, -8], [16, 8], [-4, 8], [-4, 20]].forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](x + a * s, y + b)); g.closePath(); g.stroke(); };
  const paint = (kmh, km, gear, high, side, off, abs) => {
    g.fillStyle = '#0a0b0d'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = off ? '#1b2436' : '#24385f'; g.beginPath(); g.arc(512, 482, 372, Math.PI * .922, Math.PI * .078); g.lineTo(800, 655); g.quadraticCurveTo(700, 832, 512, 838); g.quadraticCurveTo(320, 832, 222, 648); g.fill(); if (!off) {
      for (let i = 0; i < 6; i++) { const a = (-26 + i * 10.4) * Math.PI / 180; path(44, i < 5 ? INK : GHOST, [[512 + Math.sin(a) * 300, 482 - Math.cos(a) * 300], [512 + Math.sin(a) * 356, 482 - Math.cos(a) * 356]]); } g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.arc(512, 482, 272, -Math.PI * .65, -Math.PI * .35); g.stroke(); word('E', 346, 260, 54); word('F', 676, 260, 54);
      digits(kmh, 3, 232, 346, 142, 214, 42, 196); word('km/h', 812, 606, 50, INK); path(6, INK, [[166, 650], [858, 650]]); digits(km, 5, 340, 684, 40, 66, 11, 60); word('km', 690, 732, 42); word('TOTAL', 430, 788, 38); }
    lamp(174, 762, abs, '#ffa41e', (x, y) => { g.beginPath(); g.arc(x, y, 24, 0, 7); g.moveTo(x, y - 12); g.lineTo(x, y + 4); g.stroke(); g.fillRect(x - 4, y + 9, 8, 7); });
    lamp(290, 872, high, '#4f8dff', (x, y) => { g.beginPath(); g.moveTo(x + 2, y - 18); g.quadraticCurveTo(x + 34, y, x + 2, y + 18); g.closePath(); for (const d of [-14, 0, 14]) { g.moveTo(x - 30, y + d); g.lineTo(x - 8, y + d); } g.stroke(); });
    lamp(436, 930, side !== 'off', '#3ade70', (x, y) => { arrow(x - 15, y, .9); arrow(x + 15, y, -.9); }); lamp(592, 930, off, '#ffa41e', (x, y) => { g.strokeRect(x - 20, y - 12, 38, 28); path(7, g.strokeStyle, [[x - 10, y - 22], [x + 10, y - 22]]); path(7, g.strokeStyle, [[x - 30, y - 6], [x - 30, y + 10]]); }); lamp(740, 876, !gear && !off, '#35d467', (x, y) => word('N', x, y + 3, 66, g.fillStyle)); map.needsUpdate = true; };
  const face = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: .5, roughness: .4 }), disc = new THREE.Mesh(new THREE.CircleGeometry(DASH.r, 72), face); disc.position.set(...DASH.c).addScaledVector(n, -.0010); disc.quaternion.copy(flat); mesh.add(disc);
  let key = '', wait = 1, run = 0;
  return { mesh, draw(speed, { rpm, gear }, lampId, side, dt) {
    run += speed * dt / 3600; wait += dt; const off = !(rpm > 200), k = [Math.round(speed), Math.floor(run), gear, lampId, side, off, speed < 5].join(); if (k === key || wait < .08) return; wait = 0; key = k; paint(Math.round(speed), Math.floor(run), gear, lampId === 'high', side, off, speed < 5); face.emissiveIntensity = lampId === 'off' ? .4 : .7; },
  dispose() { for (const x of [map, face, disc.geometry]) x.dispose(); } };
}
