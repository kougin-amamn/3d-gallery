// 部品ごとの作り込み 2〜5: フレーム、エンジン(ラジエーター・ホース)、排気管とマフラー、スイングアーム・ショック・足まわり。
// 位置は写真S(真横)の面の交点で測った値(設計書 docs/design/bike.md「部品」の表)。座標: 前 +Z、左 +X、上 +Y。
import * as THREE from 'three';
import { V, rod, cone, tube, rbox, helix, sideShape, disk } from './shapes.js';

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function makePartMaterials() {
  const radTex = canvasTex(512, 512, (g, w, h) => {   // ラジエーターの芯: 細い縦のひれと横の管
    g.fillStyle = '#0c0d0e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2c2f'; for (let x = 0; x < w; x += 6) g.fillRect(x, 0, 2, h);
    g.fillStyle = '#17181a'; for (let y = 0; y < h; y += 28) g.fillRect(0, y, w, 7);
  });
  const triTex = canvasTex(256, 256, (g, w) => {   // クラッチのふたの浮き出た三角(凹凸に使う)
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#c8c8c8'; g.beginPath(); g.moveTo(w * 0.28, w * 0.62); g.lineTo(w * 0.78, w * 0.62); g.lineTo(w * 0.53, w * 0.38); g.closePath(); g.fill();
    g.strokeStyle = '#a0a0a0'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, w / 2, w * 0.44, 0, 7); g.stroke();
  }, false);
  return {
    radiator: new THREE.MeshStandardMaterial({ name: 'radiator', map: radTex, metalness: 0.5, roughness: 0.6 }),
    clutch: new THREE.MeshStandardMaterial({ name: 'clutchCover', color: '#3a3d41', metalness: 0.5, roughness: 0.45, bumpMap: triTex, bumpScale: 3 }),
    fin: new THREE.MeshStandardMaterial({ name: 'fin', color: '#6d7075', metalness: 0.8, roughness: 0.35 }),
    cast: new THREE.MeshStandardMaterial({ name: 'cast', color: '#2c2e31', metalness: 0.4, roughness: 0.62 }),
    hose: new THREE.MeshStandardMaterial({ name: 'hose', color: '#121314', roughness: 0.7 }),
    badge: new THREE.MeshStandardMaterial({ name: 'badge', color: '#c8102e', metalness: 0.3, roughness: 0.35 }),
    bolt: new THREE.MeshStandardMaterial({ name: 'boltHead', color: '#8e9297', metalness: 1, roughness: 0.32 }),
  };
}

const bolt = (at, n, r = 0.006) => disk(r, 0.006, at, n, 6);   // 六角のボルトの頭

// ---------- フレーム(黒い鋼管のトレリス) ----------
export function buildFrame(B, M, cfg, top, axis) {
  const F = cfg.frame, R = F.r;
  const P = (k, s) => { const p = F.nodes[k]; return [s * p[0], p[1], p[2]]; };
  const headBot = top.clone().addScaledVector(axis, 0.2);
  B.add(M.frame, rod(top.clone().addScaledVector(axis, -0.02).toArray(), headBot.toArray(), 0.034, 24));   // ハンドルの軸の筒
  for (const s of [1, -1]) {
    // タンクの下の上の管(頭から後ろへ)
    B.add(M.frame, tube([[s * 0.03, top.y - 0.05, top.z + 0.02], P('U1', s), P('U2', s), P('D', s)], R, 40, 10));
    // 頭の下から前の低い所へ、そこから水平の管
    B.add(M.frame, tube([[s * 0.03, headBot.y + 0.02, headBot.z - 0.01], P('C', s)], R, 16, 10));
    for (const [a, b] of F.links) B.add(M.frame, rod(P(a, s), P(b, s), R, 16));
    // 後ろの管(シートの下)と、ピボットからショックの上へ上がる支え
    B.add(M.frame, tube([P('D', s), P('S1', s), P('S2', s), P('S3', s)], R * 0.9, 40, 10));
    B.add(M.frame, tube([P('F', s), P('K', s), P('S2', s)], R * 0.9, 24, 10));
    // 継ぎ目の玉(溶接の盛り上がり)と、エンジンを吊るボルト
    for (const k of ['C', 'D', 'E', 'G', 'H']) B.add(M.frame, new THREE.SphereGeometry(R * 1.25, 14, 10).translate(...P(k, s)));
    for (const k of ['G', 'H', 'E']) { B.add(M.frame, rbox(0.012, 0.05, 0.05, ...P(k, s), 0.006)); B.add(M.bolt, bolt([P(k, s)[0] + s * 0.008, P(k, s)[1], P(k, s)[2]], [s, 0, 0], 0.009)); }
    // ピボットの板(三角)とピボットの軸のふた
    const pv = F.nodes.F;
    B.add(M.cast, sideShape([[pv[2] + 0.07, pv[1] + 0.09], [pv[2] + 0.06, pv[1] - 0.07], [pv[2] - 0.06, pv[1] - 0.06], [pv[2] - 0.07, pv[1] + 0.03], [pv[2] - 0.02, pv[1] + 0.12]], s * (pv[0] + 0.012), 0.012, 0.004));
    B.add(M.bolt, disk(0.016, 0.012, [s * (pv[0] + 0.024), pv[1], pv[2]], [s, 0, 0], 20));
  }
  // 左右をつなぐ横の管
  for (const k of F.cross) { const p = F.nodes[k]; B.add(M.frame, rod([-p[0], p[1], p[2]], [p[0], p[1], p[2]], R * 0.85, 12)); }
  return headBot;
}

