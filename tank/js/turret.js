// 砲塔と主砲。砲塔は面の折れたくさび形を、高さごとの輪郭をつないで作る(面ごとに平らに見せる)。
// 座標: 砲塔の回る中心の、車体の上面の高さが原点。前が +Z、左が +X。寸法は data/tank.json の turret / gun。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePaint, perforatedTexture } from './paint.js';
import { bolt, boltRow, handle } from './hull.js';

const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')));
  return g.translate(x, y, z).toNonIndexed();
};
const cyl = (r1, r2, h, seg = 14) => new THREE.CylinderGeometry(r1, r2, h, seg).toNonIndexed();

// 輪郭(x, z の点の列)を高さごとに変形してつなぐ。levels: [y, 横の内寄せ, 前の後退]
function loft(outline, levels) {
  // levels が {y, half} の並びなら、段ごとの輪郭(左半分を前から後ろへ)をそのまま使う(四面図から測った形)
  const rings = levels[0].half ? levels.map((L) => [...L.half, ...L.half.slice().reverse().map(([x, z]) => [-x, z])].map(([x, z]) => new THREE.Vector3(x, L.y, z))) : levels.map(([y, inset, back]) => outline.map(([x, z]) => {
    const ax = Math.max(0.25, Math.abs(x) - inset);
    let zz = z;
    if (z > 1.2) zz = z - back * (0.4 + 0.6 * Math.min(1, (z - 1.2) / 1.4));   // 前の面ほど大きく後ろへ倒す
    else if (z < -1.5) zz = z + inset;
    return new THREE.Vector3(Math.sign(x) * ax, y, zz);
  }));
  const pos = [];
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const n = outline.length;
  for (let l = 0; l < rings.length - 1; l++) {
    const A = rings[l], B = rings[l + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tri(A[i], A[j], B[j]); tri(A[i], B[j], B[i]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // 側面が外を向いているか確かめ、内向きなら裏返す(輪郭の回り方に依存しないように)
  let nrm = g.attributes.normal, p = g.attributes.position;
  let out = 0;
  for (let i = 0; i < p.count; i++) out += nrm.getX(i) * p.getX(i) + nrm.getZ(i) * p.getZ(i);
  if (out < 0) for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const a = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = a; }
  // 上面(平らな屋根)。面は必ず上を向ける(側面の向きとは別に決める。逆だと上から見たとき透ける)
  const top = rings[rings.length - 1];
  const faces = THREE.ShapeUtils.triangulateShape(top.map((v) => new THREE.Vector2(v.x, -v.z)), []);
  for (const [a, b, c] of faces) {
    const n = new THREE.Vector3().subVectors(top[b], top[a]).cross(new THREE.Vector3().subVectors(top[c], top[a]));
    n.y > 0 ? tri(top[a], top[b], top[c]) : tri(top[a], top[c], top[b]);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.deleteAttribute('normal');   // 頂点が増えたので、古い法線を捨ててから計算し直す
  g.computeVertexNormals();
  p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// 布のカバー(防盾): 角の丸い箱に、しわのゆらぎを足す。taper は前の端の太さ(1 で筒、小さいほど前が細い)
function clothBox(w, h, d, r = 0.1, taper = 1) {
  const g = new THREE.BoxGeometry(w, h, d, 12, 8, 6);
  const p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(THREE.MathUtils.clamp(v.x, -w / 2 + r, w / 2 - r), THREE.MathUtils.clamp(v.y, -h / 2 + r, h / 2 - r), THREE.MathUtils.clamp(v.z, -d / 2 + r, d / 2 - r));
    v.sub(c); if (v.lengthSq() > 0) v.normalize().multiplyScalar(r);
    const wr = 1 + 0.06 * Math.sin(c.x * 22 + c.z * 9) * Math.sin(c.y * 17);
    const k = 1 + (taper - 1) * THREE.MathUtils.clamp((c.z + v.z) / d + 0.5, 0, 1);
    p.setXYZ(i, (c.x + v.x * wr) * k, (c.y + v.y * wr) * k, c.z + v.z * wr);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

export function buildTurret(cfg) {
  const T = cfg.turret, G = cfg.gun, P = cfg.paint;
  const turret = new THREE.Group(); turret.name = 'turret';
  const camo = [], olive = [], dark = [], glass = [], lens = [], cloth = [], seams = [];

  // ---- 本体(くさび形) ----
  const half = T.outline;   // 左半分(x ≥ 0)を前から後ろへ
  const outline = [...half.map(([x, z]) => [x, z]), ...half.slice().reverse().map(([x, z]) => [-x, z])];
  camo.push(loft(outline, T.rings || T.levels));
  // 側面のモジュール装甲の板(少し出っ張る)と箱
  for (const s of [1, -1]) for (const [z, len, y, h] of T.sidePanels) {
    const xo = s * (T.sideX + T.panelT);
    camo.push(box(T.panelT, h, len - 0.03, s * (T.sideX + T.panelT / 2), y, z));   // 箱形の増加装甲(側面から出っ張る)
    camo.push(box(T.panelT + 0.05, 0.05, len - 0.03, s * (T.sideX + (T.panelT + 0.05) / 2), y - h / 2 + 0.025, z));   // 下の縁の張り出し(写真A)
    // 板の縁のボルト(上下に1列ずつ)と、板の中の縦の継ぎ目
    const nb = Math.max(3, Math.round(len / 0.16));
    boltRow(camo, [xo, y + h / 2 - 0.04, z - len / 2 + 0.05], [xo, y + h / 2 - 0.04, z + len / 2 - 0.05], nb, 'x', 0.016);
    boltRow(camo, [xo, y - h / 2 + 0.04, z - len / 2 + 0.05], [xo, y - h / 2 + 0.04, z + len / 2 - 0.05], nb, 'x', 0.016);
    for (let k = 1; k < Math.round(len / 0.45); k++) seams.push(box(0.006, h - 0.04, 0.012, xo - s * 0.002, y, z - len / 2 + k * len / Math.round(len / 0.45)));
  }
  // 側面の取っ手と、屋根の縁の手すり
  for (const s of [1, -1]) {
    for (const [z, y] of T.sideHandles) handle(olive, s * (T.sideX + 0.07), y, z, [s, 0, 0], 0.22);
    for (const [z0, z1] of T.roofRails) {
      const xr = s * (T.sideX - 0.2);
      for (const z of [z0, z1]) olive.push(box(0.025, 0.07, 0.025, xr, T.roof + 0.035, z));
      olive.push(box(0.025, 0.025, Math.abs(z1 - z0), xr, T.roof + 0.075, (z0 + z1) / 2));
    }
  }
  // 屋根の細かいパネル(少し盛り上がった板)と小さなハッチ(図解C)
  for (const [x, z, w, d, h] of T.roofPlates) {
    camo.push(box(w, h, d, x, T.roof + h / 2, z));
    boltRow(camo, [x - w / 2 + 0.04, T.roof + h + 0.004, z - d / 2 + 0.04], [x + w / 2 - 0.04, T.roof + h + 0.004, z - d / 2 + 0.04], Math.max(2, Math.round(w / 0.2)), 'y', 0.013);
    boltRow(camo, [x - w / 2 + 0.04, T.roof + h + 0.004, z + d / 2 - 0.04], [x + w / 2 - 0.04, T.roof + h + 0.004, z + d / 2 - 0.04], Math.max(2, Math.round(w / 0.2)), 'y', 0.013);
  }
  for (const [x, z, r] of T.roofHatches) {
    olive.push(cyl(r, r + 0.02, 0.05, 18).translate(x, T.roof + 0.025, z));
    olive.push(box(r * 1.2, 0.03, 0.05, x, T.roof + 0.065, z - r * 0.4));   // 取っ手
  }
  // 屋根の継ぎ目とボルト
  for (const [x0, z0, x1, z1] of T.roofSeams) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    seams.push(box(0.012, 0.006, len, (x0 + x1) / 2, T.roof + 0.003, (z0 + z1) / 2, 0, Math.atan2(dx, dz), 0));
    boltRow(camo, [x0 + (dz / len) * 0.05, T.roof + 0.006, z0 - (dx / len) * 0.05], [x1 + (dz / len) * 0.05, T.roof + 0.006, z1 - (dx / len) * 0.05], Math.max(2, Math.round(len / 0.22)), 'y', 0.015);
  }
  // ---- 上面の装備 ----
  const R = T.roof;
  const C = T.commander;
  olive.push(cyl(C.ringR, C.ringR, 0.07, 24).translate(C.x, R + 0.035, C.z));
  olive.push(cyl(C.ringR - 0.08, C.ringR - 0.06, 0.06, 20).translate(C.x, R + 0.09, C.z));
  // 車長用視察照準装置(背の高い箱、赤い窓)
  const S = T.commanderSight;
  olive.push(cyl(0.16, 0.18, S.baseH, 12).translate(S.x, R + S.baseH / 2, S.z));
  olive.push(box(S.w, S.h, S.d, S.x, R + S.baseH + S.h / 2, S.z));
  glass.push(box(S.w - 0.08, S.h * 0.42, 0.02, S.x, R + S.baseH + S.h * 0.55, S.z + S.d / 2 + 0.005));
  olive.push(box(S.w + 0.04, 0.03, 0.12, S.x, R + S.baseH + S.h * 0.8, S.z + S.d / 2 + 0.05, -0.25, 0, 0));           // 窓のひさし
  for (const sx of [-1, 1]) olive.push(box(0.025, S.h * 0.48, 0.05, S.x + sx * (S.w / 2 - 0.01), R + S.baseH + S.h * 0.55, S.z + S.d / 2 + 0.02));   // 窓の枠
  boltRow(olive, [S.x - S.w / 2 + 0.05, R + S.baseH + 0.05, S.z + S.d / 2 + 0.008], [S.x + S.w / 2 - 0.05, R + S.baseH + 0.05, S.z + S.d / 2 + 0.008], 3, 'z', 0.014);
  // 砲手用視察照準装置(前に開口のある箱)
  const Gs = T.gunnerSight;
  { const R = T.roof - (Gs.drop || 0);   // 屋根の前が下がる所に載るので、少し下げる
  olive.push(box(Gs.w * 0.8, Gs.base, Gs.d * 0.8, Gs.x, R + Gs.base / 2, Gs.z));   // 台
  const gsb = box(Gs.w, Gs.h, Gs.d, Gs.x, R + Gs.base + Gs.h / 2, Gs.z);   // 背の低い箱: 前の下の縁を奥へ引き、上がひさしのように前へ出る
  { const q = gsb.attributes.position; for (let i = 0; i < q.count; i++) if (q.getY(i) < R + Gs.base + Gs.h / 2 && q.getZ(i) > Gs.z) q.setZ(i, q.getZ(i) - Gs.slope); gsb.computeVertexNormals(); }
  olive.push(gsb);
  olive.push(box(Gs.w + 0.06, 0.04, Gs.d + 0.1, Gs.x, R + Gs.base + Gs.h + 0.02, Gs.z + 0.05));
  const gsa = Math.atan2(Gs.slope, Gs.h), gsz = Gs.z + Gs.d / 2 - Gs.slope / 2;   // 前の面の傾き
  dark.push(box(Gs.w - 0.1, Gs.h * 0.7, 0.03, Gs.x, R + Gs.base + Gs.h * 0.5, gsz + 0.01, gsa));
  lens.push(box(Gs.w * 0.35, Gs.h * 0.45, 0.01, Gs.x - Gs.w * 0.18, R + Gs.base + Gs.h * 0.5, gsz + 0.028, gsa));
  for (const sx of [-1, 1]) olive.push(box(0.03, Gs.h * 0.7, Gs.d * 0.5, Gs.x + sx * (Gs.w / 2 + 0.015), R + Gs.base + Gs.h * 0.5, Gs.z + Gs.d * 0.25));   // 横の扉
  }
  // 砲手用ハッチ
  olive.push(cyl(0.32, 0.34, 0.06, 20).translate(T.gunnerHatch[0], R + 0.03, T.gunnerHatch[1]));
  // 12.7mm重機関銃(車長用ハッチの台座)
  const M = T.mg;
  // 曲がった腕(写真A): 車長ハッチの輪の後ろから立ち上がり、前へ曲がって機関銃を支える
  { const arm = new THREE.CatmullRomCurve3([new THREE.Vector3(M.x + 0.05, R + 0.04, M.z - 0.42), new THREE.Vector3(M.x + 0.06, R + M.postH * 0.55, M.z - 0.38), new THREE.Vector3(M.x + 0.03, R + M.postH * 0.95, M.z - 0.2), new THREE.Vector3(M.x, R + M.postH + 0.06, M.z - 0.02)]);
    olive.push(new THREE.TubeGeometry(arm, 24, 0.04, 8, false).toNonIndexed());
    olive.push(cyl(0.07, 0.08, 0.06, 10).translate(M.x + 0.05, R + 0.03, M.z - 0.42)); }
  dark.push(box(0.14, 0.15, 0.62, M.x, R + M.postH + 0.12, M.z + 0.08));
  dark.push(cyl(0.028, 0.028, M.barrel, 8).rotateX(Math.PI / 2).translate(M.x, R + M.postH + 0.14, M.z + 0.39 + M.barrel / 2));
  dark.push(cyl(0.045, 0.045, 0.22, 8).rotateX(Math.PI / 2).translate(M.x, R + M.postH + 0.14, M.z + 0.45));
  olive.push(box(M.sight[0], M.sight[1], M.sight[2], M.x + M.sightX, R + M.postH + 0.14, M.z + 0.05));   // 照準器の箱(大きい)
  lens.push(box(M.sight[0] * 0.6, M.sight[1] * 0.45, 0.01, M.x + M.sightX, R + M.postH + 0.16, M.z + 0.055 + M.sight[2] / 2));
  for (const sx of [-1, 1]) dark.push(box(0.025, 0.1, 0.025, M.x + sx * 0.06, R + M.postH + 0.12, M.z - 0.27));     // 握り
  dark.push(box(0.14, 0.02, 0.02, M.x, R + M.postH + 0.08, M.z - 0.27));
  for (let i = 0; i < 6; i++) dark.push(cyl(0.034, 0.034, 0.02, 8).rotateX(Math.PI / 2).translate(M.x, R + M.postH + 0.14, M.z + 0.6 + i * 0.07));   // 銃身の放熱のふくらみ
  olive.push(box(0.18, 0.16, 0.3, M.x + 0.16, R + M.postH + 0.06, M.z + 0.02));   // 弾薬箱
  // 主砲の左上: 砲口照合装置と直接照準眼鏡。右下: 連装銃の口
  for (const [x, y, z, w, h, d] of T.frontBits) olive.push(box(w, h, d, x, y, z));
  { const [w, h, d, y, z] = T.underGun; camo.push(box(w, h, d, 0, y, z)); }   // 主砲の下の箱(写真A)
  dark.push(cyl(0.05, 0.05, 0.2, 10).rotateX(Math.PI / 2).translate(...T.coax));
  // 発射発煙装置(側面の前の下。筒の束)とレーザー検知装置
  for (const s of [1, -1]) {
    const D = T.smoke;
    for (let i = 0; i < D.n; i++) {
      const tube = cyl(0.06, 0.06, 0.28, 10);
      tube.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2 - D.up, s * D.out + s * (i - (D.n - 1) / 2) * 0.12, 0, 'YXZ')));
      tube.translate(s * D.x, D.y + (i % 2) * 0.13, D.z - Math.floor(i / 2) * 0.05);
      olive.push(tube);
      const cap = new THREE.CylinderGeometry(0.066, 0.066, 0.03, 10).toNonIndexed();
      cap.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2 - D.up, s * D.out + s * (i - (D.n - 1) / 2) * 0.12, 0, 'YXZ')));
      const dir = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(Math.PI / 2 - D.up, s * D.out + s * (i - (D.n - 1) / 2) * 0.12, 0, 'YXZ'));
      cap.translate(s * D.x + dir.x * 0.15, D.y + (i % 2) * 0.13 + dir.y * 0.15, D.z - Math.floor(i / 2) * 0.05 + dir.z * 0.15);
      dark.push(cap);
    }
    for (const [x, y, z] of T.laserDetectors) olive.push(box(0.12, 0.1, 0.1, s * x, y, z));
  }
  // ---- 網のかご(側面の後ろ・後ろ全体) ----
  const bars = [];
  const rail = (a, b, r = 0.016) => {
    const v = new THREE.Vector3().subVectors(b, a); const len = v.length();
    const c = cyl(r, r, len, 5); c.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())));
    bars.push(c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
  };
  const B = T.basket;
  const corners = [[B.x, B.z0], [B.x, B.z1], [-B.x, B.z1], [-B.x, B.z0]];
  const yMesh = B.y0 + (B.y1 - B.y0) * B.meshFrac;
  // 横の枠: 下・網の上の縁・一番上の手すり(写真D)
  for (const yy of [B.y0, yMesh, B.y1]) for (let i = 0; i < 3; i++) rail(new THREE.Vector3(corners[i][0], yy, corners[i][1]), new THREE.Vector3(corners[i + 1][0], yy, corners[i + 1][1]), yy === B.y1 ? 0.024 : 0.02);
  // 柱(太め、間隔は広い)と、網の板(下の6割ほど)
  const meshGeo = [];
  for (let i = 0; i < 3; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[i + 1];
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / B.pitch));
    for (let k = 0; k <= n; k++) { const u = k / n; rail(new THREE.Vector3(ax + (bx - ax) * u, B.y0, az + (bz - az) * u), new THREE.Vector3(ax + (bx - ax) * u, B.y1, az + (bz - az) * u), 0.022); }
    const pl = new THREE.PlaneGeometry(len, yMesh - B.y0);
    const uv = pl.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * len / 0.12, uv.getY(k) * (yMesh - B.y0) / 0.12);
    pl.rotateY(Math.atan2(bx - ax, bz - az) - Math.PI / 2);
    pl.translate((ax + bx) / 2, (B.y0 + yMesh) / 2, (az + bz) / 2);
    meshGeo.push(pl.toNonIndexed());
  }
  olive.push(box(B.x * 2, 0.04, B.z0 - B.z1, 0, B.y0 - 0.02, (B.z0 + B.z1) / 2));
  // かごを砲塔の後ろに留める金具と、斜めの支え(かごは車体から浮いている)
  for (const sx of [-1, 1]) {
    olive.push(box(0.12, B.y0 - 0.06, 0.12, sx * (B.x - 0.4), (B.y0 + 0.06) / 2, B.z0 - 0.06));
    rail(new THREE.Vector3(sx * (B.x - 0.4), 0.12, B.z0 - 0.02), new THREE.Vector3(sx * (B.x - 0.3), B.y0 - 0.03, B.z1 + 0.1), 0.025);
  }
  for (const s of T.sideBasket.off ? [] : [1, -1]) {   // 側面のかご(四面図には無いので off)
    const sb = T.sideBasket;
    const xo = s * sb.xOut, xi = s * sb.xIn;
    for (const yy of [sb.y0, sb.y1]) { rail(new THREE.Vector3(xo, yy, sb.z0), new THREE.Vector3(xo, yy, sb.z1)); rail(new THREE.Vector3(xi, yy, sb.z0), new THREE.Vector3(xo, yy, sb.z0)); rail(new THREE.Vector3(xi, yy, sb.z1), new THREE.Vector3(xo, yy, sb.z1)); }
    const n = Math.round((sb.z0 - sb.z1) / B.pitch);
    for (let k = 0; k <= n; k++) { const z = sb.z0 + (sb.z1 - sb.z0) * k / n; rail(new THREE.Vector3(xo, sb.y0, z), new THREE.Vector3(xo, sb.y1, z)); }
    olive.push(box(Math.abs(xo - xi), 0.03, sb.z0 - sb.z1, (xo + xi) / 2, sb.y0 - 0.015, (sb.z0 + sb.z1) / 2));
  }
  // アンテナ2本と環境センサ
  for (const [x, z] of T.antennas) {
    dark.push(cyl(0.05, 0.06, 0.12, 8).translate(x, B.y1 + 0.06, z));
    for (let k = 0; k < 6; k++) dark.push(new THREE.TorusGeometry(0.03, 0.008, 4, 10).rotateX(Math.PI / 2).translate(x, B.y1 + 0.14 + k * 0.025, z).toNonIndexed());   // 根元のばね
    const a = cyl(0.008, 0.012, T.antennaH, 5); a.translate(0, T.antennaH / 2, 0);
    a.applyMatrix4(new THREE.Matrix4().makeRotationX(-T.antennaLean)); a.translate(x, B.y1 + 0.1, z);
    dark.push(a);
  }
  dark.push(cyl(0.03, 0.03, 0.5, 8).translate(T.envSensor[0], B.y1 + 0.25, T.envSensor[1]));

  // ---- 主砲(防盾の布カバー・被筒・排煙器・砲口と照合ミラー) ----
  const gun = new THREE.Group(); gun.name = 'gun';
  gun.position.set(0, G.y, G.z);
  const gunParts = [], gunDark = [];
  cloth.push(clothBox(G.mantlet[0], G.mantlet[1], G.mantlet[2], G.mantletRound, G.mantletTaper).translate(0, 0, G.mantletZ));
  const seg = (r, z0, z1) => gunParts.push(cyl(r, r, z1 - z0, 20).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2));
  seg(G.r, G.z0, G.evac[0]);
  for (const z of G.bands) gunParts.push(cyl(G.r * 0.92 + 0.004, G.r * 0.92 + 0.004, 0.03, 20).rotateX(Math.PI / 2).translate(0, 0, z));   // 被筒の継ぎ目(目立たない)
  const ev = new THREE.LatheGeometry([new THREE.Vector2(G.r, 0), new THREE.Vector2(G.evacR, 0.12), new THREE.Vector2(G.evacR, G.evac[1] - G.evac[0] - 0.2), new THREE.Vector2(G.r * 0.95, G.evac[1] - G.evac[0])], 20);
  ev.rotateX(Math.PI / 2); ev.translate(0, 0, G.evac[0]);
  gunParts.push(ev.toNonIndexed());
  seg(G.r * 0.92, G.evac[1], G.muzzle[0]);
  seg(G.muzzleR, G.muzzle[0], G.muzzle[1]);
  gunDark.push(new THREE.CircleGeometry(G.boreR, 16).translate(0, 0, G.muzzle[1] + 0.002).toNonIndexed());
  gunParts.push(box(0.16, 0.12, 0.2, 0, G.muzzleR + 0.05, G.mirrorZ));
  gunDark.push(box(0.17, 0.06, 0.05, 0, G.muzzleR + 0.06, G.mirrorZ + 0.08));

  const mats = {
    camo: makePaint(P, { camo: true, offset: T.paintOffset }),
    olive: makePaint(P, { camo: false, color: P.green, roughness: 0.72 }),
    dark: makePaint(P, { camo: false, color: P.dark, roughness: 0.55, grime: 0.4, metal: 0.4 }),
    gun: makePaint(P, { camo: false, color: P.gunGreen, roughness: 0.68, grime: 0.3 }),
    cloth: makePaint(P, { camo: false, color: P.cloth, roughness: 0.95, grime: 0.6 }),
    lens: new THREE.MeshStandardMaterial({ color: '#1b2226', roughness: 0.08, metalness: 0.5 }),   // 赤くない照準器の窓
    seam: new THREE.MeshStandardMaterial({ color: '#262a23', roughness: 0.9, transparent: true, opacity: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ color: T.glassColor, roughness: 0.15, metalness: 0.3, emissive: T.glassColor, emissiveIntensity: 0.15 }),
  };
  const add = (parent, list, m, name) => { if (!list.length) return; const mesh = new THREE.Mesh(mergeGeometries(list.map((x) => x.index ? x.toNonIndexed() : x)), m); mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); };
  add(turret, camo, mats.camo, 'turret-camo');
  add(turret, olive, mats.olive, 'turret-olive');
  add(turret, dark, mats.dark, 'turret-dark');
  add(turret, glass, mats.glass, 'turret-glass');
  add(turret, lens, mats.lens, 'turret-lens');
  add(turret, seams, mats.seam, 'turret-seams');
  add(turret, bars, mats.olive, 'turret-baskets');
  const perf = makePaint(P, { camo: false, color: P.green, roughness: 0.75 });
  perf.alphaMap = perforatedTexture(); perf.alphaTest = 0.5; perf.side = THREE.DoubleSide;
  add(turret, meshGeo, perf, 'turret-basket-mesh');
  add(gun, cloth, mats.cloth, 'gun-mantlet');
  add(gun, gunParts, mats.gun, 'gun');
  add(gun, gunDark, mats.dark, 'gun-dark');
  turret.add(gun);
  return { turret, gun, mats };
}
