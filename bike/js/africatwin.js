// CRF1100L アフリカツイン(2024年モデル) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(色ごとの塗り分け・二つのヘッドライトと光の線・大きな液晶と下の細い液晶)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'], BAND = /^[abc]_/;

export class AfricaTwin extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .10); m.lens.roughness = .02; glass(m.screenc, .20); m.screenc.color.set('#d3dadd'); glass(m.smoke, .55); glass(m.redlens, .5); m.redlens.color.set('#b00812'); m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) { glass(m[k], .4); m[k].roughness = .1; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    this.bands = []; get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) { this.bands.push(o); Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); } });
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, 1.04, .74], eyes: [[-.085, 1.035, .70], [.085, 1.035, .70]], eye: .48, tail: [0, .98, -1.02], tailSize: .40, front: [.286, 1.175, .57], rear: [.140, .905, -1.01] }); }
  setColor(c) {       // 塗り分けの帯は、その色の一覧に名前があるものだけを見せる
    for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); m.metalness = metal; m.roughness = rough; }
    for (const o of this.bands) o.visible = !BAND.test(o.material.name) || o.material.name in c.parts;
  }
  glow(on) {         // 光の線は昼も点く。ロー: 外側の反射板、ハイ: 内側も
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.0 : 0; m.high.emissiveIntensity = high ? 2.3 : lit ? .12 : 0; m.high.opacity = 1; m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 2.2 : on ? 1.6 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .85 : .40; m[k].color.set(v ? '#ff8a2a' : '#cfd4d6'); }
  }
}

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'africa-twin-glow';
}

