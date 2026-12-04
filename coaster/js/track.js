// コースの中心線: 制御点をなめらかにつなぎ、一定の間隔で数え直し、各点の向き(前・上・右)を決める。
// 向きは「ねじれない向き」を曲線に沿って送り、制御点の傾き(バンク)を足す。真上を基準にしないので、
// ループでは上下が自然にひっくり返る。座標の単位は m。
import * as THREE from 'three';

const smooth = (t) => t * t * (3 - 2 * t);

export function buildCenterline(T, R) {
  const P = T.points;
  const n = P.length;
  const curve = new THREE.CatmullRomCurve3(P.map((p) => new THREE.Vector3(p[0], p[1], p[2])), true, 'centripetal');

  // 1) 細かく区切って長さを測る(t は制御点の番号に比例。点 i は t = i/n)
  const M = n * T.denseSteps;
  const dense = [], lens = [0];
  for (let i = 0; i <= M; i++) dense.push(curve.getPoint(i / M));
  for (let i = 1; i <= M; i++) lens.push(lens[i - 1] + dense[i].distanceTo(dense[i - 1]));
  const L = lens[M];

  // 区間の名前(駅・巻き上げなど): 両端の制御点が同じ名前のとき、その区間の名前とする
  const tagAtT = (t) => {
    const i = Math.floor(t * n) % n, j = (i + 1) % n;
    const a = P[i][4] || '', b = P[j][4] || '';
    return a && a === b ? a : '';
  };
  const bankAtT = (t) => {
    const x = t * n, i = Math.floor(x) % n, j = (i + 1) % n, f = smooth(x - Math.floor(x));
    return THREE.MathUtils.degToRad(P[i][3] * (1 - f) + P[j][3] * f);
  };

  // 2) 一定の間隔で数え直す
  const ds = T.step;
  let N = Math.round(L / ds);
  let step = L / N;
  const pos = [], tParam = [];
  let k = 0;
  for (let i = 0; i < N; i++) {
    const s = i * step;
    while (lens[k + 1] < s) k++;
    const f = (s - lens[k]) / (lens[k + 1] - lens[k] || 1);
    pos.push(dense[k].clone().lerp(dense[k + 1], f));
    tParam.push((k + f) / M);
  }

  // 2b) なめらかにする: 前後 T.smooth.radius 点の平均に寄せることを繰り返し、曲線の小さな折れを消す
  //     (ループなどの形は少し丸くなる)。そのあと間隔をそろえ直す。
  smoothPositions(pos, T.smooth.passes, T.smooth.radius);
  const L2 = respace(pos, tParam);
  step = L2 / N;

  // 3) 前の向き(前後の点の差)
  const tan = pos.map((p, i) => pos[(i + 1) % N].clone().sub(pos[(i - 1 + N) % N]).normalize());

  // 4) 上の向き。ふだんは「真上をレールに垂直にしたもの」(傾きのない姿勢)。
  //    ループ(T.transportTags の区間)の中だけは、入口の向きをねじれないように送り、出口で真上に戻るよう
  //    ずれを区間の中で少しずつ打ち消す。真上を基準にしないので、頂上で上下が自然にひっくり返る。
  const tagsI = tParam.map(tagAtT);
  const up = new THREE.Vector3(0, 1, 0);
  const upright = (i) => up.clone().addScaledVector(tan[i], -tan[i].dot(up)).normalize();
  const nor = new Array(N);
  const inT = tagsI.map((g) => T.transportTags.includes(g));
  const q = new THREE.Quaternion();
  let drift = 0;
  for (let i = 0; i < N; i++) {
    if (!inT[i]) { nor[i] = upright(i); continue; }
    if (i > 0 && inT[i - 1]) continue;              // 区間の先頭でまとめて処理する
    let j = i; while (inT[(j + 1) % N] && j + 1 < N) j++;
    const a0 = Math.max(0, i - 1);
    let v = upright(a0);
    const seg = [];
    for (let k = a0 + 1; k <= j + 1 && k < N; k++) {
      q.setFromUnitVectors(tan[k - 1], tan[k]);
      v = v.clone().applyQuaternion(q); v.addScaledVector(tan[k], -tan[k].dot(v)).normalize();
      seg.push([k, v]);
    }
    const [kEnd, vEnd] = seg[seg.length - 1];
    const u = upright(kEnd), r = tan[kEnd].clone().cross(u);
    const miss = Math.atan2(vEnd.dot(r), vEnd.dot(u));   // 出口で真上からずれた角度
    drift = Math.max(drift, Math.abs(miss));
    for (const [k, vk] of seg) {
      const w = (k - a0) / (kEnd - a0);
      nor[k] = vk.clone().applyAxisAngle(tan[k], -miss * w).normalize();
    }
    i = j + 1;
  }
  // 4b) 傾き(バンク): 走る速さとカーブから、横に振られない角度を求める(自動)。制御点の値は上乗せの微調整
  const bank = autoBank(pos, tan, nor, inT, step, T, R).map((b, i) => b + bankAtT(tParam[i]));
  for (let i = 0; i < N; i++) nor[i].applyAxisAngle(tan[i], bank[i]).normalize();
  const rig = tan.map((t, i) => t.clone().cross(nor[i]).normalize());   // 右 = 前 × 上

  // 5) 向きを四元数にしておく(物の正面は -Z、上は +Y、右は +X)
  const quat = [];
  const m = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    m.makeBasis(rig[i], nor[i], tan[i].clone().negate());
    quat.push(new THREE.Quaternion().setFromRotationMatrix(m));
  }

  const tags = tagsI;
  // 名前のついた区間の [始まり, 終わり](m)。駅の停止位置は駅の区間の真ん中
  const ranges = {};
  for (let i = 0; i < N; i++) {
    const g = tags[i]; if (!g) continue;
    const prev = tags[(i - 1 + N) % N];
    if (prev !== g) (ranges[g] ??= []).push([i * step, i * step]);
    const r = ranges[g][ranges[g].length - 1]; r[1] = i * step;
  }

  // s(m)の位置と向きを、前後の点から補間して返す
  const wrap = (s) => ((s % L2) + L2) % L2;
  function frameAt(s, out = {}) {
    const x = wrap(s) / step, i = Math.floor(x) % N, j = (i + 1) % N, f = x - Math.floor(x);
    out.pos = (out.pos ?? new THREE.Vector3()).copy(pos[i]).lerp(pos[j], f);
    out.tan = (out.tan ?? new THREE.Vector3()).copy(tan[i]).lerp(tan[j], f).normalize();
    out.nor = (out.nor ?? new THREE.Vector3()).copy(nor[i]).lerp(nor[j], f).normalize();
    out.rig = (out.rig ?? new THREE.Vector3()).copy(rig[i]).lerp(rig[j], f).normalize();
    out.quat = (out.quat ?? new THREE.Quaternion()).copy(quat[i]).slerp(quat[j], f);
    out.tag = tags[i];
    return out;
  }

  return { L: L2, N, step, pos, tan, nor, rig, quat, bank, tags, ranges, frameAt, wrap, drift };
}

