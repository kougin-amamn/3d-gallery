// カワサキ Z H2 SE(2021年・2026年の色) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(緑の鋼管フレーム・上下二段の灯り・ハンドルと一緒に回る液晶の計器と風よけ・2色の塗り分け)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const PAINT = /^(pt|ps|pns|pcw|pbe|pwh|pfd|pwg|pln|dc)/, SIG = ['fl', 'fr', 'rl', 'rr'];

export class Zh2 extends Hayabusa {
  constructor(gltf, rig) {
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .10); m.lens.roughness = .02; m.tail.color.set('#5f6163'); glass(m.clear, .12); m.clear.color.set('#dfe3e5'); m.clear.roughness = .04; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) { glass(m[k], .4); m[k].roughness = .1; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    const skin = this.object.userData.skin; for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k] && skin) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); });
    for (const [k, x] of Object.entries(m)) neutral(x, /^(chrome|mirror)$/.test(k) ? .2 : .1, PAINT.test(k) ? (this.dims ??= {})[k] = { value: 1 } : /^(screenf|trim|satinblk|cowlb|sidec|mirsh|black|dark)/.test(k) ? .55 : 1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .82, .82], eyes: [[-.055, .83, .785], [.055, .83, .785]], eye: .42, tail: [0, .935, -.83], tailSize: .36, front: [.262, .71, .65], rear: [.13, .818, -.87] }); }
  setColor(c) { for (const [k, [color, metal, rough, dim = 1]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); m.metalness = metal; m.roughness = rough; if (this.dims[k]) this.dims[k].value = dim; } }      // 4つ目は映り込みの強さ。つやのある黒だけ弱める
  glow(on) {         // 上の帯がロー、ハイでは下の段も点く。境目の細い線は昼も点く(点き方は推定)
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.0 : 0; m.high.emissiveIntensity = high ? 2.4 : 0; m.high.opacity = 1; m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 1.6 : on ? 1.2 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .85 : .34; m[k].color.set(v ? '#ff8a2a' : '#cfd4d6'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['frameg', '#08651c', .3, .2], ['seatg', '#0a561b', 0, .5], ['meshg', '#1e8a2c', .1, .4], ['cowlb', '#2b2d30', .05, .48], ['sidec', '#2d3033', .05, .46], ['satinblk', '#151618', .05, .42], ['trim', '#17181a', .05, .5], ['trim2', '#131416', .05, .5], ['mirsh', '#1c1d1f', .1, .42], ['seat', '#1a1b1e', 0, .6], ['black', '#101113', .05, .36], ['plastic', '#1a1b1d', .05, .5], ['hose', '#0e0f11', 0, .55], ['screenf', '#101114', .05, .2], ['blackgl', '#08090a', 0, .12], ['rubber', '#121315', 0, .7],
  ['case', '#2e3134', .35, .46], ['case2k', '#141517', .25, .5], ['coverblk', '#1b1c1f', .3, .48], ['charge', '#4a4a4b', .45, .52], ['chred', '#5e0a0e', .35, .46], ['armb', '#1b1c1f', .3, .46], ['swing', '#1a1b1d', .3, .44], ['brk', '#494b4f', .5, .44], ['canb', '#1b1c1e', .3, .42], ['capg', '#54575b', .5, .42], ['shcov', '#808284', .92, .32], ['heelp', '#a9acae', .85, .36], ['capg2', '#a6a9ac', .85, .28], ['gtube', '#a3925c', .85, .26], ['forkin', '#c3c7ca', .95, .12], ['hdrz', '#6e6656', .95, .30], ['muffler', '#6f685c', .9, .42], ['flange', '#7e7c78', .8, .4], ['calsil', '#8b8b8a', .85, .36], ['disc', '#8f9294', .9, .32], ['carrier', '#0e0f10', .3, .4], ['chaing', '#63686a', .8, .38], ['galv', '#777b7e', .85, .36], ['steel', '#b4b7b9', .9, .28], ['lsil', '#a6a8aa', .9, .32], ['shk', '#4b4e52', .5, .42], ['rimgrey', '#5f6265', .4, .5], ['silver', '#9da0a2', .8, .3], ['rad', '#101113', .2, .6], ['braid', '#70757a', .8, .4], ['fluid', '#5e4515', .05, .2], ['amb2', '#c25a08', 0, .3], ['redl', '#980a0e', 0, .15], ['redsw', '#a0141a', 0, .4], ['brass', '#a8823a', .9, .32], ['sight', '#5d605c', .1, .2], ['white', '#c9cccf', 0, .5]];

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'zh2-glow';
}

