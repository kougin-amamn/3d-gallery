// ドリーム CB750 FOUR(1969年・最初の型) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(緑の文字の二つの計器・琥珀色のウインカー・ハンドルと一緒に向く丸いライト)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';

const PAINT = ['accent', 'gold'], SIG = ['fl', 'fr', 'rl', 'rr'];

export class Cb750four extends Hayabusa {
  constructor(gltf, rig) {        // ライトと計器はフォークに付いているので、ハンドルを切ると一緒に向く
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .12); m.lens.roughness = .03; m.tail.color.set('#8e0a10'); m.tail.roughness = .2;
    for (const k of SIG) { m[k].color.set('#e27a0a'); m[k].roughness = .22; } for (const k of ['low', 'high', 'tail', ...SIG]) grade(m[k]);
    m.mirror?.color.set('#b9c2c9'); for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    this.flame = get('DecalFlame'); this.flame.traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60 }); });
    for (const [k, x] of Object.entries(m)) neutral(x, k === 'ecov' ? .55 : .1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0.0, 0.909, 0.549], eyes: [[0, 0.909, 0.579]], eye: .62, tail: [0.0, 0.747, -1.111], tailSize: .50, front: [0.2, 0.907, 0.565], rear: [0.129, 0.682, -0.851] }); }
  setColor(c) { for (const k of PAINT) { const v = c[k] ?? c.paint, m = this.materials[k]; m.color.set(v.color); m.metalness = v.metal; m.roughness = v.rough; } }
  glow(on) {
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? (high ? 2.6 : 1.7) : 0; m.high.emissiveIntensity = lit ? 2.4 : 0; m.high.opacity = 1;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = 1; } const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? .7 + t * .45 : 0;
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['ecov', '#f1f2f3', 1, .06], ['chrome', '#dfe2e4', .9, .08], ['castsil', '#c3c5c6', .35, .32], ['silv', '#cfd1d2', .82, .27], ['edgesil', '#d0d2d3', .35, .24], ['steel', '#b9bcbe', .8, .3], ['rotor', '#a9a6a1', .5, .3], ['shk', '#55585b', .3, .5], ['seat', '#17171a', 0, .40], ['gauge', '#0c0d0e', 0, .34], ['frame', '#0c0c0e', 0, .2], ['rubber', '#161617', 0, .72], ['dark', '#050506', 0, .8], ['brass', '#d3bf8a', .5, .3], ['stripe', '#08080a', 0, .16], ['chain', '#8d6c34', .7, .4], ['amber', '#e27a0a', 0, .16]];

// 黒や銀の部品が空の青に染まって紺色に見えないよう、映り込みと空の光の色みだけを抑える(明るさは変えない)
function neutral(m, keep) {
  const base = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => {
    base.call(m, s, r); const lum = (v) => `${v} = mix(vec3(dot(${v}, vec3(.30, .59, .11))), ${v}, ${keep});`;
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#if defined(RE_IndirectDiffuse)
      ${lum('irradiance')} ${lum('iblIrradiance')}
      #endif
      #if defined(RE_IndirectSpecular)
      ${lum('radiance')}
      #endif
      #include <lights_fragment_end>`);
  };
  m.customProgramCacheKey = () => `${key}-cb750-${keep}`;
}
// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'cb750-glow';
}