// 上: 6.5インチの液晶(回転の目盛り・速度・ギア)、下: 細い液晶と警告灯。並びと色は実車の計器の写真から読んだ。燃費などの数字は飾り。絵の単位は mm
const INK = '#1a2330', GREY = '#5b6570', RED = '#d8232a', BLUE = '#2b86c8', GREEN = '#7fb80e', S = 9;
const SCALE = [[0, -17, 21], [1, -22, 15], [2, -24, 3], [3, -21.5, -7], [4, -15, -16], [5, -6, -20], [6, 4, -21], [7, 17, -21], [8, 30, -21], [9, 43, -21], [10, 56, -21]];
function makeMeter() {
  const mesh = new THREE.Group(), bin = []; mesh.name = 'Meter';
  const face = (c, deg, w, h) => {      // deg = 面が起きている角度
    const a = deg * Math.PI / 180, n = new THREE.Vector3(0, Math.cos(a), -Math.sin(a)), u = new THREE.Vector3(0, Math.sin(a), Math.cos(a)), q = document.createElement('canvas'); q.width = w * S; q.height = h * S; const g = q.getContext('2d'), map = new THREE.CanvasTexture(q); g.scale(S, S); g.translate(w / 2, h / 2); g.textBaseline = 'middle'; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const geo = new THREE.PlaneGeometry(w / 1000, h / 1000), mat = new THREE.MeshBasicMaterial({ map }), o = new THREE.Mesh(geo, mat); o.position.set(...c).addScaledVector(n, .0012); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), u, n)); mesh.add(o); bin.push(geo, mat, map);
    const t = (s, x, y, size, col = INK, al = 'center', wt = 600) => { g.fillStyle = col; g.font = `${wt} ${size}px "Noto Sans", sans-serif`; g.textAlign = al; g.fillText(s, x, y); }, box = (col, x, y, bw, bh) => { g.fillStyle = col; g.fillRect(x, y, bw, bh); }, line = (col, lw, ...p) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); };
    return { g, map, t, box, line };
  };
  const A = face([0, 1.318, .452], 62, 143, 80), B = face([0, 1.234, .435], 38, 140, 30);
  const at = (v) => { const i = Math.min(9, Math.floor(v)), f = v - i, [, a, b] = SCALE[i], [, c, d] = SCALE[i + 1]; return [a + (c - a) * f, b + (d - b) * f]; }, inward = ([x, y], k) => { const X = Math.max(-5, x), Y = x > -5 ? 100 : 3, dx = X - x, dy = Y === 100 ? 1 : Y - y, l = Math.hypot(dx, dy) || 1; return [x + dx / l * k, y + dy / l * k]; };
  let wait = 1, seen = '', trip = 0, a = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (Math.min(10, rpm / 1000) - a) * Math.min(1, dt * 14); trip += speed * dt / 3600; wait += dt; const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, v = Math.round(speed), key = [v, gear, lamp, side, run, clock, a.toFixed(1), trip.toFixed(1), speed < 5].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key;
    { const { g, t, box, line } = A; box('#dfe5e8', -71.5, -40, 143, 80); box('#141c2b', -71.5, -40, 143, 8.5); t(clock, -12, -35.6, 6, '#e8edf2'); t('20°C', 69, -35.6, 5, '#e8edf2', 'right');
      box('#c3cbd1', -71.5, -14, 39, 54); t('USER 1', -41, -24.5, 6.4, INK, 'right', 700); line(BLUE, .5, [-69, -19.5], [-33, -19.5]); t('MODE', -34, -16.6, 3, INK, 'right'); [1, 2, 3, 4].forEach((n, i) => t(n, -66 + i * 9, -9.5, 4, i ? GREY : INK)); line(BLUE, .9, [-70, -6], [-62, -6]);
      [['トリップA', trip.toFixed(1), 'km'], ['平均燃費', '19.6', 'km/L'], ['平均速度', '47.0', 'km/h'], ['燃料消費量', '0.0', 'L']].forEach(([n, x, u], i) => { const y = -1 + i * 11; t(n, -70, y - 1.6, 2.9, INK, 'left'); t(`${x} ${u}`, -34, y + 3, 4.4, INK, 'right'); line('#9aa4ab', .25, [-70, y + 6.2], [-33, y + 6.2]); });
      const arc = (from, to, col, lw) => { g.lineJoin = 'round'; const p = [at(from)]; for (let q = Math.ceil(from * 10 + .01); q < to * 10; q++) p.push(at(q / 10)); p.push(at(to)); line(col, lw, ...p); };
      arc(0, 8, INK, .4); arc(8, 10, RED, .5); for (let i = 0; i <= 20; i++) { const q = i / 2, p = at(q), big = i % 4 === 0; line(q >= 8 ? RED : INK, big ? .6 : .35, p, inward(p, -(big ? 4.2 : 2))); if (big) t(q, ...(q ? inward(p, -7.2) : [-22.5, 19.5]), 5, q >= 8 ? RED : INK); } if (a > .05) arc(0, a, a >= 8 ? RED : BLUE, 2.2); t('×1000 r/min', 8, -15.5, 3, GREY);
      t(v, 33, 4, 21, INK, 'right', 700); t('km/h', 34, 13.5, 4, INK, 'right'); box(gear ? '#3b4654' : GREEN, 41, -17, 28, 12.5); t(gear || 'N', 55, -10.4, 10, '#f3f6f7', 'center', 700);
      for (const [y, s, e, n] of [[1, 'E', 'F', 7], [11, 'C', 'H', 3]]) { t(s, 41.5, y - 2, 3); t(e, 68.5, y - 2, 3); for (let i = 0; i < 8; i++) box(i < n ? (n === 3 ? BLUE : '#4a5560') : '#aab3b9', 41 + i * 3.5, y + .6, 3, 3.6); }
      [['P', '4'], ['EB', '2'], ['T', '6'], ['W', '2'], ['ABS', 'ON'], ['S', 'M']].forEach(([n, x], i) => { const cx = -21 + i * 16.6, cy = 32; g.lineWidth = 1.7; g.strokeStyle = '#a5afb6'; g.beginPath(); g.arc(cx, cy, 6.3, 0, 7); g.stroke(); g.strokeStyle = BLUE; g.beginPath(); g.arc(cx, cy, 6.3, -1.2, 1.3 + i * .3); g.stroke(); t(n, cx, cy - 1.6, 3.6); t(x, cx, cy + 2.4, 3.2, BLUE); }); A.map.needsUpdate = true; }
    { const { t, box, line } = B; box('#0b0c0e', -70, -15, 140, 30); box('#a9b6a8', -27, -8, 50, 17); t(v, -2, 1, 14, '#14181a', 'right', 700); t('km/h', -1, 6, 3, '#14181a', 'left'); line('#14181a', .3, [5, 8.5], [8, -7.5]); t(`${trip.toFixed(1)} km`, 21.5, -4.6, 3.8, '#14181a', 'right'); t(gear || 'N', 15, 3.4, 8.5, '#14181a', 'center', 700);
      const tell = (x, y, s, on, col, k = 4.2) => t(s, x, y, k, on ? col : '#25272a'); tell(-44, 6, 'N', !gear, '#35e06a', 6); tell(-36, -9, '◀', side === 'left', '#35e06a', 6); tell(33, -9, '▶', side === 'right', '#35e06a', 6); tell(38, 2, 'LED', lamp !== 'off', '#35e06a', 3.4); tell(49, 2, 'HI', lamp === 'high', '#4f8dff'); tell(49, 9, 'ABS', speed < 5, '#ffa22e', 3.6); tell(39, 9, 'T', false, '#ffa22e'); tell(-57, 6, 'OIL', !run, '#ff3b2e', 3.6); tell(-57, -1, 'FI', !run, '#ffa22e', 3.8); B.map.needsUpdate = true; } },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
