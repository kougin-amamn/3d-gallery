// ヤマハ AEROX(2025年型) の GLB。動き・灯火の仕組みはハヤブサと同じで、違う所(車体に固定のライトと前の方向指示器・ハンドルと回る液晶の計器・昼間灯・無段変速なので鎖が無いこと)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class Aerox extends Hayabusa {
  constructor(gltf, rig) {        // 計器だけがハンドルと一緒に向く。ライトは車体に付いている
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .14); glass(m.clear, .10); glass(m.screenc, .72); m.screenc.color.set('#15171b'); m.tail.color.set('#8a080d'); m.tail.roughness = .16; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) m[k].roughness = .2;
    for (const k of ['lens', 'clear', 'screenc']) this.object.traverse((o) => { if (o.material === m[k]) o.castShadow = false; });
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, x] of Object.entries(m)) neutral(x, k === 'mirror' ? .28 : .1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .73, .71], eyes: [[.075, .717, .71], [-.075, .717, .71]], eye: .44, tail: [0, .88, -.79], tailSize: .38, front: [.198, .577, .59], rear: [.136, .761, -.84] }); }
  setColor(c) { for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; m.color.set(color); m.metalness = metal; m.roughness = rough; if (m.clearcoat) { m.roughness = Math.max(rough, .36); m.color.multiplyScalar(1.1); m.clearcoat = .7; } } }      // 上塗りのある塗装は、下の色の層だけ粗くし、上塗りで暗くなる分を戻す
  glow(on) {
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.2 : 0; m.high.emissiveIntensity = high ? 2.6 : 0; m.high.opacity = 1; m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 1.5 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = 1; m[k].color.set(v ? '#ff8a2a' : '#e2c2a4'); }
  }
}