// ---------- エンジン(並列2気筒)・ラジエーター・ホース ----------
export function buildEngine(B, M, cfg) {
  const E = cfg.engine;
  // クランクケース: 横から見た形を押し出す(角は丸く)
  B.add(M.cast, sideShape(E.case, 0, E.caseW, 0.02));
  // 合わせ目の線と下の油の皿
  B.add(M.engine, rbox(E.caseW - 0.05, 0.04, 0.34, 0, 0.245, 0.06, 0.012));
  // シリンダー(少し前へ傾く)、ヘッド、ヘッドのふた
  const tilt = THREE.MathUtils.degToRad(E.tiltDeg), C = E.cyl;
  const tiltG = (g, z, y) => g.rotateX(tilt).translate(0, y, z);
  B.add(M.engine, tiltG(rbox(C.w, C.h, C.d, 0, 0, 0, 0.018), C.z, C.y));
  for (let i = 0; i < 9; i++) B.add(M.fin, tiltG(rbox(C.w + 0.016, 0.005, C.d + 0.016, 0, -C.h / 2 + 0.012 + i * (C.h - 0.02) / 8, 0, 0.0025), C.z, C.y));   // 冷却のひれ(縁が明るい)
  const Hd = E.head;
  B.add(M.cast, tiltG(rbox(Hd.w, Hd.h, Hd.d, 0, 0, 0, 0.02), Hd.z, Hd.y));
  B.add(M.cover, tiltG(rbox(Hd.w - 0.02, 0.035, Hd.d - 0.02, 0, 0, 0, 0.014), Hd.z - 0.005, Hd.y + Hd.h / 2 + 0.012));
  for (const x of [-0.11, -0.04, 0.04, 0.11]) for (const dz of [-0.07, 0.07]) B.add(M.bolt, disk(0.006, 0.005, [x, Hd.y + Hd.h / 2 + 0.03, Hd.z + dz], [0, 1, 0], 6));
  // 吸気(シリンダーの後ろ、タンクの下)とスターター
  B.add(M.engine, rbox(0.24, 0.13, 0.14, 0, 0.62, -0.03, 0.03));
  B.add(M.cover, rod([-0.1, 0.5, -0.06], [0.06, 0.5, -0.06], 0.035, 20));
  // 右: クラッチのふた(浮き出た三角とボルトの輪)
  const Cl = E.clutch;
  { const g = new THREE.CylinderGeometry(Cl.r * 0.92, Cl.r, 0.03, 64, 1).rotateZ(Math.PI / 2).translate(-E.caseW / 2 - 0.015, Cl.y, Cl.z);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + (p.getZ(i) - Cl.z) / (2 * Cl.r), 0.5 + (p.getY(i) - Cl.y) / (2 * Cl.r));
    B.add(M.clutch, g); }
  B.add(M.cover, new THREE.SphereGeometry(Cl.r * 0.75, 40, 12, 0, Math.PI * 2, 0, 0.5).rotateZ(Math.PI / 2).scale(0.25, 1, 1).translate(-E.caseW / 2 - 0.03, Cl.y, Cl.z));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; B.add(M.bolt, disk(0.0055, 0.006, [-E.caseW / 2 - 0.032, Cl.y + Math.sin(a) * Cl.r * 0.96, Cl.z + Math.cos(a) * Cl.r * 0.96], [-1, 0, 0], 6)); }
  // 左: 発電機のふたとスプロケットのふた
  const Gn = E.gen;
  B.add(M.cover, new THREE.CylinderGeometry(Gn.r * 0.9, Gn.r, 0.035, 56).rotateZ(Math.PI / 2).translate(E.caseW / 2 + 0.017, Gn.y, Gn.z));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; B.add(M.bolt, disk(0.005, 0.006, [E.caseW / 2 + 0.036, Gn.y + Math.sin(a) * Gn.r * 0.93, Gn.z + Math.cos(a) * Gn.r * 0.93], [1, 0, 0], 6)); }
  B.add(M.cast, sideShape([[-0.08, 0.30], [-0.16, 0.33], [-0.18, 0.43], [-0.1, 0.46], [-0.04, 0.42]], E.caseW / 2 + 0.01, 0.025, 0.006));
  // 前: オイルフィルターと水のポンプ
  B.add(M.dark, rod([-0.07, 0.3, E.filterZ - 0.03], [-0.07, 0.3, E.filterZ + 0.05], 0.034, 28));
  B.add(M.cover, rod([0.11, 0.33, 0.22], [0.16, 0.33, 0.22], 0.04, 28));
  // ラジエーター: 芯・枠・左右の覆い(赤い印)
  const Rd = cfg.radiator, rt = THREE.MathUtils.degToRad(Rd.tiltDeg);
  const core = new THREE.PlaneGeometry(Rd.w, Rd.h).rotateX(-rt).translate(0, Rd.top - Rd.h / 2, Rd.z + 0.022);
  B.add(M.radiator, core);
  B.add(M.engine, rbox(Rd.w + 0.03, Rd.h + 0.03, 0.04, 0, 0, 0, 0.008).rotateX(-rt).translate(0, Rd.top - Rd.h / 2, Rd.z));
  for (const s of [1, -1]) {
    B.add(M.paint, sideShape(Rd.shroud, s * (Rd.w / 2 + 0.03), 0.012, 0.004));
    B.add(M.badge, disk(0.012, 0.004, [s * (Rd.w / 2 + 0.04), Rd.shroud[0][1] - 0.04, Rd.shroud[1][0] - 0.04], [s, 0, 0], 20));
    B.add(M.bolt, disk(0.006, 0.006, [s * (Rd.w / 2 + 0.038), Rd.shroud[0][1] - 0.12, Rd.shroud[0][0] + 0.03], [s, 0, 0], 6));
  }
  // ホース: ラジエーターの上からヘッドへ、下から水のポンプへ
  B.add(M.hose, tube([[0.1, Rd.top - 0.03, Rd.z - 0.02], [0.1, Rd.top - 0.02, Rd.z - 0.08], [0.07, Hd.y + 0.01, Hd.z + Hd.d / 2 - 0.01]], 0.014, 20, 10));
  B.add(M.hose, tube([[-0.11, Rd.top - Rd.h + 0.02, Rd.z - 0.02], [-0.12, 0.42, Rd.z - 0.08], [0.0, 0.36, 0.26], [0.12, 0.34, 0.22]], 0.014, 24, 10));
  // ギアのペダルの軸(左)
  B.add(M.alloy, rod([E.caseW / 2, 0.33, -0.13], [E.caseW / 2 + 0.06, 0.33, -0.13], 0.008, 10));
}

