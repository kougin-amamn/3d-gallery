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
    g.fillStyle = '#08090a'; g.fillRect(0, 0, w, h);   // v0.39(点検2回目): 前から真っ黒の板に見えたので、ひれの明るさの差を上げ、細かい格子に
    for (let y = 0; y < h; y += 4) { g.fillStyle = (y / 4) % 2 ? '#3b3e43' : '#2a2d31'; g.fillRect(0, y, w, 1.5); }   // 波のひれ(横の細い線)
    g.fillStyle = '#55595f'; for (let x = 0; x < w; x += 22) g.fillRect(x, 0, 5, h);   // 縦の管
    g.fillStyle = 'rgba(0,0,0,0.45)'; for (let x = 0; x < w; x += 22) g.fillRect(x + 5, 0, 2, h);   // 管の影
  });
  const triTex = canvasTex(256, 256, (g, w) => {   // クラッチのふたの浮き出た印(写真S): 上の後ろから下の前へ下りる稜線と、下で後ろへ向く楔
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, w);
    g.strokeStyle = '#c8c8c8'; g.lineWidth = 10; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w * 0.3, w * 0.02); g.lineTo(w * 0.6, w * 0.72); g.stroke();
    g.fillStyle = '#c8c8c8'; g.beginPath(); g.moveTo(w * 0.64, w * 0.69); g.lineTo(w * 0.64, w * 0.78); g.lineTo(w * 0.28, w * 0.76); g.closePath(); g.fill();
  }, false);
  return {
    radiator: new THREE.MeshStandardMaterial({ name: 'radiator', map: radTex, bumpMap: radTex, bumpScale: 1.5, metalness: 0.6, roughness: 0.5 }),
    clutch: new THREE.MeshStandardMaterial({ name: 'clutchCover', color: '#505358', metalness: 0.2, roughness: 0.48 }),
    matte: new THREE.MeshStandardMaterial({ name: 'matte', color: '#3c3f43', metalness: 0.25, roughness: 0.72 }),
    fin: new THREE.MeshStandardMaterial({ name: 'fin', color: '#6d7075', metalness: 0.8, roughness: 0.35 }),
    cast: new THREE.MeshStandardMaterial({ name: 'cast', color: '#2b2d31', metalness: 0.25, roughness: 0.55 }),
    hose: new THREE.MeshStandardMaterial({ name: 'hose', color: '#121314', roughness: 0.7 }),
    badgeWhite: new THREE.MeshStandardMaterial({ name: 'badgeWhite', color: '#f2f2f0', roughness: 0.3 }),
    badge: new THREE.MeshStandardMaterial({ name: 'badge', color: '#c8102e', metalness: 0.3, roughness: 0.35 }),
    bolt: new THREE.MeshStandardMaterial({ name: 'boltHead', color: '#8e9297', metalness: 1, roughness: 0.32 }),
  };
}

const bolt = (at, n, r = 0.006) => disk(r, 0.006, at, n, 6);   // 六角のボルトの頭

// ---------- フレーム(黒い鋼管のトレリス) ----------
// 構成表 cfg.frameParts(設計書「中間の設計: フレーム」)の番号どおりに作る。表に無い形は足さない。
export function buildFrame(B, M, cfg, top, axis) {
  const FP = cfg.frameParts, R = FP.r;
  const headBot = top.clone().addScaledVector(axis, 0.2);
  B.add(M.frame, rod(top.clone().addScaledVector(axis, -0.02).toArray(), headBot.toArray(), 0.026, 24));   // ハンドルの軸の筒
  const side = (p, s) => [s * p[0], p[1], p[2]];
  for (const s of [1, -1]) {
    for (const t of FP.tubes) {
      const pts = t.pts.map((p) => side(p, s));
      B.add(M.frame, pts.length > 2 ? tube(pts, R, 12 * pts.length, 10) : rod(pts[0], pts[1], R, 16));
      for (const p of [pts[0], pts[pts.length - 1]]) B.add(M.frame, new THREE.SphereGeometry(R * 1.15, 12, 8).translate(...p));   // 継ぎ目
    }
    for (const P of FP.plates) {   // 板: 横から見た形を、表の x に厚み 0.012 で
      const mat = P.id === 'P01' || P.id === 'P02' ? M.cast : M.matte;
      const holes = P.hole ? [new THREE.Path(P.hole.map(([z, y]) => new THREE.Vector2(z, y)))] : [];
      B.add(mat, sideShape(P.zy, s * P.x, 0.012, 0.003, holes));
    }
    for (const b of FP.bolts) B.add(M.bolt, bolt([s * (b.p[0] + 0.01), b.p[1], b.p[2]], [s, 0, 0], 0.008));
  }
  for (const X of FP.cross) {   // 左右をつなぐ横の管(推定)
    const x = 0.14; B.add(M.frame, rod([-x, X.y, X.z], [x, X.y, X.z], R * 0.85, 12));
  }
  return headBot;
}

