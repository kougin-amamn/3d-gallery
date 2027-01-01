// トライアンフ Rocket 3 R(2020年モデル) の GLB。動き・灯火の仕組みはハヤブサと同じで、違う所(二つの丸いLEDのライト・軸で回すので鎖が無いこと・丸い液晶の計器)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';
import { surface } from './surface.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class Rocket3r extends Hayabusa {
  constructor(gltf, rig) {        // ライトと計器はハンドルと一緒に向く
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .10); m.lens.roughness = .02; glass(m.redlens, .55); m.redlens.color.set('#7c060c'); m.tail.color.set('#6a070b'); m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const k of SIG) { glass(m[k], .4); m[k].roughness = .1; } for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]);
    if (this.object.userData.skin) for (const [k, v] of Object.entries(this.rig.surface ?? {})) if (m[k]) surface(m[k], v);      // 細かな肌は標準のモデルだけ
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    for (const [k, x] of Object.entries(m)) neutral(x, ['chrome', 'mirror', 'can', 'hdr', 'elbow'].includes(k) ? .28 : .1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .851, .73], eyes: [[-.084, .851, .72], [.084, .851, .72]], eye: .52, tail: [0, .80, -.85], tailSize: .46, front: [.24, .92, .53], rear: [.165, .605, -1.10] }); }
  setColor(c) { for (const [k, [color, metal, rough]] of Object.entries(c.parts)) { const m = this.materials[k]; if (!m) continue; m.color.set(color); m.metalness = metal; m.roughness = rough; } }
  glow(on) {         // ロー: 上の反射面、ハイ: 下も。外の輪と二本の腕は昼も点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.0 : 0; m.high.emissiveIntensity = high ? 2.2 : lit ? .15 : 0; m.high.opacity = 1; m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 2.0 : on ? 1.4 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff5a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .85 : .40; m[k].color.set(v ? '#ff8a2a' : '#cfd4d6'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['hdr', '#989794', 1, .22], ['can', '#8d8e90', 1, .26], ['elbow', '#a9abad', 1, .16], ['brush', '#a3a6a9', 1, .30], ['framesil', '#96999c', 1, .33], ['yokes', '#94979a', 1, .30], ['covsil', '#93969a', 1, .30], ['footc', '#88888b', .9, .36], ['cal', '#7f7d7a', .9, .34], ['castsil', '#6f7275', .9, .38], ['flange', '#7c7c7a', .95, .34], ['galv', '#8b9194', .85, .34], ['steel', '#b4b7b9', .9, .28], ['cases', '#131416', .15, .44], ['case2k', '#1e1f22', .2, .42], ['armblk', '#131416', .15, .40], ['canblk', '#111112', .2, .42], ['canin', '#161617', .4, .5], ['trim2', '#1a1b1d', .05, .5], ['black', '#131416', .05, .36], ['blackgl', '#0a0b0c', .1, .12], ['frame', '#0c0d0f', .1, .3], ['hose', '#101113', 0, .55], ['forkt', '#0c0d0e', .2, .2], ['rad', '#08090a', .1, .7], ['mesh', '#0b0c0d', .1, .7], ['meshw', '#1f2123', .4, .45], ['disc', '#b3b6b8', .8, .32], ['wheel', '#0d0e0f', .2, .24], ['seat', '#1a1b1d', 0, .6], ['platec', '#2b2c2e', .1, .5], ['orange', '#dd6a06', 0, .3], ['redl', '#980a0e', 0, .15], ['redsw', '#a0141a', 0, .4], ['swgrey', '#6f7275', 0, .5]];

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射板の刻み、光の粒)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'rocket3r-glow';
}

