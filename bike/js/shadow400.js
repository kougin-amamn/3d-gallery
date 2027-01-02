// ホンダ シャドウ クラシック400(2008年モデル) の GLB。動き・灯火の仕組みはハヤブサと同じで、違う所(2色の塗り分け・タンクの上の針の速度計・ハンドルの根元の表示灯・軸で回すので鎖が無いこと)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class Shadow400 extends Hayabusa {
  constructor(gltf, rig) {        // ライトと表示灯はハンドルと一緒に向く。速度計はタンクの上なので動かない
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.lamps); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .16); m.lens.roughness = .03; glass(m.screenc, .10); m.tail.color.set('#8a080d'); m.tail.roughness = .14; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) { glass(m[k], .9); m[k].roughness = .12; }
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    for (const [k, x] of Object.entries(m)) neutral(x, ['chrome', 'rimm', 'mirror'].includes(k) ? .28 : .1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .893, .63], eyes: [[0, .893, .62]], eye: .58, tail: [0, .64, -1.20], tailSize: .42, front: [.205, .77, .67], rear: [.223, .633, -1.10] }); }
  setColor(c) { for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; m.color.set(color); m.metalness = metal; m.roughness = rough; if (m.clearcoat) { m.roughness = Math.max(rough, .36); m.color.multiplyScalar(1.1); m.clearcoat = .7; } } }      // 上塗りのある塗装は、下の色の層だけ粗くし、上塗りで暗くなる分を戻す
  glow(on) {
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? (high ? 2.6 : 1.9) : 0; m.high.emissiveIntensity = high ? 2.4 : 0; m.high.opacity = 1;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = .92; m[k].color.set(v ? '#ff8a2a' : '#d9760c'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['refl', '#c9ced3', 1, .12], ['castal', '#9fa2a5', .9, .32], ['reflamb', '#c9660a', 0, .2], ['hub', '#a9acae', .85, .36], ['spoke', '#c0c4c7', .95, .25], ['disc', '#a7aaac', .85, .32], ['fin', '#8f9294', .8, .38], ['crank', '#7c7f82', .8, .42], ['satinblk', '#141517', .15, .42], ['case', '#15161a', .3, .42], ['seat', '#17181a', 0, .62], ['rubber', '#131416', 0, .68]];

// 速度計(0〜180km/h、内側に mph)。目盛りの角度・液晶・警告灯の場所は計器の写真から読んだ。下の三つは、ハンドルの受けの板に付く表示灯(緑=ウインカー、青=ハイビーム、橙=推定で燃料。点けない)
const DIAL = { c: [0, .9382, .2039], n: [0, .8234, -.5674], u: [0, .5674, .8234], r: .0512 }, LAMPS = [['#35e07a', '#0d4a2c', [.002, .953, .3784]], ['#4f9dff', '#123a78', [-.034, .9379, .356]], ['#ffa030', '#7c4410', [.036, .9312, .3461]]], UP = [0, .82904, -.55919], INK = '#e9e8e2';
function makeMeter() {
  const mesh = new THREE.Group(), lamps = new THREE.Group(), bin = [], n = new THREE.Vector3(...DIAL.n).normalize(), u = new THREE.Vector3(...DIAL.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter'; mesh.add(lamps);
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DIAL.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024; const g = canvas.getContext('2d'), map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textBaseline = 'middle';
  const KMH = (v) => (v - 97) * 1.055 * Math.PI / 180, at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512];      // 真上から時計回り
  const text = (t, x, y, s, c = INK, f = 'Georgia, "Times New Roman", serif', w = 400) => { g.fillStyle = c; g.textAlign = 'center'; g.font = `${w} ${s}px ${f}`; g.fillText(t, x, y); };
  const line = (a, k0, k1, w, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, k0)); g.lineTo(...at(a, k1)); g.stroke(); };
  const face = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: .25, roughness: .6 }); put(new THREE.CircleGeometry(DIAL.r, 90), face, 0, 0, .0006);
  const hand = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0011, -.0100, 0, .0011, -.0100, 0, .0008, .0410, 0, -.0008, .0410, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]); hand.computeVertexNormals();
  const needle = put(hand, new THREE.MeshStandardMaterial({ color: '#f2f1ec', emissive: '#f2f1ec', emissiveIntensity: .25, roughness: .5 }), 0, 0, .0050), hub = put(new THREE.CylinderGeometry(.0062, .0066, .0038, 32).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#131416', roughness: .45 }), 0, 0, .0026), turn = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); hub.castShadow = false;
  const up = new THREE.Quaternion().setFromUnitVectors(Z, new THREE.Vector3(...UP).normalize()), eyes = LAMPS.map(([, off, p]) => { const o = new THREE.Mesh(new THREE.CircleGeometry(.0058, 24), new THREE.MeshStandardMaterial({ color: off, emissive: '#000000', roughness: .25 })); o.position.set(...p).addScaledVector(new THREE.Vector3(...UP), .0022); o.quaternion.copy(up); lamps.add(o); bin.push(o.geometry, o.material); return o; });
  const show = (i, on) => { const m = eyes[i].material; m.emissive.set(on ? LAMPS[i][0] : '#000000'); m.emissiveIntensity = on ? 1.6 : 0; };
  const lamp = (x, y, on, c, t, s) => { g.fillStyle = on ? c : '#3b3d40'; g.beginPath(); g.arc(x, y, 38, 0, 7); g.fill(); text(t, x, y + 3, s, on ? '#06120b' : '#1b1c1e', 'sans-serif'); };
  const sign = (x, y, paths, dots, on) => { g.strokeStyle = g.fillStyle = on ? '#3a0502' : '#1b1c1e'; g.lineWidth = 4; for (const q of paths) { g.beginPath(); for (let i = 0; i < q.length; i += 2) g[i ? 'lineTo' : 'moveTo'](x + q[i], y + q[i + 1]); if (q.length > 8) g.closePath(); g.stroke(); } for (const [a, b, c] of dots) { g.beginPath(); g.arc(x + a, y + b, c, 0, 7); g.fill(); } };      // 警告灯の絵(油・水温・機関)
  let wait = 1, seen = '', v = 0, run = 0;
  return { mesh, lamps, draw(speed, { rpm, gear }, lampId, side, dt) {
    v += (speed - v) * Math.min(1, dt * 10); run += speed * dt / 3600; needle.quaternion.copy(flat).multiply(turn.setFromAxisAngle(Z, -KMH(Math.min(v, 190)))); show(0, side !== 'off'); show(1, lampId === 'high'); face.emissiveIntensity = needle.material.emissiveIntensity = lampId === 'off' ? .22 : .7;
    wait += dt; const key = [gear, rpm > 0, Math.floor(run)].join(); if (wait < .08 || key === seen) return; wait = 0; seen = key;
    g.fillStyle = '#17181a'; g.fillRect(0, 0, 1024, 1024); g.lineCap = 'butt'; g.strokeStyle = INK; for (const [k, w] of [[.83, 6], [.765, 3]]) { g.lineWidth = w; g.beginPath(); g.arc(512, 512, k * 512, KMH(0) - Math.PI / 2, KMH(190) - Math.PI / 2); g.stroke(); }
    for (let i = 0; i <= 19; i++) { line(KMH(i * 10), i % 2 ? .74 : .70, .83, 6); if (i % 2 === 0) text(i * 10, ...at(KMH(i * 10 + (i ? 0 : 5)), i >= 10 && i < 16 ? .605 : .60), 62); }
    for (let i = 0; i <= 12; i++) { const a = KMH(i * 16.093); line(a, .45, .49, 4); if (i % 2 === 0 && i) text(i * 10, ...at(a, .375), 40, INK, undefined, 600); }
    g.fillStyle = '#8a8a55'; g.fillRect(372, 638, 290, 102); text('ODO', 614, 656, 28, '#14170f', 'sans-serif'); text(String(Math.floor(run)).padStart(6, '0'), 516, 700, 66, '#14170f', '"Courier New", monospace');
    lamp(207, 741, !gear, '#35e07a', 'N', 50); lamp(288, 806, !rpm, '#ff3a30', '', 40); sign(288, 806, [[-22, -4, -6, 12, 14, 12, 24, -8, 8, -2, -12, -2]], [[22, 2, 5]], !rpm); lamp(753, 794, false, '', '', 40); sign(753, 794, [[-3, -24, 3, -24, 3, 6, -3, 6], [3, -20, 12, -20], [3, -10, 12, -10], [-22, 18, -8, 14, 8, 20, 22, 16]], [[0, 8, 7]]); lamp(829, 719, false, '', '', 40); sign(829, 719, [[-16, -8, -8, -8, -4, -14, 6, -14, 10, -8, 18, -4, 18, 12, -12, 12, -12, 4, -22, 4]], []); text('mph', 512, 845, 36); text('km/h', 512, 888, 46, INK, undefined, 700); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