// 左に速度計、右に回転計。目盛りの角度・緑の数字・橙の帯・警告灯の位置は計器の写真から読んだ(写真はマイル表示なので、キロの目盛りは最初の型の 240km/h までに置き直した)
const DASH = { c: [0.0, 1.051, 0.4352], n: [0, .5888, -.8083], u: [0, .8083, .5888], x: 0.0566, r: .0419 }, INK = '#58cdb0', WHITE = '#e8ebe4', HOT = '#e8641c';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0c0f12'; g.fillRect(0, 0, 1024, 1024); return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const KMH = (v) => (v - 120) * .975 * Math.PI / 180, RPM = (v) => (v - 5.6) * 23 * Math.PI / 180, at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512];      // 真上から時計回り
  const tick = (g, a, k0, k1, w, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, k0)); g.lineTo(...at(a, k1)); g.stroke(); }, word = (g, t, x, y, s, c = INK) => { g.fillStyle = c; g.font = `600 ${s}px sans-serif`; g.fillText(t, x, y); };
  const sp = canvas(); for (let v = 0; v <= 240; v += 5) { const big = v % 20 === 0, mid = v % 10 === 0; tick(sp.g, KMH(v), big ? .85 : mid ? .88 : .91, .95, big ? 11 : mid ? 8 : 5); if (big) word(sp.g, v, ...at(KMH(v), .71), 66); } word(sp.g, 'km/h', 512, 800, 66);
  for (const [y, w, t] of [[405, 290, '0 0 0 0 0'], [662, 250, '0 0 0 0']]) { sp.g.fillStyle = '#050607'; sp.g.fillRect(512 - w / 2, y - 34, w, 68); word(sp.g, t, 512, y + 3, 50, WHITE); }
  const ta = canvas(), band = ta.g; band.fillStyle = HOT; band.beginPath(); band.arc(512, 512, .95 * 512, RPM(8.5) - Math.PI / 2, RPM(9.5) - Math.PI / 2); band.arc(512, 512, .34 * 512, RPM(9.5) - Math.PI / 2, RPM(8.5) - Math.PI / 2, true); band.fill();
  for (let i = 0; i <= 50; i++) { const v = i / 5, big = i % 5 === 0; tick(ta.g, RPM(v), big ? .85 : .90, .95, big ? 11 : 5, v > 8.4 && v < 9.6 ? '#1a0d08' : INK); if (big && v) word(ta.g, v, ...at(RPM(v), .71), 78, v === 9 ? '#1a0d08' : INK); } word(ta.g, '×1000 r/min', 512, 790, 56);
  const face = (c) => new THREE.MeshStandardMaterial({ map: c.map, emissiveMap: c.map, emissive: '#ffffff', emissiveIntensity: .42, roughness: .5 }), faces = [put(new THREE.CircleGeometry(DASH.r, 72), face(sp), -DASH.x, 0, -.0020), put(new THREE.CircleGeometry(DASH.r, 72), face(ta), DASH.x, 0, -.0020)];
  const cap = new THREE.MeshStandardMaterial({ color: '#d9dcd8', roughness: .4 }), hand = new THREE.MeshBasicMaterial({ color: WHITE }), tip = new THREE.MeshBasicMaterial({ color: '#f07a28' }), blade = (w0, w1, a, b) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-w0, a, 0, w0, a, 0, w1, b, 0, -w1, b, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]);
  const needle = (x) => { const o = put(blade(.0011, .0008, -.0095, .0240), hand, x, 0, .0002), e = new THREE.Mesh(blade(.0008, .0005, .0240, .0340), tip); o.add(e); bin.push(e.geometry); put(new THREE.CircleGeometry(.0046, 32), cap, x, 0, .0006); return o; }, ns = needle(-DASH.x), nt = needle(DASH.x), spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), aim = (o, a) => o.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -a)); bin.push(tip);
  const lamp = (x, h, on) => { const m = new THREE.MeshBasicMaterial({ color: '#241a1a' }); put(new THREE.CircleGeometry(.0042, 28), m, x, h, -.0016); return (v) => m.color.set(v ? on : '#2b2422'); }, tell = { beam: lamp(-DASH.x - .0255, -.0180, '#ff3326'), flash: lamp(-DASH.x + .0255, -.0180, '#ffb02e'), oil: lamp(DASH.x - .0255, -.0180, '#ff3326'), n: lamp(DASH.x + .0255, -.0180, '#39d36d') }; let a = 0, b = 0;
  return { mesh, draw(speed, { rpm, gear }, lampId, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); b += (speed - b) * Math.min(1, dt * 10); aim(ns, KMH(Math.min(b, 240))); aim(nt, RPM(Math.min(a, 10.2)));
    tell.beam(lampId === 'high'); tell.flash(side !== 'off'); tell.oil(!(rpm > 200)); tell.n(!gear); for (const f of faces) f.material.emissiveIntensity = lampId === 'off' ? .22 : .75; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
