// 木の形と葉・樹皮の絵(d51/js/treeShapes.js と同じもの): three.js に頼らない数値だけで作る(Python でも同じ形・絵を描いて確認できるように)
// 木は高さ 1 の大きさで作り、インスタンスで高さ倍する
//   branches: [始点xyz, 終点xyz, 根元の半径, 先の半径]
//   volumes : 葉の集まる空間 { c:中心, r:半径xyz, pad:平たい葉の段(松) }
//   cones   : [下端y, 高さ, 半径](杉の段)
// 葉は「葉の絵を描いた透明な板」を空間の中にたくさん重ねて作る(葉の板)

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const randUnit = (r) => { const z = r() * 2 - 1, t = r() * 6.2832, s = Math.sqrt(1 - z * z); return [s * Math.cos(t), z, s * Math.sin(t)]; };

// 枝分かれ: dir から angle だけ外へ曲げ、up 方向へ bias だけ寄せる
function bend(dir, angle, bias, r) {
  let p = cross(dir, randUnit(r)); if (len3(p) < 1e-3) p = cross(dir, [1, 0, 0]); p = norm(p);
  const d = norm(add(mul(dir, Math.cos(angle)), mul(p, Math.sin(angle))));
  return norm(add(mul(d, 1 - bias), [0, bias, 0]));
}
// 枝(節の連なり)を伸ばす。幹も1本の枝として同じ仕組みで伸ばし、太い枝は幹の途中の高さから順に出す
// 上へ向かう性質(tropism)・垂れ(droop)・揺らぎ(細い枝ほど大きい)で少しずつ曲がり、根元から先へ連続して細くなる
// P の配列は「親の段(depth-1)」ごとの値: children 子の数、forkAt 子の出る範囲、spread 開く角度、ratio 長さの比
// depth: 残りの枝分かれの段数(0 は一番先の小枝)。leafDepth の段の先に葉の空間を置く
function grow(out, start, dir, length, r0, depth, P, r, kind = 'branch') {
  const trunkLimb = kind === 'trunk';
  const nseg = trunkLimb ? 10 : depth >= 3 ? 7 : depth === 2 ? 5 : depth === 1 ? 3 : 2;
  const gnarl = trunkLimb ? P.trunkWobble : Math.min(2.2, Math.max(0.6, Math.sqrt(0.012 / r0)));
  const force = trunkLimb ? 0.3 : Math.min(2.5, Math.max(0.5, 0.02 / r0));
  const tip = trunkLimb ? P.trunkTip : depth === 0 ? 0.08 : P.tipRatio;   // 一番先は細く尖らせる
  const pts = [start], radii = [r0], dirs = [dir];
  let d = dir, p = start;
  for (let i = 1; i <= nseg; i++) {
    const t = i / nseg;
    d = norm(add(add(d, [0, P.tropism * force / nseg, 0]), add(mul(randUnit(r), P.wobble * gnarl / nseg), [0, -P.droop * force * t / nseg, 0])));
    p = add(p, mul(d, length / nseg)); pts.push(p); dirs.push(d);
    radii.push(r0 * (1 - (1 - tip) * Math.pow(t, trunkLimb ? 1.3 : 0.9)));
  }
  out.limbs.push({ pts, radii, dirs, depth, kind });
  if (depth === P.leafDepth) out.tips.push(p);
  if (depth === 0) return;
  const k = P.children[depth - 1];
  if (!k) return;
  const [f0, f1] = P.forkAt[depth - 1], spread = P.spread[depth - 1], ratio = P.ratio[depth - 1];
  const off = r() * 6.2832;
  for (let i = 0; i < k; i++) {
    const t = f0 + (i + 0.3 + r() * 0.4) / k * (f1 - f0);   // 下から順に、少しずつ違う高さで
    const f = t * nseg, a = Math.min(nseg - 1, Math.floor(f)), w = f - a;
    const from = add(mul(pts[a], 1 - w), mul(pts[a + 1], w)), rad = radii[a] * (1 - w) + radii[a + 1] * w;
    const pd = norm(add(mul(dirs[a], 1 - w), mul(dirs[a + 1], w)));
    let u = cross(pd, [0, 1, 0]); if (len3(u) < 1e-3) u = cross(pd, [1, 0, 0]); u = norm(u); const v = cross(pd, u);
    const th = off + i * 2.3999 + (r() - 0.5) * 0.5, sp = spread * (0.75 + r() * 0.5);   // 黄金角で親のまわりに均等
    const ring = add(mul(u, Math.cos(th)), mul(v, Math.sin(th)));
    const cd = norm(add(mul(norm(add(mul(pd, Math.cos(sp)), mul(ring, Math.sin(sp)))), 1 - P.upBias), [0, P.upBias, 0]));
    // 子の太さ: 親のその場所の太さに比例(高い所ほど細い)。上の方ほど短く
    const childR = rad * P.childRadius * (0.85 + r() * 0.3);
    const lf = length * ratio * (1 - 0.35 * (t - f0) / Math.max(0.01, f1 - f0)) * (0.85 + r() * 0.3);
    grow(out, from, cd, lf, childR, depth - 1, P, r);
  }
}

