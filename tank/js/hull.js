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
  { // 後ろの下の板は下へ行くほど幅が狭い(写真D)。後ろの下の頂点だけ |x| を絞る
    const body = extrudeSide(H.profile, -W, W, 0.03), T = H.rearLowTaper, q = body.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const y = q.getY(i), z = q.getZ(i);
      if (y > T.yTop || z > T.zMax) { // 前の下の板も下へ向けて少し狭い(写真A)
        const Tf = H.frontLowTaper;
        if (z >= Tf.zMin && y <= Tf.yTop) { const lf = Tf.halfBot + (W - Tf.halfBot) * (y - Tf.yBot) / (Tf.yTop - Tf.yBot), xf = q.getX(i); if (Math.abs(xf) > lf) q.setX(i, Math.sign(xf) * lf); }
        continue;
      }
      const lim = T.halfBot + (W - T.halfBot) * (y - T.yBot) / (T.yTop - T.yBot), x = q.getX(i);
      if (Math.abs(x) > lim) q.setX(i, Math.sign(x) * lim);
    }
    body.computeVertexNormals(); camo.push(body);
  }
  // ---- 左右の張り出し(履帯の上の箱)。外の面は全幅いっぱい(履帯の上の段が透けて見えないように) ----
  for (const s of [1, -1]) {
    const [a, b] = s > 0 ? [W - 0.02, H.width / 2 - 0.01] : [-H.width / 2 + 0.01, -W + 0.02];
    camo.push(extrudeSide(H.sponson, a, b, 0.025));
    // 側面の前の、縦長の小さな穴(暗いくぼみ)
    for (const [z, y] of H.sideHoles) dark.push(box(0.02, H.sideHoleSize[1], H.sideHoleSize[0], s * (H.width / 2 - 0.005), y, z));   // 横長の角の丸い穴(側面図 0.19×0.09)。斜めの写真A・Bでは縮んで縦長に見える
    for (const [z, y] of H.skirtHoles) dark.push(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 12).scale(1, 1, 2.5).rotateZ(Math.PI / 2).translate(s * (H.width / 2 + 0.02), y, z).toNonIndexed());   // スカートの楕円の穴
    // 側面の継ぎ目とボルトの列(細い出っ張り)
    for (const z of H.sideSeams) camo.push(box(0.03, H.sponsonH - 0.06, 0.04, s * (H.width / 2 + 0.005), H.sponsonY + H.sponsonH / 2, z));
    camo.push(box(0.035, 0.04, H.sponsonLen - 0.3, s * (H.width / 2 + 0.005), H.sponsonY + 0.06, H.sponsonZ));
    // 側面の上の縁のボルト列と、取っ手
    boltRow(camo, [s * (H.width / 2 + 0.02), H.deckY - 0.06, -3.4], [s * (H.width / 2 + 0.02), H.deckY - 0.06, 2.4], H.sideBolts, 'x');
    for (const z of H.sideHandles) handle(olive, s * (H.width / 2 + 0.02), H.deckY - 0.16, z, [s, 0, 0], 0.2);
    // 上面の縁のボルト列(機関室・前)
    boltRow(camo, [s * (H.width / 2 - 0.12), H.deckY + 0.008, -3.3], [s * (H.width / 2 - 0.12), H.deckY + 0.008, 2.2], H.deckBolts, 'y', 0.016);
  }
  // 後ろの張り出し(格子・ダクトが付く箱。四面図: 側面の後ろの端より 0.3m 後ろへ出る)
  { const Rh = H.rearHousing; camo.push(box(Rh.w, Rh.y1 - Rh.y0, Rh.z1 - Rh.z0, 0, (Rh.y0 + Rh.y1) / 2, (Rh.z0 + Rh.z1) / 2)); }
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
    const ed = sk.edges || Array.from({ length: sk.panels + 1 }, (_, i) => sk.z0 + ((sk.z1 - sk.z0) * i) / sk.panels);   // 板の境目(四面図で測った位置)
    for (let i = 0; i < ed.length - 1; i++) {
      const len = ed[i + 1] - ed[i];
      const z = (ed[i] + ed[i + 1]) / 2;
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
    { // 外側の縁は下へ向けて外へ開く(写真A)
      const fg = extrudeSide(F.profile, a, b, 0.015), q = fg.attributes.position, Fl = F.flare;
      for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i); if (Math.abs(x) > (F.x0 + F.x1) / 2 && y < Fl.yTop) q.setX(i, x + s * Fl.out * (Fl.yTop - y) / (Fl.yTop - 0.8)); }
      fg.computeVertexNormals(); gray.push(fg);
    }
    gray.push(box(F.x1 - F.x0 - 0.02, 0.06, 0.08, s * (F.x0 + F.x1) / 2, F.edge[1], F.edge[0]));                     // 下の縁の補強
    boltRow(gray, [s * (F.x0 + 0.06), F.boltY[0], F.boltY[1]], [s * (F.x1 - 0.06), F.boltY[0], F.boltY[1]], 5, 'y', 0.02);
  }
  // ---- 前照灯の箱(網で覆う)と、泥よけの上の灯火 ----
  // 灯火のレンズ: 光らせない(昼の写真では点いていない)。つやのある樹脂の色だけ
  const lampMat = new THREE.MeshStandardMaterial({ color: H.amber, roughness: 0.15, metalness: 0.0, emissive: H.amber, emissiveIntensity: H.glow.amberI });
  const redLens = new THREE.MeshStandardMaterial({ color: H.red, roughness: 0.15, emissive: H.red, emissiveIntensity: H.glow.redI });
  const glowMat = new THREE.MeshStandardMaterial({ color: H.glow.white, roughness: 0.2, emissive: H.glow.white, emissiveIntensity: H.glow.whiteI });   // 白い灯火(光る)
  const glowGeo = [];
  const redGeo = [];
  const lampGeo = [];
  const grillGeo = [], glassGeo = [], lensGeo = [], reflGeo = [];
  for (const s of [1, -1]) {
    const L = H.headlight;
    // 前照灯: 前面板の上の角(泥よけのすぐ内側)に埋め込む(写真A)。上が広い台形の凹み(暗い穴)、奥に丸いライト、面と同じ高さに網
    const tilt = H.lowerFrontAngle;
    const at = (u, v, n) => { n += 0.03; return new THREE.Vector3(s * L.x + u, L.y + v * Math.cos(tilt) - n * Math.sin(tilt), L.z + v * Math.sin(tilt) + n * Math.cos(tilt)); };   // 0.03 は本体の面取りの分
    const place = (geo, u, v, n) => { geo.rotateX(tilt); const q = at(u, v, n); return geo.translate(q.x, q.y, q.z).toNonIndexed(); };
    // 外の辺は縦(泥よけの内側に接する)、内の辺は下へ向けて外へ寄る。o は外向きの横位置
    const inner = (v) => -L.topW / 2 + (L.topW - L.botW) * (0.5 - v / L.h);
    const sh = new THREE.Shape([[inner(-L.h / 2), -L.h / 2], [L.topW / 2, -L.h / 2], [L.topW / 2, L.h / 2], [-L.topW / 2, L.h / 2]].map(([o, v]) => new THREE.Vector2(s * o, v)));
    dark.push(place(new THREE.ShapeGeometry(sh), 0, 0, 0.004));                                   // 凹み(暗い穴に見せる)
    glowGeo.push(place(new THREE.SphereGeometry(L.lampR, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.35), s * 0.01, -0.005, -0.01));   // 丸いライト(光る)
    dark.push(place(new THREE.TorusGeometry(L.lampR, 0.012, 6, 20), s * 0.01, -0.005, 0.009));    // ライトの縁
    for (let v = -L.h / 2 + L.mesh / 2; v < L.h / 2; v += L.mesh) { const o0 = inner(v), w = L.topW / 2 - o0; olive.push(place(new THREE.BoxGeometry(w, 0.008, 0.01), s * (o0 + w / 2), v, 0.02)); }   // 網(横)
    for (let o = -L.topW / 2 + L.mesh / 2; o < L.topW / 2; o += L.mesh) {   // 網(縦)。台形の中だけ
      const vb = o >= inner(-L.h / 2) ? -L.h / 2 : L.h * (0.5 - (o + L.topW / 2) / (L.topW - L.botW));
      const len = L.h / 2 - vb; if (len > 0.01) olive.push(place(new THREE.BoxGeometry(0.008, len, 0.01), s * o, (vb + L.h / 2) / 2, 0.02));
    }
    const edge = (o0, v0, o1, v1) => { const u0 = s * o0, u1 = s * o1, len = Math.hypot(u1 - u0, v1 - v0); olive.push(place(new THREE.BoxGeometry(0.016, len, 0.018).rotateZ(-Math.atan2(u1 - u0, v1 - v0)), (u0 + u1) / 2, (v0 + v1) / 2, 0.018)); };
    edge(-L.topW / 2, L.h / 2, L.topW / 2, L.h / 2); edge(inner(-L.h / 2), -L.h / 2, L.topW / 2, -L.h / 2);
    edge(inner(-L.h / 2), -L.h / 2, -L.topW / 2, L.h / 2); edge(L.topW / 2, -L.h / 2, L.topW / 2, L.h / 2);
    // 泥よけの上の灯火(写真Aの拡大で測った並び。左右は鏡写しではない)
    const C = H.lampCluster, items = s > 0 ? C.left : C.right;
    const xs = items.map((it) => it.x), pad = C.plate.pad;
    const px0 = Math.min(...xs, ...(s > 0 ? C.guard.left : C.guard.right).map((q) => q[0])) - pad, px1 = Math.max(...xs) + 0.12;
    olive.push(box(px1 - px0, 0.025, C.plate.d, s * (px0 + px1) / 2, C.y + 0.0125, C.z));   // ボルト留めの台の板
    boltRow(olive, [s * (px0 + 0.03), C.y + 0.03, C.z + C.plate.d / 2 - 0.03], [s * (px1 - 0.03), C.y + 0.03, C.z + C.plate.d / 2 - 0.03], 5, 'y', 0.012);
    olive.push(cyl(C.post.r, C.post.h, s * C.post.x, C.y + C.post.h / 2, C.z - 0.02, 0, 0, 10));   // 車幅の目印の柱
    const by = C.y + 0.025 + C.bracketH;
    for (const it of items) {
      const x = s * it.x, cy = by + it.r;
      olive.push(box(0.05, C.bracketH, 0.08, x, C.y + 0.025 + C.bracketH / 2, C.z));   // 台
      if (it.type === 'big') {   // 大きな丸い灯火: 筒の前に黒いレンズ、上半分に覆い
        olive.push(cyl(it.r, it.len, x, cy, C.z, Math.PI / 2, 0, 18));
        glowGeo.push(new THREE.CircleGeometry(it.r * 0.82, 18).translate(x, cy, C.z + it.len / 2 + 0.003).toNonIndexed());   // 光る
        olive.push(new THREE.CircleGeometry(it.r * 1.02, 18, 0, Math.PI).translate(x, cy, C.z + it.len / 2 + 0.03).toNonIndexed());
        olive.push(new THREE.CylinderGeometry(it.r * 1.02, it.r * 1.02, 0.03, 18, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(x, cy, C.z + it.len / 2 + 0.015).toNonIndexed());
      } else if (it.type === 'amber') {   // 橙: 短い筒の前に、前へ膨らんだ丸いレンズ
        olive.push(cyl(it.r * 0.9, 0.07, x, cy, C.z - 0.01, Math.PI / 2, 0, 16));
        lampGeo.push(new THREE.SphereGeometry(it.r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.6).translate(x, cy, C.z + 0.025));
      } else if (it.type === 'small') {   // 小さな灯火: 短い筒の前に四角い窓
        olive.push(cyl(it.r, 0.1, x, cy, C.z, Math.PI / 2, 0, 14));
        glowGeo.push(box(it.r * 1.1, it.r * 0.8, 0.01, x, cy, C.z + 0.052));   // 光る窓
      } else {   // 細い筒形の灯火
        olive.push(cyl(it.r, it.len, x, cy, C.z, Math.PI / 2, 0, 14));
        glowGeo.push(box(it.r * 1.1, it.r * 0.9, 0.01, x, cy, C.z + it.len / 2 + 0.004));   // 光る窓
      }
    }
    // ガード: 1本の管の山(右は大きな灯火の上だけ一段高い)
    const gp = (s > 0 ? C.guard.left : C.guard.right).map(([gx, gh]) => new THREE.Vector3(s * gx, C.y + 0.025 + gh, C.z + C.guard.zOff));
    olive.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gp, false, 'catmullrom', 0.08), 60, C.guard.r, 6, false).toNonIndexed());
    // 前の牽引フック(U字)
    // 台(2枚の耳とピン)から、U字の金具が縦に吊り下がる(写真A)
    olive.push(box(0.16, 0.08, 0.1, s * H.towX, H.towY + 0.12, H.towZ - 0.03));
    for (const k of [-1, 1]) olive.push(box(0.025, 0.1, 0.1, s * H.towX + k * 0.045, H.towY + 0.08, H.towZ + 0.03));
    olive.push(cyl(0.018, 0.14, s * H.towX, H.towY + 0.08, H.towZ + 0.05, 0, Math.PI / 2, 8));
    olive.push(new THREE.TorusGeometry(0.065, 0.022, 6, 14).scale(1, 1.25, 1).rotateY(Math.PI / 2).translate(s * H.towX, H.towY, H.towZ + 0.08).toNonIndexed());
  }
  // ---- 操縦手用ハッチ(前の左寄り)と潜望鏡 ----
  const D = H.driverHatch;
  olive.push(cyl(D.r, 0.06, D.x, D.y, D.z, 0, 0, 20));
  for (let i = -1; i <= 1; i++) dark.push(box(0.12, 0.05, 0.06, D.x + i * 0.14, D.y + 0.04, D.z + D.r + 0.04));

  // ---- 後面(写真Dを拡大して読み取った形) ----
  const Rr = H.rear;
  const ductMat = new THREE.MeshStandardMaterial({ map: louverTexture(Rr.duct.slats), roughness: 0.8, metalness: 0.2 });
  const gTop = Rr.grillY + Rr.grillH / 2, gBot = Rr.grillY - Rr.grillH / 2;
  // 中央の格子(写真D): 車体と同じ塗装の厚い羽板が10枚。少し下向きに傾き、上の面が明るく見える。
  // すき間の奥は暗い。縦の仕切り2本は細く、羽板と同じ面。枠は細い
  const back = new THREE.Mesh(new THREE.PlaneGeometry(Rr.grillW, Rr.grillH), new THREE.MeshStandardMaterial({ color: '#141512', roughness: 1 }));
  back.position.set(0, Rr.grillY, Rr.z + 0.05); back.rotation.y = Math.PI; g.add(back);
  const pitch = Rr.grillH / Rr.slats;
  for (let i = 0; i < Rr.slats; i++) {
    const y = gTop - pitch * (i + 0.5);
    camo.push(box(Rr.grillW, pitch * Rr.slatFill, Rr.slatD, 0, y, Rr.z - Rr.slatD / 2 + 0.02, -Rr.slatTilt, 0, 0));
  }
  for (const k of [-1, 1]) camo.push(box(0.04, Rr.grillH + 0.04, 0.1, k * (Rr.grillW / 2 + 0.02), Rr.grillY, Rr.z - 0.03));   // 左右の細い枠
  camo.push(box(Rr.grillW + 0.08, 0.025, 0.08, 0, gBot - 0.012, Rr.z - 0.02));                                              // 下の細い縁
  for (let k = 1; k < Rr.sections; k++) camo.push(box(0.035, Rr.grillH, Rr.slatD + 0.02, -Rr.grillW / 2 + (Rr.grillW * k) / Rr.sections, Rr.grillY, Rr.z - Rr.slatD / 2 + 0.01));
  // ワイヤーを留める小さなV字の金具(上・中ほど・下に2つずつ)
  for (const [vx, dy] of Rr.clips) {
    const cy2 = Rr.grillY + dy;
    for (const k of [-1, 1]) dark.push(box(0.016, 0.05, 0.02, -vx + k * 0.012, cy2, Rr.z - Rr.slatD - 0.01, 0, 0, k * 0.5));
  }
  // 格子の上の箱(写真D): 格子より左右に広い平たい箱で、前の面は格子の上にひさしのように張り出す。
  // 横から見るとくさび形(下の面が前へ上がる。写真Dの拡大)、後ろから見た左右の端は縦、中央にすき間。上の縁の中央に、レンズが後ろを向く四角いカメラ(金具つき)
  const Tb = Rr.topBox;
  for (const k of [-1, 1]) {
    const w = Tb.w / 2 - Tb.gap / 2, cx = k * (Tb.gap / 2 + w / 2);
    // 横から見たくさび形(写真D): 後ろの面は全部の高さ、下の面は前へ向けて上がり、前の端は frontT 倍の厚さ
    const zr = Rr.z - Tb.over, zf = zr + Tb.d, y0 = gTop - 0.02, zs = zr + Tb.d * Tb.slopeTo;
    const sh = new THREE.Shape([[zr, y0], [zs, y0], [zf, y0 + Tb.h * (1 - Tb.frontT)], [zf, y0 + Tb.h], [zr, y0 + Tb.h]].map(([z, y]) => new THREE.Vector2(-z, y)));
    const eg = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
    eg.rotateY(Math.PI / 2);                                           // 押し出しを左右(x)へ。形の x(= -z)は z に戻る
    eg.translate(k > 0 ? Tb.gap / 2 : -Tb.gap / 2 - w, 0, 0);
    eg.computeVertexNormals();
    camo.push(eg);
    boltRow(camo, [cx - w / 2 + 0.06, gTop + Tb.h - 0.05, Rr.z - Tb.over - 0.008], [cx + w / 2 - 0.06, gTop + Tb.h - 0.05, Rr.z - Tb.over - 0.008], 6, 'z', 0.013);
  }
  // ひさしの中央の切り欠き(幅 Tb.gap)の中のカメラ(写真Dの拡大): 下はひさしの下とそろい、上はひさしより低い。上に蝶番つきのふた、後ろ向きの丸いレンズ
  const Cm = Rr.camera, y0c = gTop - 0.02, zrc = Rr.z - Tb.over;
  camo.push(box(Tb.gap, Tb.h * 0.8, 0.04, 0, y0c + Tb.h * 0.4, zrc + Cm.d + Cm.inset + 0.02));            // 切り欠きの奥の壁
  olive.push(box(Cm.w, Cm.h, Cm.d, 0, y0c + Cm.h / 2, zrc + Cm.inset + Cm.d / 2));                           // カメラの箱
  olive.push(box(Cm.w + 0.04, 0.025, Cm.d + 0.03, 0, y0c + Cm.h + 0.0125, zrc + Cm.inset + Cm.d / 2 - 0.015)); // ふた
  olive.push(cyl(0.02, 0.05, -Cm.w / 2 - 0.01, y0c + Cm.h + 0.02, zrc + Cm.inset - 0.005, 0, Math.PI / 2, 10)); // 蝶番
  dark.push(cyl(0.045, 0.02, 0, y0c + Cm.h * 0.45, zrc + Cm.inset - 0.005, Math.PI / 2, 0, 16));                  // レンズの枠
  glassGeo.push(cyl(0.03, 0.02, 0, y0c + Cm.h * 0.45, zrc + Cm.inset - 0.012, Math.PI / 2, 0, 16));              // レンズ
  for (const s of [1, -1]) {
    // 履帯の上のダクト: 後ろへ出っ張った箱。後ろの面に羽板6枚。外側の横に無地の箱
    const D = Rr.duct;
    const dz = D.z + D.depth / 2;   // 後ろの壁から D.z(羽板の面)まで
    camo.push(box(D.w + 0.06, 0.04, D.depth, s * D.x, D.y + D.h / 2 + 0.02, dz));
    camo.push(box(D.w + 0.06, 0.04, D.depth, s * D.x, D.y - D.h / 2 - 0.02, dz));
    for (const k of [-1, 1]) camo.push(box(0.03, D.h + 0.08, D.depth, s * D.x + k * (D.w / 2 + 0.015), D.y, dz));
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(D.w, D.h), ductMat);
    sm.position.set(s * D.x, D.y, D.z + 0.03); sm.rotation.y = Math.PI; g.add(sm);
    camo.push(box(D.coverW, D.coverH, 0.14, s * (D.x + D.w / 2 + D.coverW / 2 + 0.03), D.y, D.z + 0.07));
    { // ダクトの上の取っ手(中央に輪。ワイヤーの支え。写真D)
      const A = D.arch, yT = D.y + D.h / 2 + 0.04, za = D.z + 0.04;
      const ap = [[-0.5, 0], [-0.42, A.h], [0.42, A.h], [0.5, 0]].map(([u, h]) => new THREE.Vector3(s * D.x + u * (D.w + 0.04), yT + h, za));
      olive.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ap, false, 'catmullrom', 0.1), 24, A.r, 6, false).toNonIndexed());
      olive.push(new THREE.TorusGeometry(0.028, 0.01, 6, 12).translate(s * D.x, yT + A.h + 0.03, za).toNonIndexed());
    }
    // 灯火: 後ろの箱の下(前寄り)の棚に黒い板。外側から 四角いオレンジ・丸い赤・小さな暗い四角・丸いふた
    const Lb = Rr.lightBox;
    olive.push(box(Lb.w + 0.08, 0.03, 0.16, s * D.x, Lb.y - Lb.h / 2 - 0.02, Lb.z - 0.06));               // 棚
    dark.push(box(Lb.w, Lb.h, 0.06, s * D.x, Lb.y, Lb.z - 0.04));
    const x0 = s * (D.x + Lb.w / 2 - 0.07);                                                                // 外側の端
    lampGeo.push(box(0.1, 0.055, 0.02, x0, Lb.y, Lb.z - 0.075));
    redGeo.push(cyl(0.03, 0.02, x0 - s * 0.1, Lb.y, Lb.z - 0.075, Math.PI / 2, 0, 14));
    glowGeo.push(box(0.08, 0.05, 0.02, x0 - s * 0.19, Lb.y, Lb.z - 0.075));   // 白い灯火(光る)
    olive.push(cyl(0.035, 0.03, x0 - s * 0.29, Lb.y, Lb.z - 0.08, Math.PI / 2, 0, 14));
    // 泥よけ: 灯火の棚の真下に吊る(写真Dの拡大)。棚の下にボルトの横棒、内側の端に吊り金具
    const RF = H.rearFender, fTop = Lb.y - Lb.h / 2 - 0.035;
    olive.push(box(RF.w + 0.04, 0.04, 0.06, s * RF.x, fTop, RF.z));
    boltRow(olive, [s * (RF.x - RF.w / 2 + 0.03), fTop, RF.z - 0.035], [s * (RF.x + RF.w / 2 - 0.03), fTop, RF.z - 0.035], 5, 'z', 0.012);
    gray.push(box(RF.w, RF.h, 0.03, s * RF.x, fTop - 0.02 - RF.h / 2, RF.z + 0.01));
    olive.push(box(0.07, 0.16, 0.08, s * (RF.x - RF.w / 2 - 0.03), fTop - 0.08, RF.z));
    // ワイヤーの端を留める金具(背面の外側の角、格子の上端の高さ)
    const Wr = Rr.wire;
    // 角の台・U字の金具(シャックル)・円すい形のソケット(写真Dの拡大)
    const So = Wr.socket, az = Wr.endZ - 0.1;
    olive.push(box(0.12, 0.16, 0.1, s * (Wr.endX + 0.02), Wr.endY, Wr.endZ));
    olive.push(new THREE.TorusGeometry(0.045, 0.014, 6, 12, Math.PI).rotateZ(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(s * (Wr.endX - 0.02), Wr.endY, az).toNonIndexed());
    // ソケットは内側の斜め下へ向く(写真D: ワイヤーはひさしの左右の端の下をくぐる)
    const sdir = new THREE.Vector3(-s * 0.84, -0.5, -0.2).normalize(), s0 = new THREE.Vector3(s * (Wr.endX - 0.06), Wr.endY, az);
    const sc = s0.clone().addScaledVector(sdir, So.len / 2), sq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), sdir);
    olive.push(new THREE.CylinderGeometry(So.r1, So.r0, So.len, 12).applyQuaternion(sq).translate(sc.x, sc.y, sc.z).toNonIndexed());   // 太い方が金具側
    olive.push(box(0.07, 0.035, 0.05, s * (Wr.endX - 0.05), Wr.endY, az));   // ソケットの舌(U字の金具に通る)
  }
  // 牽引ワイヤー(1本。写真Dを拡大して道筋を追った): 左上の金具から格子の前へ下り、中央を右上へ抜けて右の横長の輪を
  // 右回りに回り、下を通って左の縦長の輪を回り、中央を右下へ横切って(さっきの線と交差して)右上の金具へ。
  // 横倒しの8の字。座標は背面から見た左右(vx: 右が +)で持ち、戦車の X = -vx に直す
  const Wr = Rr.wire;
  const rope = new THREE.MeshStandardMaterial({ map: ropeTexture(), roughness: 0.75, metalness: 0.3 });
  rope.map.repeat.set(120, 1);
  const zb = Rr.z - 0.09;
  const WP = (vx, y, z) => new THREE.Vector3(-vx, y, z);
  const zo = Math.min(Rr.duct.z, Rr.z - Rr.topBox.over) - 0.04;   // ダクトとひさしの外側を通る
  const sd = new THREE.Vector3(-0.84, -0.5, -0.2).normalize().multiplyScalar(Wr.socket.len + 0.01);   // ソケットの先(左。右は x を反転)
  const tipL = new THREE.Vector3(Wr.endX - 0.06 + sd.x, Wr.endY + sd.y, Wr.endZ - 0.1 + sd.z);
  const pts = [tipL.clone(), new THREE.Vector3(tipL.x - 0.12, tipL.y - 0.08, zo), WP(-(Wr.endX - 0.55), Rr.grillY + 0.18, zo)];
  Wr.path.forEach(([vx, dy], i) => pts.push(WP(vx, Rr.grillY + dy, zb - 0.02 - 0.025 * (1 + Math.sin(i * 0.9)))));   // 交差で前後にずらす
  pts.push(WP(Wr.endX - 0.55, Rr.grillY + 0.18, zo), new THREE.Vector3(-(tipL.x - 0.12), tipL.y - 0.08, zo), new THREE.Vector3(-tipL.x, tipL.y, tipL.z));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 260, Wr.r, 7, false), rope));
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
  { // 前の板の横の継ぎ目とボルト列(写真A)
    const Sm = H.frontSeams, ta = H.lowerFrontAngle, zon = (y) => 3.3 + (y - 0.5) * Math.tan(ta) + 0.035;
    for (const y of Sm.y) {
      dark.push(box(Sm.x * 2, 0.012, 0.01, 0, y, zon(y), -ta));
      boltRow(olive, [-Sm.x + 0.05, y + 0.035, zon(y + 0.035) + 0.005], [Sm.x - 0.05, y + 0.035, zon(y + 0.035) + 0.005], Sm.bolts, 'z', 0.016);
    }
  }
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
  const add = (list, m, name) => { if (!list.length) return null; const mesh = new THREE.Mesh(mergeGeometries(list.map((x) => x.index ? x.toNonIndexed() : x)), m); mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; };
  add(camo, mats.camo, 'hull-camo');
  add(gray, mats.gray, 'hull-gray');
  add(dark, mats.dark, 'hull-dark');
  add(olive, mats.olive, 'hull-olive');
  add(grillGeo, mats.grill, 'hull-grill');
  add(glassGeo, mats.glass, 'hull-headlight');
  add(lensGeo, mats.glass, 'hull-lamp-lens');
  add(glowGeo, glowMat, 'hull-lights-white');
  g.add(new THREE.Mesh(mergeGeometries(lampGeo.map((x) => x.index ? x.toNonIndexed() : x)), lampMat));
  g.add(new THREE.Mesh(mergeGeometries(redGeo.map((x) => x.index ? x.toNonIndexed() : x)), redLens));
  return { group: g, mats };
}
