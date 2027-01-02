// スズキ GSX-R125(国内最終型・2022年) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(3色の塗り分け・縦に2段のLEDライト・液晶の計器)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], PAINT = /^(ca|cb|cl|tnk|seatb|fenp|lime|wht|wht2|stp|rimc)$/;

export class Gsxr125 extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .14); m.lens.roughness = .03; glass(m.clear, .34); m.clear.roughness = .06; glass(m.screenc, .16); m.screenc.color.set('#e4e9ec'); glass(m.scrlip, .55); glass(m.redlens, .55); m.redlens.color.set('#b00812'); m.mirr.color.set('#b9c2c9'); m.mirr.roughness = .015;
    for (const k of SIG) { glass(m[k], .95); m[k].roughness = .12; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); });
    for (const [k, x] of Object.entries(m)) neutral(x, ['mirr', 'alus'].includes(k) ? .28 : .1, PAINT.test(k) ? (this.dims ??= {})[k] = { value: 1 } : 1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .74, .78], eyes: [[0, .77, .785], [0, .712, .795]], eye: .5, tail: [0, .90, -.80], tailSize: .36, front: [.278, .615, .49], rear: [.140, .769, -.935] }); }
  setColor(c) { for (const [k, [color, metal, rough, dim = 1, blue]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); if (blue !== undefined) m.color.b = blue; m.metalness = metal; m.roughness = rough; if (this.dims[k]) this.dims[k].value = dim; } }      // 4つ目は映り込みの強さ、5つ目は青の量
  glow(on) {         // 上の段がロー、下の段も加わってハイ(推定)。両わきの細い車幅灯は点灯中ずっと光る
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.high.emissiveIntensity = lit ? 2.1 : 0; m.low.emissiveIntensity = high ? 2.3 : lit ? .35 : 0; m.high.opacity = 1; m.drl.emissive.set('#f4f7ff'); m.drl.emissiveIntensity = lit ? 1.5 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.8 : 0; m[k].color.set(v ? '#ff8a2a' : '#e0700f'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['inner', '#0a0a0b', 0, .8], ['slat', '#0d0e0f', 0, .5], ['sigrf', '#d5d8da', .3, .35], ['seat', '#1c1d1f', 0, .6], ['plas', '#17181a', .05, .52], ['frcv', '#191b1d', .05, .46], ['rubb', '#121315', .05, .55], ['dash', '#1b1c1e', .05, .52], ['cap', '#131416', .2, .4], ['engb', '#111214', .2, .34], ['exblk', '#232427', .3, .42], ['exm', '#3a352f', .7, .45], ['rsp', '#a3a5a7', .85, .34], ['yks', '#a5a7a9', .8, .38], ['forkg', '#111214', .25, .34], ['swb', '#0d0e10', .25, .24], ['dark', '#111214', .2, .42], ['discr', '#b3b2ae', .85, .30], ['calg', '#b08230', .6, .40], ['alud', '#a4a8ac', .8, .38], ['alus', '#b4b7ba', .85, .30], ['zinc', '#2a2c2f', .5, .45], ['galv', '#a6aaad', .85, .28], ['steel', '#9b9ea1', .85, .3], ['bolt', '#a9adb0', .85, .28], ['silver', '#aeb3b8', .9, .25], ['chaing', '#5c5751', .8, .36], ['spr', '#8e8c86', .85, .34], ['sprk', '#17181a', .2, .4], ['hose', '#101113', 0, .55], ['radf', '#0c0d0e', .1, .6], ['cases', '#8a8d90', .75, .42], ['plw', '#dedcd4', 0, .5], ['glk', '#07080a', .1, .12], ['yelsw', '#d89f12', 0, .45], ['redsw', '#c3201b', 0, .45], ['amblens', '#e0700f', 0, .15]];

// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'gsxr125-glow';
}

