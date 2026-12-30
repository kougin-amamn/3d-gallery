// NIKEN(2018年・国内仕様) の GLB。前2輪の仕組み(平行リンクで一緒に傾く・左右で切れ角が違う)、LED の顔、液晶の計器をここに書く。ほかの動きはハヤブサと同じ
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Niken extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; this.sides = ['R', 'L'].map((k) => ({ k, node: get('Side' + k), steer: get('Steer' + k), wheel: get('WheelF' + k), s: k === 'R' ? -1 : 1 })); this.fronts = this.sides.map((x) => x.wheel); this.front = this.fronts[0]; this.bar = get('Bar'); this.links = ['ArmU', 'ArmL', 'Tie'].map(get);
    glass(m.lens, .14); m.lens.roughness = .02; glass(m.screenc, .22); m.screenc.color.set('#c9d2d6'); glass(m.clear, .28);
    for (const k of SIG) { glass(m[k], .34); m[k].roughness = .1; } m.tail.color.set('#a9adb2'); m.tail.roughness = .16; m.drl.color.set('#b4babf'); m.drl.roughness = .2; m.drl.emissive.set('#eef4ff');
    m.chrome.roughness = .1; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015; m.forkblue.color.set('#1262cf'); m.forkblue.roughness = .24; m.wheelblue.color.set('#0c50b2'); m.wheelblue.roughness = .26;
    for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .84, .92], eyes: [[-.055, .825, .905], [.055, .825, .905]], eye: .42, tail: [0, .95, -1.07], tailSize: .40, front: [.44, 1.042, .69], rear: [.185, .957, -1.03] }); }
  setColor(c) { const m = this.materials.paint; m.color.set(c.paint.color); m.metalness = c.paint.metal; m.roughness = c.paint.rough; }
  setDistance(d) {
    const f = this.front; this.front = this.fronts[1]; super.setDistance(d); this.front = f; f.quaternion.copy(this.fronts[1].quaternion);
  }
  // 車体が傾いても腕は地面と平行のまま、車輪は車体と平行に傾く。前輪どうしの間隔と接地はどの角度でも変わらない
  pose() {
    super.pose(); const a = this.lean.rotation.z, t = this.rig.track / 2; for (const { node, s } of this.sides) node.position.set(s * t * Math.cos(a), -s * t * Math.sin(a), 0); for (const n of this.links) n.quaternion.setFromAxisAngle(Z, -a);
  }
  // 内側の車輪ほど大きく切れる(アッカーマン)。左の車輪は鏡写しの部品なので、回す向きが逆になる
  turn(angle) {
    const g = clamp(angle, -.6, .6), t = this.rig.track / 2, L = this.rig.base, R = Math.abs(g) > 1e-4 ? L / Math.tan(g) : 0; this.bar.quaternion.setFromAxisAngle(this.axis, g); for (const { steer, s } of this.sides) { const d = R ? Math.atan(L / (R - s * t)) : 0; steer.quaternion.setFromAxisAngle(this.axis, s > 0 ? -d : d); }
  }
  glow(on) {         // ロー: 内側の2つ、ハイ: 外側も。目じりの細い灯りはいつも点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 1.9 : 0; m.high.emissiveIntensity = high ? 2.1 : lit ? .08 : 0; m.high.opacity = 1; m.drl.emissiveIntensity = lit ? 1.8 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .85 : .30; m[k].color.set(v ? '#ff8a2a' : '#cfd4d6'); }
    const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? 1.1 + t * .5 : 0;
  }
}

// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'niken-glow';
}

