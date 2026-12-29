// 草と花の株。形と模様は vegetation(vendor/vegetation)が読み込み時に計算で作る(画像ファイルは使わない)。
// 1株 = 草の板を向きを変えて数枚組んだもの。シダ・ササと同じ仕組み(createTufts)で、道ばたにたくさん並べる。
import * as THREE from 'three';
import { generateGrassData, generateFlowersData, generateTextureMipmaps } from 'vegetation';
import { rng } from './world.js';

function texture(d, cut) { const t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, THREE.UnsignedByteType); t.mipmaps = generateTextureMipmaps(d, cut); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }
function geometry(P, N, U, C, I) { const g = new THREE.BufferGeometry(), a = (n, v, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(v, k)); a('position', P, 3); a('normal', N, 3); a('uv', U, 2); a('color', C, 3); g.setIndex([...I, ...I.flatMap((_, i) => i % 3 ? [] : [I[i], I[i + 2], I[i + 1]])]); return g; }      // 裏向きの面も足す(どちらから見ても、上からの光を受ける)

// 草: seed で葉の生え方が変わる。cards=板の枚数, spread=株の広がり(m)
export function grassTuft({ seed, height, width, color, cards = 4, spread = .2, lean = .25 }) {
  const d = generateGrassData({ seed, height, width, bladeColor: parseInt(color.slice(1), 16) }), m = d.lods[0], r = rng(seed * 31 + 7), P = [], N = [], U = [], C = [], I = [], n = m.positions.length / 3; for (let k = 0; k < cards; k++) { const a = (k + r() * .6) / cards * Math.PI, ca = Math.cos(a), sa = Math.sin(a), s = .72 + r() * .45, ox = (r() - .5) * spread * 2, oz = (r() - .5) * spread * 2, le = (r() - .5) * 2 * lean, flip = r() < .5, v = .85 + r() * .3, b = P.length / 3; for (let i = 0; i < n; i++) { const x = m.positions[i * 3] * s, y = m.positions[i * 3 + 1] * s, z = y * le; P.push(ox + ca * x - sa * z, y, oz + sa * x + ca * z); N.push(ox * .8, 1, oz * .8); U.push(flip ? 1 - m.uvs[i * 2] : m.uvs[i * 2], m.uvs[i * 2 + 1]); C.push(v, v, v); } I.push(...Array.from(m.indices, (q) => q + b)); }
  return { geom: geometry(P, N, U, C, I), map: texture(d.textures.blade, .45), cut: .45 };
}

// 花: 花びらと茎の模様を1枚にまとめ、1つの形として描く
export function flowerTuft({ seed, variety, height, color, center, stem, count }) {
  const hex = (c) => parseInt(c.slice(1), 16), d = generateFlowersData({ seed, variety, height, count, petalColor: hex(color), centerColor: hex(center), stemColor: hex(stem) }), m = d.lods[0], W = 256, px = new Uint8Array(W * W * 4), slot = {}; let x0 = 0; for (const name of ['petal', 'stem']) { const t = d.textures[name]; for (let y = 0; y < t.height; y++) px.set(t.data.subarray(y * t.width * 4, (y + 1) * t.width * 4), (y * W + x0) * 4); slot[name] = [x0 / W, t.width / W, t.height / W]; x0 += t.width; }
  const n = m.positions.length / 3, U = new Array(n * 2), C = new Array(n * 3), P = Array.from(m.positions), N = []; for (let i = 0; i < n; i++) N.push(0, 1, 0); for (const q of m.groups) { const [o, w, h] = slot[d.parts[q.partIndex].name] ?? slot.stem; for (let i = q.start; i < q.start + q.count; i++) { const v = m.indices[i], in1 = (x) => Math.min(.985, Math.max(.015, x)); U[v * 2] = o + in1(m.uvs[v * 2]) * w; U[v * 2 + 1] = in1(m.uvs[v * 2 + 1]) * h; for (let a = 0; a < 3; a++) C[v * 3 + a] = m.colors[v * 3 + a]; } }
  for (let i = 0; i < n * 3; i++) { C[i] ??= 1; if (i < n * 2) U[i] ??= 0; } return { geom: geometry(P, N, U, C, Array.from(m.indices)), map: texture({ width: W, height: W, data: px }, .5), cut: .5 };
}