// ---------- 排気管(2本)・集合部・マフラー ----------
export function buildExhaust(B, M, cfg) {
  const X = cfg.exhaust;
  for (const s of [1, -1]) B.add(M.header, tube(X.header.map(([x, y, z]) => [s * x, y, z]), X.r, 64, 12));
  // 集合部(エンジンの下の箱)
  const Cb = X.box;
  B.add(M.header, rbox(Cb.w, Cb.h, Cb.d, 0, Cb.y, Cb.z, 0.035));
  for (let i = 0; i < 3; i++) B.add(M.header, rbox(Cb.w + 0.004, 0.004, 0.006, 0, Cb.y - 0.01 + i * 0.012, Cb.z + Cb.d / 2 - 0.03 - i * 0.05, 0.002));
  B.add(M.header, tube(X.link, X.r * 1.2, 40, 12));
  // マフラー: 前の銀の覆い(ボルト2つ)、黒い胴、後ろの斜めに切れた銀の端
  const Mu = cfg.muffler, mf = V(Mu.from), mt = V(Mu.to), dir = mt.clone().sub(mf).normalize(), mc = mf.clone().lerp(mt, Mu.coverTo);
  B.add(M.mufflerCover, cone(mf.toArray(), mc.toArray(), Mu.r * 0.78, Mu.r * 1.03, 48));
  B.add(M.muffler, cone(mc.toArray(), mt.toArray(), Mu.r * 1.03, Mu.r * 1.0, 48));
  // 端: 斜めの切り口(下が後ろへ出る)
  const capL = 0.05, cap = new THREE.CylinderGeometry(Mu.r * 1.0, Mu.r * 1.0, capL, 48, 4, false);
  { const p = cap.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0) p.setY(i, y - p.getZ(i) * 0.35); } cap.computeVertexNormals(); }
  cap.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  { const c = mt.clone().addScaledVector(dir, capL / 2); cap.translate(c.x, c.y, c.z); }
  B.add(M.mufflerCover, cap);
  const outP = mt.clone().addScaledVector(dir, capL + 0.002);
  B.add(M.dark, disk(Mu.r * 0.4, 0.01, outP.toArray(), dir.toArray(), 28));
  for (const k of [0.25, 0.7]) { const p = mf.clone().lerp(mc, k); B.add(M.bolt, disk(0.008, 0.006, [p.x - Mu.r * 1.02, p.y + 0.012, p.z], [-1, 0.2, 0], 6)); }
  B.add(M.mufflerCover, rbox(0.03, 0.04, 0.12, mc.x + 0.06, mc.y + 0.06, mc.z + 0.05, 0.01));   // 吊り金具
}