export const SPECIES = {
  // 桜: 低い所で幹が数本の太い枝に分かれ、斜め横へ大きく広がる。枝先はやや垂れる
  cherry(seed) {
    const r = rng(seed), o = { limbs: [], tips: [], volumes: [], cones: [] };
    const P = { children: [2, 3, 3, 4], forkAt: [[0.35, 1], [0.35, 1], [0.3, 1], [0.45, 1]], spread: [0.62, 0.6, 0.6, 0.85], ratio: [0.55, 0.55, 0.62, 1.25],
      leafDepth: 1, upBias: 0.12, childRadius: 0.68, tipRatio: 0.4, trunkTip: 0.45, trunkWobble: 0.5, tropism: 0.24, droop: 0.12, wobble: 0.35 };
    grow(o, [0, -0.02, 0], norm([0.08, 1, 0.03]), 0.34, 0.05, 4, P, r, 'trunk');
    for (const t of o.tips) o.volumes.push({ c: [t[0], t[1] + 0.03, t[2]], r: [0.11, 0.07, 0.11] });
    o.volumes.push({ c: [0, 0.66, 0], r: [0.22, 0.1, 0.22] });
    return { ...o, deciduous: true, foliage: 'broad', bark: 'horizontal', leaves: { maxDepth: 1, perUnit: 44, size: 0.16, angle: 0.75, start: 0.3 }, fill: 0.2 };
  },
  // ケヤキ: 幹が高めまで通り、その上部から多くの枝が斜め上へ扇形に開く
  zelkova(seed) {
    const r = rng(seed), o = { limbs: [], tips: [], volumes: [], cones: [] };
    const P = { children: [2, 3, 3, 6], forkAt: [[0.4, 1], [0.4, 1], [0.35, 1], [0.55, 1]], spread: [0.52, 0.5, 0.45, 0.5], ratio: [0.55, 0.55, 0.6, 0.78],
      leafDepth: 1, upBias: 0.16, childRadius: 0.66, tipRatio: 0.4, trunkTip: 0.4, trunkWobble: 0.35, tropism: 0.25, droop: 0.12, wobble: 0.3 };
    grow(o, [0, -0.02, 0], norm([0.02, 1, 0.01]), 0.5, 0.047, 4, P, r, 'trunk');
    for (const t of o.tips) o.volumes.push({ c: t, r: [0.09, 0.08, 0.09] });
    o.volumes.push({ c: [0, 0.78, 0], r: [0.22, 0.13, 0.22] });
    return { ...o, deciduous: true, foliage: 'broad', bark: 'smooth', leaves: { maxDepth: 1, perUnit: 40, size: 0.18, angle: 0.65, start: 0.3 }, fill: 0.2 };
  },
  // ブナ: 高い林の木。灰色のなめらかな幹がまっすぐ高くまで通り、上の方で斜めに枝を広げる。下枝はほとんど無い
  beech(seed) {
    const r = rng(seed), o = { limbs: [], tips: [], volumes: [], cones: [] };
    const P = { children: [2, 3, 3, 7], forkAt: [[0.4, 1], [0.4, 1], [0.35, 1], [0.50, 1]], spread: [0.55, 0.55, 0.55, 0.85], ratio: [0.55, 0.55, 0.62, 0.36],
      leafDepth: 1, upBias: 0.14, childRadius: 0.55, tipRatio: 0.4, trunkTip: 0.22, trunkWobble: 0.42, tropism: 0.22, droop: 0.10, wobble: 0.35 };
    grow(o, [0, -0.02, 0], norm([0.05 * (r() - 0.5), 1, 0.05 * (r() - 0.5)]), 0.86, 0.0125, 4, P, r, 'trunk');
    for (const t of o.tips) o.volumes.push({ c: t, r: [0.05, 0.035, 0.05] });
    return { ...o, deciduous: true, foliage: 'broad', bark: 'smooth', leaves: { maxDepth: 1, perUnit: 78, size: 0.085, angle: 0.7, start: 0.15, thin: 150 }, fill: 0.35 };
  },
  // カエデ: 桜の形で、密な林用に遠くの葉を省く
  maple(seed) { const o = SPECIES.cherry(seed); for (const l of o.limbs) l.radii = l.radii.map((q) => q * .5); return { ...o, bark: 'smooth', leaves: { ...o.leaves, size: 0.13, thin: 90 } }; },
  // 人工林のスギ: 細くまっすぐな幹で、葉は上の6割だけに密に付く
  sugi(seed) { const o = SPECIES.cedar(seed), r = rng(seed + 1); for (const l of o.limbs) l.radii = l.radii.map((q) => q * (l.kind === 'trunk' ? .46 : .4)); o.cones = Array.from({ length: 9 }, (_, i) => [.40 + i * .066, .16, .135 * (1 - i / 10.5) * (.85 + r() * .3)]); return o; },
  // イチョウ: まっすぐな幹が上まで通り(先へ行くほど細く)、短い枝が幹の途中から順に斜め上へ
  ginkgo(seed) {
    const r = rng(seed), o = { limbs: [], tips: [], volumes: [], cones: [] };
    const P = { children: [2, 2, 10], forkAt: [[0.4, 1], [0.35, 1], [0.3, 0.95]], spread: [0.45, 0.5, 0.95], ratio: [0.6, 0.55, 0.24],
      leafDepth: 1, upBias: 0.25, childRadius: 0.5, tipRatio: 0.45, trunkTip: 0.15, trunkWobble: 0.25, tropism: 0.35, droop: 0.05, wobble: 0.25 };
    grow(o, [0, -0.02, 0], [0, 1, 0], 0.99, 0.038, 3, P, r, 'trunk');
    for (const t of o.tips) o.volumes.push({ c: t, r: [0.1, 0.1, 0.1] });
    for (let i = 0; i < 5; i++) { const y = 0.42 + i * 0.12, w = 0.15 * (1 - i / 6.5) + 0.04; o.volumes.push({ c: [0, y, 0], r: [w, 0.1, w] }); }
    return { ...o, deciduous: true, foliage: 'broad', bark: 'vertical', leaves: { maxDepth: 1, perUnit: 50, size: 0.16, angle: 0.55, start: 0.2 }, fill: 0.25 };
  },
  // 杉: まっすぐな幹(下の3割が見える)、段になった細い円錐の針葉、下の方に枯れ枝が少し
  cedar(seed) {
    const r = rng(seed), o = { limbs: [], tips: [], volumes: [], cones: [] };
    const P = { children: [6], forkAt: [[0.17, 0.3]], spread: [1.45], ratio: [0.07], leafDepth: -1, upBias: 0, childRadius: 0.15,
      tipRatio: 0.3, trunkTip: 0.18, trunkWobble: 0.12, tropism: -0.1, droop: 0.2, wobble: 0.2 };
    grow(o, [0, -0.02, 0], [0, 1, 0], 0.98, 0.032, 1, P, r, 'trunk');
    for (let i = 0; i < 6; i++) {
      const y0 = 0.27 + i * 0.115, h = 0.22, rad = 0.16 * (1 - i / 6.8) * (0.9 + r() * 0.2);
      o.cones.push([y0, h, rad]);
    }
    return { ...o, deciduous: false, foliage: 'needle', bark: 'vertical' };
  },
  // 松: 傾いて大きく曲がる幹、途中からほぼ水平に伸びて先で上へ反り、二股に分かれる枝。その先と途中に平たい針葉の段
  pine(seed) {
    const r = rng(seed), o = { limbs: [], tips: [], volumes: [], cones: [] };
    const lean = r() * 6.28;
    const P = { children: [2, 2, 7], forkAt: [[0.55, 1], [0.5, 1], [0.35, 0.92]], spread: [0.5, 0.5, 1.35], ratio: [0.55, 0.6, 0.32],
      leafDepth: 0, upBias: 0.04, childRadius: 0.45, tipRatio: 0.45, trunkTip: 0.4, trunkWobble: 1.4, tropism: 0.22, droop: 0.08, wobble: 0.75 };   // 松の枝は不規則にくねる
    grow(o, [0, -0.02, 0], norm([Math.cos(lean) * 0.38, 1, Math.sin(lean) * 0.38]), 0.95, 0.046, 3, P, r, 'trunk');
    for (const l of o.limbs) if (l.depth === 2) { const mid = l.pts[Math.floor(l.pts.length * 0.6)]; o.volumes.push({ c: [mid[0], mid[1] + 0.03, mid[2]], r: [0.12, 0.035, 0.1], pad: true }); }
    for (const t of o.tips) o.volumes.push({ c: [t[0], t[1] + 0.03, t[2]], r: [0.14 + r() * 0.03, 0.04, 0.12 + r() * 0.03], pad: true });
    const tr = o.limbs[0].pts, top = tr[tr.length - 1];
    o.volumes.push({ c: [top[0], top[1] + 0.03, top[2]], r: [0.2, 0.055, 0.17], pad: true });
    o.volumes.push({ c: [top[0] * 0.9, top[1] - 0.08, top[2] * 0.9], r: [0.16, 0.045, 0.15], pad: true });
    return { ...o, deciduous: false, foliage: 'needle', bark: 'plates' };
  },
};

