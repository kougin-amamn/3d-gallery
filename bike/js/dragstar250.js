// ドラッグスター250(2008年以降) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(炎の柄・タンクの上の丸い速度計・透明なウインカー・車種の色で変わる部品)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';
import { neutralAll } from './neutral.js';

const PAINT = ['paint', 'accent', 'side', 'fin', 'ecov', 'rimm', 'silv', 'seat', 'seatb'], SIG = ['fl', 'fr', 'rl', 'rr'];

export class Dragstar250 extends Hayabusa {
  constructor(gltf, rig) {        // ライトはフォークに付いているので、ハンドルを切ると一緒に向く。速度計はタンクの上なので動かない
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.steer.attach(this.lights.head); this.pose();
  }
  finish(get, glass) {
    const m = this.materials; this.flame = get('DecalFlame'); this.flame.traverse((o) => { o.castShadow = false; if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -500 }); });
    glass(m.lens, .20); m.lens.roughness = .03; m.tail.color.set('#8e0a10'); m.tail.roughness = .16;
    for (const k of SIG) { glass(m[k], .42); m[k].color.set('#efe7df'); m[k].roughness = .08; } for (const k of ['low', 'high', 'tail', ...SIG]) grade(m[k]);
    m.chrome.color.set('#dfe2e4'); m.chrome.roughness = .07; m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015; m.steel.color.set('#b4b7ba');
    neutralAll(m);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .834, .56], eyes: [[0, .834, .575]], eye: .56, tail: [0, .594, -1.245], tailSize: .42, front: [.216, .733, .472], rear: [.198, .529, -1.195] }); }
  setColor(c) { this.flame.visible = !!c.flame; for (const k of PAINT) { const v = c[k], m = this.materials[k]; if (!m || !v) continue; m.color.set(v.color); m.metalness = v.metal; m.roughness = v.rough; } }      // 車体・柄・エンジン・ホイール・フォーク・座席
  glow(on) {
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? (high ? 2.6 : 1.7) : 0; m.high.emissiveIntensity = lit ? 2.4 : 0; m.high.opacity = 1;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.4 : 0; m[k].opacity = v ? .95 : .42; m[k].color.set(v ? '#b8560a' : '#efe7df'); } const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? .7 + t * .45 : 0;
  }
}

// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'dragstar-glow';
}

// 速度計ひとつ(回転計は実車にも無い)。文字の向きと目盛りの角度は推定
const DASH = { c: [0, .898, .117], n: [0, .8, -.6], u: [0, .6, .8], r: .0452 }, INK = '#eceae2';
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], n = new THREE.Vector3(...DASH.n), u = new THREE.Vector3(...DASH.u), r = new THREE.Vector3(-1, 0, 0), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.name = 'Meter';
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bin.push(map); g.textAlign = 'center'; g.textBaseline = 'middle'; return { g, map }; };
  const put = (geo, mat, x, h, k) => { const o = new THREE.Mesh(geo, mat); o.position.set(...DASH.c).addScaledVector(r, x).addScaledVector(u, h).addScaledVector(n, k); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const KMH = (v) => (v - 80) * 1.55 * Math.PI / 180, at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512], face = canvas(1024, 1024), { g } = face;      // 真上から時計回り
  g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, 1024, 1024); g.strokeStyle = g.fillStyle = INK; const word = (t, x, y, s, c = INK) => { g.fillStyle = c; g.font = `600 ${s}px sans-serif`; g.fillText(t, x, y); };
  for (let v = 0; v <= 160; v += 5) { const big = v % 20 === 0, mid = v % 10 === 0, a = KMH(v); g.lineWidth = big ? 13 : mid ? 9 : 5; g.beginPath(); g.moveTo(...at(a, big ? .82 : mid ? .86 : .885)); g.lineTo(...at(a, .945)); g.stroke(); if (big) word(v, ...at(a, .69), 84); } word('km/h', 512, 350, 60);
  for (const [y, w, t] of [[640, 330, '0 0 0 0 0 0'], [745, 220, '0 0 0 0']]) { g.fillStyle = '#1b1c1f'; g.fillRect(512 - w / 2, y - 40, w, 80); word(t, 512, y + 3, 56); }
  const dial = put(new THREE.CircleGeometry(DASH.r, 72), new THREE.MeshStandardMaterial({ map: face.map, emissiveMap: face.map, emissive: '#ffffff', emissiveIntensity: .42, roughness: .5 }), 0, 0, .0030);
  const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0011, -.007, 0, .0011, -.007, 0, .0005, .0375, 0, -.0005, .0375, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), needle = put(blade, new THREE.MeshBasicMaterial({ color: '#ff4a22' }), 0, 0, .0052); put(new THREE.CircleGeometry(.0058, 32), new THREE.MeshStandardMaterial({ color: '#141517', roughness: .5 }), 0, 0, .0058);
  const tell = canvas(512, 192); put(new THREE.PlaneGeometry(.032, .0120), new THREE.MeshBasicMaterial({ map: tell.map, transparent: true }), 0, -.0680, .0052); const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let wait = 1, seen = '', b = 0;
  const dot = (x, on, c, t) => { const q = tell.g; q.fillStyle = on ? c : '#26282b'; q.beginPath(); q.arc(x, 96, 52, 0, 7); q.fill(); q.fillStyle = on ? '#0c0d0f' : '#8a8d90'; q.font = '700 52px sans-serif'; q.fillText(t, x, 100); };
  return { mesh, draw(speed, { gear }, lampId, side, dt) {
    b += (speed - b) * Math.min(1, dt * 10); needle.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -KMH(Math.min(b, 164)))); wait += dt; const key = [gear, lampId, side].join(); if (wait < .05 || key === seen) return; wait = 0; seen = key; tell.g.clearRect(0, 0, 512, 192);
    dot(85, !gear, '#39d36d', 'N'); dot(256, side !== 'off', '#ffb02e', '⇔'); dot(427, lampId === 'high', '#4f8dff', '≡'); tell.map.needsUpdate = true; dial.material.emissiveIntensity = lampId === 'off' ? .22 : .75; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
