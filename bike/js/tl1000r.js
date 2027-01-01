// TL1000R(1998年・国内仕様) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(左右で役目の違う丸い反射板・だいだい色のウインカー・針の計器2つと縦に並ぶ警告灯・色で変わる部品)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class Tl1000r extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .14); m.lens.roughness = .02; glass(m.screenc, .24); m.screenc.color.set('#cfd8dc');
    for (const k of SIG) { glass(m[k], .82); m[k].roughness = .12; }
    // 細かな肌と透明の上塗りは標準のモデルだけ(軽いモデルは塗装の材質に上塗りを持たない)
    this.coat = m.paint.isMeshPhysicalMaterial; if (this.coat) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .80, .86], eyes: [[-.115, .80, .90]], eye: .62, tail: [0, .788, -1.09], tailSize: .46, front: [.335, .788, .735], rear: [.181, .607, -1.055] }); }
  setColor(c) { for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; m.color.set(color); m.metalness = metal; m.roughness = rough; if (m.clearcoat) Object.assign(m, { metalness: metal > .2 ? metal + .2 : metal, roughness: Math.max(rough, metal > .2 ? .40 : .46) }); } }      // 上塗りのある塗装は、下の色の層だけ粗くする
  glow(on) {         // ロー: 右の反射板、ハイ: 左の丸い反射板も
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 3 : 0; m.high.emissiveIntensity = high ? 3.2 : 0; m.high.opacity = 1;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .95 : .82; }
    const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = Math.min(t, 1) * .7 + t * .4;
  }
}

// 左に黒い速度計、中に白い回転計、右に縦に4つの警告灯。並びと目盛りの角度は実車の計器の写真から読んだ。絵の単位は mm
const DASH = { c: [0, .9450, .6335], a: 42 * Math.PI / 180 }, W = 236, H = 124, S = 8, DEG = Math.PI / 180;
const SPD = { x: -69.5, y: 10.7, r: 41.5, at: (v) => (230 + v * .815) * DEG }, TAC = { x: 27.3, y: -12.4, r: 41.5, at: (v) => (233 + v * 18.25) * DEG }, COL = { x: 93.4, y: [-27.1, -10, 7, 24] };
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(0, Math.sin(DASH.a), -Math.cos(DASH.a)), u = new THREE.Vector3(0, Math.cos(DASH.a), Math.sin(DASH.a)), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const put = (geo, mat, x, y, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x / 1000).addScaledVector(u, -y / 1000).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d'); g.scale(S, S); g.translate(W / 2, H / 2); g.textAlign = 'center'; g.textBaseline = 'middle'; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map);
  put(new THREE.PlaneGeometry(W / 1000, H / 1000), new THREE.MeshBasicMaterial({ map, transparent: true }), 0, 0, .002);
  const disc = (x, y, R, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); }, box = (x, y, w, h, R, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, R); g.fill(); }, t = (s, x, y, f, col, al = 'center') => { g.fillStyle = col; g.font = f; g.textAlign = al; g.fillText(s, x, y); };
  const on = (d, v, k) => [d.x + Math.sin(d.at(v)) * d.r * k, d.y - Math.cos(d.at(v)) * d.r * k], tick = (d, v, a, b, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(...on(d, v, a)); g.lineTo(...on(d, v, b)); g.stroke(); };
  const needle = (d, col) => { const o = put(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0010, -.006, 0, .0010, -.006, 0, .0006, .0345, 0, -.0006, .0345, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), new THREE.MeshBasicMaterial({ color: col }), d.x, d.y, .0042); put(new THREE.CircleGeometry(.0058, 28), new THREE.MeshBasicMaterial({ color: '#1a1b1e' }), d.x, d.y, .0038); return o; }, ns = needle(SPD, '#f6f7f8'), nt = needle(TAC, '#f0562a');
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let wait = 1, seen = '', a = 0, b = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (Math.min(12.6, rpm / 1000) - a) * Math.min(1, dt * 14); b += (Math.min(300, speed) - b) * Math.min(1, dt * 10); nt.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -TAC.at(a))); ns.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -SPD.at(b)));
    wait += dt; const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [gear, lamp, side, run, clock].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key; g.clearRect(-W / 2, -H / 2, W, H);
    box(-108, -34, 186, 76, 12, '#17181b'); disc(SPD.x, SPD.y, 46, '#24262a'); disc(SPD.x, SPD.y, 43, '#08090b'); disc(TAC.x, TAC.y, 49, '#2b2d31'); box(-20, 10, 92, 24, 8, '#2b2d31'); disc(TAC.x, TAC.y, 45, '#0d0e10'); disc(TAC.x, TAC.y, 42, '#f1f2f1');
    for (let v = 0; v <= 300; v += 10) { const big = v % 20 === 0; tick(SPD, v, big ? .84 : .88, .96, big ? 1 : .7, '#eef1f3'); if (big) t(v, ...on(SPD, v, .70), '600 5px sans-serif', '#eef1f3'); } t('km/h', SPD.x, SPD.y - 15, '500 5px sans-serif', '#eef1f3'); box(SPD.x - 17, SPD.y + 15, 34, 11, 1, '#8f9884'); t('000000', SPD.x, SPD.y + 21, '600 8px monospace', '#15170f');
    g.fillStyle = '#d6202a'; g.beginPath(); g.moveTo(TAC.x + 6, TAC.y); g.lineTo(...on(TAC, 10.9, .62)); g.lineTo(...on(TAC, 12.3, .62)); g.fill(); for (let i = 0; i <= 25; i++) { const v = i / 2, big = i % 2 === 0, red = v >= 11; tick(TAC, v, big ? .83 : .89, .97, big ? 1 : .6, red ? '#d6202a' : '#1f5b50'); if (big) t(v, ...on(TAC, v, .73), '600 5.4px sans-serif', '#15171a'); } t('×1000 r/min', TAC.x, TAC.y - 15.5, '500 4px sans-serif', '#15171a');
    box(TAC.x - 17, TAC.y + 15, 35, 12, 1, '#7d8674'); t(clock, TAC.x + 16, TAC.y + 21.4, '600 8.5px monospace', '#15170f', 'right'); disc(TAC.x + 31, TAC.y + 15, 2, run ? '#7c2420' : '#ff3b2e'); t('FI', TAC.x + 25.5, TAC.y + 19, '600 4px sans-serif', '#15171a');
    box(79, -43, 29, 85, 6, '#1d1f22'); box(81, -41, 25, 81, 4, '#050607'); [['⛽', !run, '#ffb020', '#4a3708'], ['⇔', side !== 'off', '#39d66f', '#12402a'], ['≡D', lamp === 'high', '#4f9dff', '#143252'], ['N', !gear, '#39d66f', '#12402a']].forEach(([s, v, col, dim], i) => { disc(COL.x, COL.y[i], 6.4, v ? col : dim); t(s, COL.x, COL.y[i] + .3, '700 7px sans-serif', '#0a0c0d'); }); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