// ---------- 枝の形(太さの変わる曲がった筒) ----------
// 節ごとに輪を作ってつなぐ。輪の向きは前の輪から少しずつ回す(ねじれない)
// 幹: 断面は真円にせず縦のうねりと根元の板根、根元は地中からなだらかに張り出す
// 枝: 付け根を少しふくらませ(枝の襟)、断面にわずかなうねり
// 樹皮の模様は実際の太さに合わせて繰り返す(細い枝で模様が伸びない)
// 頂点の色: 根元ほど暗く(湿り気)、下向きの面は暗く、北側(-z)の根元に苔の緑
// lite: 遠くの木用の軽い形(一番先の小枝を省き、周りの面を減らす)
export function woodMesh(shape, lite = false) {
  const pos = [], nrm = [], uv = [], col = [];
  const nz = (a, b) => Math.sin(a * 12.9898 + b * 78.233) * 0.5 + Math.sin(a * 4.1 + b * 2.7) * 0.5;
  for (const limb of shape.limbs) {
    if (lite && limb.depth === 0 && limb.kind !== 'trunk') continue;
    let { pts, radii } = limb;
    if (lite && pts.length > 3) {   // 軽い形: 節を1つおきに(最初と最後は残す)
      const keep = pts.map((_, i) => i).filter((i) => i % 2 === 0 || i === pts.length - 1);
      pts = keep.map((i) => pts[i]); radii = keep.map((i) => radii[i]);
    }
    const n = pts.length, rad0 = radii[0], isTrunk = limb.kind === 'trunk';
    let radial = isTrunk ? 12 : rad0 > 0.025 ? 8 : rad0 > 0.014 ? 6 : rad0 > 0.009 ? 4 : 3;
    if (lite) radial = isTrunk ? 8 : Math.max(3, radial - 2);
    const tan = pts.map((_, i) => norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
    let nv = cross(tan[0], [0.3, 0.1, 0.9]); if (len3(nv) < 1e-3) nv = cross(tan[0], [1, 0, 0]); nv = norm(nv);
    const rings = []; let vlen = 0, total = 0;
    for (let i = 1; i < n; i++) total += len3(sub(pts[i], pts[i - 1]));
    const phase = pts[0][0] * 31 + pts[0][2] * 17;
    for (let i = 0; i < n; i++) {
      if (i > 0) { nv = norm(sub(nv, mul(tan[i], nv[0] * tan[i][0] + nv[1] * tan[i][1] + nv[2] * tan[i][2]))); vlen += len3(sub(pts[i], pts[i - 1])); }
      const bv = cross(tan[i], nv), ring = [], tl = total > 0 ? vlen / total : 0;
      let R = radii[i];
      if (isTrunk) R *= 1 + 0.55 * Math.exp(-tl / 0.045);                     // なだらかな根元の張り出し
      else if (i === 0) R *= 1.22; else if (i === 1) R *= 1.06;              // 枝の付け根のふくらみ
      const circ = 2 * Math.PI * R;
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * 6.2832, dir = add(mul(nv, Math.cos(a)), mul(bv, Math.sin(a)));
        let k = 1;
        if (isTrunk) {
          k += 0.22 * Math.exp(-tl / 0.06) * Math.max(0, Math.sin(5 * a + phase));   // 板根(根元の5つのふくらみ)
          k += 0.045 * Math.sin(7 * a + tl * 6 + phase) + 0.03 * nz(a * 3, tl * 9);    // 縦のうねり
        } else k += 0.04 * Math.sin(3 * a + phase + tl * 4);
        const p = add(pts[i], mul(dir, R * k));
        // 色: 根元の湿り気・下向きの面・北側の苔
        const y = p[1], down = Math.min(0, dir[1]);
        let c = (0.62 + 0.38 * Math.min(1, Math.max(0, y / 0.12))) * (1 + 0.25 * down);
        let cr = c, cg = c, cb = c;
        if (isTrunk && y < 0.3) { const moss = Math.max(0, -dir[2]) * Math.max(0, 1 - y / 0.3) * 0.6 * (0.6 + 0.4 * nz(a * 2, y * 20)); cr *= 1 - 0.35 * moss; cg *= 1 + 0.05 * moss; cb *= 1 - 0.45 * moss; }
        ring.push({ p, n: dir, u: (j / radial) * Math.max(1, Math.round(circ / 0.08)), v: vlen / 0.32, c: [cr, cg, cb] });
      }
      rings.push(ring);
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
      const a = rings[i][j], b = rings[i][j + 1], c = rings[i + 1][j + 1], d = rings[i + 1][j];
      for (const q of [a, b, c, a, c, d]) { pos.push(...q.p); nrm.push(...q.n); uv.push(q.u, q.v); col.push(...q.c); }
    }
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), col: new Float32Array(col) };
}