// 四角い液晶。左下から右上へ立ち上がる回転計の弧(12から赤)、右に速さ、左上にギア、下に時計と温度。並びは計器の写真から読み、数字はこのページで作った
const DASH = { c: [0, 1.06, .4065], n: [0, .6112, -.7915], u: [0, .7915, .6112], w: .092, h: .058 }, INK = '#f1f3f4', RED = '#ff3a2a', GREEN = '#7ed321', DIM = '#8d959b', BAR = '#8f93b5';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 646; const g = canvas.getContext('2d'), map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textBaseline = 'middle';
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  put(new THREE.PlaneGeometry(DASH.w, DASH.h), new THREE.MeshBasicMaterial({ map }), 0, .002, .0018);
  const text = (t, x, y, s, c = INK, a = 'center', w = 700) => { g.fillStyle = c; g.textAlign = a; g.font = `${w} ${s}px "Arial Narrow", "Roboto Condensed", sans-serif`; g.fillText(t, x, y); }, line = (x0, y0, x1, y1, w = 3, c = '#6d757b') => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const at = (v) => { const k = Math.min(1, Math.max(0, v / 14.6)), t = Math.PI * (1 - .5 * k ** .86), x = 1000 + 960 * Math.cos(t), y = 470 - 400 * Math.sin(t); return [x, y, Math.cos(t) * 400, -Math.sin(t) * 960]; };      // 楕円の左上四分の一
  const lamp_ = (x, h, c) => { const o = put(new THREE.CircleGeometry(.0025, 20), new THREE.MeshBasicMaterial({ color: '#121314' }), x, h, .0016); return (on) => o.material.color.set(on ? c : '#121314'); }, lights = { left: lamp_(-.058, .029, '#35f08a'), right: lamp_(.058, .029, '#35f08a'), high: lamp_(-.062, .017, '#4f9dff'), neutral: lamp_(.062, .017, '#35e07a'), abs: lamp_(.066, -.008, '#ffb02e') };
  let wait = 1, seen = '', a = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 16); wait += dt; lights.left(side === 'left'); lights.right(side === 'right'); lights.high(lamp === 'high'); lights.neutral(!gear); lights.abs(speed < 5);
    const d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [gear, Math.round(speed), a.toFixed(1), clock].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key;
    g.fillStyle = '#07080a'; g.fillRect(0, 0, 1024, 646); text('GEAR', 78, 34, 40); text(gear || 'N', 78, 130, 150, GREEN); g.fillStyle = INK; g.beginPath(); g.moveTo(190, 14); g.lineTo(392, 14); g.lineTo(392, 72); g.lineTo(226, 72); g.fill(); text('SPORT', 304, 44, 50, '#0b0c0e');
    g.lineCap = 'butt'; for (const [from, to, c] of [[0, 14.6, '#34374a'], [0, Math.min(a, 12), BAR], [12, 14.6, '#4a1512'], [12, Math.min(a, 14.6), RED]]) { if (to <= from) continue; g.strokeStyle = c; g.lineWidth = 62; g.beginPath(); for (let v = from; v <= to + .001; v += .1) { const [x, y] = at(Math.min(v, to)); g[v === from ? 'moveTo' : 'lineTo'](x, y); } g.stroke(); }
    for (let v = 1; v <= 14; v++) { const [x, y, nx, ny] = at(v), L = Math.hypot(nx, ny), ux = nx / L, uy = ny / L; line(x + ux * 31, y + uy * 31, x + ux * 8, y + uy * 8, 5, v >= 12 ? RED : INK); if (v <= 4 || v % 2 === 0) text(v, x - ux * 12, y - uy * 12, v >= 12 ? 44 : 40, v >= 12 ? RED : INK); } text('×1000 r/min', 1010, 150, 28, INK, 'right');
    text(Math.round(speed), 850, 300, 230, INK, 'right'); text('km/h', 1008, 372, 48, INK, 'right'); line(215, 452, 1010, 452, 7, GREEN); text('F', 128, 462, 34); text('E', 128, 622, 34); for (let i = 0; i < 6; i++) { g.fillStyle = i ? INK : DIM; g.fillRect(150, 450 + i * 31, 40, 25); } line(206, 440, 206, 636, 6, GREEN);
    text('TRIP A', 226, 500, 40, INK, 'left'); text('117.6', 510, 500, 54, INK, 'right'); text('km', 520, 504, 34, INK, 'left'); text('平均', 226, 590, 40, INK, 'left'); text('51', 490, 590, 54, INK, 'right'); text('km/h', 500, 594, 34, INK, 'left'); line(580, 466, 580, 636); text('82 ℃', 770, 500, 50, INK, 'right'); text('26 ℃', 770, 590, 50, INK, 'right'); line(800, 466, 800, 636); text(clock, 1008, 520, 78, INK, 'right'); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