// ---------- エンジン(並列2気筒)・ラジエーター・ホース ----------
export function buildEngine(B, M, cfg) {
  const E = cfg.engine, hw = E.caseW / 2;
  // クランクケース: 横から見た形を押し出す(角は丸く)。合わせ目の細い帯
  // クランクケース: 上は細く(写真S 明暗強調: クラッチのふたの上は奥まり、電気の箱や線が見える)、下だけ全幅
  const caseOutline = new THREE.CatmullRomCurve3(E.case.map(([z, y]) => new THREE.Vector3(z, y, 0)), true, 'catmullrom', 0.2).getPoints(80).map((v) => [v.x, v.y]);
  B.add(M.cast, sideShape(caseOutline, 0, E.caseUpperW, 0.02));
  B.add(M.cast, sideShape(caseOutline.map(([z, y]) => [z, Math.min(y, E.caseLowerTop)]), 0, E.caseW, 0.02));
  B.add(M.engine, sideShape(E.case.map(([z, y]) => [z * 1.01, y - 0.004]), 0, 0.006, 0));
  // シリンダーとヘッド(写真S 8倍): 水冷なのでひれは無い。なめらかなシリンダーと縦の柱、台形の鋳物のヘッド、銀の帯のあるふた
  const T = E.top, Cy = T.cyl;
  B.add(M.cast, rbox(Cy.w, Cy.y1 - Cy.y0, Cy.z1 - Cy.z0, 0, (Cy.y0 + Cy.y1) / 2, (Cy.z0 + Cy.z1) / 2, 0.012));
  { const CD = E.detail.cyl;   // 写真S 10倍: 左右の角ばった柱(上に頭)と、その間の暗い凹み
    for (const s of [1, -1]) {
      for (const [[za, ya], [zb, yb]] of CD.posts) {
        B.add(M.cast, rbox(0.016, ya - yb, zb - za, s * (Cy.w / 2 + 0.02), (ya + yb) / 2, (za + zb) / 2, 0.004));
        B.add(M.cast, rbox(0.022, 0.014, zb - za + 0.006, s * (Cy.w / 2 + 0.024), ya - 0.004, (za + zb) / 2, 0.004));
      }
      const [[ra, rya], [rb, ryb]] = CD.recess;
      B.add(M.dark, rbox(0.004, rya - ryb, rb - ra, s * (Cy.w / 2 + 0.001), (rya + ryb) / 2, (ra + rb) / 2, 0.0015));
      for (let i = 1; i < 4; i++) B.add(M.cast, rbox(0.006, 0.003, rb - ra, s * (Cy.w / 2 + 0.002), ryb + (rya - ryb) * i / 4, (ra + rb) / 2, 0.001));
    } }
  for (const yy of [Cy.y1, Cy.y0 + 0.004]) B.add(M.cast, rbox(Cy.w + 0.012, 0.008, Cy.z1 - Cy.z0 + 0.012, 0, yy, (Cy.z0 + Cy.z1) / 2, 0.003));   // 合わせ目の段(写真S: シリンダーの上下に横の線)
  B.add(M.cast, sideShape(T.side, 0, T.w, 0.008));
  const Cv = T.cover;
  B.add(M.cover, rbox(T.w - 0.01, Cv.y1 - Cv.y0, Cv.z1 - Cv.z0, 0, (Cv.y0 + Cv.y1) / 2, (Cv.z0 + Cv.z1) / 2, 0.02));
  for (const s of [1, -1]) B.add(M.cast, rbox(0.006, 0.03, (Cv.z1 - Cv.z0) * 0.55, s * (T.w / 2 - 0.003), (Cv.y0 + Cv.y1) / 2 + 0.004, (Cv.z0 + Cv.z1) / 2 + 0.02, 0.003));
  for (const x of [-0.08, 0.0, 0.08]) for (const z of [Cv.z0 + 0.015, Cv.z1 - 0.015]) B.add(M.bolt, disk(0.005, 0.005, [x, Cv.y1 + 0.002, z], [0, 1, 0], 6));
  for (const x of [-0.05, 0.05]) B.add(M.dark, rbox(0.03, 0.035, 0.03, x, T.coils.y + 0.01, T.coils.z - 0.03, 0.008));   // 点火の筒の頭
  const Hd = { y: (Cv.y0 + Cv.y1) / 2, z: (Cv.z0 + Cv.z1) / 2, d: Cv.z1 - Cv.z0 };
  // 吸気(シリンダーの後ろ)とスターター
  B.add(M.dark, rbox(0.2, 0.1, 0.1, 0, 0.6, 0.03, 0.025));   // 吸気(フレームの奥で暗い)
  B.add(M.cover, rod([-0.09, 0.5, -0.07], [0.05, 0.5, -0.07], 0.032, 20));
  // 右: クラッチのふた(写真S 7倍、cfg.engine.detail)。外の涙形の台 → 内側の丸い膨らみ → 縦の稜線と右へ向く楔 → まわりのボルト
  const D = E.detail;
  const smooth = (pts, n = 96) => new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(z, y, 0)), true, 'centripetal').getPoints(n).map((v) => [v.x, v.y]);
  B.add(M.cast, sideShape(smooth(D.housing), -hw - 0.01, 0.02, 0.012, [], 6));   // 縁は丸く(写真S: なめらかな丸み)
  { const Dm = D.dome, prof = [[0, 0.03], [Dm.r * 0.55, 0.028], [Dm.r * 0.82, 0.02], [Dm.r * 0.9, 0.013], [Dm.r * 0.91, 0.007], [Dm.r * 0.95, 0.006], [Dm.r * 0.96, 0.012], [Dm.r, 0.012], [Dm.r * 1.001, 0]].map(([r, y]) => new THREE.Vector2(r, y));   // v0.41: 縁に段と溝(写真S: 暗い段の輪)
    B.add(M.clutch, new THREE.LatheGeometry(prof, 72).rotateZ(Math.PI / 2).translate(-hw - 0.034, Dm.y, Dm.z)); }
  { const [p, q] = D.ridge; B.add(M.cast, cone([-hw - 0.066, q[1], q[0]], [-hw - 0.066, p[1], p[0]], 0.004, 0.0075, 12)); }   // v0.41: 上ほど太い稜線(幅 約1.2cm)
  B.add(M.cast, sideShape(D.wedge, -hw - 0.076, 0.014, 0.003));   // v0.41: 楔に厚み
  for (const [z, y] of D.bolts) { B.add(M.bolt, disk(0.0065, 0.008, [-hw - 0.026, y, z], [-1, 0, 0], 6)); B.add(M.bolt, new THREE.SphereGeometry(0.0045, 10, 6).translate(-hw - 0.031, y, z)); }
  // ヘッドの横: 丸い台と稜線、上のふたの銀の帯
  { const [rz, ry] = D.headRing, x = -E.top.w / 2 - 0.006;
    B.add(M.cast, new THREE.TorusGeometry(0.011, 0.0035, 8, 28).rotateY(Math.PI / 2).translate(x, ry, rz));
    for (const [p, q] of D.headRibs) B.add(M.cast, rod([x, p[1], p[0]], [x, q[1], q[0]], 0.003, 8));
    const [h0, h1] = D.headBand; B.add(M.fin, rbox(0.006, 0.014, h1[0] - h0[0], -E.top.w / 2 + 0.002, (h0[1] + h1[1]) / 2, (h0[0] + h1[0]) / 2, 0.003).rotateX(0)); }
  // 右の下: 油を入れるふたとのぞき窓、水のポンプへの銀の管
  // クラッチのふたの下(写真S を明暗強調して見えた物、engine.detail.under): 銀の油のふた(溝)、暗い丸い膨らみ、ボルト、後ろのブレーキの筒、ペダルへの棒
  { const Fc = E.fillerCap, Wn = E.window, U = E.detail.under;
    B.add(M.mufflerCover, new THREE.CylinderGeometry(Fc.r, Fc.r, 0.014, 28).rotateZ(Math.PI / 2).translate(-hw - 0.036, Fc.y, Fc.z));   // v0.41: クラッチのふたの台より外へ(埋もれていた)
    B.add(M.dark, rbox(0.004, Fc.r * 1.4, 0.004, -hw - 0.044, Fc.y, Fc.z, 0.001));
    B.add(M.cast, new THREE.SphereGeometry(Wn.r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(Math.PI / 2).scale(0.5, 1, 1).translate(-hw - 0.03, Wn.y, Wn.z));
    B.add(M.cover, new THREE.CircleGeometry(Wn.r * 0.72, 28).rotateY(-Math.PI / 2).translate(-hw - 0.043, Wn.y, Wn.z));   // v0.42: のぞき窓は明るい灰色の円盤に暗い輪(写真S)
    for (const [z, y] of U.bolts) B.add(M.bolt, new THREE.SphereGeometry(0.0055, 10, 6).translate(-hw - 0.012, y, z));
    const [m0, m1] = U.rearMC; B.add(M.mufflerCover, rod([-hw - 0.03, m0[1], m0[0]], [-hw - 0.03, m1[1], m1[0]], 0.007, 14));
    const [l0, l1] = U.link; B.add(M.cast, rod([-hw - 0.035, l0[1], l0[0]], [-hw - 0.035, l1[1], l1[0]], 0.005, 8)); }
  // 右の前の下(写真S 7倍、engine.detail.frontLow): 曲がった銀の管 → 水のポンプ(丸いふた・ボルト5)、上の継ぎ手の台とボルト
  { const FL = D.frontLow, P = E.pump;
    B.add(M.mufflerCover, tube(FL.pipe, FL.pipeR || 0.014, 24, 14));   // 写真: 太い銀の管(直径 約 25 mm)
    B.add(M.cast, new THREE.CylinderGeometry(P.r, P.r * 1.05, 0.03, 40).rotateZ(Math.PI / 2).translate(-hw + 0.002, P.y, P.z));
    for (const [z, y] of FL.pumpBolts) B.add(M.bolt, new THREE.SphereGeometry(0.0055, 10, 6).translate(-hw - 0.016, y, z));
    B.add(M.cast, sideShape(FL.block, -hw - 0.012, 0.03, 0.005));
    B.add(M.bolt, new THREE.SphereGeometry(0.005, 10, 6).translate(-hw - 0.03, FL.blockBolt[1], FL.blockBolt[0]));
    for (const [z, y] of FL.boltsLow) B.add(M.bolt, new THREE.SphereGeometry(0.0045, 10, 6).translate(-hw - 0.006, y, z)); }
  // 明暗強調で見つけた物(engine.detail.round3): フレームの継ぎ目の大きな座金、ポンプの下のボルト、灰色の台、曲がった棒
  { const R3 = D.round3;
    for (const [z, y, rr] of R3.rings) { B.add(M.cast, new THREE.TorusGeometry(rr * 0.75, rr * 0.3, 10, 28).rotateY(Math.PI / 2).translate(-0.165, y, z)); B.add(M.bolt, new THREE.SphereGeometry(rr * 0.35, 10, 6).translate(-0.168, y, z)); }
    for (const [z, y] of R3.bolts) B.add(M.bolt, new THREE.SphereGeometry(0.0055, 10, 6).translate(-hw - 0.03, y, z));
    B.add(M.cast, sideShape(R3.bracket, -hw - 0.03, 0.01, 0.003));
    B.add(M.cast, tube(R3.rod.map(([z, y]) => [-hw - 0.036, y, z]), 0.004, 16, 6)); }
  // 自動で見つけたボルトの頭(写真の明るい丸 → 3D の面へ光線): 面の向きに六角の頭と丸い先
  for (const [x, y, z, nx, ny, nz, rp] of D.autoBolts.list) {
    const r = Math.min(0.0075, Math.max(0.0045, rp * 0.0028)), n = new THREE.Vector3(nx, ny, nz).normalize();
    const p = new THREE.Vector3(x, y, z).addScaledVector(n, 0.003);
    B.add(M.bolt, disk(r, 0.006, p.toArray(), n.toArray(), 6));
    B.add(M.bolt, new THREE.SphereGeometry(r * 0.7, 10, 6).translate(...p.clone().addScaledVector(n, 0.003).toArray()));
  }
  // ピボットの前の大きな鋳物の板(左右。左は写し)
  { const PP = D.pivotPlate;
    for (const s of [1, -1]) { B.add(M.matte, sideShape(PP.poly, s * PP.x, 0.014, 0.005, [], 4)); for (const [z, y] of PP.bolts) B.add(M.bolt, disk(0.008, 0.008, [s * (PP.x + 0.012), y, z], [s, 0, 0], 6)); } }
  // エンジンの前の吊り金具: 中心の輪から2本の腕(溝つき)、もう1つの輪へ(写真S 7倍)。左右(左は写し)
  { const Y = D.mountY, x0 = 0.198;
    for (const s of [1, -1]) {
      const hub = [s * x0, Y.hub[1], Y.hub[0]];
      B.add(M.frame, new THREE.CylinderGeometry(0.02, 0.02, 0.016, 24).rotateZ(Math.PI / 2).translate(...hub));
      B.add(M.bolt, disk(0.007, 0.006, [s * (x0 + 0.009), Y.hub[1], Y.hub[0]], [s, 0, 0], 6));
      for (const [z, y] of Y.arms) {
        const a = new THREE.Vector3(...hub), b = new THREE.Vector3(s * x0, y, z), d = b.clone().sub(a), L = d.length();
        const arm = rbox(0.012, 0.024, L + 0.02, 0, 0, 0, 0.008).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize()));
        const m = a.clone().add(b).multiplyScalar(0.5); B.add(M.frame, arm.translate(m.x, m.y, m.z));
        const sl = rbox(0.004, 0.009, L * 0.6, 0, 0, 0, 0.002).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize()));
        const m2 = a.clone().lerp(b, 0.6); B.add(M.dark, sl.translate(m2.x + s * 0.005, m2.y, m2.z));
      }
      B.add(M.frame, new THREE.TorusGeometry(0.012, 0.005, 8, 20).rotateY(Math.PI / 2).translate(s * x0, Y.ring2[1], Y.ring2[0]));
      B.add(M.frame, rod(hub, [s * x0, Y.ring2[1], Y.ring2[0]], 0.006, 10));
    } }
  // ピボットの下(写真S 7倍、engine.detail.lowRear): 灰色の台、奥の暗い塊(推定)、黒い斜めの腕
  { const LR = D.lowRear;
    B.add(M.matte, sideShape(LR.plate, -0.17, 0.01, 0.003));
    B.add(M.dark, tube(LR.arm.map(([z, y]) => [-0.18, y, z]), 0.007, 16, 8)); }
  { const HF = D.hoseFitting; B.add(M.dark, sideShape(HF.poly, -0.13, 0.03, 0.004)); for (const [z, y] of HF.bolts) B.add(M.bolt, new THREE.SphereGeometry(0.005, 10, 6).translate(-0.15, y, z)); }
  B.add(M.cast, sideShape(D.sump.poly, 0.03, 0.02, 0.006, [], 3));   // エンジンの前の下の鋳物(油の皿の前、推定)
  for (const [z, y, r, bright] of D.pivotRings.list) for (const s of [1, -1]) {
    B.add(M.frame, new THREE.TorusGeometry(r * 0.8, r * 0.28, 10, 32).rotateY(Math.PI / 2).translate(s * 0.168, y, z));
    B.add(bright ? M.bolt : M.dark, new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.01, 6).rotateZ(Math.PI / 2).translate(s * 0.172, y, z));
  }
  // 見えないが写真では暗い物が詰まっている所(推定): 吸気の箱(タンクの下)、シリンダーの後ろの塊
  for (const k of ['airbox', 'behind']) { const h = D.hidden[k]; B.add(M.dark, rbox(h.w, h.y1 - h.y0, h.z1 - h.z0, 0, (h.y0 + h.y1) / 2, (h.z0 + h.z1) / 2, 0.02)); }
  // 左: 発電機のふたとスプロケットのふた(推定)
  const Gn = E.gen;
  for (let i = 0; i < 9; i++) { const yy = Gn.y + Gn.r * 0.7 - i * Gn.r * 0.17, half = Math.sqrt(Math.max(0, Gn.r * Gn.r - (yy - Gn.y) ** 2)) * 0.85;   // 発電機のふたの下の横のひれ(写真 r9、推定)
    B.add(M.cast, rbox(0.01, 0.007, half * 2, hw + 0.034, yy, Gn.z, 0.003)); }   // v0.43: ひれは面全体、暗い鋳物の色(r9・r5)   // v0.40: 面に付ける(2mm 浮いていた)
  B.add(M.cast, new THREE.CylinderGeometry(Gn.r, Gn.r * 0.9, 0.03, 56).rotateZ(Math.PI / 2).translate(hw + 0.015, Gn.y, Gn.z));   // v0.40: 外ほど細く
  { const Pc = E.plainCover; B.add(M.cast, new THREE.CylinderGeometry(Pc.r, Pc.r * 0.92, 0.024, 48).rotateZ(Math.PI / 2).translate(hw + 0.012, Pc.y, Pc.z)); }   // v0.43: クラッチの裏の位置の、ひれの無い丸いふた(写真 r9)
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; B.add(M.bolt, disk(0.005, 0.006, [hw + 0.031, Gn.y + Math.sin(a) * Gn.r * 0.93, Gn.z + Math.cos(a) * Gn.r * 0.93], [1, 0, 0], 6)); }
  { const Sp = D.sprocketCover;   // スプロケットのふた: 外形・すき間(ひれ)・ボルト(推定)
    B.add(M.cast, sideShape(Sp.pts, hw + 0.01, 0.02, 0.005, [], 3));
    for (const [z0, y0, z1, y1] of Sp.slots) B.add(M.dark, tube([[hw + 0.031, y0, z0], [hw + 0.031, y1, z1]], 0.0045, 4, 6));
    for (const [z, y] of Sp.bolts) B.add(M.bolt, disk(0.005, 0.006, [hw + 0.032, y, z], [1, 0, 0], 6)); }
  // ラジエーター(写真S・r12): 上が前へ傾いた芯と枠、下のタンク、左右の厚い覆い(丸い角)、上の前に赤と白の楕円の印
  const Rd = cfg.radiator, rt = THREE.MathUtils.degToRad(Rd.tiltDeg), rc = [0, Rd.top - Rd.h / 2, Rd.z];
  const lean = (g) => g.rotateX(rt).translate(...rc);
  B.add(M.radiator, lean(new THREE.PlaneGeometry(Rd.w, Rd.h).translate(0, 0, 0.021)));
  B.add(M.engine, lean(rbox(Rd.w + 0.02, 0.012, 0.04, 0, Rd.h / 2 + 0.006, 0, 0.005)), lean(rbox(Rd.w + 0.02, 0.03, 0.045, 0, -Rd.h / 2 - 0.015, 0, 0.008)));
  for (const s of [1, -1]) B.add(M.engine, lean(rbox(0.012, Rd.h, 0.04, s * (Rd.w / 2 + 0.006), 0, 0, 0.004)));
  // 左右の覆い: 前の縁が内へ回り込む(写真P: 右前から見ると細く見え、芯がよく見える)。後ろの縁を軸に yaw 度だけ回す
  const zr = Math.min(...Rd.shroud.map((p) => p[0])), yaw = THREE.MathUtils.degToRad(Rd.shroudYaw || 0);
  for (const s of [1, -1]) {
    const grp = [sideShape(Rd.shroud, 0, Rd.shroudT, 0.008)];
    const Bd = Rd.badge, bx = Rd.shroudT / 2 + 0.009;
    const badge = new THREE.CylinderGeometry(1, 1, 0.004, 40).rotateZ(Math.PI / 2).scale(1, Bd.h / 2, Bd.w / 2).translate(bx, Bd.y, Bd.z);
    const white = new THREE.CylinderGeometry(1, 1, 0.004, 40).rotateZ(Math.PI / 2).scale(1, Bd.h * 0.14, Bd.w * 0.26).translate(bx + 0.002, Bd.y, Bd.z);
    const bolt = disk(0.006, 0.006, [Rd.shroudT / 2 + 0.008, Rd.bolt[1], Rd.bolt[0]], [1, 0, 0], 6);
    const place = (g) => { g.translate(0, 0, -zr).rotateY(-yaw).translate(0, 0, zr); if (s < 0) { g.scale(-1, 1, 1); const ix = g.index; if (ix) for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } g.computeVertexNormals(); } return g.translate(s * Rd.shroudX, 0, 0); };
    B.add(M.matte, place(grp[0])); if (s < 0) { B.add(M.badgeWhite, place(badge)); B.add(M.badge, place(white)); }   // 印は右だけ(写真 r9 の左の覆いに印は見えない)。白地に赤(写真S・r12)
    B.add(M.bolt, place(bolt));
  }
  // ホース: ラジエーターの上からヘッドへ、下から水のポンプへ
  B.add(M.hose, tube([[0.1, Rd.top - 0.03, Rd.z - 0.02], [0.1, Rd.top - 0.02, Rd.z - 0.08], [0.07, Hd.y + 0.01, Hd.z + Hd.d / 2 - 0.01]], 0.014, 20, 10));
  // ギアのペダルの軸(左)
  B.add(M.alloy, rod([hw, 0.33, -0.13], [hw + 0.06, 0.33, -0.13], 0.008, 10));
}