// ---------- 葉の板 ----------
// 返り値: 三角形ごとに並んだ配列(位置・法線・uv・陰影)。法線は「葉の空間の中心から外向き」に寄せて、ふんわり立体的に見せる
// sizeScale: 遠くの木用に、少ない板を大きくして隙間を作らない
export function foliageCards(shape, seed, density, sizeScale = 1) {
  const r = rng(seed * 31 + 7), pos = [], nrm = [], uv = [], col = [];
  // 樹冠の中心と大きさ(法線を球状にそろえる基準: 「ふんわり」見せる)
  const cps = shape.volumes.length ? shape.volumes.map((v) => v.c) : [[0, 0.6, 0]];
  const cc = mul(cps.reduce((a, b) => add(a, b), [0, 0, 0]), 1 / cps.length);
  const crad = Math.max(0.15, ...cps.map((p) => len3(sub(p, cc))));
  // 枝に沿った十字の板(EZ-Tree と同じ考え方): 板の根元を枝に置き、枝から angle だけ開いて外へ伸ばす
  const cross2 = (p, axis, size, cell) => {
    let w1 = cross(axis, randUnit(r)); if (len3(w1) < 1e-3) w1 = cross(axis, [1, 0, 0]); w1 = norm(w1);
    const w2 = cross(axis, w1);
    const out = norm(sub(p, cc)), dc = Math.min(1, len3(sub(p, cc)) / crad);
    const light = norm(add(mul(out, 0.75), [0, 0.35, 0]));
    const hf = Math.min(1, Math.max(0, (p[1] - 0.25) / 0.7));
    const s = (0.45 + 0.55 * dc) * (0.8 + 0.28 * hf) * (0.9 + r() * 0.2);
    const u0 = (cell % 2) * 0.5, v0 = Math.floor(cell / 2) * 0.5, tuv = [[u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v0 + 0.5], [u0, v0 + 0.5]];
    for (const w of [w1, w2]) {
      const h = size / 2, top = add(p, mul(axis, size));
      const c = [add(p, mul(w, -h)), add(p, mul(w, h)), add(top, mul(w, h)), add(top, mul(w, -h))];
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...c[i]); nrm.push(...light); uv.push(...tuv[i]); col.push(s, s, s); }
    }
  };
  const L = shape.leaves;
  if (L) for (const limb of shape.limbs) {
    if (limb.depth > L.maxDepth || !limb.dirs) continue;
    const n = limb.pts.length; let length = 0; for (let i = 1; i < n; i++) length += len3(sub(limb.pts[i], limb.pts[i - 1]));
    let count = Math.max(2, Math.round(L.perUnit * length * density / 260));
    if (L.thin) { const f = Math.max(2, L.perUnit * length * L.thin / 260) * density / L.thin; count = Math.floor(f + r()); }   // 密な林の木: 遠くの形では、枝ごと葉を省く
    for (let k = 0; k < count; k++) {
      const t = L.start + (1 - L.start) * (k + r()) / count, f = t * (n - 1), a = Math.min(n - 2, Math.floor(f)), w = f - a;
      const p = add(mul(limb.pts[a], 1 - w), mul(limb.pts[a + 1], w)), d = norm(add(mul(limb.dirs[a], 1 - w), mul(limb.dirs[a + 1], w)));
      let u = cross(d, randUnit(r)); u = norm(u);
      const axis = norm(add(add(mul(d, Math.cos(L.angle)), mul(u, Math.sin(L.angle))), [0, 0.15, 0]));
      cross2(p, axis, L.size * sizeScale * (0.75 + r() * 0.5), Math.floor(r() * 4));
    }
  }
  density *= shape.fill ?? 1;   // 空間に散らす板は、枝の葉がある木では隙間埋め程度に
  const quad = (p, n, s, light, cell) => {
    let t1 = cross(n, randUnit(r)); if (len3(t1) < 1e-3) t1 = cross(n, [1, 0, 0]); t1 = norm(t1);
    const t2 = cross(n, t1), h = s / 2, u0 = (cell % 2) * 0.5, v0 = Math.floor(cell / 2) * 0.5;
    const c = [add(add(p, mul(t1, -h)), mul(t2, -h)), add(add(p, mul(t1, h)), mul(t2, -h)), add(add(p, mul(t1, h)), mul(t2, h)), add(add(p, mul(t1, -h)), mul(t2, h))];
    const tuv = [[u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v0 + 0.5], [u0, v0 + 0.5]];
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...c[i]); nrm.push(...light); uv.push(...tuv[i]); col.push(shade, shade, shade); }
  };
  let shade = 1;
  for (const v of shape.volumes) {
    const [rx, ry, rz] = v.r, area = rx * rz + (v.pad ? 0 : rx * ry + ry * rz);
    const n = L?.thin ? Math.floor(density * area + r()) : Math.max(4, Math.round(density * area * (v.pad ? 4.5 : 1)));
    for (let i = 0; i < n; i++) {
      const d = randUnit(r), k = 0.35 + 0.65 * Math.sqrt(r());
      const p = add(v.c, [d[0] * rx * k, d[1] * ry * k * (v.pad ? 0.6 : 1), d[2] * rz * k]);
      const out = norm([d[0] / rx, d[1] / ry, d[2] / rz]);
      let face, light;
      if (v.pad) { face = norm(add([0, 1, 0], mul(randUnit(r), 0.45))); light = norm(add([0, 0.8, 0], mul(out, 0.5))); }
      else { face = norm(add(mul(randUnit(r), 0.45), mul(out, 0.55))); light = norm(add(mul(out, 0.75), mul(face, 0.25))); }
      const hf = Math.min(1, Math.max(0, (p[1] - 0.25) / 0.7));
      shade = (0.5 + 0.5 * k) * (0.78 + 0.3 * hf) * (0.9 + r() * 0.2);
      if (v.pad && d[1] < 0) shade *= 0.75;   // 段の下側は暗く
      const size = (v.pad ? 0.15 : Math.max(rx, ry, rz) * 0.85) * sizeScale * (0.8 + r() * 0.4);
      quad(p, face, size, light, Math.floor(r() * 4));
    }
  }
  for (const [y0, h, rad] of shape.cones) {   // 杉の段: 円錐の表面に、外向き・少し下向きの針葉の板
    const n = Math.round(density * rad * h * 9);
    for (let i = 0; i < n; i++) {
      const t = Math.pow(r(), 0.8) * 0.92, y = y0 + t * h, rr = rad * (1 - t) * (0.75 + r() * 0.3), a = r() * 6.2832;
      const p = [Math.cos(a) * rr, y, Math.sin(a) * rr], out = norm([Math.cos(a), 0.25, Math.sin(a)]);
      const face = norm(add(mul(out, 0.7), add([0, -0.35, 0], mul(randUnit(r), 0.3))));
      shade = (0.55 + 0.45 * (1 - t * 0.3)) * (0.7 + 0.35 * Math.min(1, Math.max(0, (y - 0.25) / 0.7))) * (0.9 + r() * 0.2);
      quad(p, face, (rr * 0.9 + 0.05) * sizeScale * (0.8 + r() * 0.4), norm(add(out, [0, 0.3, 0])), Math.floor(r() * 4));
    }
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), col: new Float32Array(col) };
}

