// Ninja ZX-25R(2020年・国内仕様) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(色ごとの塗り分け・二つのヘッドライト・20000回転までの針の回転計と液晶)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], BAND = /^[abs]_/;

export class Zx25r extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .12); m.lens.roughness = .02; glass(m.screenc, .26); m.screenc.color.set('#c6d0d4'); glass(m.redlens, .5); m.redlens.color.set('#b00812'); m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    Object.assign(m.seatb, { metalness: 0, roughness: .8 }).color.set('#383b3f'); Object.assign(m.alu, { metalness: .5, roughness: .32 }).color.set('#d5d8da'); Object.assign(m.can, { metalness: .9, roughness: .24 }).color.set('#c9cccd');
    for (const k of SIG) { glass(m[k], .4); m[k].roughness = .1; } for (const k of ['low', 'high', 'tail', ...SIG]) grade(m[k]);
    this.bands = []; get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) { this.bands.push(o); Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); } });
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .79, .82], eyes: [[-.118, .785, .735], [.118, .785, .735]], eye: .46, tail: [0, .92, -.82], tailSize: .42, front: [.205, .615, .565], rear: [.110, .795, -.90] }); }
  setColor(c) {       // 塗り分けの帯とスライダーは、その色の一覧に名前があるものだけを見せる
    for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; m.color.set(color); m.metalness = metal; m.roughness = rough; }
    for (const o of this.bands) o.visible = !BAND.test(o.material.name) || o.material.name in c.parts;
  }
  glow(on) {         // ロー: 外側の反射板、ハイ: 内側も
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.0 : 0; m.high.emissiveIntensity = high ? 2.3 : lit ? .12 : 0; m.high.opacity = 1;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .85 : .40; m[k].color.set(v ? '#ff8a2a' : '#cfd4d6'); }
  }
}

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'ninja-glow';
}