// 閉じた点列を、前後 r 点の平均へ寄せる(passes 回)
function smoothPositions(pos, passes, r) {
  const N = pos.length;
  let a = pos.map((p) => p.clone());
  for (let k = 0; k < passes; k++) {
    const b = a.map((p, i) => {
      const s = new THREE.Vector3();
      for (let d = -r; d <= r; d++) s.add(a[(i + d + N) % N]);
      return s.divideScalar(2 * r + 1);
    });
    a = b;
  }
  for (let i = 0; i < N; i++) pos[i].copy(a[i]);
}

// 点の間隔をそろえ直す(同じ数のまま)。全長を返す
function respace(pos, tParam) {
  const N = pos.length;
  const cum = [0];
  for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + pos[i % N].distanceTo(pos[i - 1]));
  const L = cum[N], step = L / N;
  const src = pos.map((p) => p.clone()), srcT = tParam.slice();
  let k = 0;
  for (let i = 0; i < N; i++) {
    const s = i * step;
    while (cum[k + 1] < s) k++;
    const f = (s - cum[k]) / (cum[k + 1] - cum[k] || 1);
    pos[i].copy(src[k]).lerp(src[(k + 1) % N], f);
    const t1 = k + 1 < N ? srcT[k + 1] : srcT[0] + 1;
    tParam[i] = (srcT[k] * (1 - f) + t1 * f) % 1;
  }
  return L;
}

// おおよその速さ(エネルギーと抵抗、巻き上げは一定)から、横に振られないバンク角を求めてなめらかにする
function autoBank(pos, tan, nor, inT, step, T, R) {
  const N = pos.length;
  // 一番高い所(巻き上げの頂上付近)から一周、速さを見積もる
  let top = 0; for (let i = 1; i < N; i++) if (pos[i].y > pos[top].y) top = i;
  const v = new Array(N);
  let v2 = R.liftSpeed ** 2;
  for (let k = 0; k < N; k++) {
    const i = (top + k) % N, j = (i + 1) % N;
    v[i] = Math.sqrt(Math.max(v2, 0.25));
    v2 += 2 * (-R.g * (pos[j].y - pos[i].y) - (R.rolling * R.g + R.drag * v2) * step);
    v2 = Math.max(v2, R.liftSpeed ** 2);
  }
  const raw = new Array(N).fill(0);
  const a = new THREE.Vector3(), r = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    if (inT[i]) continue;
    const d = tan[(i + 1) % N].clone().sub(tan[(i - 1 + N) % N]).divideScalar(2 * step);   // 曲がり具合
    a.copy(d).multiplyScalar(v[i] * v[i]); a.y += R.g;                                    // 座席が受ける力
    r.copy(tan[i]).cross(nor[i]);
    raw[i] = THREE.MathUtils.clamp(Math.atan2(a.dot(r), a.dot(nor[i])), -T.bank.max, T.bank.max) * T.bank.amount;
  }
  // 前後になめらかにつなぐ(ループの区間は 0 のまま)
  const w = Math.round(T.bank.smooth / step);
  const out = raw.map((_, i) => {
    if (inT[i]) return 0;
    let s = 0, c = 0;
    for (let d = -w; d <= w; d++) { const k = (i + d + N) % N; if (inT[k]) continue; s += raw[k]; c++; }
    return s / c;
  });
  return out;
}