// 青い地に白い字の液晶。並び・目盛りの角度は計器の写真から読んだ。回転数の帯の満ち方は推定。外の左右に方向指示器の矢印、左にハイビーム、右に ABS の表示灯
const FACE = { c: [0, 1.0495, .2593], n: [0, .7763, -.6303], u: [0, .6303, .7763], w: .132, h: .0685 }, W = 1044, H = 560, INK = '#dfe8ff', BACK = '#081a94';
const SEGS = { a: [[6, 0], [94, 0], [78, 17], [24, 17]], b: [[97, 4], [97, 78], [90, 84], [80, 76], [80, 20]], c: [[97, 92], [97, 166], [80, 150], [80, 94], [90, 86]], d: [[6, 170], [94, 170], [78, 153], [24, 153]], e: [[3, 92], [3, 166], [20, 150], [20, 94], [10, 86]], f: [[3, 4], [3, 78], [10, 84], [20, 76], [20, 20]], g: [[22, 78], [78, 78], [88, 85], [78, 93], [22, 93], [12, 85]] };
const DIGIT = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...FACE.n).normalize(), u = new THREE.Vector3(...FACE.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...FACE.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const g = canvas.getContext('2d'), map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textBaseline = 'middle';
  const x2 = FACE.w / 2, y2 = FACE.h / 2, shape = new THREE.Shape([[-1, 1], [1, 1], [1, -.5], [.8, -1], [-.8, -1], [-1, -.5]].map(([x, y]) => new THREE.Vector2(x * x2, y * y2))), geo = new THREE.ShapeGeometry(shape), P = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i) / FACE.w + .5, P.getY(i) / FACE.h + .5);
  const face = new THREE.MeshStandardMaterial({ map, emissiveMap: map, color: '#6a6a6a', emissive: '#ffffff', emissiveIntensity: .55, roughness: .35 }); put(geo, face, 0, 0, .0022);
  const arrow = (s) => new THREE.ShapeGeometry(new THREE.Shape([[0, 0], [.0055, .0052], [.0055, .0022], [.0105, .0022], [.0105, -.0022], [.0055, -.0022], [.0055, -.0052]].map(([x, y]) => new THREE.Vector2((x - .005) * s, y))));
  const eye = (geo, x, h, off, lit) => { const o = put(geo, new THREE.MeshStandardMaterial({ color: off, emissive: '#000000', roughness: .4, side: THREE.DoubleSide }), x, h, .0016); return (on) => { o.material.emissive.set(on ? lit : '#000000'); o.material.emissiveIntensity = on ? 1.5 : 0; }; };
  const dot = () => new THREE.CircleGeometry(.0038, 24), left = eye(arrow(1), -.090, .019, '#34393b', '#30e070'), right = eye(arrow(-1), .090, .019, '#34393b', '#30e070'), beam = eye(dot(), -.085, .006, '#2c3036', '#3f8cff'), abs = eye(new THREE.PlaneGeometry(.0136, .0104), .085, .006, '#3a3226', '#ff9a18');
  const sign = document.createElement('canvas'); sign.width = 272; sign.height = 208; const k = sign.getContext('2d'); k.fillStyle = '#000'; k.fillRect(0, 0, 272, 208); k.strokeStyle = k.fillStyle = '#fff'; k.lineWidth = 13; k.textAlign = 'center'; k.textBaseline = 'middle'; k.font = '800 70px Arial, sans-serif'; k.fillText('ABS', 136, 108); k.beginPath(); k.arc(136, 104, 78, 0, 7); k.stroke(); for (const a of [0, Math.PI]) { k.beginPath(); k.arc(136, 104, 102, a - .75, a + .75); k.stroke(); }
  const plate = mesh.children.at(-1).material; plate.alphaMap = new THREE.CanvasTexture(sign); plate.transparent = true; plate.depthWrite = false; bin.push(plate.alphaMap);      // 輪と弧と文字の形に抜いた灯
  const text = (t, x, y, s, a = 'center', f = 'italic 600') => { g.fillStyle = INK; g.textAlign = a; g.font = `${f} ${s}px "Arial Narrow", Arial, sans-serif`; g.fillText(t, x, y); };
  const poly = (q) => { g.beginPath(); q.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fill(); };
  const digits = (t, right2, top, h, wide = 1) => { const k = h / 170, kx = k * wide, w = 112 * kx; [...t].reverse().forEach((c, i) => { const x0 = right2 - (i + 1) * w; g.fillStyle = INK; for (const s of DIGIT[+c] ?? '') poly(SEGS[s].map(([x, y]) => [x0 + (x + (170 - y) * .2 / wide) * kx, top + y * k])); }); };
  const edge = (t) => [92 + t * 156, 30 + t * 420], mirrorX = (x) => W - x;      // 回転計の帯: 上(1万回転)から下へ
  let wait = 1, seen = '', v = 0, run = 0, rev = 0;
  return { mesh, draw(speed, { rpm }, lampId, side, dt) {
    v += (speed - v) * Math.min(1, dt * 10); rev += (rpm - rev) * Math.min(1, dt * 12); run += speed * dt / 3600; left(side === 'left'); right(side === 'right'); beam(lampId === 'high'); abs(speed < 5); face.emissiveIntensity = lampId === 'off' ? .5 : .8;
    wait += dt; const bars = Math.round(Math.min(10000, rev) / 400), d = new Date(), key = [Math.round(v), bars, Math.floor(run * 10), d.getMinutes()].join(); if (wait < .08 || key === seen) return; wait = 0; seen = key;
    g.fillStyle = BACK; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 25; i++) { const on = i < bars, t0 = 1 - i / 25, t1 = 1 - (i + .72) / 25, [xa, ya] = edge(t0), [xb, yb] = edge(t1), w = on ? 30 : 9; for (const f of [(x) => x, mirrorX]) { g.fillStyle = INK; poly([[f(xa), ya], [f(xa - w), ya], [f(xb - w), yb], [f(xb), yb]]); } }
    for (const [i, [x, y]] of [[42, 412], [154, 412], [132, 306], [100, 212], [70, 116], [44, 34]].entries()) for (const f of [(q) => q, mirrorX]) text(i * 2, f(x), y, 34, 'center', '600');
    g.strokeStyle = INK; g.lineWidth = 6; for (const f of [(x) => x, mirrorX]) { g.setLineDash([22, 7]); g.beginPath(); g.moveTo(f(248), 455); g.lineTo(f(262), 505); g.lineTo(f(232), 540); g.lineTo(f(92), 540); g.stroke(); g.setLineDash([]); g.beginPath(); g.moveTo(f(40), 440); g.lineTo(f(78), 522); g.stroke(); }
    g.lineWidth = 4; g.beginPath(); g.moveTo(156, 62); g.lineTo(400, 62); g.lineTo(436, 92); g.lineTo(600, 92); g.lineTo(640, 62); g.lineTo(888, 62); g.stroke(); g.beginPath(); g.arc(426, 38, 16, 0, 7); g.moveTo(426, 26); g.lineTo(426, 39); g.lineTo(435, 39); g.stroke();
    digits(String(d.getHours()).padStart(2, '0'), 534, 14, 50); digits(String(d.getMinutes()).padStart(2, '0'), 622, 14, 50); g.fillRect(540, 26, 7, 7); g.fillRect(537, 48, 7, 7); text('x1000r/min', 282, 86, 32); text('km/h', 772, 90, 42);
    g.fillStyle = INK; poly([[204, 112], [284, 112], [272, 146], [190, 146]]); g.fillStyle = BACK; g.textAlign = 'center'; g.font = 'italic 700 30px Arial, sans-serif'; g.fillText('TCS', 238, 130);
    digits(String(Math.round(v)), 846, 112, 218, 1.75); text('TRIP', 322, 390, 28); text('1', 372, 390, 28); const trip = Math.floor(run * 10); digits(String(trip % 10), 690, 360, 62); digits(String(Math.floor(trip / 10)), 634, 360, 62); g.fillRect(639, 414, 8, 8);      // 小数点の幅を空ける
     text('km', 712, 412, 28);
    text('E', 308, 462, 40, 'center', '600'); text('F', 752, 462, 40, 'center', '600'); g.beginPath(); g.moveTo(344, 474); g.lineTo(480, 474); g.lineTo(496, 446); g.lineTo(568, 446); g.lineTo(586, 474); g.lineTo(718, 474); g.stroke(); g.strokeRect(516, 452, 20, 30); g.beginPath(); g.moveTo(538, 460); g.lineTo(548, 468); g.lineTo(548, 482); g.stroke();
    g.fillStyle = INK; for (let i = 0; i < 5; i++) { const x = 314 + i * 72, s = (2 - i) * 5; poly([[x, 498], [x + 66, 498], [x + 66 + Math.min(s, 0), 538], [x + Math.max(s, 0), 538]]); } map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
