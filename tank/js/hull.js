// 車体: 本体・左右の張り出し(履帯の上)・スカート・前後の泥よけ・前照灯・灯火・牽引フック・番号・操縦手用ハッチ・
// 後面の格子と牽引ワイヤー・機関室の上面(推定)。
// 座標: 車体の中心の真下の地面が原点。前が +Z、上が +Y、左が +X。寸法は data/tank.json の hull(m)。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePaint, numberTexture, louverTexture, meshTexture, ropeTexture } from './paint.js';

// 側面の形(z, y の点の列)を、x0〜x1 の幅で押し出す
export function extrudeSide(pts, x0, x1, bevel = 0.02) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const depth = x1 - x0 - bevel * 2;
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1 });
  g.rotateY(-Math.PI / 2);                       // 形の x → z、押し出し → -x
  g.translate(x0 + bevel + depth, 0, 0);
  return g;
}
const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  return g.translate(x, y, z);
};
const cyl = (r, h, x, y, z, rx = 0, rz = 0, seg = 12) => {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  if (rx || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)));
  return g.translate(x, y, z);
};

// ボルト(六角の小さな頭)。axis: 'x' なら側面、'y' なら上面、'z' なら前後の面に付く
export function bolt(list, x, y, z, axis = 'x', r = 0.018, h = 0.016) {
  const g = new THREE.CylinderGeometry(r, r, h, 6);
  if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
  list.push(g.translate(x, y, z).toNonIndexed());
}
// ボルトを2点の間に等間隔で並べる
export function boltRow(list, a, b, n, axis, r) {
  for (let i = 0; i < n; i++) { const u = n === 1 ? 0.5 : i / (n - 1); bolt(list, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, axis, r); }
}
// 取っ手(U字の棒)。normal の向きへ出っ張る。len は幅
export function handle(list, x, y, z, normal = [1, 0, 0], len = 0.22, r = 0.012) {
  const g = new THREE.TorusGeometry(len / 2, r, 5, 10, Math.PI);
  // 既定の向き: XY 平面の上半分 → 出っ張りを +Z へ
  g.rotateX(Math.PI / 2);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...normal).normalize());
  g.applyQuaternion(q);
  list.push(g.translate(x, y, z).toNonIndexed());
}

