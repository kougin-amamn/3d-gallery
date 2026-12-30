// ナイトスター RH975(2022年型と2026年型) の GLB。動き・ベルト・灯火の仕組みはハヤブサと同じで、違う所(丸い1灯・尾灯を兼ねる後ろの合図・丸い計器・灯りの場所)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class Nightster extends Hayabusa {
  constructor(gltf, rig) {        // 計器と前の灯りはハンドルと一緒に回る
    super(gltf, rig); this.turn(0); this.object.updateMatrixWorld(true); this.object.traverse((o) => { if (o.isMesh && o.material === this.materials.accent2) fade(o); }); this.sortYears(); this.steer.attach(this.meter.mesh); this.steer.attach(this.lights.head); this.pose();
  }
  // 年式で違う部品: 名前の終わりが A = 2022年型だけ、B = 2026年型だけ。形は同じで仕上げだけ違う部品(排気管のカバー・エンジン)は材質を入れ替える
  sortYears() {
    const get = (n) => this.object.getObjectByName(n), all = (k) => ['Body', 'Steer', 'WheelF', 'WheelR'].map((n) => get(n + k)).filter(Boolean), m = this.materials; this.years = { 2022: [...all('A'), get('TailLamp')], 2026: all('B') }; this.swaps = [];
    this.object.traverse((o) => { if (o.isMesh) for (const [a, b] of [[m.exshield, m.ecov], [m.castsil, m.engblk]]) if (o.material === a) this.swaps.push({ o, 2022: a, 2026: b }); });
  }
  finish(get, glass) {
    const m = this.materials; m.ecov = twin(m.exshield, 'ecov'); m.engblk = twin(m.castsil, 'engblk'); glass(m.lens, .10); m.lens.roughness = .02; if (m.clear) glass(m.clear, .28);
    for (const k of SIG) { glass(m[k], .34); m[k].roughness = .08; } for (const k of ['low', 'high']) { m[k].color.set('#8d9499'); m[k].roughness = .14; } m.drl.color.set('#c6cbcf'); m.drl.emissive.set('#eef4ff'); m.tail.color.set('#e01008'); m.tail.roughness = .14;
    m.red.color.set('#e01008'); m.amber.color.set('#ff8a00'); m.mirror.color.set('#b9c2c9'); m.mirror.roughness = .015;
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    Object.assign(m.accent2, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40 });
    for (const [k, x] of Object.entries(m)) neutral(x, k === 'accent2'); for (const k of ['low', 'high', 'drl', ...SIG]) grade(m[k]);
  }
  newMeter() { return makeMeter(); }
  newLights() {       // 尾灯は左右の後ろの合図が兼ねるので、赤い光を両側に置く
    const l = makeLights({ lamp: [0, .864, .66], eyes: [[0, .864, .64]], eye: .62, tail: [.2, .668, -1.0], tailSize: .34, front: [.204, .809, .61], rear: [.2, .668, -1.0] }), a = l.back.children[0], b = a.clone(); b.position.x *= -1; b.onBeforeRender = () => { b.scale.copy(a.scale); }; l.back.add(b); return l;
  }
  setColor(c) {
    const m = this.materials, year = c.year ?? 2022; for (const [y, list] of Object.entries(this.years)) for (const o of list) o.visible = Number(y) === year; for (const x of this.swaps) x.o.material = x[year];
    for (const [k, v] of [['paint', c.paint], ['accent2', c.side], ['fender', c.fender], ['sidecov', c.cover]]) { m[k].color.set(v.color); m[k].metalness = v.metal; m[k].roughness = v.rough; }
  }
  glow(on) {         // ロー: 下の鏡、ハイ: 上も。まわりの細い輪はいつも点く。後ろの合図は尾灯とブレーキ灯を兼ね、合図のときだけだいだいに変わる
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high', back = m.tail.emissiveIntensity; m.low.emissiveIntensity = lit ? .5 : 0; m.high.emissiveIntensity = high ? 1.6 : lit ? .04 : 0; m.high.opacity = 1; m.drl.emissiveIntensity = lit ? 1.7 : 0; m.tail.emissiveIntensity = 0;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['fr', R]]) { m[k].emissive.set('#ff6a08'); m[k].emissiveIntensity = v ? 2.6 : lit ? .7 : 0; m[k].opacity = v ? .9 : lit ? .6 : .34; m[k].color.set(v || lit ? '#ff9a3a' : '#cfd4d6'); }
    for (const [k, v] of [['rl', L], ['rr', R]]) { const red = !v && back > 0; m[k].emissive.set(v ? '#ff6a08' : '#ff0a04'); m[k].emissiveIntensity = v ? 2.6 : red ? .9 + back * .4 : 0; m[k].opacity = v || red ? .92 : .34; m[k].color.set(v ? '#ff9a3a' : red ? '#ff3a28' : '#cfd4d6'); }
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['blackgl', '#0b0b0c', 0, .13], ['coverblk', '#2a2b2d', 0, .44], ['forkblk', '#1d1e20', 0, .42], ['wheelblk', '#141415', 0, .38], ['frame', '#101011', 0, .34], ['gauge', '#0d0d0e', 0, .5], ['plastic', '#1b1c1d', 0, .55], ['exblk', '#2f3032', .2, .40], ['seat', '#2b2a29', 0, .62], ['rubber', '#171718', 0, .8], ['plate2', '#121213', 0, .5], ['satinblk', '#1c1d1e', 0, .45], ['rotor', '#d2d3d4', .3, .28], ['ftube', '#dcddde', .3, .16], ['castsil', '#b9babb', .3, .36], ['engblk', '#38383a', .2, .40], ['exshield', '#2f3032', .2, .40], ['ecov', '#f1f2f3', 1, .06], ['edgesil', '#cfd0d1', .3, .30], ['line26', '#85878a', 0, .4]];

