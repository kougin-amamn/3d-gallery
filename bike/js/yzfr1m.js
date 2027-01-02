// ヤマハ YZF-R1M(2020年・国内仕様) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(カーボンの外装・細い灯りと二つの投光レンズ・横長の液晶の計器)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class Yzfr1m extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .10); m.lens.roughness = .02; glass(m.screenc, .22); m.screenc.color.set('#c6d0d4'); glass(m.redlens, .5); m.redlens.color.set('#a00610'); m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) { glass(m[k], .4); m[k].roughness = .1; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    const skin = this.object.userData.skin; for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k] && (skin || v.kind === 'twill')) surface(m[k], v);      // 細かな肌は標準のモデルだけ。カーボンの織り目はどちらにも
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); });
    for (const [k, x] of Object.entries(m)) neutral(x, ['chrome', 'mirror', 'silp'].includes(k) ? .2 : .1, /^(blk|carb|trim|satinblk|ductd|mirsh)/.test(k) ? .55 : 1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .707, .78], eyes: [[-.118, .707, .735], [.118, .707, .735]], eye: .44, tail: [0, .955, -.90], tailSize: .36, front: [.340, 1.00, .62], rear: [.165, .857, -.80] }); }
  setColor(c) { for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); m.metalness = metal; m.roughness = rough; } }
  glow(on) {         // 下の二つの丸いレンズがロー、ハイでは中心も強くなる。上の細い灯りは昼も点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.0 : 0; m.high.emissiveIntensity = high ? 2.6 : lit ? .5 : 0; m.high.opacity = 1; m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 2.0 : on ? 1.4 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .85 : .40; m[k].color.set(v ? '#ff8a2a' : '#cfd4d6'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['blk', '#050506', 0, .07], ['carb', '#1a1b1c', .1, .17], ['carb2', '#18191a', .1, .19], ['carb3', '#1a1b1c', .1, .20], ['satinblk', '#151618', .05, .42], ['trim', '#17181a', .05, .5], ['trim2', '#131416', .05, .5], ['mirsh', '#1c1d1f', .1, .42], ['ductg', '#3a3b3d', .2, .5], ['ductd', '#232426', .15, .55], ['seat', '#17181a', 0, .6], ['frameb', '#121315', .2, .48], ['covb', '#131416', .2, .46], ['caseb', '#0f1012', .2, .48], ['black', '#101113', .05, .36], ['plastic', '#1a1b1d', .05, .5], ['hose', '#0e0f11', 0, .55], ['armal', '#9a9c9e', .95, .34], ['canti', '#67686a', .9, .48], ['capti', '#858688', .95, .40], ['catm', '#6d6a66', .95, .38], ['lsil', '#a6a8aa', .9, .32], ['silv', '#a0a2a4', .9, .32], ['hdr', '#8d8578', 1, .28], ['exjoin', '#75604f', .9, .32], ['galv', '#777b7e', .85, .36], ['steel', '#b4b7b9', .9, .28], ['forkgold', '#b07c0c', .9, .25], ['forkgold2', '#8f7a48', 1, .16], ['forkcast', '#4f5153', .75, .42], ['calsil', '#76706a', .8, .38], ['disc', '#a9acae', .85, .32], ['carrier', '#0e0f10', .3, .4], ['wheelb', '#07078a', .45, .22], ['yelsp', '#c48a08', .05, .3], ['rad', '#101113', .2, .6], ['meshw', '#1f2123', .4, .45], ['redl', '#980a0e', 0, .15], ['redsw', '#a0141a', 0, .4], ['glassw', '#c4c4bd', 0, .35]];

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'yzfr1m-glow';
}

