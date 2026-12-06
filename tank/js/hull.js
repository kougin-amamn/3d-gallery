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
  const grillGeo = [], glassGeo = [];
  for (const s of [1, -1]) {
    const L = H.headlight;
    // 台座と、その上の網の籠。籠の中にライト
    camo.push(box(L.w, L.h * 0.35, L.d, s * L.x, L.y - L.h * 0.32, L.z, L.pitch, 0, 0));
    const cage = new THREE.BoxGeometry(L.w - 0.02, L.h * 0.7, L.d - 0.02);
    cage.applyMatrix4(new THREE.Matrix4().makeRotationX(L.pitch)); cage.translate(s * L.x, L.y + L.h * 0.05, L.z);
    grillGeo.push(cage.toNonIndexed());
    glassGeo.push(new THREE.SphereGeometry(L.h * 0.28, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2 + L.pitch).translate(s * L.x, L.y + 0.02, L.z + 0.02).toNonIndexed());
    dark.push(cyl(L.h * 0.3, L.d * 0.5, s * L.x, L.y + 0.02, L.z - 0.04, Math.PI / 2 + L.pitch, 0, 14));
    const C = H.lampCluster;
    olive.push(box(C.w, 0.04, C.d, s * C.x, C.y, C.z));
    dark.push(cyl(0.065, 0.1, s * (C.x - 0.08), C.y + 0.07, C.z, Math.PI / 2, 0, 14));
    lampGeo.push(new THREE.SphereGeometry(0.055, 12, 8).translate(s * (C.x + 0.1), C.y + 0.07, C.z + 0.03));
    for (const dx of [-C.w / 2, C.w / 2]) olive.push(box(0.025, 0.16, 0.025, s * C.x + dx, C.y + 0.1, C.z - C.d / 2 + 0.02));
    olive.push(box(C.w, 0.025, 0.025, s * C.x, C.y + 0.18, C.z - C.d / 2 + 0.02));
    // 前の牽引フック(U字)
    const hook = new THREE.TorusGeometry(0.07, 0.025, 6, 10, Math.PI);
    hook.rotateZ(Math.PI); hook.translate(s * H.towX, H.towY, H.towZ);
    dark.push(hook, box(0.1, 0.12, 0.08, s * H.towX, H.towY + 0.06, H.towZ - 0.02));
  }
  // ---- 操縦手用ハッチ(前の左寄り)と潜望鏡 ----
  const D = H.driverHatch;
  olive.push(cyl(D.r, 0.06, D.x, D.y, D.z, 0, 0, 20));
  for (let i = -1; i <= 1; i++) dark.push(box(0.12, 0.05, 0.06, D.x + i * 0.14, D.y + 0.04, D.z + D.r + 0.04));

  // ---- 後面: 中央の大きな格子、左右の角の小さな格子、灯火 ----
  const Rr = H.rear;
  const louver = louverTexture(12);
  const louverMat = new THREE.MeshStandardMaterial({ map: louver, roughness: 0.8, metalness: 0.2 });
  const big = new THREE.Mesh(new THREE.PlaneGeometry(Rr.grillW, Rr.grillH), louverMat);
  big.position.set(0, Rr.grillY, Rr.z - 0.012); big.rotation.y = Math.PI; g.add(big);
  camo.push(box(Rr.grillW + 0.1, 0.06, 0.12, 0, Rr.grillY + Rr.grillH / 2 + 0.03, Rr.z - 0.04));
  // 格子の枠と、4つに分ける縦の仕切り(写真D)
  camo.push(box(Rr.grillW + 0.1, 0.05, 0.1, 0, Rr.grillY - Rr.grillH / 2 - 0.025, Rr.z - 0.04));
  for (const k of [-1, 1]) camo.push(box(0.05, Rr.grillH + 0.08, 0.1, k * (Rr.grillW / 2 + 0.025), Rr.grillY, Rr.z - 0.04));
  for (let k = 1; k < 4; k++) camo.push(box(0.035, Rr.grillH, 0.05, -Rr.grillW / 2 + (Rr.grillW * k) / 4, Rr.grillY, Rr.z - 0.03));
  // 上の縁の厚い張り出しと、中央の箱(写真D)
  camo.push(box(H.width - 0.1, Rr.lip.h, Rr.lip.d, 0, Rr.lip.y, Rr.z - Rr.lip.d / 2 + 0.06));
  camo.push(box(Rr.topBox[0], Rr.topBox[1], Rr.topBox[2], 0, Rr.lip.y + Rr.lip.h / 2 + Rr.topBox[1] / 2, Rr.z + 0.12));
  boltRow(camo, [-H.width / 2 + 0.15, Rr.lip.y, Rr.z - Rr.lip.d + 0.05], [H.width / 2 - 0.15, Rr.lip.y, Rr.z - Rr.lip.d + 0.05], 14, 'z', 0.016);
  for (const s of [1, -1]) {
    // 履帯の上のダクト: 後ろへ出っ張った箱。後ろの面に横の羽板(写真D)
    const D = Rr.duct;
    const dz = Rr.z - D.depth / 2;
    camo.push(box(D.w + 0.06, 0.04, D.depth, s * D.x, D.y + D.h / 2 + 0.02, dz));                 // 上の板
    camo.push(box(D.w + 0.06, 0.04, D.depth, s * D.x, D.y - D.h / 2 - 0.02, dz));                 // 下の板
    for (const k of [-1, 1]) camo.push(box(0.03, D.h + 0.08, D.depth, s * D.x + k * (D.w / 2 + 0.015), D.y, dz));   // 横の板
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(D.w, D.h), louverMat);
    sm.position.set(s * D.x, D.y, Rr.z - D.depth + 0.03); sm.rotation.y = Math.PI; g.add(sm);
    camo.push(box(D.coverW, D.coverH, 0.12, s * (D.x + D.w / 2 + D.coverW / 2 + 0.05), D.y + 0.02, Rr.z - 0.06));   // 外側の箱(ふた)
    // 灯火の箱(ダクトの下): 黒い箱に四角いオレンジと赤のレンズ、横に丸い反射板
    const Lb = Rr.lightBox;
    dark.push(box(Lb.w, Lb.h, 0.1, s * D.x, Lb.y, Rr.z - 0.05));
    const lx = s * (D.x - 0.04);
    lampGeo.push(box(0.09, 0.06, 0.02, lx - s * 0.06, Lb.y, Rr.z - 0.105));
    redGeo.push(box(0.09, 0.06, 0.02, lx + s * 0.04, Lb.y, Rr.z - 0.105));
    redGeo.push(cyl(0.035, 0.015, s * (D.x + Lb.w / 2 - 0.06), Lb.y, Rr.z - 0.105, Math.PI / 2, 0, 14));
    // 後ろの泥よけ: 灯火の箱の下に垂れる大きな板
    dark.push(box(0.12, 0.12, 0.1, s * Rr.hookX, Rr.hookY, Rr.z - 0.04));
  }
  // 牽引ワイヤー: 後面を横切って8の字に巻く
  const rope = new THREE.MeshStandardMaterial({ map: ropeTexture(), roughness: 0.75, metalness: 0.3 });
  rope.map.repeat.set(60, 1);
  const curve = new THREE.CatmullRomCurve3((() => {
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const t = (i / 48) * Math.PI * 2;
      const den = 1 + Math.sin(t) ** 2;
      pts.push(new THREE.Vector3(Rr.ropeW * Math.cos(t) / den, Rr.ropeY + Rr.ropeH * Math.sin(t) * Math.cos(t) / den * 2, Rr.z - 0.07 - 0.02 * Math.sin(t)));
    }
    return pts;
  })(), true);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.03, 6, true), rope));
  for (const s of [1, -1]) {
    const end = new THREE.CatmullRomCurve3([new THREE.Vector3(s * Rr.ropeW * 0.95, Rr.ropeY, Rr.z - 0.08), new THREE.Vector3(s * (Rr.ropeW + 0.25), Rr.ropeY + 0.06, Rr.z - 0.09), new THREE.Vector3(s * Rr.hookX, Rr.hookY, Rr.z - 0.08)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(end, 16, 0.03, 6, false), rope));
  }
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
  nb.position.set(0, Rr.numberY, Rr.z - 0.015); nb.rotation.y = Math.PI; g.add(nb);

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
  g.add(new THREE.Mesh(mergeGeometries(lampGeo.map((x) => x.index ? x.toNonIndexed() : x)), lampMat));
  g.add(new THREE.Mesh(mergeGeometries(redGeo.map((x) => x.index ? x.toNonIndexed() : x)), redLens));
  return { group: g, mats };
}
