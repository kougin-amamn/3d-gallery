// Ninja 1000(2017〜2019年・国内仕様) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(二段の LED ライト・針の回転計と液晶が並ぶ計器・灯りの場所)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class Ninja1000 extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .14); m.lens.roughness = .02; glass(m.screenc, .26); m.screenc.color.set('#cfd8dc'); glass(m.clear, .28); 
    for (const k of SIG) { glass(m[k], .34); m[k].roughness = .1; } m.tail.color.set('#b9bcc0'); m.tail.roughness = .16; m.tail.emissive.set('#ff0a08'); m.drl.color.set('#b4babf'); m.drl.roughness = .2; m.drl.emissive.set('#eef4ff');
    m.graph.color.set('#8b8680'); m.graph.metalness = .42; m.graph.roughness = .36; m.forkgr.roughness = .46; m.forkgr.metalness = .6; m.satin.roughness = .33; m.chrome.roughness = .1; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015; m.seat.roughness = .7; m.bronze.color.set('#6b5a45'); m.bronze.roughness = .4;
    for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .79, .86], eyes: [[-.125, .815, .775], [.125, .815, .775]], eye: .50, tail: [0, .955, -.90], tailSize: .44, front: [.225, .625, .60], rear: [.128, .895, -.95] }); }
  setColor(c) { for (const [k, v] of [['paint', c.paint], ['accent', c.accent]]) { const m = this.materials[k]; m.color.set(v.color); m.metalness = v.metal; m.roughness = v.rough; } }
  glow(on) {         // ロー: 上段、ハイ: 下段も。小さな灯りはライトと一緒に点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 1.7 : 0; m.high.emissiveIntensity = high ? 2.0 : lit ? .10 : 0; m.high.opacity = 1; m.drl.emissiveIntensity = lit ? 1.3 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .85 : .30; m[k].color.set(v ? '#ff8a2a' : '#cfd4d6'); }
    const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? 1.1 + t * .5 : 0;
  }
}

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'ninja-glow';
}