function twin(src, name) { const n = src.clone(); n.name = name; n.onBeforeCompile = src.onBeforeCompile; n.customProgramCacheKey = src.customProgramCacheKey; return n; }

// 黒や銀の部品が空の青に染まって紺色に見えないよう、映り込みと空の光の色みだけを抑える(明るさは変えない)
function neutral(m, faded) {
  const base = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => {
    base.call(m, s, r); const lum = (v) => `${v} = mix(vec3(dot(${v}, vec3(.30, .59, .11))), ${v}, .1);`;
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#if defined(RE_IndirectDiffuse)
      ${lum('irradiance')} ${lum('iblIrradiance')}
      #endif
      #if defined(RE_IndirectSpecular)
      ${lum('radiance')}
      #endif
      #include <lights_fragment_end>`);
    if (faded) { s.vertexShader = 'attribute float fade; varying float vFade;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = fade;'); s.fragmentShader = 'varying float vFade;\n' + s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <alphamap_fragment>', 'diffuseColor.a *= vFade;\n#include <alphamap_fragment>'); }
  };
  m.customProgramCacheKey = () => `${key}-nightster${faded ? '-fade' : ''}`;
}
// タンクの横の濃い面は、前が濃く後ろへ向かって薄くなる(2026年型は濃い所が広い)
function fade(o) {
  let late = false; for (let p = o; p; p = p.parent) late ||= p.name === 'BodyB'; const [z0, z1] = late ? [-.09, .11] : [-.15, .17], p = o.geometry.attributes.position, v = new THREE.Vector3(), a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); a[i] = THREE.MathUtils.smoothstep(v.z, z0, z1) * .97; } o.geometry.setAttribute('fade', new THREE.BufferAttribute(a, 1));
}

// 灯りの部品の頂点カラーには、場所ごとの明るさ(反射鏡の明るい所と暗い所)が入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .10) / .90, 0., 1.);'); };
  m.customProgramCacheKey = () => 'nightster-glow2';
}