// 丸い液晶。右の弧が回転計(7で赤)、左にギアと速さ。並びは計器の写真から読み、表示はこのページで作った
const DASH = { c: [0, 1.07, .3192], n: [0, .6606, -.7507], u: [0, .7507, .6606], r: .0298 }, INK = '#15181b', RED = '#d8201c';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024; const g = canvas.getContext('2d'), map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textBaseline = 'middle';
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  put(new THREE.CircleGeometry(DASH.r, 90), new THREE.MeshBasicMaterial({ map }), 0, 0, -.0048);
  const RPM = (v) => (-28 + v * 23.5) * Math.PI / 180, at = (a, k) => [560 + Math.sin(a) * k, 512 - Math.cos(a) * k];      // 真上から時計回り
  const text = (t, x, y, s, c = INK, a = 'center', w = 600) => { g.fillStyle = c; g.textAlign = a; g.font = `${w} ${s}px "Arial Narrow", "Roboto Condensed", sans-serif`; g.fillText(t, x, y); };
  const tell = [-1, 1].map((s) => put(new THREE.ShapeGeometry(new THREE.Shape([[0, .0042], [.0052, 0], [0, -.0042], [0, -.0017], [-.0042, -.0017], [-.0042, .0017], [0, .0017]].map(([x, y]) => new THREE.Vector2(x * s, y)))), new THREE.MeshBasicMaterial({ color: '#12301f' }), s * .0625, .0120, -.0036)), beam = put(new THREE.CircleGeometry(.0026, 20), new THREE.MeshBasicMaterial({ color: '#16233c' }), .0635, -.006, -.0036), neu = put(new THREE.CircleGeometry(.0026, 20), new THREE.MeshBasicMaterial({ color: '#35e07a' }), -.0635, -.006, -.0036);
  let wait = 1, seen = '', a = 0, trip = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); trip += speed * dt / 3600; wait += dt; tell.forEach((o, i) => o.material.color.set(side === (i ? 'right' : 'left') ? '#35f08a' : '#12301f')); beam.material.color.set(lamp === 'high' ? '#4f9dff' : '#16233c'); neu.material.color.set(gear ? '#12301f' : '#35e07a');
    const d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [gear, Math.round(speed), a.toFixed(2), clock, trip.toFixed(1)].join(); if (wait < .08 || key === seen) return; wait = 0; seen = key;
    const f = g.createLinearGradient(0, 0, 1024, 1024); f.addColorStop(0, '#dfe5e8'); f.addColorStop(1, '#aeb9bf'); g.fillStyle = f; g.fillRect(0, 0, 1024, 1024);
    g.lineCap = 'butt'; g.strokeStyle = '#8d999f'; g.lineWidth = 26; g.beginPath(); g.arc(560, 512, 386, RPM(0) - Math.PI / 2, RPM(8) - Math.PI / 2); g.stroke(); g.strokeStyle = RED; g.beginPath(); g.arc(560, 512, 386, RPM(7) - Math.PI / 2, RPM(8) - Math.PI / 2); g.stroke();
    for (let i = 0; i <= 32; i++) { const v = i / 4, big = i % 4 === 0; g.strokeStyle = v >= 7 ? RED : INK; g.lineWidth = big ? 11 : 5; g.beginPath(); g.moveTo(...at(RPM(v), big ? 330 : 352)); g.lineTo(...at(RPM(v), 399)); g.stroke(); if (big) text(v, ...at(RPM(v), 284), 62, v >= 7 ? RED : INK); }
    g.strokeStyle = '#0a0c0e'; g.lineCap = 'round'; g.lineWidth = 15; g.beginPath(); g.moveTo(...at(RPM(Math.min(a, 8)), -46)); g.lineTo(...at(RPM(Math.min(a, 8)), 340)); g.stroke(); g.fillStyle = '#0a0c0e'; g.beginPath(); g.arc(560, 512, 32, 0, 7); g.fill();
    text(gear || 'N', 300, 300, 150); text(String(Math.round(speed)).padStart(3, '0'), 330, 500, 190, INK, 'center', 700); text('km/h', 330, 620, 54); text('×1000r/min', 640, 690, 40); g.fillStyle = '#39434a'; g.fillRect(150, 738, 724, 5); text('TRIP 1', 330, 796, 56); text(`${trip.toFixed(1)} km`, 620, 796, 62); text(clock, 512, 888, 72); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
