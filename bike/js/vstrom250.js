// スズキ Vストローム250(2026年モデル) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(色ごとの塗り分け・丸いLEDのライト・白黒が反転した液晶の計器)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], PAINT = /^(tankp|beakp|shrp|dyel|dblk)$/;

export class VStrom250 extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .10); m.lens.roughness = .02; glass(m.screenc, .22); m.screenc.color.set('#dfe5e8'); glass(m.clear, .30); m.clear.color.set('#e6eaec'); m.clear.roughness = .05; glass(m.redlens, .5); m.redlens.color.set('#b00812'); m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) { glass(m[k], .9); m[k].roughness = .12; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); });
    for (const [k, x] of Object.entries(m)) neutral(x, ['chrome', 'mirror', 'forkch', 'lrefl'].includes(k) ? .28 : .1, PAINT.test(k) ? (this.dims ??= {})[k] = { value: 1 } : 1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .953, .70], eyes: [[0, .953, .71]], eye: .60, tail: [0, .872, -.985], tailSize: .36, front: [.214, .945, .56], rear: [.190, .911, -.945] }); }
  setColor(c) { for (const [k, [color, metal, rough, dim = 1, blue]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); if (blue !== undefined) m.color.b = blue; m.metalness = metal; m.roughness = rough; if (this.dims[k]) this.dims[k].value = dim; } }      // 4つ目は映り込みの強さ、5つ目は青の量(画面の明るさ補正で黄色に青が混じって白っぽくなるので、0より小さくして打ち消す)
  glow(on) {         // ロー: 下の横長の玉、ハイ: 上の玉も。左右のC形の車幅灯は昼も点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.0 : 0; m.high.emissiveIntensity = high ? 2.3 : lit ? .12 : 0; m.high.opacity = 1; m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 2.0 : on ? 1.5 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.6 : 0; m[k].color.set(v ? '#ff8a2a' : '#c8601c'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['fplast', '#17191b', .05, .5], ['trim', '#1b1d20', .05, .5], ['trim2', '#17181b', .05, .5], ['tailb', '#1c1e21', .05, .46], ['bracketb', '#1a1b1e', .05, .5], ['seat', '#202226', 0, .62], ['carr', '#c9cccf', .55, .38], ['skid', '#45484b', .35, .42], ['guard', '#17181b', .1, .44], ['can', '#141518', .1, .46], ['canend', '#b9b5ad', .95, .26], ['exh', '#131416', .1, .5], ['cases', '#17181a', .2, .44], ['lcov', '#1b1c1f', .25, .42], ['covr2', '#1b1c1f', .2, .46], ['frame', '#0c0d0f', .1, .28], ['swing', '#141517', .15, .36], ['hang', '#7d7f82', .75, .38], ['black', '#121315', .05, .42], ['blackgl', '#08090b', .05, .12], ['hose', '#101113', 0, .55], ['forkb', '#121315', .2, .32], ['forkch', '#9a9ea2', 1, .07], ['wheel', '#121315', .2, .34], ['wheelr', '#0f1012', .2, .28], ['discr', '#b4b4b2', .85, .30], ['carrier', '#131416', .3, .4], ['caliper', '#141517', .25, .42], ['spr', '#a3a7ab', .85, .30], ['chaing', '#6a655f', .8, .36], ['galv', '#9fa4a7', .85, .30], ['bolt', '#a9adb0', .85, .28], ['alu', '#b4b7ba', .85, .28], ['barb', '#111214', .2, .32], ['mesh', '#1a1b1d', .2, .45], ['rad', '#0a0b0c', .1, .7], ['amblens', '#c8601c', 0, .15], ['lrefl', '#c2c8cd', 1, .12]];

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'vstrom250-glow';
}