// 丸い計器: 左から上を回って右下まで続く灰色の帯の速度計、中に警告灯、下に液晶。帯の形・灯りの並び・針の色は実車の計器の写真から読んだ。写真はマイル表示なので、キロの目盛りは同じ角度の幅に置き直したもの
const C = [0, 1.066, .342], N = new THREE.Vector3(0, .55, -.835).normalize(), R = .0460, INK = '#e8ecee', KMH = (v) => (-90 + v * .92) * Math.PI / 180;      // 真上から時計回り
function makeMeter() {
  const mesh = new THREE.Group(), bin = [], r = new THREE.Vector3(-1, 0, 0), u = new THREE.Vector3().crossVectors(N, r), flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, N)); mesh.name = 'Meter';
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; g.textAlign = 'center'; g.textBaseline = 'middle'; bin.push(map);
  const put = (geo, mat, h) => { const o = new THREE.Mesh(geo, mat); o.position.set(...C).addScaledVector(N, h); o.quaternion.copy(flat); mesh.add(o); bin.push(geo, mat); return o; };
  const at = (a, k) => [512 + Math.sin(a) * k * 512, 512 - Math.cos(a) * k * 512], text = (t, x, y, s, col = INK, f = 700) => { g.fillStyle = col; g.font = `${f} ${s}px "Arial Narrow", "Roboto Condensed", sans-serif`; g.fillText(t, x, y); }, arc = (a, b, k, w, col) => { g.strokeStyle = col; g.lineWidth = w * 512; g.beginPath(); g.arc(512, 512, k * 512, a - Math.PI / 2, b - Math.PI / 2); g.stroke(); };
  const face = put(new THREE.CircleGeometry(R, 80), new THREE.MeshBasicMaterial({ map }), .0002);
  const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0014, 0, 0, .0014, 0, 0, .0006, .0305, 0, -.0006, .0305, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]), needle = put(blade, new THREE.MeshBasicMaterial({ color: '#ff5a2c' }), .0040), hub = put(new THREE.CylinderGeometry(.0082, .0086, .0046, 40).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: .6 }), .0034);
  const spin = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let a = 0, wait = 1, seen = '', trip = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (speed - a) * Math.min(1, dt * 10); needle.quaternion.copy(flat).multiply(spin.setFromAxisAngle(Z, -KMH(Math.min(205, a)))); trip += speed * dt / 3600; wait += dt; const run = rpm > 200, key = [gear, lamp, side, run, speed < 5, Math.round(rpm / 50), trip.toFixed(1)].join(); if (wait < .1 || key === seen) return; wait = 0; seen = key;
    g.fillStyle = '#0d0e10'; g.fillRect(0, 0, 1024, 1024); arc(0, Math.PI * 2, .965, .05, '#4d545b'); arc(KMH(-15), KMH(205), .80, .33, '#4d545b');
    for (let v = 0; v <= 200; v += 5) { const w = KMH(v), big = v % 20 === 0; if (big) text(v, ...at(w, .85), v > 99 ? 66 : 76, '#f1f3f4', 800); const p = at(w, .69); g.save(); g.translate(...p); g.rotate(w); g.fillStyle = INK; big ? g.fillRect(-6, -13, 12, 26) : v % 10 === 0 ? g.fillRect(-4, -10, 8, 20) : g.fillRect(-4, -4, 8, 8); g.restore(); } text('km/h', ...at(KMH(-14.5), .80), 34, INK, 700);
    const lampAt = (w, k, t, on, col, s = 40) => text(t, ...at(w * Math.PI / 180, k), s, on ? col : '#26292c', 800);
    lampAt(-66, .52, 'TC', !run, '#ff9d1e', 34); lampAt(-38, .52, 'ABS', speed < 5, '#ffb020', 38); lampAt(-8, .52, '!', !run, '#ff4a34', 48); lampAt(38, .52, 'CHK', !run, '#ff9d1e', 34); lampAt(66, .52, 'OIL', !run, '#ff3a30', 34); lampAt(97, .44, 'N', !gear, '#2fdc6c', 62); lampAt(14, .36, 'HIGH', lamp === 'high', '#4f9dff', 34); lampAt(-97, .44, '◀', side === 'left', '#2fdc6c', 60); lampAt(97, .60, '▶', side === 'right', '#2fdc6c', 60);
    g.fillStyle = '#10151b'; g.beginPath(); for (const [x, y] of [[300, 770], [400, 640], [624, 640], [724, 770], [690, 880], [600, 930], [424, 930], [334, 880]]) g.lineTo(x, y); g.fill(); text(gear || 'N', 392, 742, 104, '#dfe8ef'); text((Math.round(rpm / 50) * 50).toLocaleString('en'), 560, 730, 74, '#dfe8ef'); text('r/min', 560, 786, 30, '#93a1ad'); text(`${trip.toFixed(1)} km`, 512, 862, 58, '#dfe8ef'); face.material.color.set(lamp === 'off' ? '#d6dadd' : '#ffffff'); map.needsUpdate = true; },
  dispose() { bin.forEach((x) => x.dispose()); } };
}
