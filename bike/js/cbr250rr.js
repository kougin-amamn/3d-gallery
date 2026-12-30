// CBR250RR(MC51) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(4色の柄・液晶メーター・灯りの場所・目の上の細い灯り)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';

const DECALS = ['DecalR', 'DecalW', 'DecalS', 'DecalK'];

export class Cbr250rr extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; this.decals = Object.fromEntries(DECALS.map((n) => [n, get(n)])); Object.values(this.decals).forEach((g) => g.traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200, side: THREE.DoubleSide }); }));
    glass(m.lens, .10); m.lens.roughness = .02; glass(m.screenc, .30); glass(m.redlens, .55); m.redlens.color.set('#b00812'); m.redlens.emissive.set('#ff0000'); m.tail.emissive.set('#ff0000'); m.exblk.roughness = .5;
    for (const k of ['fl', 'fr', 'rl', 'rr']) { glass(m[k], .26); m[k].emissive.set('#ff8a10'); m[k].roughness = .12; } m.drl.emissive.set('#eef4ff'); m.drl.color.set('#a9afb4'); m.drl.roughness = .22; m.drl.metalness = .35; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of ['low', 'high', 'drl', 'tail', 'redlens', 'fl', 'fr', 'rl', 'rr']) grade(m[k]);
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .725, .84], eyes: [[-.125, .725, .80], [.125, .725, .80]], eye: .50, tail: [0, .888, -.865], tailSize: .42, front: [.276, .816, .622], rear: [.098, .857, -.99] }); }
  setColor(c) { for (const [k, v] of [['paint', c.paint], ['accent', c.accent]]) { const m = this.materials[k]; m.color.set(v.color); m.metalness = v.metal; m.roughness = v.rough; } for (const [n, g] of Object.entries(this.decals)) g.visible = n === c.decal; }      // 車体の色と柄
  glow(on) {         // ロー: 外側の反射板、ハイ: 内側も。細い灯りはライトと一緒に点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 1.5 : 0; m.high.emissiveIntensity = high ? 1.9 : lit ? .35 : 0; m.high.opacity = 1; m.drl.emissiveIntensity = lit ? 1.25 : 0; for (const k of ['fl', 'fr', 'rl', 'rr']) { if (m[k].emissiveIntensity > 3) m[k].emissive.set('#ff4600'); m[k].emissiveIntensity *= .30; m[k].opacity = Math.min(m[k].opacity, .75); }
    const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? .9 + t * .5 : 0; m.redlens.emissiveIntensity = t * .11;
  }
}

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.) * clamp((vColor.r - .30) / .70, 0., 1.);'); };
  m.customProgramCacheKey = () => 'cbr-glow';
}

// 反転表示の液晶: 左から上へ回る回転計、速度、ギア。並びは実車の写真を参考にした
const DASH = { c: [0, .925, .560], n: [0, .55, -.835], u: [0, .835, .55] }, W = .094, H = .082, PX = 512, PY = 446;
function makeMeter() {
  const mesh = new THREE.Group(); mesh.name = 'Meter'; const canvas = document.createElement('canvas'); canvas.width = PX * 2; canvas.height = PY * 2; const g = canvas.getContext('2d'); g.scale(2, 2); const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const n = new THREE.Vector3(...DASH.n), u = new THREE.Vector3(...DASH.u), r = new THREE.Vector3(-1, 0, 0), geo = new THREE.PlaneGeometry(W, H), mat = new THREE.MeshBasicMaterial({ map, transparent: true }), o = new THREE.Mesh(geo, mat); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); o.position.set(...DASH.c).addScaledVector(n, .0075).addScaledVector(u, .004); mesh.add(o);
  const INK = '#f4e6c8', DIM = '#3a372f', edge = [[78, 14], [330, 14], [440, 118], [440, 352], [372, 434], [96, 434], [40, 366], [40, 104]], P = [];      // 回転計の目盛りの道: 左下から左を上がり、上を右へ
  for (let i = 0; i <= 160; i++) { const k = i / 160; P.push(k < .42 ? [92 - Math.sin(k / .42 * 1.4) * 22, 372 - k / .42 * 236] : [72 + ((k - .42) / .58) ** 1.12 * 330 + 2, 136 - Math.sin((k - .42) / .58 * 1.55) * 76]); }
  let wait = 1, seen = '', a = 0; const t = (s, x, y, f, c = INK, al = 'center') => { g.fillStyle = c; g.font = f; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); wait += dt; const bar = Math.round(clampK(a / 16) * 160), key = [Math.round(speed), gear, lamp, side, bar].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key;
    g.clearRect(0, 0, PX, PY); g.beginPath(); edge.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fillStyle = '#07080a'; g.fill();
    g.lineWidth = 15; for (const [to, c] of [[160, DIM], [bar, INK]]) { g.strokeStyle = c; g.beginPath(); P.slice(0, to + 1).forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x + 16, y + 14)); g.stroke(); } g.strokeStyle = '#e2453a'; g.lineWidth = 4; g.beginPath(); P.slice(140).forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x + 8, y + 2)); g.stroke();
    for (let i = 1; i <= 16; i++) { const [x, y] = P[i * 10]; if (i % 2 === 0 || i > 6) t(i, x + (i < 7 ? 44 : 22), y + (i < 7 ? 14 : 42), '700 20px sans-serif', i >= 14 ? '#ff7a6b' : INK); }
    t(Math.round(speed), 330, 232, '700 104px sans-serif', INK, 'right'); t('km/h', 336, 262, '600 22px sans-serif', INK, 'left'); t('GEAR', 398, 306, '600 17px sans-serif'); t(gear || 'N', 398, 352, '700 62px sans-serif', gear ? INK : '#46d877'); t('Sport', 386, 180, 'italic 700 24px sans-serif');
    g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(140, 300); g.lineTo(330, 300); g.stroke(); t(`${Math.round(rpm / 100) * 100} r/min`, 236, 334, '600 26px sans-serif'); if (lamp === 'high') t('HIGH', 236, 384, '700 24px sans-serif', '#5b97ff'); if (side === 'left') t('◀', 112, 400, '700 34px sans-serif', '#46d877'); if (side === 'right') t('▶', 346, 400, '700 34px sans-serif', '#46d877'); map.needsUpdate = true; },
  dispose() { geo.dispose(); mat.dispose(); map.dispose(); } };
}
const clampK = (v) => Math.min(1, Math.max(0, v));