// ---------- 絵(画素を直接作る) ----------
function px(img, size, x, y, rgb, a) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4, k = a / 255, ia = img[i + 3] / 255, oa = k + ia * (1 - k);
  if (oa <= 0) return;
  for (let c = 0; c < 3; c++) img[i + c] = (rgb[c] * k + img[i + c] * ia * (1 - k)) / oa;
  img[i + 3] = oa * 255;
}
// 葉の束(2×2 の4種類)。広葉: 小枝に沿った尖った葉、針葉: 束から放射状に伸びる細い葉
export function foliagePixels(kind, size = 256, seed = 3) {
  const r = rng(seed), img = new Float32Array(size * size * 4), cell = size / 2;
  for (let c = 0; c < 4; c++) {
    const ox = (c % 2) * cell, oy = Math.floor(c / 2) * cell;
    if (kind === 'broad') {
      // 小枝(主軸 + 左右の側枝)に沿って、外へ開いた尖った葉。セルいっぱいに広がる
      const stems = [];
      const sx = ox + cell * (0.45 + r() * 0.1), sy = oy + cell * 0.97, bx0 = (r() - 0.5) * cell * 0.25;
      stems.push((t) => [sx + bx0 * t * t, sy - t * cell * 0.88]);
      for (const side of [-1, 1]) {
        const t0 = 0.25 + r() * 0.2, [px0, py0] = stems[0](t0), ang = -Math.PI / 2 + side * (0.6 + r() * 0.3), L = cell * (0.38 + r() * 0.1);
        stems.push((t) => [px0 + Math.cos(ang) * L * t, py0 + Math.sin(ang) * L * t - t * t * 6]);
      }
      for (const st of stems) for (let t = 0; t < 1; t += 0.005) { const [x, y] = st(t); px(img, size, Math.round(x), Math.round(y), [105, 95, 80], 255); }
      stems.forEach((st, si) => {
        const leaves = si === 0 ? 14 : 9;
        for (let i = 0; i < leaves; i++) {
          const t = 0.1 + (i / leaves) * 0.9, [bx, by] = st(t), [nx, ny] = st(Math.min(1, t + 0.02)), side = i % 2 ? 1 : -1;
          const base = Math.atan2(ny - by, nx - bx);
          const ang = base + side * (1.0 + r() * 0.5), L = cell * (0.13 + r() * 0.06), W = L * (0.36 + r() * 0.1);
          const light = 160 + r() * 80, ca = Math.cos(ang), sa = Math.sin(ang);
          const x0 = Math.floor(bx - L - 2), x1 = Math.ceil(bx + L + 2), y0 = Math.floor(by - L - 2), y1 = Math.ceil(by + L + 2);
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const dx = x - bx, dy = y - by, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
            if (u < 0 || u > L) continue;
            const half = W * Math.pow(Math.sin(Math.PI * u / L), 0.7);
            const d = half - Math.abs(v); if (d < -0.8) continue;
            const a = Math.min(1, (d + 0.8) / 1.6) * 255;
            let l = light * (0.86 + 0.14 * (1 - Math.abs(v) / (half + 0.01))) * (0.9 + 0.1 * (u / L));
            if (Math.abs(v) < 0.6) l *= 0.82;           // 葉脈
            px(img, size, x, y, [l * 0.98, l, l * 0.95], a);   // ほぼ無彩色(色は季節ごとの葉の色が決める)
          }
        }
      });
    } else {
      // 針葉: 2〜3 の束。中心から放射状、やや平たく広がる
      const bundles = 4;
      for (let b = 0; b < bundles; b++) {
        const cx = ox + cell * (0.25 + r() * 0.5), cy = oy + cell * (0.25 + r() * 0.5), n = 80;
        for (let i = 0; i < n; i++) {
          const a = r() * 6.2832, L = cell * (0.16 + r() * 0.2), curve = (r() - 0.5) * 0.4, light = 120 + r() * 120;
          for (let t = 0; t <= 1; t += 1 / (L * 1.5)) {
            const aa = a + curve * t, x = cx + Math.cos(aa) * L * t, y = cy + Math.sin(aa) * L * t * 0.75;
            const l = light * (0.8 + 0.2 * t);
            px(img, size, Math.round(x), Math.round(y), [l * 0.9, l, l * 0.82], 255 * (1 - t * 0.25));
            px(img, size, Math.round(x + 0.6), Math.round(y + 0.4), [l * 0.85, l * 0.95, l * 0.8], 110);
          }
        }
        for (let k = 0; k < 6; k++) px(img, size, Math.round(cx + (k % 3) - 1), Math.round(cy + Math.floor(k / 3)), [90, 80, 65], 255);
      }
    }
  }
  const out = new Uint8ClampedArray(size * size * 4); for (let i = 0; i < out.length; i++) out[i] = img[i];
  return out;
}

