// スーパーカブ110(JA59) の GLB。動き・灯火の仕組みはハヤブサと同じで、違う所(二階建ての LED ライト・丸いウインカー・針と液晶のメーター・箱の中を回るチェーン)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';

const BODY = ['paint', 'cream', 'seat', 'seatlt'], SIG = ['fl', 'fr', 'rl', 'rr'];

export class SuperCub110 extends Hayabusa {
  constructor(gltf, rig) {        // ライトと計器はハンドルのカバーに付いているので、切ると一緒に向く
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .10); m.lens.roughness = .03; m.tail.color.set('#8e0a10'); m.tail.roughness = .2;
    for (const k of SIG) { m[k].color.set('#e27a0a'); m[k].roughness = .22; } for (const k of ['low', 'high', 'tail', ...SIG]) grade(m[k]);
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    for (const [k, x] of Object.entries(m)) neutral(x, { ecov: .55, paint: .4, cream: .3 }[k] ?? .1);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .977, .352], eyes: [[0, .977, .374]], eye: .46, tail: [0, .648, -.935], tailSize: .42, front: [.170, .985, .343], rear: [.1205, .6175, -.882] }); }
  setColor(c) { for (const k of BODY) { const v = c[k], m = this.materials[k]; m.color.set(v.color); m.metalness = v.metal; m.roughness = v.rough; } }
  glow(on) {
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 2.6 : 0; m.high.emissiveIntensity = lit ? (high ? 2.8 : .55) : 0; m.high.opacity = 1; if (m.drl) { m.drl.emissive.set('#eef4ff'); m.drl.emissiveIntensity = lit ? 1.5 : 0; }
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = 1; } const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? .7 + t * .45 : 0;
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['ecov', '#f1f2f3', 1, .06], ['chrome', '#dfe2e4', .9, .08], ['cast', '#a6a9ab', .62, .36], ['castb', '#aaadaf', .62, .30], ['castsil', '#9b9ea1', .62, .36], ['silver', '#c2c4c4', .55, .34], ['edgesil', '#d0d2d3', .5, .24], ['steel', '#c2c5c7', .85, .26], ['rotor', '#8d8880', .6, .32], ['side', '#0a0a0c', 0, .13], ['pipeblk', '#1c1c1d', .1, .55], ['plastic', '#141416', 0, .50], ['gauge', '#101113', 0, .36], ['blackgl', '#0b0b0d', 0, .15], ['rubber', '#191a1b', 0, .74], ['dark', '#050506', 0, .8], ['white', '#eceae4', 0, .30], ['plateP', '#d9849d', 0, .45], ['pink', '#8a4a6a', 0, .30], ['mirror', '#b9c2c9', 1, .02]];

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
  m.customProgramCacheKey = () => `${key}-cub-${keep}`;
}
// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'cub-glow';
}

// 白い文字盤に速さの針が1本、下に燃料・ギヤ・時計の液晶。目盛りの角度と段ごとの速さの印は計器の写真から読んだ
const DASH = { c: [0, 1.0075, .2065], n: [0, .866, -.5], u: [0, .5, .866], rx: .0506, ry: .0471 }, INK = '#17181a';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const W = 1024, H = Math.round(W * DASH.ry / DASH.rx), K = W / 2 / DASH.rx, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; g.textAlign = 'center'; g.textBaseline = 'middle';
  const PY = H * .60, A = (v) => (-89 + v * 1.225) * Math.PI / 180, at = (a, k) => [W / 2 + Math.sin(a) * k, PY - Math.cos(a) * k], R0 = 372, word = (t, x, y, s, col = INK) => { g.fillStyle = col; g.font = `500 ${s}px sans-serif`; g.fillText(t, x, y); };
  const line = (a, k0, k1, w) => { g.strokeStyle = INK; g.lineWidth = w; g.beginPath(); g.moveTo(...at(a, k0)); g.lineTo(...at(a, k1)); g.stroke(); };
  const paint = () => {
    g.fillStyle = '#eceae4'; g.fillRect(0, 0, W, H); g.fillStyle = '#101113'; g.fillRect(0, 0, W, PY + 60); g.fillStyle = '#eceae4'; g.beginPath(); g.arc(W / 2, PY, R0 + 34, -Math.PI, 0); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.arc(W / 2, PY, R0 + 24, A(0) - Math.PI / 2, A(140) - Math.PI / 2); g.stroke(); g.beginPath(); g.arc(W / 2, PY, 196, A(0) - Math.PI / 2, A(128) - Math.PI / 2); g.stroke();
    for (let v = 0; v <= 140; v += 10) { const big = v % 20 === 0; line(A(v), big ? 222 : 236, 268, big ? 17 : 8); if (big) word(v, ...at(A(v), 322), 68); }
    [26, 45, 66, 91].forEach((v, i) => { line(A(v), 190, 208, 6); word(i + 1, ...at(A(v), 168), 34); }); word('km/h', W / 2, PY - 100, 46); };
  let key = '', wait = 1;
  const small = (gear, high, side, off) => {
    paint(); const lamp = (x, y, t, on, col, s = 44) => word(t, x, y, s, on ? col : '#26282b');
    lamp(W * .50, 56, 'N', !gear && !off, '#34e06c', 60); lamp(W * .36, 78, '◀ ▶', side !== 'off', '#34e06c', 40); lamp(W * .65, 78, '≡D', high, '#4f8dff', 44);
    const x = W * .30, y = PY + 96, w = W * .40, h = 128; g.fillStyle = off ? '#9b977f' : '#c9c49f'; g.beginPath(); g.roundRect(x, y, w, h, 14); g.fill(); for (let i = 0; i < 6; i++) { g.fillStyle = i < 5 ? '#1b1c18' : '#8f8b74'; g.fillRect(x + 44 + i * 38, y + 22, 32, 20); } word('E', x + 26, y + 33, 26); word('F', x + 288, y + 33, 26); word(gear || 'N', x + w - 56, y + 66, 92); word('12:00', x + 150, y + 88, 56); map.needsUpdate = true; };
  const q = new THREE.CircleGeometry(1, 96).scale(DASH.rx, DASH.ry, 1), face = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: .25, roughness: .5 }); bin.push(map);
  const put = (geo, mat, x, y, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, y).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; }; put(q, face, 0, 0, -.0046);
  const py = (H / 2 - PY) / K, hot = new THREE.MeshBasicMaterial({ color: '#e2231a' }), hand = put(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0011, -.0085, 0, .0011, -.0085, 0, .0006, .0268, 0, -.0006, .0268, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), hot, 0, py, -.0022); put(new THREE.CylinderGeometry(.0054, .0058, .0034, 40).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#17181a', roughness: .5 }), 0, py, -.0020);
  put(q.clone().scale(1.01, 1.01, 1), new THREE.MeshStandardMaterial({ color: '#dfe6ea', transparent: true, opacity: .07, roughness: .03, depthWrite: false }), 0, 0, .0012);
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let b = 0;
  return { mesh, draw(speed, { rpm, gear }, lampId, side, dt) {
    b += (speed - b) * Math.min(1, dt * 10); hand.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -A(Math.min(b, 140)))); wait += dt; const k = [gear, lampId, side, rpm > 200].join(); if (k === key || wait < .06) return; wait = 0; key = k; small(gear, lampId === 'high', side, !(rpm > 200)); face.emissiveIntensity = lampId === 'off' ? .12 : .55; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