// 左に針の回転計(中にギアと時計)、右に速度の液晶、左端に警告灯。並びと目盛りの角度は実車の計器の写真から読んだ
const DASH = { c: [0, .985, .560], a: 48 * Math.PI / 180 }, W = 220, H = 132, OX = 110, OY = 68;      // 計器の絵の単位は mm
const EDGE = [[-86, 26], [-56, 50], [-32, 44], [-14, 50], [8, 46], [12, 62], [86, 60], [98, 46], [106, 18], [104, -12], [90, -24], [40, -52], [28, -40], [-14, -56], [-30, -50], [-66, -56], [-92, -24]], DIAL = [-22, -4], R = 43;
const TICK = [[0, 188], [1, 200], [11, 356], [13, 382]];      // 回転計: [千回転, 真上から時計回りの角度]
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(0, Math.sin(DASH.a), -Math.cos(DASH.a)), u = new THREE.Vector3(0, Math.cos(DASH.a), Math.sin(DASH.a)), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const S = 8, layer = () => { const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d'); g.scale(S, S); g.translate(OX, OY); g.textAlign = 'center'; g.textBaseline = 'middle'; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const { g, map } = layer(), mat = new THREE.MeshBasicMaterial({ map, transparent: true }); put(new THREE.PlaneGeometry(W / 1000, H / 1000), mat, 0, (OY - H / 2) / 1000, .0030);
  const angle = (v) => { let i = 0; while (i < TICK.length - 2 && v > TICK[i + 1][0]) i++; const [a, x] = TICK[i], [b, y] = TICK[i + 1]; return (x + (y - x) * (v - a) / (b - a)) * Math.PI / 180; }, at = (v, k) => [DIAL[0] + Math.sin(angle(v)) * R * k, -DIAL[1] - Math.cos(angle(v)) * R * k];
  const INK = '#eef2f5', LCD = '#bcd3ec', RED = '#ef4b5d', t = (s, x, y, f, c = INK, al = 'center') => { g.fillStyle = c; g.font = f; g.textAlign = al; g.fillText(s, x, y); }, line = (c, w, ...p) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); };
  const shape = (c, p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fill(); };
  const tell = (x, y, s, on, c) => { g.fillStyle = '#0b0c0e'; g.fillRect(x - 5.2, y - 3.4, 10.4, 6.8); t(s, x, y + .2, '700 3.6px sans-serif', on ? c : '#2b2d31'); };
  const needle = put(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0011, -.008, 0, .0011, -.008, 0, .0005, .0360, 0, -.0005, .0360, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), new THREE.MeshBasicMaterial({ color: '#f4f6f8' }), DIAL[0] / 1000, DIAL[1] / 1000, .0052); put(new THREE.CircleGeometry(.0068, 6), new THREE.MeshBasicMaterial({ color: '#191a1d' }), DIAL[0] / 1000, DIAL[1] / 1000, .0058);
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let wait = 1, seen = '', a = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (Math.min(13, rpm / 1000) - a) * Math.min(1, dt * 14); needle.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -angle(a)));
    wait += dt; const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [Math.round(speed), gear, lamp, side, run, clock].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key;
    g.clearRect(-OX, -OY, W, H); shape('#141518', EDGE.map(([x, y]) => [x, -y])); g.strokeStyle = '#6d7075'; g.lineWidth = 2.6; g.beginPath(); EDGE.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * .975, -y * .965)); g.closePath(); g.stroke();
    g.fillStyle = '#3d4046'; g.beginPath(); g.arc(DIAL[0], -DIAL[1], R + 3.6, 0, 7); g.fill(); g.fillStyle = '#050608'; g.beginPath(); g.arc(DIAL[0], -DIAL[1], R + 1, 0, 7); g.fill();
    for (let i = 0; i <= 52; i++) { const v = i / 4, big = i % 4 === 0; line(v >= 11 ? RED : INK, big ? 1.1 : .5, at(v, big ? .86 : .91), at(v, .985)); if (big) t(v, ...at(v, .745), '700 6.4px sans-serif', v >= 11 ? RED : INK); } g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.arc(DIAL[0], -DIAL[1], R * .85, angle(0) - Math.PI / 2, angle(10.9) - Math.PI / 2); g.stroke(); t('×1000 r/min', DIAL[0] - 3, -DIAL[1] - 14, 'italic 600 3.6px sans-serif', '#aeb3b8');
    g.save(); g.beginPath(); g.arc(DIAL[0], -DIAL[1], R, 0, 7); g.clip(); shape('#0b0e13', [[-8, -14], [4, -24], [24, -24], [24, 40], [4, 38], [-10, 18]]); g.restore(); t('GEAR', 5, -9, '600 4.4px sans-serif', LCD); t(gear || 'N', 5, 2, '700 17px sans-serif', LCD); line(LCD, .4, [-5, 12], [15, 12]); t(clock, 6, 18, '700 7px sans-serif', LCD);
    shape('#080b10', [[25, -42], [84, -42], [92, -28], [96, 0], [86, 14], [36, 34], [22, 20], [26, 0]]); t(Math.round(speed), 78, -12, '700 25px sans-serif', LCD, 'right'); t('km/h', 80, -3, '600 5px sans-serif', LCD, 'left'); line(LCD, .5, [30, -27], [90, -27]); line(LCD, .5, [28, 4], [92, 4]); t('TRIP A', 48, -33, '600 4.4px sans-serif', LCD); t('0.0', 74, -34, '700 7px sans-serif', LCD); t('POWER', 38, 9, '600 3.8px sans-serif', LCD); t('F', 38, 17, '700 8px sans-serif', LCD); t('KTRC', 54, 9, '600 3.8px sans-serif', LCD); t('1', 54, 17, '700 8px sans-serif', LCD); t(`${Math.round(rpm / 100) * 100}`, 82, 10, '600 5px sans-serif', LCD);
    const G = '#39d66f'; tell(-70, -33, '◀', side === 'left', G); tell(28, -48, '▶', side === 'right', G); tell(-79, -20, 'KTRC', !run, '#ffa22e'); tell(-82, -11, 'FI', !run, '#ffa22e'); tell(-83, -2, '≡D', lamp === 'high', '#4f8dff'); tell(-82, 7, 'N', !gear, G); tell(-79, 16, 'ABS', speed < 5, '#ffa22e'); tell(48, 36, 'OIL', !run, '#ff3b2e'); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
