// NM4-01(2014年) の GLB。動き・チェーン・灯火の仕組みはハヤブサと同じで、違う所(二段の LED ライト・走行モードで色が変わる計器・翼の先のウインカー)だけをここに書く
import * as THREE from 'three';
import { Hayabusa, makeLights } from './hayabusa.js';

const SIG = ['fl', 'fr', 'rl', 'rr'];

export class Nm4 extends Hayabusa {
  finish(get, glass) {
    const m = this.materials; glass(m.lens, .15); m.lens.roughness = .03; glass(m.screenc, .20); m.screenc.color.set('#cdd5da'); for (const k of SIG) { glass(m[k], .26); m[k].roughness = .12; }
    m.tail.color.set('#4a4d52'); m.tail.roughness = .06; m.tail.metalness = .7; m.drl.color.set('#0a3f94'); m.drl.roughness = .08; m.drl.emissive.set('#2f86ff');
    for (const [k, c, metal, rough] of TONES) if (m[k]) { m[k].color.set(c); m[k].metalness = metal; m[k].roughness = rough; }
    for (const k of ['low', 'high', 'drl', 'tail', ...SIG]) grade(m[k]); for (const [k, x] of Object.entries(m)) neutral(x, /^(ecov|castsil|edgesil)$/.test(k) ? .5 : .1);
    this.object.updateMatrixWorld(true); for (const [k, kind] of [['castsil', 'brush'], ['edgesil', 'brush'], ['seat', 'weave']]) if (m[k]) surface(m[k], this.object, kind);
  }
  newMeter() { return makeMeter(); }
  newLights() { return makeLights({ lamp: [0, .835, .86], eyes: [[0, .835, .86]], eye: .62, tail: [0, .765, -.95], tailSize: .46, front: [.18, .70, .87], rear: [.145, .632, -1.15] }); }
  setColor(c) { const m = this.materials.paint, v = c.paint; m.color.set(v.color); m.metalness = v.metal; m.roughness = v.rough; }
  glow(on) {         // ロー: 上の灯り、ハイ: 下も点く
    super.glow(on); const m = this.materials, lit = this.lamp !== 'off', high = this.lamp === 'high'; m.low.emissiveIntensity = lit ? 4.5 : 0; m.high.emissiveIntensity = high ? 4.5 : lit ? .06 : 0; m.high.opacity = 1; m.drl.emissiveIntensity = lit ? .75 : .02;
    const L = on && this.signal === 'left', R = on && this.signal === 'right'; for (const [k, v] of [['fl', L], ['rl', L], ['fr', R], ['rr', R]]) { m[k].emissive.set('#ff6a06'); m[k].emissiveIntensity = v ? 2.2 : 0; m[k].opacity = v ? .85 : .26; m[k].color.set(v ? '#ff9a2a' : '#d3d7da'); }
    const t = m.tail.emissiveIntensity; m.tail.emissiveIntensity = t ? 1.1 + t * .5 : 0;
  }
}

// 写真の色に合わせた値: [材質, 色, 金属らしさ, 粗さ]
const TONES = [['low', '#a4a8ad', 1, .07], ['high', '#a4a8ad', 1, .07], ['ecov', '#eceeef', 1, .10], ['castsil', '#e2e4e6', 1, .15], ['edgesil', '#e8eaec', 1, .11], ['steel', '#c9cccf', 1, .22], ['rotor', '#c4c6c8', 1, .30], ['satin', '#a8a5a0', .75, .34], ['glassblk', '#060607', 0, .07], ['cover', '#26282b', .1, .50], ['plastic', '#1b1c1e', 0, .58], ['gauge', '#101113', 0, .46], ['frame', '#141517', .1, .42], ['wheelblk', '#121315', .15, .42], ['forkblk', '#17181a', .1, .44], ['satinblk', '#1c1d20', .05, .46], ['seat', '#18191b', 0, .56], ['rubber', '#161617', 0, .72], ['dark', '#050506', 0, .8], ['chain', '#6d6f71', .7, .4], ['mirror', '#b9c2c9', 1, .015], ['plate2', '#0c0d0e', 0, .4]];