// ---------- 排気管(2本)・集合部・マフラー ----------
// 構成表 cfg.exhaust.parts(設計書「中間の設計: 排気」)の番号どおり。
export function buildExhaust(B, M, cfg) {
  const X = cfg.exhaust;
  for (const p of X.parts) {
    if (p.kind === '管') B.add(p.finish === 'steel' ? M.steel : M.header, tube(p.pts, p.r || X.r, 30 * p.pts.length, 14));   // v0.40: 下りの管は金がかった色、エンジンの下とつなぎは銀(写真S・r2)
    else if (p.kind === 'ホース') B.add(M.hose, tube(p.pts, p.r, 20 * p.pts.length, 10));
    else if (p.kind === '集合部') {   // 銀の部屋: 両端が絞れた筒
      const a = V(p.from), b = V(p.to), d = b.clone().sub(a), L = d.length();
      const prof = [[0.0, 0], [p.r * 0.7, 0], [p.r, 0.03], [p.r, L - 0.03], [p.r * 0.65, L], [0.0, L]].map(([r, y]) => new THREE.Vector2(r, y));
      const g = new THREE.LatheGeometry(prof, 40).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      B.add(p.color === 'header' ? M.header : M.mufflerCover, g.translate(a.x, a.y, a.z));   // v0.42: 写真Sでは銅金色
    } else if (p.kind === '輪') {
      for (const q of p.at) B.add(M.mufflerCover, new THREE.SphereGeometry(X.r * 1.25, 16, 10).scale(1, 1, 0.45).translate(...q));
    }
  }
  // マフラー: 前の銀の覆い(円すい)→ 暗い灰色の胴 → 斜めに切れた銀の端
  const Mu = cfg.muffler, mf = V(Mu.from), mc = V(Mu.coverEnd), mt = V(Mu.to), dir = mt.clone().sub(mc).normalize();
  B.add(M.steel, cone(mf.toArray(), mc.toArray(), Mu.rCover0, Mu.rFront * 1.02, 64));   // v0.41: 前の覆いは写真Sで明るめの灰銀(端だけ暗い鉄色)
  B.add(M.muffler, cone(mc.toArray(), mt.toArray(), Mu.rFront, Mu.rRear, 64));
  B.add(M.mufflerEnd, new THREE.TorusGeometry(Mu.rRear * 1.0, 0.004, 8, 64).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)).translate(mt.x, mt.y, mt.z));
  const cap = new THREE.CylinderGeometry(Mu.rRear * 0.6, Mu.rRear * 0.98, Mu.capLen, 64, 4, false);   // v0.43: 長さのある円すいで細くすぼまる(純正の写真 r3)
  { const p = cap.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0) p.setY(i, y - p.getZ(i) * 0.25); } cap.computeVertexNormals(); }
  cap.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  { const c = mt.clone().addScaledVector(dir, Mu.capLen / 2); cap.translate(c.x, c.y, c.z); }
  B.add(M.mufflerEnd, cap);   // 端: すり仕上げの暗い鉄色(v0.40、写真 r3)
  B.add(M.dark, disk(Mu.rRear * 0.3, 0.01, mt.clone().addScaledVector(dir, Mu.capLen + 0.004).toArray(), dir.toArray(), 32));
  for (const b of Mu.bolts) B.add(M.bolt, disk(0.008, 0.008, b, [-1, 0.15, 0], 6));
  B.add(M.cast, rbox(0.03, 0.045, 0.1, mc.x + 0.07, mc.y + 0.07, mc.z + 0.02, 0.01));   // 吊り金具(推定)。v0.41: 写真Sでは暗い灰色
  B.add(M.bolt, disk(0.007, 0.006, [mc.x + 0.053, mc.y + 0.07, mc.z + 0.02], [-1, 0, 0], 6));
}

