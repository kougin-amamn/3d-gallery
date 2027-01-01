// ゴールドウイングツアー(SC79・2026年モデル) の GLB。動き・灯火の仕組みはハヤブサと同じで、違う所(LED を並べたライト・ミラーのウインカー・針の計器2つと横長の画面・色で変わる金属部品)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutral } from './neutral.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class GoldWing extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .10); m.lens.roughness = .03; glass(m.screenc, .13); m.screenc.color.set('#ccd5d9'); glass(m.redlens, .55); m.redlens.color.set('#a00a10');
    for (const k of SIG) { glass(m[k], .5); m[k].roughness = .12; } m.tail.color.set('#8a0c12'); m.tail.roughness = .2; m.drl.color.set('#d5dade'); m.drl.roughness = .1; m.drl.emissive.set('#eef4ff'); m.fogm.emissive.set('#f2f5ff');
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    for (const k of ['low', 'high', 'fogm', 'tail', ...SIG]) grade(m[k]); for (const [k, x] of Object.entries(m)) neutral(x, /^(mirror|ecov)$/.test(k) ? .5 : k === 'chrome' ? .2 : .1);
    get('TailLens').traverse((o) => { o.castShadow = false; o.renderOrder = 2; });
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .88, .88], eyes: [[-.13, .90, .80], [.13, .90, .80]], eye: .60, tail: [0, .67, -1.19], tailSize: .55, front: [.40, 1.10, .53], rear: [.24, .665, -1.17] }); }
  setColor(c) { for (const [k, v] of Object.entries(c.parts)) { const m = this.materials[k]; m.color.set(v[0]); m.metalness = v[1]; m.roughness = v[2]; } const p = this.materials.paint, v = c.paint; p.color.set(v.color); p.metalness = v.metal; p.roughness = v.rough; this.materials.pinst.visible = this.materials.pinblk.visible = !!c.pinstripe; }
  glow(on) {         // ロー: 上の5つ、ハイ: 下の横長も。フォグと下の縁の光る帯はライトと一緒に点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.8 : 0; m.high.emissiveIntensity = high ? 2.8 : lit ? .12 : 0; m.high.opacity = 1; m.drl.emissiveIntensity = lit ? 1.5 : .03; m.fogm.emissiveIntensity = lit ? 2.4 : 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a06'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = v ? .9 : .5; m[k].color.set(v ? '#ff8a2a' : '#dfe2e2'); }
    const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? 1.0 + t * .5 : 0;
  }
}

// 写真の色に合わせた値(どの車体色でも同じ部品): [材質, 色, 金属らしさ, 粗さ]
const TONES = [['low', '#a9adb2', 1, .08], ['high', '#a9adb2', 1, .08], ['fogm', '#b9bdc1', 1, .10], ['ecov', '#e6e9eb', 1, .10], ['steel', '#c4c7c9', .9, .26], ['rotor', '#bfc1c3', .95, .30], ['castsil', '#b7babc', .75, .32], ['mirror', '#b9c2c9', 1, .015], ['seat', '#1b1b1b', 0, .66], ['strap', '#7f8388', 0, .7], ['satinblk', '#111111', 0, .50], ['coverblk', '#161616', .1, .46], ['cover2', '#1b1b1b', .25, .42], ['plastic', '#17181a', 0, .56], ['engine', '#1c1d1f', .3, .5], ['blackgl', '#0a0b0c', 0, .13], ['gauge', '#101113', 0, .5], ['dashsil', '#77797c', .6, .36], ['dark', '#060607', 0, .8], ['rubber', '#191a1c', 0, .76], ['pinblk', '#060607', 0, .12], ['amber', '#c06a08', 0, .16], ['red', '#8c0c12', 0, .14], ['plate', '#c9cccd', .1, .45], ['smokech', '#7f858a', .9, .10], ['screenedge', '#aeb8bc', 0, .1]];

// 灯りの部品の頂点カラーには、場所ごとの明るさ(光の粒の並び)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'goldwing-glow';
}