// 黒い部品が空の青に染まって紺色に見えないよう、映り込みと空の光の色みだけを抑える(明るさは変えない)
export function neutral(m, keep) {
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
  m.customProgramCacheKey = () => `${key}-nm4-${keep}`;
}
// 磨いた金属の細い筋(brush)とシートの織り目(weave)。画像は使わず、車体の上の位置(m)から計算する。遠くでは消してちらつきを防ぐ
function surface(m, root, kind) {
  const v = new THREE.Vector3(); root.traverse((o) => { if (o.material !== m || o.geometry.attributes.spot) return; const p = o.geometry.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(a, i * 3); o.geometry.setAttribute('spot', new THREE.BufferAttribute(a, 3)); });
  const base = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => {
    base.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 spot; varying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = spot;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSpot; float hash1(vec2 p) { p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash1(i), hash1(i + vec2(1., 0.)), f.x), mix(hash1(i + vec2(0., 1.)), hash1(i + 1.), f.x), f.y); }`)
      .replace('#include <normal_fragment_maps>', kind === 'brush' ? `#include <normal_fragment_maps>
      { vec2 q = vec2(vSpot.z * 28., (vSpot.y + vSpot.x * .6) * 1500.); float far = 1. - smoothstep(.35, 1.2, fwidth(q.y)); float bow = clamp((vSpot.y - (vSpot.y > .60 ? .700 : .452)) * 9. + .06, -.42, .45) * step(.12, abs(vSpot.x));      // わずかな膨らみ。マフラーのように上は空、下は路面が映る
        float a = vnoise(q) - .5, b = vnoise(vec2(q.x * .5, q.y * .13)) - .5; normal = normalize(normal + (viewMatrix * vec4(0., 1., 0., 0.)).xyz * (a * .10 * far + b * .07 + bow)); roughnessFactor = clamp(roughnessFactor + b * .10 + .05 * (1. - far), .06, 1.); }` : `#include <normal_fragment_maps>
      { vec2 q = vec2(vSpot.z + vSpot.y * .3, vSpot.x + vSpot.y * .7) * 480.; float far = 1. - smoothstep(.25, .8, max(fwidth(q.x), fwidth(q.y))); q.x += step(1., mod(q.y, 2.)) * .5; vec2 c = fract(q) - .5; normal = normalize(normal + (viewMatrix * vec4(c.y, 0., c.x, 0.)).xyz * .38 * far); }`);
  };
  m.customProgramCacheKey = () => `${key}-${kind}`;
}
// 灯りの部品の頂点カラーには、場所ごとの明るさが入っている
function grade(m) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= clamp((vColor.r - .54) / .46, 0., 1.);'); };
  m.customProgramCacheKey = () => 'nm4-glow';
}

// 中央の液晶と左右の警告灯の窓。並び・目盛り・色は計器の写真から読んだ。写真の画素の座標(中心 755, 395、1画素 0.326mm)のまま描く。
// 灯りの色は実車と同じ: 止まっている(ニュートラル) = 白、自動変速で走る(D) = 青
const DASH = { c: [0, 1.022, .480], n: [0, .74, -.673], u: [0, .673, .74] }, CX = 755, CY = 395, PX = .000326, W = 740, H = 260;
const SCREEN = [[652, 293], [857, 293], [890, 350], [862, 425], [836, 463], [682, 463], [648, 425], [618, 350]], POD = [[530, 372], [593, 393], [603, 450], [486, 489], [438, 433]], mirror = (p) => p.map(([x, y]) => [1510 - x, y]);
const TACH = [[0, 733, 409], [1, 752, 409], [2, 771, 409], [3, 791, 409], [4, 810, 409], [5, 828, 407], [6, 841, 398], [7, 848, 380], [8, 854, 358]];      // 回転計の数字の場所
const BAR = [[656, 372], [660, 395], [668, 413], [690, 421], [735, 421], [835, 421], [856, 412], [864, 392], [871, 367]];                          // 帯が伸びる道筋(735 = 0 回転)
function makeMeter() {
  const mesh = new THREE.Group(), n = new THREE.Vector3(...DASH.n).normalize(), u = new THREE.Vector3(...DASH.u).normalize(), r = new THREE.Vector3(-1, 0, 0), S = 2.6; mesh.name = 'Meter';
  const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; g.textBaseline = 'middle';
  const geo = new THREE.PlaneGeometry(W * PX, H * PX), mat = new THREE.MeshBasicMaterial({ map, transparent: true }), face = new THREE.Mesh(geo, mat); face.position.set(...DASH.c).addScaledVector(n, -.0008); face.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n)); mesh.add(face);
  const path = (p, close) => { g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); if (close) g.closePath(); }, INK = '#1a2230';
  const t = (s, x, y, f, col = INK, al = 'center') => { g.fillStyle = col; g.font = f; g.textAlign = al; g.fillText(s, x, y); }, line = (col, w, p) => { g.strokeStyle = col; g.lineWidth = w; path(p); g.stroke(); };
  const along = (v) => { const run = [[0, 733], [5, 835]]; if (v <= 5) return [[733, 421], [733 + (835 - 733) * v / 5, 421]]; const p = [[733, 421], [835, 421]], tail = BAR.slice(6), k = Math.min(3, v - 5); let a = BAR[5]; tail.forEach((b, i) => { const f = Math.min(1, Math.max(0, k - i)); if (f > 0) p.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); a = b; }); return p; };
  let wait = 1, seen = '', a = 0;
  return { mesh, draw(speed, { rpm, gear }, lamp, side, dt) {
    a += (rpm / 1000 - a) * Math.min(1, dt * 14); wait += dt; const run = rpm > 200, d = new Date(), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, key = [Math.round(speed), Math.round(a * 8), gear, lamp, side, run, clock].join(); if (wait < .06 || key === seen) return; wait = 0; seen = key;
    g.setTransform(S, 0, 0, S, (W / 2 - CX) * S, (H / 2 - CY) * S); g.clearRect(CX - W / 2, CY - H / 2, W, H);
    const drive = gear > 0, edge = drive ? '#3fa2ff' : '#e9ebff', back = drive ? ['#59b1ff', '#2f8bf0'] : ['#f1f0fb', '#d9d9ee']; path(SCREEN, true); const f = g.createLinearGradient(0, 293, 0, 463); f.addColorStop(0, back[1]); f.addColorStop(.25, back[0]); f.addColorStop(1, back[0]); g.fillStyle = f; g.fill();
    line(INK, 1.6, [[656, 323], [681, 401], [831, 401], [855, 323]]); t(clock, 693, 345, 'italic 700 17px sans-serif'); t(Math.round(speed), 793, 368, '700 56px sans-serif', INK, 'right'); t('km/h', 805, 390, 'italic 700 13px sans-serif'); line(INK, 1.3, [[846, 333], [808, 333], [808, 366], [813, 371], [836, 371]]);
    if (drive) { t('D', 815, 341, 'italic 700 11px sans-serif'); t(gear, 833, 356, '700 24px sans-serif'); }
    t('F', 655, 355, 'italic 700 13px sans-serif'); t('E', 670, 402, 'italic 700 13px sans-serif'); g.fillStyle = INK; for (const [x, y] of [[644, 376], [648, 386], [653, 395]]) g.fillRect(x, y, 11, 7.5);
    for (const [v, x, y] of TACH) t(v, x, y, 'italic 700 12px sans-serif'); g.fillStyle = INK; path([[652, 408], [664, 416], [736, 416], [736, 426], [680, 426], [660, 420]], true); g.fill(); t('×1000r/min', 712, 421, 'italic 700 7px sans-serif', '#eef2ff'); line('#c2283a', 2.2, [[872, 367], [856, 413]]);
    if (a > .1) { g.setLineDash([3.2, 1.6]); line(INK, 9, along(Math.min(a, 8))); g.setLineDash([]); }
    t('TOTAL', 710, 434, 'italic 600 7px sans-serif'); t('0', 748, 447, '700 18px sans-serif'); t('km', 771, 452, '600 7px sans-serif'); t('AIR', 797, 434, 'italic 600 7px sans-serif'); t('21', 816, 447, '700 18px sans-serif'); t('°C', 834, 442, '600 8px sans-serif');
    for (const p of [POD, mirror(POD)]) { path(p, true); g.fillStyle = '#060709'; g.fill(); g.strokeStyle = edge; g.lineWidth = 5.5; g.stroke(); }
    const G = '#5dea8c', off = '#1b1d21', tell = (s, x, y, on, col, px = 15) => t(s, x, y, `700 ${px}px sans-serif`, on ? col : off); tell('◀', 513, 425, side === 'left', G, 17); tell('▶', 995, 423, side === 'right', G, 17); tell('Ⓟ', 550, 412, speed < .5 && !drive, '#ff6d6a'); tell('⚙', 479, 438, !run, '#ffd21e', 18); tell('OIL', 531, 455, !run, '#ff6d6a', 9); tell('≡D', 567, 444, lamp === 'high', '#3f86ff', 14); tell('ABS', 958, 411, speed < 5, '#ffd21e', 9); tell('N', 941, 443, !drive, G, 19); tell('TEMP', 977, 452, !run, '#ff5a4a', 8); map.needsUpdate = true; },
  dispose() { geo.dispose(); mat.dispose(); map.dispose(); } };
}