// 横長の液晶。上に回転計の帯(14から赤)、中央に速さ、右にギア、下に各制御の段。並びは計器の写真(走行用の表示)を参考にし、数字はこのページで作った
const DASH = { c: [0, .915, .56], n: [0, .72, -.694], u: [0, .694, .72], w: .092, h: .054 }, INK = '#eef1f3', RED = '#ff2a22', DIM = '#8d959b';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 600; const g = canvas.getContext('2d'), map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textBaseline = 'middle';
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  put(new THREE.PlaneGeometry(DASH.w, DASH.h), new THREE.MeshBasicMaterial({ map }), 0, .002, .0020);
  const text = (t, x, y, s, c = INK, a = 'center', w = 700, i = '') => { g.fillStyle = c; g.textAlign = a; g.font = `${i} ${w} ${s}px "Arial Narrow", "Roboto Condensed", sans-serif`; g.fillText(t, x, y); }, line = (x0, y0, x1, y1, w = 3, c = '#6d757b') => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const at = (v) => { const k = Math.min(1, Math.max(0, v / 15)), x = 40 + 944 * k; return [x, 218 - 96 * Math.sin(Math.min(1, k * 1.55) * Math.PI / 2)]; };      // 左下から立ち上がって右へ平らになる帯
  const lamp_ = (x, h, c) => { const o = put(new THREE.CircleGeometry(.0026, 20), new THREE.MeshBasicMaterial({ color: '#161718' }), x, h, .0022); return (on) => o.material.color.set(on ? c : '#161718'); }, lights = { left: lamp_(-.060, .030, '#35f08a'), right: lamp_(.060, .030, '#35f08a'), high: lamp_(.064, .012, '#4f9dff'), neutral: lamp_(-.060, -.024, '#35e07a'), abs: lamp_(.060, -.024, '#ffb02e') };
  let wait = 1, seen = '', a = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 16); wait += dt; lights.left(side === 'left'); lights.right(side === 'right'); lights.high(lamp === 'high'); lights.neutral(!gear); lights.abs(speed < 5);
    const d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [gear, Math.round(speed), a.toFixed(1), clock].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key;
    g.fillStyle = '#07080a'; g.fillRect(0, 0, 1024, 600); text('QS', 330, 30, 34, '#0b0c0e'); g.fillStyle = INK; for (const x of [240, 350, 440]) g.fillRect(x, 8, x === 240 ? 100 : 80, 44); text('QS ▲▼', 290, 31, 22, '#0b0c0e'); text('LIF', 390, 31, 32, '#0b0c0e'); text('● 2', 480, 31, 30, '#0b0c0e'); text(clock, 1004, 31, 38, INK, 'right'); line(0, 58, 1024, 58);
    g.lineCap = 'butt'; for (const [from, to, c, w] of [[0, 14, '#3a4046', 26], [14, 15, '#5a1412', 26], [0, Math.min(a, 14), '#dfe5e9', 26], [14, Math.min(a, 15), RED, 26]]) { if (to <= from) continue; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let v = from; v <= to + .001; v += .1) { const [x, y] = at(Math.min(v, to)); g[v === from ? 'moveTo' : 'lineTo'](x, y); } g.stroke(); }
    for (let v = 1; v <= 15; v++) { const [x, y] = at(v); line(x, y - 14, x, y + 14, 4, '#07080a'); text(v, x, y + (v < 5 ? 34 : -32), 34, v >= 14 ? RED : INK, 'center', 700, 'italic'); } text('×1000 r/min', 20, 82, 24, DIM, 'left');
    text(Math.round(speed), 560, 342, 210, INK, 'right', 700, 'italic'); text('km/h', 580, 400, 46, DIM, 'left'); g.strokeStyle = '#8d959b'; g.lineWidth = 4; g.strokeRect(786, 236, 222, 262); text('GEAR', 897, 262, 32, DIM); text(gear || 'N', 897, 386, 210, gear ? INK : '#3fb56a'); line(20, 458, 770, 458); text('C.TEMP', 30, 488, 34, DIM, 'left'); text('82 °C', 330, 488, 44, INK, 'right');
    line(0, 520, 1024, 520); g.fillStyle = INK; g.fillRect(20, 536, 160, 50); text('MODE-A', 100, 562, 36, '#0b0c0e'); ['PWR 1', 'TCS 3', 'SCS 2', 'EBM 1'].forEach((t, i) => text(t, 300 + i * 175, 562, 40)); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