// ---------- スイングアーム・ショック・チェーン・足をのせる所 ----------
export function buildRear(B, M, cfg) {
  const pv = [0.12, cfg.pivot[1], cfg.pivot[2]], Wr = cfg.wheels.rear, ay = cfg.wheels.axleY, Sw = cfg.swingarm;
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
    B.add(M.frame, cone(T.clone().addScaledVector(d, -0.035).toArray(), T.clone().addScaledVector(d, -0.01).toArray(), 0.022, 0.021, 20));   // v0.41: 上のふたは薄く(写真S)
    { const h = helix([0, 0, 0], [0, T.distanceTo(Bt) - 0.135, 0], 0.019, 11, 0.005);   // v0.41: ばねは外径 約4.5cm、上の目のすぐ下まで(写真S)
      h.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); const p0 = Bt.clone().addScaledVector(d, 0.10); h.translate(p0.x, p0.y, p0.z); B.add(M.spring, h); }
    B.add(M.frame, cone(Bt.clone().addScaledVector(d, 0.09).toArray(), Bt.clone().addScaledVector(d, 0.10).toArray(), 0.025, 0.025, 20));   // 強さを変える輪(写真では目立たない暗い色)
    for (const p of [T, Bt]) B.add(M.frame, new THREE.CylinderGeometry(0.016, 0.016, 0.03, 16).rotateZ(Math.PI / 2).translate(p.x, p.y, p.z));
    // 足をのせる所: 台の板(かかとよけ)・ゴムの足場・後ろの人の足場
    const Pg = cfg.peg;
    B.add(M.cast, sideShape(Pg.plate, s * 0.13, 0.012, 0.004));
    B.add(M.rubber, rod([s * 0.14, Pg.y, Pg.z], [s * Pg.x, Pg.y, Pg.z], 0.017, 20));
    for (let i = 0; i < 5; i++) B.add(M.rubber, rbox(0.01, 0.006, 0.03, s * (0.16 + i * 0.022), Pg.y + 0.016, Pg.z, 0.002));
    { const pp = Pg.pillion, F = Pg.pillionFold;   // 後ろの人の足場: 銀の台と、たたんで斜め後ろ上を向いた溝つきのゴム(写真S、v0.36)
      B.add(M.alloy, rod([s * 0.125, pp[1], pp[2]], [s * 0.168, pp[1], pp[2]], 0.012, 12));   // 脚の板 P06 から出る軸(v0.39)
      const a = [s * 0.17, pp[1], pp[2]], b = [s * (0.17 + F[0]), pp[1] + F[1], pp[2] + F[2]];
      B.add(M.alloy, rod(a, b, 0.014, 16));
      for (let i = 1; i < 7; i++) { const t = i / 7; B.add(M.rubber, rod(a.map((v, k) => v + (b[k] - v) * (t - 0.04)), a.map((v, k) => v + (b[k] - v) * (t + 0.04)), 0.017, 14)); } }
  }
  B.add(M.frame, rod([-Sw.x, pv[1] - 0.01, Sw.braceZ], [Sw.x, pv[1] - 0.04, Sw.braceZ], 0.016, 12));   // 腕をつなぐ横の管
  const Pg = cfg.peg;
  // ブレーキペダル(右)とギアのペダル(左)
  B.add(M.cast, tube([[-0.15, Pg.y - 0.01, Pg.z + 0.03], [-0.18, Pg.y - 0.015, Pg.z + 0.15], [-0.19, Pg.y + 0.01, Pg.z + 0.26]], 0.009, 16, 8));
  B.add(M.rubber, rod([-0.19, Pg.y + 0.01, Pg.z + 0.26], [-0.23, Pg.y + 0.01, Pg.z + 0.27], 0.012, 12));
  B.add(M.cast, tube([[0.21, 0.33, -0.13], [0.19, Pg.y + 0.04, Pg.z + 0.12], [0.19, Pg.y + 0.07, Pg.z + 0.25]], 0.008, 16, 8));
  B.add(M.rubber, rod([0.19, Pg.y + 0.07, Pg.z + 0.25], [0.23, Pg.y + 0.07, Pg.z + 0.25], 0.011, 12));
  // ギアの棒の継ぎ目(写真 r9、推定)と、サイドスタンドの付け根の台(脚は bike.js の動く 'stand')
  { const p0 = cfg.stand.pivot; B.add(M.cast, rbox(0.03, 0.05, 0.05, p0[0] - 0.02, p0[1] + 0.02, p0[2], 0.008));
    for (const q of [[0.205, 0.315, -0.125], [0.192, Pg.y + 0.045, Pg.z + 0.13]]) B.add(M.alloy, new THREE.SphereGeometry(0.009, 12, 8).translate(...q)); }
  // チェーン(左): 前のスプロケット → 後ろ。上にチェーンのカバー
  // v0.39(点検2回目): チェーンの面を後ろのスプロケット(x = 車輪の半幅×0.78+0.018+0.003)に合わせ、コマを並べる。前は腕の中を通っていた
  const cx = Wr.w / 2 * 0.78 + 0.021, f = [cx, 0.36, -0.13], rf = 0.045, rr = 0.112;
  { const C = new THREE.Vector3(0, ay, Wr.z), Fc = new THREE.Vector3(0, f[1], f[2]), arc = (c, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return new THREE.Vector3(cx, c.y + r * Math.sin(a), c.z + r * Math.cos(a)); });
    // 2つの円に外から接する線(上と下)。角度は前(+Z)から上へ
    const dz = Fc.z - C.z, dy = Fc.y - C.y, L = Math.hypot(dz, dy), base = Math.atan2(dy, dz), off = Math.acos((rr - rf) / L);
    const aU = base + off, aD = base - off;   // 接点の向き(両方の円で同じ)
    const path = [...arc(C, rr, aU, aD + Math.PI * 2 - 0, 40).reverse(), ...arc(Fc, rf, aD, aU, 16).reverse()];
    const curve = new THREE.CatmullRomCurve3(path, true), len = curve.getLength(), n = Math.round(len / 0.0127);
    for (let i = 0; i < n; i++) { const t = i / n, p = curve.getPointAt(t), d = curve.getTangentAt(t);
      B.add(M.dark, new THREE.BoxGeometry(0.009, 0.012, 0.0135).rotateX(Math.atan2(-d.y, d.z)).translate(p.x, p.y, p.z));   // コマ(板)
      if (i % 2 === 0) B.add(M.alloy, new THREE.CylinderGeometry(0.0035, 0.0035, 0.011, 6).rotateZ(Math.PI / 2).translate(p.x, p.y, p.z)); } }   // ピン
  { const Cc = cfg.chainCover;   // チェーンのカバー: 前が低く後ろへ細くなる板と、腕への留め金具2つ(推定)
    const z0 = f[2] - 0.04, z1 = Wr.z + 0.05, y0 = f[1] + rf + 0.03, y1 = ay + rr + 0.025;
    const pts = [[z0, y0 - Cc.hF], [z1, y1 - Cc.hR], [z1 + 0.02, y1], [z0 + 0.01, y0 + 0.01]];
    B.add(M.cast, sideShape(pts, cx + 0.006, 0.004, 0.002));
    B.add(M.cast, tube([[cx - 0.01, y0 + 0.012, z0 + 0.01], [cx - 0.01, y1 + 0.002, z1 + 0.02]], 0.006, 12, 6));   // 上の返し
    for (const t of Cc.mounts) { const z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t - Cc.hF * 0.8; B.add(M.bolt, disk(0.005, 0.005, [cx + 0.011, y, z], [1, 0, 0], 6)); } }
}

