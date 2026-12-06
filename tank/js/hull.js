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
    }
  }
  // ---- 前の泥よけ(斜めに張り出す大きな板) ----
  for (const s of [1, -1]) {
    const F = H.frontFender;
    gray.push(box(F.w, 0.05, F.len, s * F.x, F.y, F.z, F.pitch, 0, 0));
    gray.push(box(F.w, F.lip, 0.05, s * F.x, F.y - Math.sin(F.pitch) * F.len / 2 - F.lip / 2 + 0.03, F.z + Math.cos(F.pitch) * F.len / 2, 0, 0, 0));
    const R = H.rearFender;
    gray.push(box(R.w, R.h, 0.05, s * R.x, R.y, R.z));
  }
  // ---- 前照灯の箱(網で覆う)と、泥よけの上の灯火 ----
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(H.amber).multiplyScalar(1.4) });
  const lampGeo = [];
  const grillGeo = [];
  for (const s of [1, -1]) {
    const L = H.headlight;
    camo.push(box(L.w, L.h, L.d, s * L.x, L.y, L.z, L.pitch, 0, 0));
    const face = new THREE.PlaneGeometry(L.w - 0.04, L.h - 0.04);
    face.rotateX(L.pitch); face.translate(s * L.x, L.y + 0.005, L.z + L.d / 2 + 0.005);
    grillGeo.push(face);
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
  for (const s of [1, -1]) {
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(Rr.smallW, Rr.smallH), louverMat);
    sm.position.set(s * Rr.smallX, Rr.smallY, Rr.z - 0.012); sm.rotation.y = Math.PI; g.add(sm);
    dark.push(box(0.2, 0.1, 0.06, s * Rr.lightX, Rr.lightY, Rr.z - 0.02));
    lampGeo.push(new THREE.SphereGeometry(0.035, 10, 6).translate(s * Rr.lightX, Rr.lightY, Rr.z - 0.05));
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
    grill: new THREE.MeshStandardMaterial({ map: meshTexture(), roughness: 0.5, metalness: 0.6 }),
  };
  mats.grill.map.repeat.set(3, 2);
  const add = (list, m, name) => { const mesh = new THREE.Mesh(mergeGeometries(list.map((x) => x.index ? x.toNonIndexed() : x)), m); mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; };
  add(camo, mats.camo, 'hull-camo');
  add(gray, mats.gray, 'hull-gray');
  add(dark, mats.dark, 'hull-dark');
  add(olive, mats.olive, 'hull-olive');
  add(grillGeo, mats.grill, 'hull-grill');
  g.add(new THREE.Mesh(mergeGeometries(lampGeo.map((x) => x.toNonIndexed())), lampMat));
  return { group: g, mats };
}
