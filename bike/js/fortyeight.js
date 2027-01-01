// スポーツスター フォーティーエイト XL1200X(2021年型) の GLB。動き・ベルト・灯火の仕組みはハヤブサと同じで、違う所(丸い1灯・丸い計器ひとつ・灯りの場所)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class FortyEight extends Hayabusa {
  constructor(gltf, rig) {        // 計器と前の灯りはハンドルと一緒に回る
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .12); m.lens.roughness = .02; m.drl.color.set('#c6cbcf'); m.tail.color.set('#a00a10'); m.tail.roughness = .14; m.red.color.set('#d00c10'); m.amber.color.set('#ff8206'); m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) { m[k].color.set('#f07a0c'); m[k].roughness = .16; } for (const k of ['low', 'high', 'tail', ...SIG]) grade(m[k]);
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    get('Decal').traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -200 }); });
    for (const [k, x] of Object.entries(m)) neutral(x, k === 'chrome' || k === 'mirror' ? .28 : .1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .886, .58], eyes: [[0, .886, .565]], eye: .58, tail: [0, .620, -1.03], tailSize: .44, front: [.2045, .939, .455], rear: [.217, .592, -.895] }); }
  setColor(c) { for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; m.color.set(color); m.metalness = metal; m.roughness = rough; } }
  glow(on) {         // 一つの電球でロー(下の鏡)とハイ(全体)
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? (high ? 2.5 : 1.6) : 0; m.high.emissiveIntensity = lit ? 2.4 : 0; m.high.opacity = 1; m.drl.emissiveIntensity = 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = 1; } const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? .7 + t * .45 : 0;
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['chrome', '#e6e8ea', 1, .07], ['ftube', '#e6e8ea', .6, .12], ['satin', '#d4d6d8', .5, .30], ['disc', '#cdcfd0', .45, .30], ['carrier', '#d0d2d3', .45, .30], ['alu', '#dadcde', .8, .22], ['fender', '#0c0c0e', 0, .17], ['barline', '#7f878c', 0, .4], ['acb', '#0b0b0d', 0, .11], ['sidecov', '#1d1e20', 0, .40], ['frame', '#101113', 0, .32], ['black', '#161719', 0, .34], ['finb', '#1a1b1d', 0, .46], ['cases', '#242527', 0, .50], ['muff', '#1e1f21', 0, .46], ['wheel', '#101113', 0, .26], ['seat', '#1f2023', 0, .60], ['rubber', '#171718', 0, .8], ['caliper', '#151618', 0, .36]];

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射鏡の明るい所と暗い所)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'forty-eight-glow';
}

// 丸い速度計ひとつ。数字の輪と右下の横長の液晶・左下で止まる針は計器の写真から読んだ。目盛りの最大(200km/h)と警告灯の並びは推定
const C = [0, 1.0397, .4328], N = new THREE.Vector3(0, .9, -.436).normalize(), R = .0424, INK = '#f1f3f4', KMH = (v) => (-140 + v * 1.25) * Math.PI / 180;      // 真上から時計回り
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], r = new THREE.Vector3(-1, 0, 0), u = new THREE.Vector3().crossVectors(N, r), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, N)); mesh.name = 'Meter';
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; g.textAlign = 'center'; g.textBaseline = 'middle'; bin.push(map);
  const put = (geo, mat, h) => { const o = new THREE.Mesh(geo, mat); o.position.set(...C).addScaledVector(N, h); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512], text = (t, x, y, s, col = INK) => { g.fillStyle = col; g.font = `700 ${s}px "Arial Narrow", "Roboto Condensed", sans-serif`; g.fillText(t, x, y); };
  put(new THREE.CircleGeometry(R, 80), new THREE.MeshBasicMaterial({ map }), -.0030);
  const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0012, -.006, 0, .0012, -.006, 0, .0005, .0310, 0, -.0005, .0310, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), needle = put(blade, new THREE.MeshBasicMaterial({ color: '#ff5a2c' }), -.0010); put(new THREE.CircleGeometry(.0058, 40), new THREE.MeshBasicMaterial({ color: '#1b1c1e' }), -.0005);
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let a = 0, wait = 1, seen = '', trip = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (speed - a) * Math.min(1, dt * 10); needle.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -KMH(Math.min(204, a)))); trip += speed * dt / 3600; wait += dt; const run = rpm > 200, key = [gear, lamp, side, run, speed < 5, Math.round(rpm / 50), trip.toFixed(1)].join(); if (wait < .1 || key === seen) return; wait = 0; seen = key;
    g.fillStyle = '#2b2f33'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#1b1e21'; g.beginPath(); g.arc(512, 512, 300, 0, 7); g.fill();
    for (let v = 0; v <= 200; v += 5) { const w = KMH(v), big = v % 20 === 0; if (big) text(v, ...at(w, .72), v > 99 ? 66 : 76); const p = at(w, .91); g.save(); g.translate(...p); g.rotate(w); g.fillStyle = INK; big ? g.fillRect(-6, -24, 12, 48) : v % 10 === 0 ? g.fillRect(-4, -18, 8, 36) : g.fillRect(-3, -10, 6, 20); g.restore(); } text('km/h', 512, 372, 46);
    const tell = (x, y, t, on, col, s = 34) => text(t, x, y, s, on ? col : '#3a3f44'); tell(392, 430, '◀', side === 'left', '#2fdc6c', 50); tell(632, 430, '▶', side === 'right', '#2fdc6c', 50); tell(372, 510, 'N', !gear, '#2fdc6c', 50); tell(652, 510, 'HIGH', lamp === 'high', '#4f9dff'); tell(392, 590, 'OIL', !run, '#ff3a30'); tell(632, 590, 'ABS', speed < 5, '#ffb020');
    g.fillStyle = '#b8c4bd'; g.fillRect(352, 700, 320, 112); text(gear || 'N', 392, 760, 84, '#15191b'); text((Math.round(rpm / 50) * 50).toLocaleString('en'), 540, 760, 60, '#15191b'); text('r/min', 636, 790, 26, '#15191b'); text(`${trip.toFixed(1)} km`, 512, 860, 38, '#aeb6ba'); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