// 六角の黒い枠に、紺の地へ琥珀色で出る液晶。上に回転の帯、中央に時速、右にギアと燃料。両わきは警告灯。並びは計器の写真から読んだ(時計は端末の時刻、燃料は満タンのまま)
const DASH = { c: [0, .917, .5], n: [0, .6, -.8], u: [0, .8, .6], w: .1516, h: .0872 }, LCD = { x: 190, y: 92, w: 644, h: 372 }, AMB = '#e7a63a', DIM = '#1d2150', BACK = '#141846';
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', N: 'egc', '-': 'g' };
function digit(g, ch, x, y, w, h, t, off = true) {      // 7本の棒で描く数字
  const B = { a: [0, 0, 1, 0], b: [1, 0, 1, .5], c: [1, .5, 1, 1], d: [0, 1, 1, 1], e: [0, .5, 0, 1], f: [0, 0, 0, .5], g: [0, .5, 1, .5] }, on = SEG[ch] ?? ''; g.lineWidth = t; g.lineCap = 'butt';
  for (const [k, [x0, y0, x1, y1]] of Object.entries(B)) { const lit = on.includes(k); if (!lit && !off) continue; g.strokeStyle = lit ? AMB : DIM; const v = x0 === x1, p = t * .62; g.beginPath(); g.moveTo(x + x0 * w + (v ? 0 : p), y + y0 * h + (v ? p : 0)); g.lineTo(x + x1 * w - (v ? 0 : p), y + y1 * h - (v ? p : 0)); g.stroke(); }
}
function makeMeter() {
  const W = 1024, H = 588, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), geo = new THREE.PlaneGeometry(DASH.w, DASH.h), mat = new THREE.MeshBasicMaterial({ map, transparent: true }), mesh = new THREE.Mesh(geo, mat); mesh.name = 'Meter'; mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.position.set(...DASH.c).addScaledVector(n, -.0002);
  const word = (t, x, y, s, col = AMB, a = 'left') => { g.fillStyle = col; g.textAlign = a; g.textBaseline = 'middle'; g.font = `600 ${s}px "Roboto Condensed", "Arial Narrow", sans-serif`; g.fillText(t, x, y); };
  const num = (t, x, y, w, h, k, gap = w * .42) => { [...t].forEach((ch, i) => { if (ch === ':') { g.fillStyle = AMB; g.fillRect(x + i * (w + gap) + w * .35, y + h * .26, k, k); g.fillRect(x + i * (w + gap) + w * .35, y + h * .66, k, k); } else digit(g, ch, x + i * (w + gap), y, w, h, k); }); };
  const lamp = (x, y, on, col, f) => { g.fillStyle = on ? col : '#17191c'; g.fillRect(x - 27, y - 24, 54, 48); g.strokeStyle = g.fillStyle = on ? '#0b0c0e' : '#3a3d42'; g.lineWidth = 5; f(x, y); }, arrow = (s) => (x, y) => { g.beginPath(); g.moveTo(x + s * 18, y); g.lineTo(x + s * 1, y - 16); g.lineTo(x + s * 1, y - 7); g.lineTo(x - s * 16, y - 7); g.lineTo(x - s * 16, y + 7); g.lineTo(x + s * 1, y + 7); g.lineTo(x + s * 1, y + 16); g.closePath(); g.fill(); };
  const beam = (x, y) => { g.beginPath(); g.arc(x - 1, y, 13, -Math.PI / 2, Math.PI / 2); g.closePath(); g.stroke(); for (const d of [-9, 0, 9]) { g.beginPath(); g.moveTo(x - 8, y + d); g.lineTo(x - 21, y + d); g.stroke(); } }, engine = (x, y) => { g.strokeRect(x - 14, y - 8, 26, 18); g.beginPath(); g.moveTo(x - 8, y - 15); g.lineTo(x + 6, y - 15); g.moveTo(x - 20, y - 4); g.lineTo(x - 20, y + 8); g.stroke(); }, temp = (x, y) => { g.beginPath(); g.moveTo(x, y - 16); g.lineTo(x, y + 6); g.moveTo(x, y - 10); g.lineTo(x + 10, y - 10); g.stroke(); g.beginPath(); g.arc(x, y + 11, 5, 0, 7); g.fill(); };
  const clip = [[0, 300], [0, 176], [150, 0], [874, 0], [1024, 176], [1012, 372], [900, 588], [700, 548], [324, 548], [124, 588], [12, 372]];
  let wait = 1, seen = '', a = 0;
  return { mesh, draw(speed, { rpm, gear }, lampId, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); wait += dt; const d = new Date(), v = Math.round(speed), bar = Math.round(a * 4), clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, run = rpm > 200, key = [v, bar, gear, lampId, side, clock, run].join(); if (wait < .05 || key === seen) return; wait = 0; seen = key;
    g.clearRect(0, 0, W, H); g.save(); g.beginPath(); clip.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip(); g.fillStyle = '#08090b'; g.fillRect(0, 0, W, H); g.fillStyle = BACK; g.fillRect(LCD.x, LCD.y, LCD.w, LCD.h);
    const X = (k) => LCD.x + 22 + k * 46; for (let i = 0; i < 52; i++) { g.fillStyle = i < bar ? AMB : DIM; g.fillRect(X(i / 4) + 1, LCD.y + 14 + Math.max(0, 14 - i * .5), 9, 46 - Math.max(0, 14 - i * .5)); } for (let i = 0; i <= 13; i++) word(i, X(i), LCD.y + 82, 30, i >= 11 ? '#f0762a' : AMB, 'center'); word('×1000 r/min', LCD.x + 18, LCD.y + 114, 22); g.fillStyle = AMB; g.fillRect(LCD.x + 18, LCD.y + 130, 500, 3);
    const t = String(v).padStart(3, ' '); [...t].forEach((ch, i) => digit(g, ch, LCD.x + 40 + i * 96, LCD.y + 160, 64, 150, 17)); word('km/h', LCD.x + 336, LCD.y + 216, 32); num(clock, LCD.x + 334, LCD.y + 150, 17, 38, 5, 7); word('GEAR', LCD.x + 500, LCD.y + 246, 26, AMB, 'center'); digit(g, gear ? String(gear) : 'N', LCD.x + 476, LCD.y + 152, 44, 70, 10); num('000000', LCD.x + 338, LCD.y + 276, 22, 46, 6);
    word('F', LCD.x + 616, LCD.y + 150, 26, AMB, 'center'); word('E', LCD.x + 616, LCD.y + 340, 26, AMB, 'center'); for (let i = 0; i < 6; i++) { g.fillStyle = AMB; g.fillRect(LCD.x + 568 + i * 1.5, LCD.y + 142 + i * 35, 28, 29); }
    lamp(96, 176, side === 'left', '#24d04f', arrow(-1)); lamp(96, 262, !run, '#ff9f1e', engine); lamp(96, 340, false, '#ff4030', temp); lamp(112, 418, lampId === 'high', '#3f83ff', beam); lamp(928, 158, side === 'right', '#24d04f', arrow(1)); lamp(928, 322, !gear, '#2fd06a', (x, y) => word('N', x, y + 2, 34, g.fillStyle, 'center')); lamp(928, 404, v < 5, '#ff9f1e', (x, y) => word('ABS', x, y + 2, 24, g.fillStyle, 'center'));
    g.strokeStyle = bar > 42 ? '#ffffff' : '#4a4d52'; g.lineWidth = 5; g.beginPath(); g.arc(928, 242, 25, 0, 7); g.stroke(); word('RPM', 888, 242, 26, '#a9acb0', 'right'); word('SEL', 214, 500, 26, '#a9acb0'); word('ADJ', 810, 500, 26, '#a9acb0', 'right'); g.restore(); map.needsUpdate = true; mat.color.setScalar(lampId === 'off' ? .8 : 1); },
  dispose() { geo.dispose(); mat.dispose(); map.dispose(); } };
}