export function buildHull(cfg) {
  const H = cfg.hull, P = cfg.paint;
  const g = new THREE.Group(); g.name = 'hull';
  const camo = [], gray = [], dark = [], olive = [];

  // ---- 本体(左右の履帯の間) ----
  const W = H.bodyWidth / 2;
  camo.push(extrudeSide(H.profile, -W, W, 0.03));
  // ---- 左右の張り出し(履帯の上の箱) ----
  for (const s of [1, -1]) {
    const [a, b] = s > 0 ? [W - 0.02, H.width / 2 - 0.05] : [-H.width / 2 + 0.05, -W + 0.02];
    camo.push(extrudeSide(H.sponson, a, b, 0.025));
    // 側面の前の、縦長の小さな穴(暗いくぼみ)
    for (const [z, y] of H.sideHoles) dark.push(box(0.02, 0.16, 0.07, s * (H.width / 2 - 0.045), y, z));
    // 側面の継ぎ目とボルトの列(細い出っ張り)
    for (const z of H.sideSeams) camo.push(box(0.03, H.sponsonH - 0.06, 0.04, s * (H.width / 2 - 0.035), H.sponsonY + H.sponsonH / 2, z));
    camo.push(box(0.035, 0.04, H.sponsonLen - 0.3, s * (H.width / 2 - 0.035), H.sponsonY + 0.06, H.sponsonZ));
    // 側面の上の縁のボルト列と、取っ手
    boltRow(camo, [s * (H.width / 2 - 0.02), H.deckY - 0.06, -3.4], [s * (H.width / 2 - 0.02), H.deckY - 0.06, 2.4], H.sideBolts, 'x');
    for (const z of H.sideHandles) handle(olive, s * (H.width / 2 - 0.02), H.deckY - 0.16, z, [s, 0, 0], 0.2);
    // 上面の縁のボルト列(機関室・前)
    boltRow(camo, [s * (H.width / 2 - 0.12), H.deckY + 0.008, -3.3], [s * (H.width / 2 - 0.12), H.deckY + 0.008, 2.2], H.deckBolts, 'y', 0.016);
  }
  // 側面の装甲の後ろの端: 背の高い縦の面と、段になって下がる角(写真D)
  for (const s of [1, -1]) {
    const E = H.sideEnd;
    camo.push(box(E.w, E.h, E.d, s * (H.width / 2 - E.w / 2 - 0.03), E.y, E.z));
    camo.push(box(E.w, 0.08, E.d * 0.6, s * (H.width / 2 - E.w / 2 - 0.03), E.y - E.h / 2 - 0.04, E.z - E.d * 0.2));
    boltRow(camo, [s * (H.width / 2 - 0.02), E.y + E.h / 2 - 0.05, E.z - E.d / 2 + 0.05], [s * (H.width / 2 - 0.02), E.y + E.h / 2 - 0.05, E.z + E.d / 2 - 0.05], 4, 'x', 0.016);
  }
  // ---- スカート(下の段。濃いグレーの板が並ぶ) ----
  const sk = H.skirt;
  for (const s of [1, -1]) {
    for (let i = 0; i < sk.panels; i++) {
      const len = (sk.z1 - sk.z0) / sk.panels;
      const z = sk.z0 + len * (i + 0.5);
      const p = box(0.045, sk.h, len - sk.gap, s * (H.width / 2 - 0.01), sk.y + sk.h / 2, z, 0, 0, s * sk.tilt);
      gray.push(p);
      gray.push(box(0.05, 0.05, len - sk.gap - 0.04, s * (H.width / 2 + 0.005), sk.y + sk.h - 0.04, z));   // 上の縁
      boltRow(gray, [s * (H.width / 2 + 0.032), sk.y + sk.h - 0.04, z - len / 2 + 0.08], [s * (H.width / 2 + 0.032), sk.y + sk.h - 0.04, z + len / 2 - 0.08], sk.bolts, 'x');
      gray.push(box(0.03, sk.h * 0.7, 0.03, s * (H.width / 2 + 0.012), sk.y + sk.h * 0.45, z + len / 2 - sk.gap));          // 継ぎ目の当て板
    }
  }
  // ---- 前の泥よけ(斜めに張り出す大きな板) ----
  for (const s of [1, -1]) {
    // 横から見たくさび形を、履帯の幅で押し出す(上の面が前へ下がる大きな板、下の縁は厚い)
    const F = H.frontFender;
    const [a, b] = s > 0 ? [F.x0, F.x1] : [-F.x1, -F.x0];
    gray.push(extrudeSide(F.profile, a, b, 0.015));
    gray.push(box(F.x1 - F.x0 - 0.02, 0.06, 0.08, s * (F.x0 + F.x1) / 2, F.edge[1], F.edge[0]));                     // 下の縁の補強
    boltRow(gray, [s * (F.x0 + 0.06), F.boltY[0], F.boltY[1]], [s * (F.x1 - 0.06), F.boltY[0], F.boltY[1]], 5, 'y', 0.02);
    const R = H.rearFender;
    gray.push(box(R.w, R.h, 0.05, s * R.x, R.y, R.z));
    boltRow(gray, [s * (R.x - R.w / 2 + 0.06), R.y + R.h / 2 - 0.04, R.z - 0.03], [s * (R.x + R.w / 2 - 0.06), R.y + R.h / 2 - 0.04, R.z - 0.03], 4, 'z', 0.016);
  }
  // ---- 前照灯の箱(網で覆う)と、泥よけの上の灯火 ----
  // 灯火のレンズ: 光らせない(昼の写真では点いていない)。つやのある樹脂の色だけ
  const lampMat = new THREE.MeshStandardMaterial({ color: H.amber, roughness: 0.15, metalness: 0.0, emissive: H.amber, emissiveIntensity: 0.08 });
  const redLens = new THREE.MeshStandardMaterial({ color: H.red, roughness: 0.15, emissive: H.red, emissiveIntensity: 0.05 });
  const redGeo = [];
  const lampGeo = [];
  const grillGeo = [], glassGeo = [], lensGeo = [];
  for (const s of [1, -1]) {
    const L = H.headlight;
    // 台座と、その上の網の籠。籠の中にライト
    // 前照灯: 下の前面板の上の角に埋め込む(写真A)。前面板と同じ傾きの浅い箱に、丸いライトと網
    const tilt = H.lowerFrontAngle;
    const at = (dz, dy) => new THREE.Vector3(s * L.x, L.y + dy * Math.cos(tilt) - dz * Math.sin(tilt), L.z + dy * Math.sin(tilt) + dz * Math.cos(tilt));
    const rim = box(L.w + 0.06, L.h + 0.06, 0.05, 0, 0, 0, tilt, 0, 0); const rp = at(0.0, 0); rim.translate(rp.x, rp.y, rp.z); dark.push(rim);
    const lamp = new THREE.SphereGeometry(L.h * 0.38, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2 + tilt);
    const lp = at(0.03, 0); lamp.translate(lp.x, lp.y, lp.z); glassGeo.push(lamp.toNonIndexed());
    const cage = new THREE.BoxGeometry(L.w, L.h, 0.06);
    cage.applyMatrix4(new THREE.Matrix4().makeRotationX(tilt)); const cp = at(0.05, 0); cage.translate(cp.x, cp.y, cp.z);
    grillGeo.push(cage.toNonIndexed());
    const C = H.lampCluster;
    olive.push(box(C.w, 0.04, C.d, s * C.x, C.y, C.z));
    dark.push(cyl(C.lampR, 0.12, s * (C.x - 0.09), C.y + C.lampR + 0.02, C.z, Math.PI / 2, 0, 16));
    lensGeo.push(new THREE.CircleGeometry(C.lampR * 0.8, 16).translate(s * (C.x - 0.09), C.y + C.lampR + 0.02, C.z + 0.062).toNonIndexed());
    lampGeo.push(new THREE.SphereGeometry(C.amberR, 12, 8).translate(s * (C.x + 0.11), C.y + C.amberR + 0.03, C.z + 0.02));
    olive.push(cyl(C.amberR * 0.8, 0.06, s * (C.x + 0.11), C.y + 0.03, C.z + 0.02, 0, 0, 10));
    // ガード: 四角い枠(前と後ろの柱、上の横棒)
    for (const dz of [-C.d / 2, C.d / 2]) {
      for (const dx of [-C.w / 2, C.w / 2]) olive.push(box(0.03, C.guardH, 0.03, s * C.x + dx, C.y + C.guardH / 2, C.z + dz));
      olive.push(box(C.w, 0.03, 0.03, s * C.x, C.y + C.guardH, C.z + dz));
    }
    for (const dx of [-C.w / 2, C.w / 2]) olive.push(box(0.03, 0.03, C.d, s * C.x + dx, C.y + C.guardH, C.z));
    // 前の牽引フック(U字)
    const hook = new THREE.TorusGeometry(0.07, 0.025, 6, 10, Math.PI);
    hook.rotateZ(Math.PI); hook.translate(s * H.towX, H.towY, H.towZ);
    dark.push(hook, box(0.1, 0.12, 0.08, s * H.towX, H.towY + 0.06, H.towZ - 0.02));
  }
  // ---- 操縦手用ハッチ(前の左寄り)と潜望鏡 ----
  const D = H.driverHatch;
  olive.push(cyl(D.r, 0.06, D.x, D.y, D.z, 0, 0, 20));
  for (let i = -1; i <= 1; i++) dark.push(box(0.12, 0.05, 0.06, D.x + i * 0.14, D.y + 0.04, D.z + D.r + 0.04));

  // ---- 後面(写真Dを拡大して読み取った形) ----
  const Rr = H.rear;
  const louverMat = new THREE.MeshStandardMaterial({ map: louverTexture(Rr.slats), roughness: 0.8, metalness: 0.2 });
  const ductMat = new THREE.MeshStandardMaterial({ map: louverTexture(Rr.duct.slats), roughness: 0.8, metalness: 0.2 });
  const gTop = Rr.grillY + Rr.grillH / 2, gBot = Rr.grillY - Rr.grillH / 2;
  // 中央の格子: 縦の仕切り2本で3つに分かれる。厚い枠
  const big = new THREE.Mesh(new THREE.PlaneGeometry(Rr.grillW, Rr.grillH), louverMat);
  big.position.set(0, Rr.grillY, Rr.z - 0.012); big.rotation.y = Math.PI; g.add(big);
  camo.push(box(Rr.grillW + 0.12, 0.06, 0.12, 0, gTop + 0.03, Rr.z - 0.04));
  camo.push(box(Rr.grillW + 0.12, 0.06, 0.12, 0, gBot - 0.03, Rr.z - 0.04));
  for (const k of [-1, 1]) camo.push(box(0.06, Rr.grillH + 0.12, 0.12, k * (Rr.grillW / 2 + 0.03), Rr.grillY, Rr.z - 0.04));
  for (let k = 1; k < Rr.sections; k++) camo.push(box(0.05, Rr.grillH, 0.09, -Rr.grillW / 2 + (Rr.grillW * k) / Rr.sections, Rr.grillY, Rr.z - 0.04));
  // 格子の上: 左右の厚い箱と、その間の小さなカメラ(レンズ付き)
  const Tb = Rr.topBoxes;
  for (const k of [-1, 1]) {
    const cx = k * (Tb.gap / 2 + Tb.w / 2);   // 2枚でほぼ全幅の平たい箱(写真D)
    camo.push(box(Tb.w, Tb.h, Tb.d, cx, gTop + 0.06 + Tb.h / 2, Rr.z + Tb.d / 2 - 0.1));
    camo.push(box(Tb.w, 0.03, Tb.d + 0.03, cx, gTop + 0.06 + Tb.h + 0.015, Rr.z + Tb.d / 2 - 0.1));      // 上の縁
    boltRow(camo, [cx - Tb.w / 2 + 0.06, gTop + 0.06 + Tb.h - 0.04, Rr.z - 0.102], [cx + Tb.w / 2 - 0.06, gTop + 0.06 + Tb.h - 0.04, Rr.z - 0.102], 5, 'z', 0.014);
  }
  olive.push(box(0.16, 0.13, 0.16, 0, gTop + 0.06 + 0.065, Rr.z - 0.05));
  glassGeo.push(cyl(0.035, 0.02, 0, gTop + 0.06 + 0.07, Rr.z - 0.135, Math.PI / 2, 0, 16));
  for (const s of [1, -1]) {
    // 履帯の上のダクト: 後ろへ出っ張った箱。後ろの面に羽板6枚。外側の横に無地の箱
    const D = Rr.duct;
    const dz = Rr.z - D.depth / 2;
    camo.push(box(D.w + 0.06, 0.04, D.depth, s * D.x, D.y + D.h / 2 + 0.02, dz));
    camo.push(box(D.w + 0.06, 0.04, D.depth, s * D.x, D.y - D.h / 2 - 0.02, dz));
    for (const k of [-1, 1]) camo.push(box(0.03, D.h + 0.08, D.depth, s * D.x + k * (D.w / 2 + 0.015), D.y, dz));
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(D.w, D.h), ductMat);
    sm.position.set(s * D.x, D.y, Rr.z - D.depth + 0.03); sm.rotation.y = Math.PI; g.add(sm);
    camo.push(box(D.coverW, D.coverH, 0.14, s * (D.x + D.w / 2 + D.coverW / 2 + 0.05), D.y, Rr.z - 0.07));
    // 灯火: ダクトの下の棚に黒い板。外側から 四角いオレンジ・丸い赤・小さな暗い四角・丸いふた
    const Lb = Rr.lightBox;
    olive.push(box(Lb.w + 0.08, 0.03, 0.16, s * D.x, Lb.y - Lb.h / 2 - 0.02, Rr.z - 0.06));               // 棚
    dark.push(box(Lb.w, Lb.h, 0.06, s * D.x, Lb.y, Rr.z - 0.04));
    const x0 = s * (D.x + Lb.w / 2 - 0.07);                                                                // 外側の端
    lampGeo.push(box(0.1, 0.055, 0.02, x0, Lb.y, Rr.z - 0.075));
    redGeo.push(cyl(0.03, 0.02, x0 - s * 0.1, Lb.y, Rr.z - 0.075, Math.PI / 2, 0, 14));
    dark.push(box(0.08, 0.05, 0.02, x0 - s * 0.19, Lb.y, Rr.z - 0.075));
    olive.push(cyl(0.035, 0.03, x0 - s * 0.29, Lb.y, Rr.z - 0.08, Math.PI / 2, 0, 14));
    // 泥よけ: 灯火と同じくらいの幅の大きな板。内側に穴のあるつまみ
    const F = H.rearFender;
    gray.push(box(F.w, F.h, 0.04, s * D.x, Lb.y - Lb.h / 2 - 0.04 - F.h / 2, Rr.z - 0.08));
    boltRow(gray, [s * (D.x - F.w / 2 + 0.05), Lb.y - Lb.h / 2 - 0.08, Rr.z - 0.105], [s * (D.x + F.w / 2 - 0.05), Lb.y - Lb.h / 2 - 0.08, Rr.z - 0.105], 4, 'z', 0.014);
    olive.push(box(0.05, 0.14, 0.1, s * (D.x - F.w / 2 - 0.05), Lb.y - Lb.h / 2 - 0.1, Rr.z - 0.06));
    // ワイヤーの端を留める金具(背面の外側の角、格子の上端の高さ)
    const Wr = Rr.wire;
    dark.push(box(0.1, 0.14, 0.12, s * Wr.endX, Wr.endY, Rr.z - 0.04));
    dark.push(cyl(0.025, 0.16, s * Wr.endX, Wr.endY, Rr.z - 0.12, 0, 0, 8));
  }
  // 牽引ワイヤー: 左の端から格子の上を渡り、中央で大きな輪を1つ作って交差し、右の端へ(写真D)
  const Wr = Rr.wire;
  const rope = new THREE.MeshStandardMaterial({ map: ropeTexture(), roughness: 0.75, metalness: 0.3 });
  rope.map.repeat.set(90, 1);
  const pts = [];
  const zb = Rr.z - 0.09;
  // 端から輪へ: 少したるんで斜めに下りる
  const [lcx, lcy, lrx, lry] = Wr.loop, la0 = THREE.MathUtils.degToRad(Wr.startDeg);
  const entry = new THREE.Vector3(lcx - Math.cos(la0) * lrx, Rr.grillY + lcy + Math.sin(la0) * lry, zb - 0.02);
  pts.push(new THREE.Vector3(Wr.endX, Wr.endY, zb), new THREE.Vector3((Wr.endX + entry.x) / 2, (Wr.endY + entry.y) / 2 - Wr.sag, zb - 0.012));
  // 輪: 背面から見て時計回り(戦車の座標では x が逆)に、上の左から一周と少し回る
  const [cx, cyOff, rx, ry] = Wr.loop;
  const cy = Rr.grillY + cyOff;
  const a0 = THREE.MathUtils.degToRad(Wr.startDeg), sweep = THREE.MathUtils.degToRad(Wr.sweepDeg);
  for (let i = 0; i <= 40; i++) {
    const u = i / 40, a = a0 - sweep * u;
    // 背面から見た右 = 戦車の -X
    pts.push(new THREE.Vector3(cx - Math.cos(a) * rx, cy + Math.sin(a) * ry, zb - 0.02 - 0.05 * u));
  }
  { const last = pts[pts.length - 1];
    pts.push(new THREE.Vector3((last.x - Wr.endX) / 2, (last.y + Wr.endY) / 2 - Wr.sag, zb - 0.03), new THREE.Vector3(-Wr.endX, Wr.endY, zb)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, Wr.r, 7, false), rope));
  // 格子の下: 下へ向かって内側に傾いた板(車体の形)。格子のすぐ下に番号、下の方に金具2つ、中央の下端にフック
  for (const k of [-1, 1]) olive.push(box(0.12, 0.06, 0.1, k * 0.35, Rr.lowBracketY, Rr.lowBracketZ));
  dark.push(new THREE.TorusGeometry(0.05, 0.015, 6, 10, Math.PI).rotateZ(Math.PI).translate(0, Rr.hookY, Rr.lowBracketZ + 0.06).toNonIndexed());

  // 機関室の上面(推定): 格子の板2枚
  const deckMat = new THREE.MeshStandardMaterial({ map: louverTexture(16), roughness: 0.85, metalness: 0.15 });
  for (const s of [1, -1]) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), deckMat);
    d.rotation.x = -Math.PI / 2; d.position.set(s * 0.55, H.deckY + 0.012, H.engineZ); g.add(d);
  }

  // ---- 番号(架空)。前の下と後ろ ----
  const numTex = numberTexture(cfg.marking.number, cfg.marking.unit);
  const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true, toneMapped: true, color: 0xb8b8b2, depthWrite: false });
  const nf = new THREE.Mesh(new THREE.PlaneGeometry(H.numberW, H.numberW / 8), numMat);
  nf.position.set(...H.numberFront); nf.rotation.x = -H.lowerFrontAngle; g.add(nf);
  const nb = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.125), new THREE.MeshBasicMaterial({ map: numberTexture(cfg.marking.number, ''), transparent: true, color: 0xb8b8b2, depthWrite: false }));
  nb.position.set(0, Rr.numberY, Rr.numberZ); nb.rotation.y = Math.PI; nb.rotateX(H.rearSlope); g.add(nb);   // 傾いた板に沿わせる

  // ---- まとめて描く ----
  const mats = {
    camo: makePaint(P, { camo: true }),
    gray: makePaint(P, { camo: false, color: P.gray, roughness: 0.8, grime: 1.2 }),
    dark: makePaint(P, { camo: false, color: P.dark, roughness: 0.6, grime: 0.6, metal: 0.3 }),
    olive: makePaint(P, { camo: false, color: P.green, roughness: 0.7 }),
    grill: new THREE.MeshStandardMaterial({ map: meshTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: '#9fa39c', roughness: 0.06, metalness: 0.4, emissive: '#fffbe8', emissiveIntensity: 0.03 }),
  };
  mats.grill.map.repeat.set(4, 3);
  const add = (list, m, name) => { const mesh = new THREE.Mesh(mergeGeometries(list.map((x) => x.index ? x.toNonIndexed() : x)), m); mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; };
  add(camo, mats.camo, 'hull-camo');
  add(gray, mats.gray, 'hull-gray');
  add(dark, mats.dark, 'hull-dark');
  add(olive, mats.olive, 'hull-olive');
  add(grillGeo, mats.grill, 'hull-grill');
  add(glassGeo, mats.glass, 'hull-headlight');
  add(lensGeo, mats.glass, 'hull-lamp-lens');
  g.add(new THREE.Mesh(mergeGeometries(lampGeo.map((x) => x.index ? x.toNonIndexed() : x)), lampMat));
  g.add(new THREE.Mesh(mergeGeometries(redGeo.map((x) => x.index ? x.toNonIndexed() : x)), redLens));
  return { group: g, mats };
}