// 黒地に白い数字が光る液晶。目盛りと数字の並びは実車の計器の写真から読んだ。燃料・走行距離の数字は飾り。絵の単位は 0.1 mm
const DASH = { c: [0, 1.1116, .4941], n: [0, .4806, -.877], u: [0, .877, .4806] }, INK = '#eceae2', WARM = '#d9b98a', DIM = '#1c1d22';
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', N: 'egc' };
const TACH = [459, 487, 530, 574, 618, 662, 707, 751, 795, 840, 884, 929, 968].map((x) => 715 + (x - 720) * 1.661);
function makeMeter() {
  const mesh = new THREE.Group(), n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), q = document.createElement('canvas'); q.width = 1430; q.height = 660; mesh.name = 'Meter';
  const g = q.getContext('2d'), map = new THREE.CanvasTexture(q); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const geo = new THREE.PlaneGeometry(.143, .066), mat = new THREE.MeshBasicMaterial({ map, transparent: true }), o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(n, .0014); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), u, n)); mesh.add(o);
  const X = (x) => 715 + (x - 720) * 1.661, Y = (y) => 330 + (y - 517) * 1.661, box = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, line = (c, w, ...p) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(y))); g.stroke(); };
  const t = (s, x, y, z, c = INK, al = 'center') => { g.fillStyle = c; g.font = `600 ${z}px "Roboto Condensed", "Arial Narrow", sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(s, X(x), Y(y)); };
  const digit = (d, x, y, w, h, e) => {      // 7つの棒で描く数字。消えている棒は描かない
    const on = SEG[d] ?? '', a = (k, ...p) => { if (!on.includes(k)) return; g.fillStyle = INK; g.beginPath(); p.forEach(([i, j]) => g.lineTo(x + i, y + j)); g.fill(); }, m = h / 2, s = e * .55, k = 3;
    a('a', [k, 0], [w - k, 0], [w - e - k, e], [e + k, e]); a('d', [e + k, h - e], [w - e - k, h - e], [w - k, h], [k, h]); a('g', [e, m - s], [w - e, m - s], [w - e / 2, m], [w - e, m + s], [e, m + s], [e / 2, m]);
    a('f', [0, k], [e, e + k], [e, m - s - k], [0, m - k]); a('e', [0, m + k], [e, m + s + k], [e, h - e - k], [0, h - k]); a('b', [w, k], [w, m - k], [w - e, m - s - k], [w - e, e + k]); a('c', [w, m + k], [w, h - k], [w - e, h - e - k], [w - e, m + s + k]);
  };
  const num = (s, right, y, w, h, e, gap) => [...String(s)].reverse().forEach((d, i) => digit(d, X(right) - (i + 1) * w - i * gap, Y(y), w, h, e));
  let wait = 1, seen = '', a = 0, trip = 13.9;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (Math.min(12, rpm / 1000) - a) * Math.min(1, dt * 14); trip += speed * dt / 3600; wait += dt; const run = rpm > 200, d = new Date(), clock = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`, v = Math.round(speed), key = [v, gear, lamp, side, run, clock, a.toFixed(1), trip.toFixed(1), speed < 5].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key;
    g.clearRect(0, 0, 1430, 660); box('#0a0b10', X(450), Y(391), X(996) - X(450), Y(674) - Y(391));
    for (let i = 0; i <= 12; i++) { line(WARM, 3, [720 + (TACH[i] - 715) / 1.661 - 6, 400], [720 + (TACH[i] - 715) / 1.661, 446]); t(i, 720 + (TACH[i] - 715) / 1.661 + 3, 456, 30, WARM); }
    { const i = Math.min(11, Math.floor(a)), end = TACH[i] + (TACH[i + 1] - TACH[i]) * (a - i); for (let x = TACH[0]; x < end; x += 9) box(x > TACH[10] + 30 ? '#ffb04a' : INK, x, Y(408), 7, 46); } box(WARM, TACH[10] + 42, Y(438), TACH[12] - TACH[10] - 40, 5);
    t('×1000 r/min', 458, 480, 20, WARM, 'left'); line(WARM, 3, [452, 493], [655, 489], [680, 474], [990, 462]); line(WARM, 3, [452, 651], [668, 651], [686, 659]); line(WARM, 2, [686, 524], [815, 520], [838, 476]); line(WARM, 2, [686, 578], [812, 578]);
    num(v, 678, 498, 138, 222, 27, 20); t('km/h', 702, 613, 34); num(clock.slice(2), 803, 476, 34, 62, 8, 9); num(clock.slice(0, 2), 746, 476, 34, 62, 8, 9); box(INK, X(749), Y(488), 7, 7); box(INK, X(749), Y(502), 7, 7);
    digit(gear || 'N', X(846), Y(479), 80, 124, 17); box(WARM, X(828), Y(560), X(910) - X(828), 24); t('GEAR', 869, 567.5, 24, '#15161b'); t('TRIP A', 774, 592, 28, WARM); { const s = trip.toFixed(1); num(s.slice(-1), 913, 599, 36, 64, 8, 10); num(s.slice(0, -2), 884, 599, 36, 64, 8, 10); box(INK, X(887), Y(636), 7, 7); }
    for (let i = 0; i < 5; i++) { g.fillStyle = i < 4 ? INK : WARM; g.beginPath(); [[918, 604], [946, 600], [946, 618], [918, 618]].forEach(([x, y]) => g.lineTo(X(x), Y(y - i * 26.5))); g.fill(); } t('F', 936, 484, 20, WARM); t('E', 938, 630, 20, WARM);
    for (const [s, x, y] of [['left', 388, 337], ['right', 1038, 322]]) { const k = s === 'left' ? -1 : 1; g.fillStyle = side === s ? '#35f08a' : '#33363c'; g.beginPath(); [[20, 0], [2, -18], [2, -8], [-18, -8], [-18, 8], [2, 8], [2, 18]].forEach(([i, j]) => g.lineTo(X(x) + k * i * 1.5, Y(y) + j * 1.5)); g.fill(); }
    t('!', 337, 457, 52, run ? DIM : '#ff8a2a'); t('FI', 337, 518, 46, run ? DIM : '#ffa22e'); t('N', 340, 583, 62, gear ? DIM : '#35e07a'); t('RPM', 1038, 435, 34); g.lineWidth = 5; g.strokeStyle = '#8f959b'; g.beginPath(); g.arc(X(1099), Y(434), 42, 0, 7); g.stroke(); g.fillStyle = a > 10.4 ? '#f4f6ff' : '#43474f'; g.beginPath(); g.arc(X(1099), Y(434), 32, 0, 7); g.fill(); g.fillStyle = run ? '#4a1a1c' : '#ff3a2a'; g.beginPath(); g.arc(X(1101), Y(497), 30, 0, 7); g.fill(); line('#8f959b', 4, [1002, 493], [1078, 493]); line('#8f959b', 4, [1002, 555], [1030, 555], [1078, 508]);
    t('ABS', 1102, 562, 30, speed < 5 ? '#ffa22e' : DIM); g.strokeStyle = speed < 5 ? '#ffa22e' : DIM; g.beginPath(); g.arc(X(1102), Y(562), 33, 0, 7); g.stroke(); t('≡D', 1102, 627, 46, lamp === 'high' ? '#4f9dff' : DIM); t('SEL', 406, 681, 30); t('ADJ', 1038, 664, 30); map.needsUpdate = true; },
  dispose() { geo.dispose(); mat.dispose(); map.dispose(); } };
}