// 左に速度計、右に回転計(下半分にギアと走行モード)、間に7インチの横長の画面。並びと目盛りの角度は実車の計器の写真から読んだ。画面の中身はこのページで作ったもの
const TILT = 24 * Math.PI / 180, DASH = [0, 1.205, .488], R = .0528, INK = '#eceff1', KMH = (v) => (178 + v) * Math.PI / 180, RPM = (v) => (330 + v * 15.9) * Math.PI / 180;      // 真上から時計回り
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(0, Math.sin(TILT), -Math.cos(TILT)), u = new THREE.Vector3(0, Math.cos(TILT), Math.sin(TILT)), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textAlign = 'center'; g.textBaseline = 'middle'; return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512], text = (g, t, x, y, s, c = INK, f = 700) => { g.fillStyle = c; g.font = `${f} ${s}px sans-serif`; g.fillText(t, x, y); }, tick = (g, a, i, o, w, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, i)); g.lineTo(...at(a, o)); g.stroke(); };
  const dial = (x, paint) => { const f = canvas(1024, 1024); f.g.fillStyle = '#0a0b0d'; f.g.fillRect(0, 0, 1024, 1024); f.g.fillStyle = '#3a3d41'; f.g.beginPath(); f.g.arc(512, 512, 225, 0, 7); f.g.fill(); paint(f.g); put(new THREE.CircleGeometry(R, 72), new THREE.MeshBasicMaterial({ map: f.map }), x, -.008, .0006); const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0011, -.010, 0, .0011, -.010, 0, .0005, .047, 0, -.0011, -.010, 0, .0005, .047, 0, -.0005, .047, 0], 3));
    const needle = put(blade, new THREE.MeshBasicMaterial({ color: '#f4f6f7' }), x, -.008, .0034); put(new THREE.CircleGeometry(.0075, 32), new THREE.MeshBasicMaterial({ color: '#17181a' }), x, -.008, .0040); return { f, needle }; };
  const speedo = dial(-.118, (g) => { for (let v = 0; v <= 200; v += 5) { const big = v % 20 === 0; tick(g, KMH(v), big ? .84 : .90, .97, big ? 14 : 6); if (big) text(g, v, ...at(KMH(v), .70), 62); } text(g, 'km/h', 640, 700, 44, INK, 600); });
  const tacho = dial(.118, (g) => { g.strokeStyle = '#e23b3b'; g.lineWidth = 34; g.beginPath(); g.arc(512, 512, 470, RPM(6) - Math.PI / 2, RPM(8) - Math.PI / 2); g.stroke(); for (let v = 0; v <= 32; v++) { const big = v % 4 === 0; tick(g, RPM(v / 4), big ? .84 : .90, .97, big ? 14 : 6); if (big) text(g, v / 4, ...at(RPM(v / 4), .70), 68); } text(g, '×1000r/min', 512, 400, 36, INK, 600); });
  const info = canvas(1024, 614), W = .155; put(new THREE.PlaneGeometry(W, W * .6), new THREE.MeshBasicMaterial({ map: info.map }), 0, .0055, .0022);
  const gearW = canvas(512, 220); put(new THREE.PlaneGeometry(.060, .060 * 220 / 512), new THREE.MeshBasicMaterial({ map: gearW.map, transparent: true }), .118, -.0385, .0012);
  const side = [-1, 1].map((s) => { const c = canvas(512, 256); put(new THREE.PlaneGeometry(.044, .022), new THREE.MeshBasicMaterial({ map: c.map, transparent: true }), s * .200, -.044, .0012); return c; });
  const lamps = canvas(1024, 72); put(new THREE.PlaneGeometry(.190, .190 * 72 / 1024), new THREE.MeshBasicMaterial({ map: lamps.map, transparent: true }), 0, .0655, .0024);
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let a = 0, b = 0, wait = 1, seen = '', trip = 0; const turn = (o, w) => o.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -w));
  return { mesh, draw(speed, { rpm, gear }, lamp, sig, dt) {
    a += (speed - a) * Math.min(1, dt * 10); b += (Math.min(8, rpm / 1000) - b) * Math.min(1, dt * 12); turn(speedo.needle, KMH(Math.min(a, 205))); turn(tacho.needle, RPM(b)); trip += speed * dt / 3600; wait += dt;
    const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [Math.round(speed), gear, lamp, sig, run, clock, trip.toFixed(1)].join(); if (wait < .08 || key === seen) return; wait = 0; seen = key; let g = info.g;
    const f = g.createLinearGradient(0, 0, 0, 614); f.addColorStop(0, '#0a1450'); f.addColorStop(1, '#2a3cf0'); g.fillStyle = f; g.fillRect(0, 0, 1024, 614); g.fillStyle = '#05070f'; g.fillRect(0, 0, 1024, 84); text(g, clock, 512, 44, 56); text(g, '走行情報', 210, 44, 40, '#c7d0ff', 600);
    text(g, Math.round(speed), 330, 290, 240); text(g, 'km/h', 330, 440, 54, '#c7d0ff', 600); [['回転数', Math.round(rpm / 50) * 50], ['区間距離', `${trip.toFixed(1)} km`], ['ライト', { off: '消灯', low: 'ロー', high: 'ハイ' }[lamp]]].forEach(([k, v], i) => { const y = 170 + i * 140; g.textAlign = 'left'; text(g, k, 560, y, 38, '#c7d0ff', 600); g.textAlign = 'right'; text(g, v, 880, y + 54, 62); g.textAlign = 'center'; }); info.map.needsUpdate = true;
    g = gearW.g; g.clearRect(0, 0, 512, 220); g.fillStyle = '#071a4a'; g.beginPath(); g.roundRect(0, 0, 512, 220, 40); g.fill(); text(g, gear || 'N', 120, 116, 170); text(g, 'TOUR', 350, 116, 84, '#dfe6ff', 600); gearW.map.needsUpdate = true;
    for (const [c, rows] of [[side[0], [['燃料', '▮▮▮▮▮▮'], ['外気', '21℃']]], [side[1], [['水温', '▮▮▮']]]]) { const q = c.g; q.clearRect(0, 0, 512, 256); q.fillStyle = '#071a4a'; q.fillRect(0, 0, 512, 256); rows.forEach(([k, v], i) => { q.textAlign = 'left'; text(q, k, 24, 70 + i * 116, 54, '#9fb4ff', 600); q.textAlign = 'right'; text(q, v, 490, 70 + i * 116, 60); q.textAlign = 'center'; }); c.map.needsUpdate = true; }
    const q = lamps.g, dot = (x, on, c) => { q.fillStyle = on ? c : '#24262a'; q.beginPath(); q.arc(x, 36, 15, 0, 7); q.fill(); }, tri = (x, s, on) => { q.fillStyle = on ? '#3dff84' : '#1b2a20'; q.beginPath(); q.moveTo(x - s * 30, 36); q.lineTo(x + s * 14, 12); q.lineTo(x + s * 14, 60); q.fill(); }; q.clearRect(0, 0, 1024, 72); tri(60, 1, sig === 'left'); tri(964, -1, sig === 'right'); dot(330, !run, '#ff4a34'); dot(420, !gear, '#39d36d'); dot(604, lamp === 'high', '#4f9dff'); dot(694, speed < 5, '#ffb02e'); lamps.map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