// 樹皮の模様(灰色の明暗。色は木ごとの材質の色を掛ける)。幅=周、高さ=幹の長さ方向
function vn1(x, r) { const i = Math.floor(x), f = x - i, a = r(i), b = r(i + 1), u = f * f * (3 - 2 * f); return a + (b - a) * u; }
export function barkPixels(kind, w = 64, h = 256, seed = 5) {
  const out = new Uint8ClampedArray(w * h * 4), r = rng(seed);
  const table = Array.from({ length: 512 }, () => r());
  const hv = (i) => table[((i % 512) + 512) % 512];
  const noise = (x, y) => { const a = vn1(x + Math.floor(y) * 37.0, hv), b = vn1(x + Math.floor(y + 1) * 37.0, hv), f = y - Math.floor(y), u = f * f * (3 - 2 * f); return a + (b - a) * u; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v;
    const X = x / w * 8, Y = y / h * 8;   // 周期 8 で継ぎ目なし(横方向)
    if (kind === 'plates') {          // 松: 亀甲状の割れ
      const jx = X * 1.4 + 0.35 * (noise(X * 0.8, Y * 1.5) - 0.5), jy = Y * 2.2 + 0.4 * (noise(X * 1.7 + 9, Y * 0.9) - 0.5);
      const row = Math.floor(jy), sh = (row % 2) * 0.5 + hv(row) * 0.3, cx = ((jx + sh) % 1 + 1) % 1, cy = ((jy % 1) + 1) % 1;
      const crack = Math.min(cx, 1 - cx, cy * 1.6, (1 - cy) * 1.6);
      v = 150 + 40 * noise(X * 3, Y * 3) - (crack < 0.09 ? 95 * (1 - crack / 0.09) : 0);
    } else if (kind === 'vertical') { // 杉・イチョウ: 縦の繊維
      v = 140 + 55 * (noise(X * 4, Y * 0.3) - 0.5) + 30 * (noise(X * 13, Y * 0.6) - 0.5);
    } else if (kind === 'horizontal') { // 桜: 横長の皮目
      v = 125 + 25 * (noise(X * 2, Y * 2) - 0.5);
      const ln = noise(X * 1.2, Y * 22); if (ln > 0.72) v -= 55 * (ln - 0.72) / 0.28; if (ln < 0.12) v += 30;
    } else {                          // ケヤキ: なめらかで、まだら
      v = 160 + 35 * (noise(X * 1.5, Y * 1.2) - 0.5) + 15 * (noise(X * 6, Y * 5) - 0.5);
    }
    const i = (y * w + x) * 4; out[i] = out[i + 1] = out[i + 2] = Math.max(0, Math.min(255, v)); out[i + 3] = 255;
  }
  return out;
}