// まん中の少し左に針の回転計(右寄りにギアと時計)、右に速度の液晶、左端に警告灯。並びと目盛りの角度は実車の計器の写真から読んだ。絵の単位は mm
const DASH = { c: [0, .990, .565], a: 44 * Math.PI / 180 }, W = 180, H = 110, OX = 90, OY = 56, S = 8, DIAL = [-12, 2], R = 35, TICK = [[0, 180], [4, 210], [20, 398]];
const LCD = '#b9c6cc', INK = '#eef2f5', DARK = '#15191c', RED = '#e8313c';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(0, Math.sin(DASH.a), -Math.cos(DASH.a)), u = new THREE.Vector3(0, Math.cos(DASH.a), Math.sin(DASH.a)), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d'); g.scale(S, S); g.translate(OX, OY); g.textAlign = 'center'; g.textBaseline = 'middle'; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map);
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  put(new THREE.PlaneGeometry(W / 1000, H / 1000), new THREE.MeshBasicMaterial({ map, transparent: true }), 0, (OY - H / 2) / 1000, .0012);
  const angle = (v) => { let i = 0; while (i < TICK.length - 2 && v > TICK[i + 1][0]) i++; const [a, x] = TICK[i], [b, y] = TICK[i + 1]; return (x + (y - x) * (v - a) / (b - a)) * Math.PI / 180; }, at = (v, k) => [DIAL[0] + Math.sin(angle(v)) * R * k, -DIAL[1] - Math.cos(angle(v)) * R * k];
  const t = (s, x, y, f, col = INK, al = 'center') => { g.fillStyle = col; g.font = f; g.textAlign = al; g.fillText(s, x, y); }, path = (p) => { g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); }, line = (col, w, ...p) => { g.strokeStyle = col; g.lineWidth = w; path(p); g.stroke(); }, shape = (col, p) => { g.fillStyle = col; path(p); g.closePath(); g.fill(); };
  const tell = (x, y, s, on, col) => { g.fillStyle = '#1b1d20'; g.fillRect(x - 5, y - 2.9, 10, 5.8); t(s, x, y + .2, '700 3.4px sans-serif', on ? col : '#33363a'); };
  const needle = put(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0010, .003, 0, .0010, .003, 0, .0005, .0315, 0, -.0005, .0315, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), new THREE.MeshBasicMaterial({ color: '#ff3b2a' }), DIAL[0] / 1000, DIAL[1] / 1000, .0030); put(new THREE.CircleGeometry(.0060, 6), new THREE.MeshBasicMaterial({ color: '#232529' }), DIAL[0] / 1000, DIAL[1] / 1000, .0036);
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let wait = 1, seen = '', a = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (Math.min(20, rpm / 1000) - a) * Math.min(1, dt * 16); needle.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -angle(a)));
    wait += dt; const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [Math.round(speed), gear, lamp, side, run, clock].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key;
    g.clearRect(-OX, -OY, W, H); g.fillStyle = '#0c0e11'; g.beginPath(); g.arc(DIAL[0], -DIAL[1], R, 0, 7); g.fill();
    for (let i = 0; i <= 40; i++) { const v = i / 2, big = i % 2 === 0; if (v > 0 && v < 3) continue; line(v >= 17 ? RED : INK, big ? .8 : .4, at(v, big ? .56 : .62), at(v, .74)); if (big && v % 2 === 0 && v !== 2) t(v, ...at(v, .87), '700 5.4px sans-serif', v >= 17 ? RED : INK); } g.strokeStyle = RED; g.lineWidth = 1.5; g.beginPath(); g.arc(DIAL[0], -DIAL[1], R * .985, angle(17) - Math.PI / 2, angle(20) - Math.PI / 2); g.stroke(); t('×1000 r/min', DIAL[0] - 3, -DIAL[1] - 11, 'italic 600 2.9px sans-serif', '#aeb3b8');
    g.save(); g.beginPath(); g.arc(DIAL[0], -DIAL[1], R * .97, 0, 7); g.clip(); shape(LCD, [[1, -11], [7, -18], [26, -18], [26, 22], [7, 22], [1, 14]]); g.restore(); t('GEAR', 11, -13.6, '700 3.4px sans-serif', DARK); t(gear || 'N', 11, -3.4, '700 14px sans-serif', DARK); line(DARK, .35, [2.5, 6], [20, 6]); t('CLOCK', 9.5, 9, '600 2.5px sans-serif', DARK); t(clock, 11, 14.4, '700 5.6px sans-serif', DARK);
    shape(LCD, [[28, -33], [70, -33], [74, -18], [74, 18], [28, 18], [24.5, 8], [24.5, -12]]); t('TRIP A', 45, -28.5, '600 2.8px sans-serif', DARK); t('0.0', 69, -28.4, '700 6px sans-serif', DARK, 'right'); line(DARK, .35, [32, -24.5], [73, -24.5]); t(Math.round(speed), 66, -12.5, '700 19px sans-serif', DARK, 'right'); t('km/h', 67, -6, '600 3.1px sans-serif', DARK, 'left'); line(DARK, .35, [31, -1], [74, -1]);
    for (let i = 0; i < 4; i++) { g.fillStyle = DARK; g.fillRect(27.5, -20 + i * 3.6, 3.4, 2.8); g.fillRect(27.5, 4 + i * 3.4, 3.4, i > 1 ? 2.6 : .5); } for (const [s, v, x] of [['POWER', 'F', 38], ['KTRC', '3', 48], ['KQS', '●', 57]]) { t(s, x, 2.4, '600 2.5px sans-serif', DARK); t(v, x, 9, '700 6.4px sans-serif', DARK); } t('Intake Air', 66, 14.6, '600 2.6px sans-serif', DARK); t('20°C', 67, 9, '700 4.6px sans-serif', DARK);
    const G = '#39d66f'; tell(-58, -31, '◀', side === 'left', G); tell(26, -45, '▶', side === 'right', G); tell(-65, -20, '≡D', lamp === 'high', '#4f8dff'); tell(-67, -11, 'FI', !run, '#ffa22e'); tell(-68, -2, 'N', !gear, G); tell(-68, 7, 'ABS', speed < 5, '#ffa22e'); tell(-67, 16, 'ETC', true, G); tell(-65, 25, 'OIL', !run, '#ff3b2e'); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