// ---------- スイングアーム・ショック・チェーン・足をのせる所 ----------
export function buildRear(B, M, cfg) {
  const pv = cfg.frame.nodes.F, Wr = cfg.wheels.rear, ay = cfg.wheels.axleY, Sw = cfg.swingarm;
  for (const s of [1, -1]) {
    // 箱形の腕: 付け根が高く、車軸へ細くなる
    const a = new THREE.Vector3(s * Sw.x, pv[1], pv[2]), b = new THREE.Vector3(s * Sw.x, ay, Wr.z + 0.02);
    const len = a.distanceTo(b), dir = b.clone().sub(a).normalize();
    const arm = rbox(Sw.w, 1, len, 0, 0, 0, 0.008);
    { const p = arm.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getZ(i) / len) + 0.5; p.setY(i, p.getY(i) * (Sw.h1 * t + Sw.h0 * (1 - t))); } arm.computeVertexNormals(); }
    arm.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    B.add(M.frame, arm);
    B.add(M.cast, rbox(Sw.w + 0.01, 0.035, 0.05, s * Sw.x, ay, Wr.z + 0.01, 0.006));   // チェーンの張りを調べる金具
    // ショック: 上の目・上のふた・ばね・胴・下の目
    const S = cfg.shock, top = [s * S.x, S.top[1], S.top[0]], bot = [s * S.x, S.bot[1], S.bot[0]];
    const T = V(top), Bt = V(bot), d = T.clone().sub(Bt).normalize();
    B.add(M.frame, rod(Bt.toArray(), T.toArray(), 0.011, 16));
    B.add(M.frame, cone(Bt.clone().addScaledVector(d, 0.03).toArray(), Bt.clone().addScaledVector(d, 0.13).toArray(), 0.02, 0.02, 20));
    B.add(M.frame, cone(T.clone().addScaledVector(d, -0.05).toArray(), T.clone().addScaledVector(d, -0.01).toArray(), 0.028, 0.026, 20));
    { const h = helix([0, 0, 0], [0, T.distanceTo(Bt) - 0.18, 0], 0.024, 10, 0.0055);
      h.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); const p0 = Bt.clone().addScaledVector(d, 0.12); h.translate(p0.x, p0.y, p0.z); B.add(M.spring, h); }
    B.add(M.alloy, cone(Bt.clone().addScaledVector(d, 0.11).toArray(), Bt.clone().addScaledVector(d, 0.125).toArray(), 0.03, 0.03, 20));   // 強さを変える輪
    for (const p of [T, Bt]) B.add(M.frame, new THREE.CylinderGeometry(0.016, 0.016, 0.03, 16).rotateZ(Math.PI / 2).translate(p.x, p.y, p.z));
    // 足をのせる所: 台の板(かかとよけ)・ゴムの足場・後ろの人の足場
    const Pg = cfg.peg;
    B.add(M.cast, sideShape(Pg.plate, s * 0.13, 0.012, 0.004));
    B.add(M.rubber, rod([s * 0.14, Pg.y, Pg.z], [s * Pg.x, Pg.y, Pg.z], 0.017, 20));
    for (let i = 0; i < 5; i++) B.add(M.rubber, rbox(0.01, 0.006, 0.03, s * (0.16 + i * 0.022), Pg.y + 0.016, Pg.z, 0.002));
    B.add(M.cast, rbox(0.02, 0.1, 0.04, s * 0.15, Pg.pillion[1] + 0.04, Pg.pillion[2], 0.008));
    B.add(M.rubber, rod([s * 0.16, Pg.pillion[1], Pg.pillion[2]], [s * 0.24, Pg.pillion[1], Pg.pillion[2]], 0.012, 16));
  }
  B.add(M.frame, rod([-Sw.x, pv[1] - 0.01, Sw.braceZ], [Sw.x, pv[1] - 0.04, Sw.braceZ], 0.016, 12));   // 腕をつなぐ横の管
  const Pg = cfg.peg;
  // ブレーキペダル(右)とギアのペダル(左)
  B.add(M.cast, tube([[-0.15, Pg.y - 0.01, Pg.z + 0.03], [-0.18, Pg.y - 0.015, Pg.z + 0.15], [-0.19, Pg.y + 0.01, Pg.z + 0.26]], 0.009, 16, 8));
  B.add(M.rubber, rod([-0.19, Pg.y + 0.01, Pg.z + 0.26], [-0.23, Pg.y + 0.01, Pg.z + 0.27], 0.012, 12));
  B.add(M.cast, tube([[0.21, 0.33, -0.13], [0.19, Pg.y + 0.04, Pg.z + 0.12], [0.19, Pg.y + 0.07, Pg.z + 0.25]], 0.008, 16, 8));
  B.add(M.rubber, rod([0.19, Pg.y + 0.07, Pg.z + 0.25], [0.23, Pg.y + 0.07, Pg.z + 0.25], 0.011, 12));
  // チェーン(左): 前のスプロケット → 後ろ。上にチェーンのカバー
  const cx = Sw.x - 0.005, f = [cx, 0.36, -0.13], rf = 0.045, rr = 0.112;
  const pts = [[cx, f[1] + rf, f[2]], [cx, ay + rr, Wr.z + 0.02], [cx, ay + rr * 0.7, Wr.z - rr * 0.75], [cx, ay - rr * 0.7, Wr.z - rr * 0.75], [cx, ay - rr, Wr.z + 0.02], [cx, f[1] - rf, f[2]], [cx, f[1], f[2] + rf]];
  B.add(M.dark, tube(pts, 0.007, 120, 6, true));
  B.add(M.cast, rbox(0.03, 0.012, 0.36, cx + 0.005, (f[1] + ay) / 2 + rr + 0.02, (f[2] + Wr.z) / 2 - 0.02, 0.004).rotateX(0));
}
