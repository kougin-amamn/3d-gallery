// EZ-Tree で作った木を、林(world.js の createForest)で使う形に直す。枝ぶりと葉の位置は EZ-Tree、葉と樹皮の模様は描画側の計算(画像は使わない)。
// 高さ 1・根元が原点の大きさにそろえ、近い・中くらい・遠い の3段の細かさを、同じ1本から枝と葉を間引いて作る。
import * as THREE from 'three';
import { Tree } from 'ez-tree';
import { rng, clamp } from './world.js';

// 形の材質は作らず、枝ごとの場所だけ記録する
class Skeleton extends Tree {
  log = []; leafLog = [];
  generateBranch(b) { const v0 = this.branches.verts.length / 3, l0 = this.leaves.verts.length / 3; super.generateBranch(b); this.log.push({ level: b.level, v0, sections: b.sectionCount, segments: b.segmentCount, length: b.length }); if (this.leaves.verts.length / 3 > l0) this.leafLog.push(this.log.length - 1); }
  createBranchesGeometry() {} createLeavesGeometry() {} createTrellis() {}
}

export function growTree(T) {
  const O = T.ez, tree = new Skeleton(); tree.options.copy(O); tree.options.seed = T.seed; tree.generate();
  const V = tree.branches.verts, N = tree.branches.normals, L = tree.leaves.verts; let top = 0; for (let i = 1; i < L.length; i += 3) top = Math.max(top, L[i]); for (let i = 1; i < V.length; i += 3) top = Math.max(top, V[i]); const k = 1 / top;
  // ---------- 枝 ----------
  function wood(maxLevel, minSeg, skip) {
    const cut = maxLevel < O.branch.levels;      // 先の枝を省いた木は、枝の先を細くして、切り口を見せない
    const pos = [], nrm = [], uv = [], col = [], idx = []; for (const b of tree.log) { if (b.level > maxLevel) continue; const W = b.segments + 1, js = []; const seg = b.level ? Math.max(3, minSeg - b.level) : minSeg, ns = Math.min(b.segments, seg); for (let j = 0; j <= ns; j++) js.push(Math.round(j * b.segments / ns)); const is = []; for (let i = 0; i <= b.sections; i++) if (i % skip === 0 || i === b.sections) is.push(i); let len = 0, px = null; const base = pos.length / 3;
      for (const i of is) { let cx = 0, cy = 0, cz = 0; for (let j = 0; j < b.segments; j++) { const q = (b.v0 + i * W + j) * 3; cx += V[q]; cy += V[q + 1]; cz += V[q + 2]; } cx /= b.segments; cy /= b.segments; cz /= b.segments; if (px) len += Math.hypot(cx - px[0], cy - px[1], cz - px[2]); px = [cx, cy, cz];
        for (const j of js) { const q = (b.v0 + i * W + j) * 3, dx = V[q] - cx, dy = V[q + 1] - cy, dz = V[q + 2] - cz, r = Math.hypot(dx, dy, dz), a = j / b.segments * 6.2832; let f = cut && b.level === maxLevel ? 1 - .92 * (i / b.sections) ** 1.6 : 1; if (!b.level && !(cut && maxLevel === 0 && i > b.sections * .3)) { const t = cy * k; f = 1 + .75 * Math.exp(-t / .016) * (1 + .35 * Math.sin(a * 5 + T.seed)) + .05 * Math.sin(a * 3 + t * 30) * Math.exp(-t / .25); }      // 根元の張り出し
          pos.push((cx + dx * f) * k, (cy + dy * f) * k - (b.level || i ? 0 : .012), (cz + dz * f) * k); nrm.push(N[q], N[q + 1], N[q + 2]); uv.push(a * r * f * k, len * k + b.v0 * .013 % 7); const y = cy * k, c = (.70 + .30 * clamp(y / .10)) * (1 + .22 * Math.min(0, N[q + 1])); col.push(c, c, c); } }
      const w = js.length; for (let i = 0; i < is.length - 1; i++) for (let j = 0; j < w - 1; j++) { const a = base + i * w + j; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), col: new Float32Array(col), idx };
  }
  // ---------- 葉のついた小枝の板 ----------
  const cards = L.length / 12, C = [0, 0, 0], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < L.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], L[i + a]); hi[a] = Math.max(hi[a], L[i + a]); } for (let a = 0; a < 3; a++) C[a] = (lo[a] + hi[a]) / 2; const R = Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2, Hh = (hi[1] - lo[1]) / 2;
  const spin = O.type === 'evergreen';
  function leaves(share, size, lod) {      // uv.x には、板の大きさの段(0〜2)も足しておく。大きい板ほど、葉を細かく描くため
    const pos = [], nrm = [], uv = [], col = [], idx = [], r = rng(T.seed * 77 + 5), pair = O.leaves.billboard === 'double' ? 2 : 1, both = lod < 2 ? pair : 1; for (let c = 0; c < cards; c += pair) {      // 遠い木は、十字の板の片方だけ
       const keep = r(), cell = Math.floor(r() * 4), tone = .88 + r() * .24; if (keep > share) continue; const q = c * 12, bx = (L[q + 3] + L[q + 6]) / 2, by = (L[q + 4] + L[q + 7]) / 2, bz = (L[q + 5] + L[q + 8]) / 2;
      const dx = bx - C[0], dy = by - C[1], dz = bz - C[2], rr = spin ? Math.hypot(dx, dz) / Math.max(.15, 1 - (by - lo[1]) / (hi[1] - lo[1])) / R : Math.hypot(dx / R, dy / Hh, dz / R), deep = clamp(rr), hf = clamp((by - lo[1]) / (hi[1] - lo[1])), s = (.24 + .76 * deep * deep) * (.70 + .38 * hf) * tone; let nx = dx / R * .8, ny = (spin ? .25 : dy / Hh * .7) + .38, nz = dz / R * .8; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      for (let p = 0, o1 = both < pair && r() < .5 ? 1 : 0; p < both; p++) { const b = pos.length / 3; for (let v = 0; v < 4; v++) { const o = (c + p + o1) * 12 + v * 3; pos.push((bx + (L[o] - bx) * size) * k, (by + (L[o + 1] - by) * size) * k, (bz + (L[o + 2] - bz) * size) * k); nrm.push(nx, ny, nz); uv.push(lod + (cell % 2 + (v > 1 ? .999 : .001)) / 2, (Math.floor(cell / 2) + (v === 0 || v === 3 ? .999 : .001)) / 2); col.push(s, s, s); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); } }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), col: new Float32Array(col), idx };
  }
  const D = T.lod; return { foliage: T.leafKind === 'sugi' ? 'needle' : 'broad', lods: D.map((d, i) => ({ leaf: leaves(d.leaves, d.size, i), wood: wood(d.level, d.round, d.skip) })) };
}
