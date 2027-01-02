// GSX1300BK B-KING(2008年) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(横のカバーの中のウインカー・透明な尾灯・針の回転計と2つの液晶・色で変わる部品)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

// 透明なふたは、斜めから見るほど灰色に見える(真横から見ても形が分かるように)
const edge = (m) => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float rim = 1. - abs(dot(normal, normalize(vViewPosition))); rim *= rim; outgoingLight = mix(outgoingLight, outgoingLight * .5, rim); diffuseColor.a = mix(diffuseColor.a, .8, rim);\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'lens-edge'; };

export class Bking extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .14); m.lens.roughness = .02; edge(m.lens); glass(m.clear, .16); m.clear.roughness = .02;
    for (const k of SIG) { glass(m[k], .55); m[k].roughness = .12; }
    Object.assign(m.refl, { metalness: .3, roughness: .32 }).color.set('#c9cdd0');      // 方向指示器の奥の反射板
    get('Lean').traverse((o) => { if (o.material === m.clear) o.castShadow = false; if (o.material === m.refl || SIG.some((k) => o.material === m[k])) o.receiveShadow = false; });      // 透明なふたの影で、灯りの中が黒くつぶれないように
    // 細かな肌と透明の上塗りは標準のモデルだけ(軽いモデルは塗装の材質に上塗りを持たない)
    if (m.paint.isMeshPhysicalMaterial) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .83, .78], eyes: [[0, .825, .77]], eye: .66, tail: [0, .79, -1.0], tailSize: .48, front: [.215, .788, .475], rear: [.136, .730, -1.03] }); }
  setColor(c) { for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; m.color.set(color); m.metalness = metal; m.roughness = rough; if (m.clearcoat) { m.roughness = Math.max(rough, .34); m.color.multiplyScalar(1.06); m.clearcoat = .7; } } }      // 上塗りのある塗装は、下の色の層だけ粗くし、上塗りで暗くなる分を戻す
  glow(on) {         // ライトは1つの大きなレンズ。ハイのときは、さらに明るい
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? (high ? 3.0 : 2.4) : 0; m.high.emissiveIntensity = high ? 3.2 : 0; m.high.opacity = 1;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a06'); m[k].emissiveIntensity = v ? 2.6 : 0; m[k].opacity = v ? 1 : .55; }
    const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = Math.min(t, 1) * 1.5 + t * .4; m.tail.emissive.set('#ff0500');      // 透明なふたの中が桃色に見えないよう、深い赤で光らせる
  }
}

