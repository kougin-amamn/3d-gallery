// NM4-01(2014年・EBL-RC82) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(艶消しの車体・LED の灯り・六角の計器)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class Nm4 extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .16); glass(m.screen, .30); m.screen.color.set('#9aa3ab'); glass(m.clear, .36); m.clear.color.set('#3a3d40');
    for (const k of SIG) { glass(m[k], .40); m[k].roughness = .12; m[k].color.set('#d9a04a'); }
    m.tail.color.set('#8a1a16'); m.tail.roughness = .2; m.drl.color.set('#c9ced3'); m.drl.roughness = .15; m.drl.emissive.set('#f2f6ff');
    m.chrome.roughness = .07; m.satin.roughness = .3; m.mirror.roughness = .02; m.seat.roughness = .74; m.black.roughness = .66; m.gloss.roughness = .1; m.gloss.metalness = .2; m.disc.roughness = .38;
    for (const k of ['Low', 'High', 'Pos']) get('Lamp' + k)?.traverse((o) => { o.castShadow = false; });
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .81, .87], eyes: [[-.04, .835, .875], [.04, .835, .875]], eye: .42, tail: [0, .757, -1.055], tailSize: .42, front: [.16, .705, .925], rear: [.125, .607, -1.165] }); }
  setColor(c) { const m = this.materials.paint; m.color.set(c.paint.color); m.metalness = c.paint.metal; m.roughness = c.paint.rough; }
  glow(on) {         // ロー: 左右の LED、ハイ: 中央も。前の細い灯り(車幅灯)はライトと一緒に点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.2 : 0; m.high.emissiveIntensity = high ? 2.4 : 0; m.high.opacity = 1; m.drl.emissiveIntensity = lit ? 1.4 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = v ? .9 : .40; }
    const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? 1.2 + t * .5 : 0;
  }
}

// 中央の液晶(速度・ギア・横に伸びる回転計)と、左右の小さな六角の窓。走行の状態で縁の色が変わる(N: 白、D: 青)。並びは試乗記の写真から読んだ
const DASH = { c: [0, 1.0392, .4192], n: [0, .7071, -.7071], u: [0, .7071, .7071] }, W = 290, H = 62;      // 計器の絵の単位は mm
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n), u = new THREE.Vector3(...DASH.u), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const S = 6, c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d'); g.scale(S, S); g.translate(W / 2, H / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const mat = new THREE.MeshBasicMaterial({ map, transparent: true }), geo = new THREE.PlaneGeometry(W / 1000, H / 1000), o = new THREE.Mesh(geo, mat);
  o.position.set(...DASH.c).addScaledVector(n, .0015); o.quaternion.copy(flat); mesh.add(o); bin.push(map, mat, geo);
  const shape = (p, fill, stroke, w = 1) => { g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w; g.stroke(); } };
  const hex = (cx, cy, rw, rh) => [[cx - rw, cy], [cx - rw * .55, cy - rh], [cx + rw * .55, cy - rh], [cx + rw, cy], [cx + rw * .55, cy + rh], [cx - rw * .55, cy + rh]];
  const t = (s, x, y, f, col) => { g.fillStyle = col; g.font = f; g.fillText(s, x, y); };
  let wait = 1, seen = '';
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    wait += dt; const run = rpm > 200, key = [Math.round(speed), gear, lamp, side, run, Math.round(rpm / 250)].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key;
    const ring = !run ? '#3a3d42' : gear ? '#3f8cff' : '#f2f4f6', LCD = run ? '#d6e6ff' : '#2a3038', DIM = '#1d232b';
    g.clearRect(-W / 2, -H / 2, W, H);
    shape(hex(0, 0, 62, 27), '#06080b', ring, 2.2); shape(hex(-95, 4, 30, 20), '#06080b', ring, 1.6); shape(hex(95, 4, 30, 20), '#06080b', ring, 1.6);
    const seg = 20, on = run ? Math.min(seg, Math.round(rpm / 7000 * seg)) : 0;      // 横に伸びる回転計(7,000回転まで)
    for (let i = 0; i < seg; i++) { const x = -46 + i * 4.6; g.fillStyle = i < on ? (i >= 18 ? '#ff4a4a' : LCD) : DIM; g.fillRect(x, -21 + (seg - i) * .25, 3.6, 5 + i * .22); }
    t(run ? String(Math.round(speed)) : '', -8, 6, '700 26px sans-serif', LCD); t('km/h', 20, 15, '600 6px sans-serif', LCD);
    t(run ? (gear ? 'D' : 'N') : '', 40, -2, '700 9px sans-serif', run && !gear ? '#39d66f' : LCD); t(run && gear ? String(gear) : '', 40, 10, '700 11px sans-serif', LCD);
    t('◀', -108, -6, '700 9px sans-serif', side === 'left' ? '#39d66f' : DIM); t('≡D', -88, -6, '700 7px sans-serif', lamp === 'high' ? '#4f8dff' : DIM); t('ABS', -96, 9, '700 6px sans-serif', run && speed < 5 ? '#ffa22e' : DIM);
    t('▶', 108, -6, '700 9px sans-serif', side === 'right' ? '#39d66f' : DIM); t('N', 88, -6, '700 8px sans-serif', run && !gear ? '#39d66f' : DIM); t('FI', 96, 9, '700 6px sans-serif', !run ? '#ffa22e' : DIM);
    map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