// ---------- 2. ホース・線・配線(構成表 cfg.wiring.parts) ----------
export function buildWiring(B, M, cfg) {
  for (const p of cfg.wiring.parts) {
    if (p.kind === '箱') {
      const [x, y, z] = p.pts[0];
      B.add(p.id === 'K03' ? M.badgeWhite : M.clutch, rbox(0.02, p.r * 2, p.r * 1.4, x + 0.01, y, z, 0.004));
      if (p.id !== 'K03') for (const dy of [-0.4, 0.3]) B.add(M.bolt, new THREE.SphereGeometry(0.005, 10, 6).translate(x - 0.002, y + dy * p.r, z));
      continue; }
    const mat = p.mat === 'alloy' ? M.alloy : p.kind === 'ホース' ? M.hose : (p.id === 'W02' ? M.cast : M.hose);
    B.add(mat, tube(p.pts, p.r, 16 * p.pts.length, p.kind === 'ホース' ? 12 : 6));
    if (p.id === 'W02') {   // 巻いた被覆: 線のまわりに細い螺旋を巻く(v0.40: 玉の数珠に見えたので)
      const c = new THREE.CatmullRomCurve3(p.pts.map((q) => new THREE.Vector3(...q))), L = c.getLength(), n = Math.round(L / 0.004), hp = [];
      for (let i = 0; i <= n * 8; i++) { const t = i / (n * 8), P0 = c.getPointAt(t), T0 = c.getTangentAt(t), N0 = new THREE.Vector3(1, 0, 0).cross(T0).normalize(), B0 = T0.clone().cross(N0), a = t * n * Math.PI * 2;
        hp.push(P0.addScaledVector(N0, Math.cos(a) * p.r * 1.05).addScaledVector(B0, Math.sin(a) * p.r * 1.05).toArray()); }
      B.add(M.cast, tube(hp, p.r * 0.45, hp.length, 5));
    }
  }
}