// まん中に針の回転計、その中と右に液晶、左に警告灯。並びと目盛りの角度は実車の計器の写真から読んだ。絵の単位は mm、原点は回転計の中心
const DASH = { c: [0, .998, .500], n: [0, .62, -.785] }, W = 200, H = 96, S = 8, TAC = (v) => Math.PI * (1 + v / 8);
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), r = new THREE.Vector3(-1, 0, 0), u = n.clone().cross(r), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const put = (geo, mat, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d'); g.scale(S, S); g.translate(W / 2, H / 2); g.textBaseline = 'middle'; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map);
  put(new THREE.PlaneGeometry(W / 1000, H / 1000), new THREE.MeshBasicMaterial({ map, transparent: true }), .0032);
  const disc = (x, y, R, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); }, poly = (p, col) => { g.fillStyle = col; g.beginPath(); p.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fill(); }, t = (s, x, y, f, col, al = 'center') => { g.fillStyle = col; g.font = f; g.textAlign = al; g.fillText(s, x, y); };
  const at = (v, R) => [Math.sin(TAC(v)) * R, -Math.cos(TAC(v)) * R], arc = (R, w, a, b, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, R, a, b); g.stroke(); };
  const needle = put(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0009, 0, 0, .0009, 0, 0, .0006, .037, 0, -.0006, .037, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), new THREE.MeshBasicMaterial({ color: '#ff3b4a' }), .0056); put(new THREE.CircleGeometry(.0072, 32), new THREE.MeshBasicMaterial({ color: '#c3c7c9' }), .0052);
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), INK = '#14203a', LCD = '#7fb0bf'; let wait = 1, seen = '', a = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (Math.min(12, rpm / 1000) - a) * Math.min(1, dt * 14); needle.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -TAC(a)));
    wait += dt; const run = rpm > 200, d = new Date(), clock = `${d.getHours() < 12 ? 'AM' : 'PM'} ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`, key = [Math.round(speed), gear, lamp, side, run, clock].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key; g.clearRect(-W / 2, -H / 2, W, H);
    disc(0, 0, 41, '#232427'); disc(0, 0, 30, LCD); for (let i = 0; i <= 60; i++) { const v = i / 5, big = i % 5 === 0; if (big) { g.strokeStyle = '#f2f4f5'; g.lineWidth = .8; g.beginPath(); g.moveTo(...at(v, 37.6)); g.lineTo(...at(v, 40)); g.stroke(); t(v, ...at(v, 33.8), 'italic 600 5px sans-serif', '#f2f4f5'); } else disc(...at(v, 39), .3, '#aeb3b7'); }
    arc(39.2, 1.6, TAC(10.3) - Math.PI / 2, TAC(12) - Math.PI / 2, '#e2333c');
    t(clock, 0, -19, '600 6px monospace', INK); t('ODO', -11, -8.5, '500 2.6px sans-serif', INK); t('1', 11, -12, '600 5.4px monospace', INK); t('H', -17, -5, '500 3px sans-serif', INK); t('C', -9, 16, '500 3px sans-serif', INK); t('F', 17, -5, '500 3px sans-serif', INK); t('E', 9, 16, '500 3px sans-serif', INK);
    arc(20, .5, Math.PI * .62, Math.PI * 1.1, INK); for (let i = 0; i < 6; i++) arc(24.5, 6, -.28 + i * .24, -.28 + i * .24 + .215, INK); poly([[-7.5, 20], [7.5, 20], [9.6, 28], [-9.6, 28]], INK); t('A', -4, 24, '600 4.6px sans-serif', LCD); t('B', 4, 24, '600 4.6px sans-serif', LCD);
    const L = side === 'left' ? '#3ce85a' : '#15401d', R = side === 'right' ? '#3ce85a' : '#15401d'; poly([[-68, -5], [-54, -12], [-53, -4]], L); poly([[68, -5], [54, -12], [53, -4]], R);
    poly([[-94, 10], [-80, -6], [-77, -6], [-79, 17], [-96, 17]], '#33363a'); poly([[-96, 19], [-79, 19], [-80, 34], [-98, 34]], '#33363a'); t('SEL', -87, 12, '600 3.6px sans-serif', '#0c0d0f'); t('ADJ', -88, 26, '600 3.6px sans-serif', '#0c0d0f');
    for (const [x, y, s, v, col, dim] of [[-67, 4, '', !run, '#ff4a5c', '#47161c'], [-56, 4, 'FI', !run, '#ff4a5c', '#47161c'], [-56, 14, '', false, '#ff4a5c', '#47161c'], [-56, 24, '', !run, '#ff4a5c', '#47161c'], [-67, 24, '≡D', lamp === 'high', '#3aa6ff', '#123252'], [-56, 34, 'N', !gear, '#3ce85a', '#15401d']]) { disc(x, y, 4.2, v ? col : dim); t(s, x, y + .2, '700 4.4px sans-serif', '#0a0c0d'); }
    poly([[47, 5], [83, 5], [85, 7], [85, 34], [82, 36], [58, 36], [48, 27]], LCD); poly([[49, 26], [84.4, 26], [84.4, 34], [82, 35.4], [58, 35.4]], INK); t(Math.round(speed), 82, 14, '700 16px monospace', INK, 'right'); t('km/h', 83, 23, '500 3px sans-serif', INK, 'right'); t(gear, 61, 30.6, '700 9px monospace', LCD); t('GEAR', 72, 31, '600 3.4px sans-serif', LCD); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