// 黒地に明るい字の液晶。上に回転計の目盛り、右に速度、左上にギア。左右の端に丸い警告灯。並びは実車の計器の写真から読んだ
const DASH = { c: [0, 1.1831, .4366], a: 33 * Math.PI / 180 }, W = 200, H = 96, OX = 100, OY = 51;      // 計器の絵の単位は mm
const EDGE = [[-98, -26], [-94, 4], [-72, 34], [-58, 41], [-40, 38], [36, 38], [50, 47], [64, 49], [88, 26], [94, 12], [98, -26], [92, -36], [-90, -40]];
function makeMeter() {
  const mesh = new THREE.Group(), n = new THREE.Vector3(0, Math.sin(DASH.a), -Math.cos(DASH.a)), u = new THREE.Vector3(0, Math.cos(DASH.a), Math.sin(DASH.a)), r = new THREE.Vector3(-1, 0, 0); mesh.name = 'Meter'; const S = 8, c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d'); g.scale(S, S); g.translate(OX, OY); g.textAlign = 'center'; g.textBaseline = 'middle';
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const geo = new THREE.PlaneGeometry(W / 1000, H / 1000), mat = new THREE.MeshBasicMaterial({ map, transparent: true }), o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(u, (OY - H / 2) / 1000).addScaledVector(n, .0022); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.add(o);
  const INK = '#f3e6c4', DIM = '#2c2b27', RED = '#ff5a48', t = (s, x, y, f, k = INK, al = 'center') => { g.fillStyle = k; g.font = f; g.textAlign = al; g.fillText(s, x, y); }, line = (k, w, ...p) => { g.strokeStyle = k; g.lineWidth = w; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); };
  const lampAt = (x, y, s, on, k) => { g.fillStyle = on ? k : '#17181a'; g.beginPath(); g.arc(x, y, 3.7, 0, 7); g.fill(); t(s, x, y + .2, '700 3px sans-serif', on ? '#0b0c0d' : '#4a4c50'); }, at = (v) => [-61 + (v - 0) * 9.35, -27 - Math.max(0, v - 9) * .9]; let wait = 1, seen = '';
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    wait += dt; const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [Math.round(speed), Math.round(rpm / 125), gear, lamp, side, run, clock].join(); if (wait < .05 || key === seen) return; wait = 0; seen = key; g.clearRect(-OX, -OY, W, H); g.fillStyle = '#060708'; g.beginPath(); EDGE.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, -y)); g.closePath(); g.fill();
    for (let i = 0; i < 52; i++) { const v = i / 4, [x, y] = at(v), h = 7 + Math.max(0, v - 8) * .5; g.fillStyle = v < rpm / 1000 ? (v >= 11.25 ? RED : INK) : DIM; g.fillRect(x, y - h, 1.9, h); if (i % 4 === 0 && i) t(i / 4, x + .6, y + 3.6, '600 4.2px sans-serif', i / 4 >= 11 ? RED : INK); } t('×1000 r/min', 50, -24, '500 2.8px sans-serif', '#9a937f');
    line(INK, .5, [-52, -13], [-52, 3], [-36, 3], [-36, -13], [-52, -13]); t(gear || 'N', -44, -4.6, '700 14px sans-serif'); t('GEAR', -44, -16, '500 2.6px sans-serif', '#9a937f');
    t(Math.round(speed), 41, -4, '700 29px sans-serif', INK, 'right'); t('km/h', 41, 12, '600 4.4px sans-serif', INK, 'right'); t('TRIP 1', -8, 8, '500 3px sans-serif', '#9a937f'); t(clock, 20, 23, '600 9px sans-serif', INK, 'right'); line(INK, .5, [-62, 6], [-44, 6], [-30, 28]); t('MODE  STD', -52, 24, 'italic 700 4.2px sans-serif'); t('TCS  1', -22, 24, 'italic 700 4.2px sans-serif');
    for (let i = 0; i < 6; i++) { g.fillStyle = i < 5 ? INK : DIM; g.fillRect(49, 21 - i * 5, 5.6, 4); } t('F', 60, -4, '600 4px sans-serif'); t('E', 60, 22, '600 4px sans-serif');
    const G = '#37e06a'; lampAt(-76, -12, '◀', side === 'left', G); lampAt(-84, -4, 'N', !gear, G); lampAt(-74, -2, 'HI', lamp === 'high', '#4f8dff'); lampAt(-85, 7, '℃', false, RED); lampAt(-75, 9, 'OIL', !run, RED); lampAt(-76, 19, '!', !run, '#ffa22e'); lampAt(76, -14, '▶', side === 'right', G); lampAt(76, -4, 'ST', false, G); lampAt(85, -5, 'TCS', !run, '#ffa22e'); lampAt(78, 6, 'TCS', false, G); lampAt(87, 6, 'ABS', speed < 5, '#ffa22e'); map.needsUpdate = true; },
  dispose() { geo.dispose(); mat.dispose(); map.dispose(); } };
}
