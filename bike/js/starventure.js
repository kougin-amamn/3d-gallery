// スターベンチャー(2018〜2021年・北米仕様) の GLB。動き・ベルト・灯火の仕組みはハヤブサと同じで、違う所(4つの LED とフォグ・針の計器2つと7インチの画面・灯りの場所)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class StarVenture extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .12); m.lens.roughness = .02; glass(m.screenc, .13); m.screenc.color.set('#c9d2d6'); glass(m.smoke, .46); m.smoke.color.set('#34383c');
    for (const k of ['fl', 'fr']) { glass(m[k], .34); m[k].roughness = .1; } for (const k of ['tail', 'rl', 'rr']) { m[k].color.set('#7e0a10'); m[k].roughness = .12; } for (const k of ['low', 'high', 'drl']) { m[k].color.set('#aab4bb'); m[k].roughness = .08; m[k].metalness = .2; } m.drl.emissive.set('#eef4ff'); m.red.roughness = .14;
    m.chrome.color.set('#dfe2e4'); m.chrome.roughness = .07; m.alu.roughness = .32; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015; m.gauge.color.set('#141517'); m.gauge.roughness = .48; m.plastic.roughness = .56; m.side.roughness = m.mircap.roughness = .14; this.cap = m.mircap.clone(); m.seat.roughness = .62;
    for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]); for (const [k, x] of Object.entries(m)) neutral(x, /^(chrome|mirror)$/.test(k) ? .5 : .1);      // 空の青と路面の色が車体に乗って、灰が緑がかり、黒が紺に見えるのを抑える
    get('Deflect').traverse((o) => { o.castShadow = false; });
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .88, .92], eyes: [[-.125, .89, .90], [.125, .89, .90]], eye: .60, tail: [0, .90, -1.55], tailSize: .60, front: [.43, 1.162, .68], rear: [.245, .53, -1.26] }); }
  setColor(c) { const m = this.materials.paint; m.color.set(c.paint.color); m.metalness = c.paint.metal; m.roughness = c.paint.rough; const k = this.materials.mircap, from = c.mirrorPaint ? m : this.cap; k.color.copy(from.color); k.metalness = from.metalness; k.roughness = from.roughness; }      // 青だけは、ミラーのカバーも車体と同じ色
  glow(on) {         // ロー: 内側の2つとフォグ、ハイ: 外側の2つも(どちらがどちらかは推定)。箱の左右の赤い灯りは尾灯を兼ね、合図のときだけだいだいに変わる
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high', t = m.tail.emissiveIntensity; m.low.emissiveIntensity = lit ? 2.0 : 0; m.high.emissiveIntensity = high ? 2.2 : lit ? .55 : 0; m.high.opacity = 1; m.drl.emissiveIntensity = lit ? 1.5 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right', back = t ? 1.0 + t * .45 : 0; m.tail.emissiveIntensity = back; for (const [k, v] of [['fl', L], ['fr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = v ? .85 : .32; m[k].color.set(v ? '#ff8a2a' : '#cfd4d6'); }
    for (const [k, v] of [['rl', L], ['rr', R]]) { m[k].opacity = 1; m[k].emissive.set(v ? '#ff6a08' : '#ff0a04'); m[k].emissiveIntensity = v ? 2.6 : back; }
  }
}

// 灯りの部品の頂点カラーには、場所ごとの明るさ(光の粒の並び)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'venture-glow';
}

// 左に速度計(外側がマイル、内側がキロ)、右に回転計、間に横長の画面。並びと目盛りの角度は実車の計器の写真から読んだ。画面の中身はこのページで作ったもの
const TILT = 20 * Math.PI / 180, DASH = [0, 1.094, .517], R = .0468, INK = '#eceff1', BLUE = '#7fb2e6';
const MPH = (v) => (245 + v * 229 / 140) * Math.PI / 180, RPM = (v) => (240 + v * 40) * Math.PI / 180;      // 真上から時計回り
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(0, Math.sin(TILT), -Math.cos(TILT)), u = new THREE.Vector3(0, Math.cos(TILT), Math.sin(TILT)), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textAlign = 'center'; g.textBaseline = 'middle'; return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512], text = (g, t, x, y, s, c = INK, f = 700) => { g.fillStyle = c; g.font = `${f} ${s}px sans-serif`; g.fillText(t, x, y); }, tick = (g, a, i, o, w, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, i)); g.lineTo(...at(a, o)); g.stroke(); };
  const dial = (x, paint) => { const f = canvas(1024, 1024); f.g.fillStyle = '#07080a'; f.g.fillRect(0, 0, 1024, 1024); paint(f.g); const face = put(new THREE.CircleGeometry(R, 72), new THREE.MeshBasicMaterial({ map: f.map }), x, 0, .0002); const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0011, -.006, 0, .0011, -.006, 0, .0006, .0370, 0, -.0006, .0370, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), needle = put(blade, new THREE.MeshBasicMaterial({ color: '#f6f8f9' }), x, 0, .0034); put(new THREE.CircleGeometry(.0062, 32), new THREE.MeshBasicMaterial({ color: '#1a1b1e' }), x, 0, .0040); return { face, needle }; };
  const speedo = dial(-.155, (g) => { for (let v = 0; v <= 140; v += 5) { const big = v % 20 === 0, mid = v % 10 === 0; tick(g, MPH(v), big ? .83 : mid ? .87 : .91, .97, big ? 15 : mid ? 9 : 5, big ? '#8fb6da' : INK); if (mid) text(g, v, ...at(MPH(v), .70), big ? 84 : 52); } text(g, 'mph', 512, 300, 46, INK, 600); for (let k = 20; k <= 220; k += 20) text(g, k, ...at(MPH(k / 1.609), .47), 40, BLUE, 600); text(g, 'km/h', 512, 440, 40, BLUE, 600); });
  const tacho = dial(.155, (g) => { g.strokeStyle = '#e23b3b'; g.lineWidth = 40; g.beginPath(); g.arc(512, 512, 455, RPM(4.75) - Math.PI / 2, RPM(6) - Math.PI / 2); g.stroke(); for (let v = 0; v <= 24; v++) { const big = v % 4 === 0; tick(g, RPM(v / 4), big ? .82 : .89, .97, big ? 15 : 7, big ? '#8fb6da' : INK); if (big) text(g, v / 4, ...at(RPM(v / 4), .67), 104); } text(g, '×1000 r/min', 512, 330, 42, '#aeb4b8', 600); });
  const info = canvas(1024, 520), W = .172, scr = put(new THREE.PlaneGeometry(W, W * 520 / 1024), new THREE.MeshBasicMaterial({ map: info.map }), 0, .0212, .0046);
  const lamps = canvas(1024, 96); put(new THREE.PlaneGeometry(.236, .236 * 96 / 1024), new THREE.MeshBasicMaterial({ map: lamps.map, transparent: true }), 0, -.0625, .0024); const arrows = canvas(1024, 64); put(new THREE.PlaneGeometry(.244, .244 * 64 / 1024), new THREE.MeshBasicMaterial({ map: arrows.map, transparent: true }), 0, .0445, .0052);
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let a = 0, b = 0, wait = 1, seen = '', trip = 0; const turn = (o, w) => o.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -w));
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (speed / 1.609 - a) * Math.min(1, dt * 10); b += (Math.min(6.2, rpm / 1000) - b) * Math.min(1, dt * 12); turn(speedo.needle, MPH(a)); turn(tacho.needle, RPM(b)); trip += speed * dt / 3600; wait += dt;
    const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [Math.round(speed), gear, lamp, side, run, clock, trip.toFixed(1)].join(); if (wait < .08 || key === seen) return; wait = 0; seen = key; const g = info.g, dim = lamp === 'off' ? '#dfe3e6' : '#ffffff'; speedo.face.material.color.set(dim); tacho.face.material.color.set(dim);
    g.fillStyle = '#0c1016'; g.fillRect(0, 0, 1024, 520); g.fillStyle = '#d99a18'; g.fillRect(0, 0, 1024, 70); text(g, clock, 100, 38, 44, '#1a1408'); text(g, '走行情報', 512, 38, 42, '#1a1408'); text(g, Math.round(speed), 300, 235, 230, '#f2f5f7'); text(g, 'km/h', 300, 380, 50, '#9fb0bf', 600);
    [['ギア', gear || 'N'], ['回転数', Math.round(rpm / 50) * 50], ['区間距離', `${trip.toFixed(1)} km`], ['ライト', { off: '消灯', low: 'ロー', high: 'ハイ' }[lamp]]].forEach(([k, v], i) => { const y = 92 + i * 104; g.fillStyle = '#e8ebed'; g.fillRect(590, y, 410, 92); g.textAlign = 'left'; text(g, k, 612, y + 48, 38, '#4a5158', 600); g.textAlign = 'right'; text(g, v, 982, y + 48, 54, '#14181c'); g.textAlign = 'center'; }); text(g, run ? 'TOURING' : 'READY', 300, 465, 46, BLUE); info.map.needsUpdate = true;
    const q = lamps.g, dot = (x, on, c) => { q.fillStyle = on ? c : '#2a2c2f'; q.beginPath(); q.arc(x, 48, 20, 0, 7); q.fill(); }; q.clearRect(0, 0, 1024, 96); dot(88, !gear, '#39d36d'); dot(150, !run, '#ffb02e'); dot(212, !run, '#ff4a34'); dot(812, lamp === 'high', '#4f9dff'); dot(874, speed < 5, '#ffb02e'); dot(936, lamp !== 'off', '#39d36d'); lamps.map.needsUpdate = true;
    const w = arrows.g, tri = (x, s, on) => { w.fillStyle = on ? '#3dff84' : '#1d3a28'; w.beginPath(); w.moveTo(x - s * 34, 32); w.lineTo(x + s * 14, 8); w.lineTo(x + s * 14, 56); w.fill(); }; w.clearRect(0, 0, 1024, 64); tri(62, 1, side === 'left'); tri(962, -1, side === 'right'); arrows.map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
