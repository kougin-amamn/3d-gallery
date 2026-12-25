// 車輪(部品ごとの作り込み 1): タイヤ・リム・10本スポーク・ハブ・ABSの歯車・ブレーキの円盤(穴あき)と台・後ろのスプロケット。
// 写真S・1919・r6 の拡大から(設計書 docs/design/bike.md「部品: 車輪」)。座標: 車軸が原点、車軸は X、前は +Z。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
function strip(g) { g = nonIdx(g); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }
const merge = (gs) => mergeGeometries(gs.map(strip));
// 車輪の面(YZ)にある2Dの形を、X の厚みで押し出す。x0 は面の位置
function extrudeYZ(shape, depth, x0, bevel = 0.002, curve = 12) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: curve });
  g.rotateY(Math.PI / 2);                // 形の x → -z、押し出し z → x
  g.scale(1, 1, -1);                     // 形の x → +z(前)
  g.translate(x0 - depth / 2, 0, 0);
  g.computeVertexNormals(); return g;
}
const circle = (r, n = 48, cx = 0, cy = 0, cw = false) => {   // n 角形(押し出しの curveSegments に左右されない。小さな穴は少ない角で軽く)
  const p = new THREE.Path();
  for (let i = 0; i <= n; i++) { const a = (cw ? -1 : 1) * (i / n) * Math.PI * 2; i ? p.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : p.moveTo(cx + r, cy); }
  return p;
};

// タイヤの溝(写真から起こした型 cfg.wheels.*.tread)。同じ型から、形の凹み(頂点を内へ)と、細かい凹凸の絵(縁をくっきり)を作る。
// 座標: s = 周りの長さ(m)、x = 幅の向き(m)。片側の溝を、反対側は半ピッチずらして鏡に
function grooveSegs(T, circ, xmax) {
  const P = circ / T.pitches, segs = [];
  for (let k = -1; k <= T.pitches; k++) for (const side of [1, -1]) {
    const s0 = (k + (side < 0 ? 0.5 : 0)) * P, pts = T.groove.map(([u, v]) => [s0 + u * P, side * v * xmax]);
    for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i], pts[i + 1]]);
  }
  return segs;
}
function grooveDepth(segs, s, x, T) {   // 溝の中心線からの距離 → 深さ(縁は 0.8 mm でなだらかに)
  let d = 1;
  for (const [[ax, ay], [bx, by]] of segs) {
    if (Math.abs(s - ax) > 0.06 && Math.abs(s - bx) > 0.06) continue;
    const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((s - ax) * vx + (x - ay) * vy) / (vx * vx + vy * vy)));
    d = Math.min(d, Math.hypot(s - ax - vx * t, x - ay - vy * t));
  }
  const e = T.width / 2 + 0.0015; return d < e ? T.depth * 0.4 * Math.min(1, (e - d) / 0.0025) : 0;   // 形の凹みは浅く広く(頂点の粗さでギザギザにしない)。くっきりした縁は絵で出す
}
function treadTex(T, circ, xmax) {   // 灰色1枚: 明るい = ゴムの面、暗い = 溝。凹凸と粗さに使う
  const c = document.createElement('canvas'); c.width = 4096; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, c.width, c.height);
  g.setTransform(c.width / circ, 0, 0, -c.height / (2 * xmax), 0, c.height / 2);   // m → 画素(上下は UV に合わせて反転)
  g.strokeStyle = '#202020'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = T.width;
  const P = circ / T.pitches;
  for (let k = -1; k <= T.pitches; k++) for (const side of [1, -1]) {
    const s0 = (k + (side < 0 ? 0.5 : 0)) * P;
    g.beginPath(); T.groove.forEach(([u, v], i) => (i ? g.lineTo : g.moveTo).call(g, s0 + u * P, side * v * xmax)); g.stroke();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height);   // ゴムの細かいむら
  for (let i = 0; i < im.data.length; i += 4) { const n = (Math.random() - 0.5) * 10; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 16; return t;
}
// 横の面の文字の帯(浮き出た文字に見える細い線)
function sidewallTex() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#8e8e8e'; g.font = 'bold 40px sans-serif';
  for (let k = 0; k < 2; k++) g.fillText('TUBELESS   130/70-18   RADIAL', 80 + k * 1024, 84);
  g.strokeStyle = '#a0a0a0'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 18); g.lineTo(c.width, 18); g.moveTo(0, 110); g.lineTo(c.width, 110); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
}

export function makeWheelMaterials(C) {
  const side = sidewallTex();
  return {
    tread: new THREE.MeshStandardMaterial({ name: 'tread', color: '#2a2a2b', roughness: 0.9 }),   // 溝の絵は車輪ごと(buildWheel)
    side: new THREE.MeshStandardMaterial({ name: 'sidewall', color: '#262627', roughness: 0.8, bumpMap: side, bumpScale: 0.25 }),   // 写真の横の面はほぼ無地(字はかすか)
    wheel: new THREE.MeshPhysicalMaterial({ name: 'wheelPaint', color: '#0d0e10', metalness: 0.3, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
    disc: new THREE.MeshStandardMaterial({ name: 'disc', color: '#c3c6c9', metalness: 0.95, roughness: 0.34 }),
    carrier: new THREE.MeshStandardMaterial({ name: 'carrier', color: '#1a1b1d', metalness: 0.6, roughness: 0.45 }),
    bolt: new THREE.MeshStandardMaterial({ name: 'bolt', color: '#b9bcc0', metalness: 1, roughness: 0.3 }),
    caliper: new THREE.MeshStandardMaterial({ name: 'caliper', color: '#8a8d92', metalness: 0.7, roughness: 0.38 }),
    hose: new THREE.MeshStandardMaterial({ name: 'hose', color: '#111214', roughness: 0.6 }),
    alloy: new THREE.MeshStandardMaterial({ name: 'alloy', color: '#9ea2a7', metalness: 0.9, roughness: 0.35 }),
  };
}

// W: { r, w, rim, spokes }, front: 前輪か
export function buildWheel(W, M, front) {
  const g = new THREE.Group(); g.name = front ? 'front-wheel' : 'rear-wheel';
  const hw = W.w / 2, rimR = W.rim;
  // ---- タイヤ: 接地面(溝の模様)と横の面を分ける ----
  // 断面: 楕円(中心 rc)の外側と、リムの縁へ下りる裾。写真の横からの見た目(丸い肩)
  const crown = [], sideP = [];
  const rc = (rimR + 0.014 + W.r) / 2 + 0.01, Rr = W.r - rc, T = W.tread, TH = T.thMax;   // N: 断面の分割(接地面の溝を描ける細かさ)
  const bead = (sgn) => [rimR + 0.012, sgn * hw * 0.78];
  sideP.push(bead(-1));
  // 断面の点: 接地面は細かく(溝を描くため)、横の面は粗く(なだらかなので)
  const ang = []; for (let i = 0; i <= 10; i++) ang.push(-110 + (110 - TH * 180 / Math.PI) * i / 10);
  for (let i = 1; i < 32; i++) ang.push(-TH * 180 / Math.PI + (2 * TH * 180 / Math.PI) * i / 32);
  for (let i = 0; i <= 10; i++) ang.push(TH * 180 / Math.PI + (110 - TH * 180 / Math.PI) * i / 10);
  for (const deg of ang) {
    const th = deg * Math.PI / 180, r = rc + Rr * Math.cos(th), x = hw * Math.sin(th);
    if (Math.abs(th) <= TH + 1e-6) crown.push([r, x]); if (Math.abs(th) >= TH - 1e-6) sideP.push([r, x]);   // 境目は両方に入れて、すき間を作らない
  }
  sideP.push(bead(1));
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(Math.PI / 2);
  const SEG = 480, tCrown = lathe(crown, SEG);
  const circ = 2 * Math.PI * W.r, xmax = hw * Math.sin(TH), segs = grooveSegs(T, circ, xmax);
  { // 接地面: UV(周り u・幅 v)と、溝の所の頂点を内へ下げる
    const p = tCrown.attributes.position, uv = tCrown.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i), x = p.getX(i), u = Math.atan2(y, z) / (Math.PI * 2) + 0.5;
      uv.setXY(i, u, 0.5 + x / (2 * xmax));
      const dep = Math.abs(x) < xmax * (T.geoBand || 0.985) ? grooveDepth(segs, u * circ, x, T) : 0;   // 形の凹みは中央だけ(肩は模様のみ。横から見た輪郭がギザギザにならない。v0.36)
      if (dep > 0) { const r = Math.hypot(y, z), k = (r - dep) / r; p.setY(i, y * k); p.setZ(i, z * k); }
    }
    tCrown.computeVertexNormals();
  }
  const treadMap = treadTex(T, circ, xmax);
  const treadMat = M.tread.clone(); treadMat.bumpMap = treadMap; treadMat.bumpScale = 6; treadMat.roughnessMap = treadMap; treadMat.map = treadMap;
  const sideL = sideP.filter((q) => q[1] < 0), sideR = sideP.filter((q) => q[1] > 0);   // 片側ずつ
  const tSide = merge([lathe(sideL, SEG), lathe(sideR, SEG)]);   // 接地面と同じ分割(境目の頂点をそろえる)
  { const p = tSide.attributes.position, uv = tSide.attributes.uv;
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getY(i), p.getZ(i)); uv.setXY(i, Math.atan2(p.getY(i), p.getZ(i)) / (Math.PI * 2) + 0.5, (r - rimR) / (W.r - rimR)); } }
  // 内側(リムに隠れる所)をふさぐ
  const tInner = lathe([[rimR + 0.016, hw * 0.86], [rimR + 0.014, -hw * 0.86]], 120);
  const addMesh = (geo, mat, name) => { const m = new THREE.Mesh(strip(geo), mat); m.name = name; m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  addMesh(tCrown, treadMat, 'tire-tread'); addMesh(tSide, M.side, 'tire-side'); addMesh(tInner, M.tread, 'tire-inner');

  // ---- リム: 縁(フランジ)と凹み(ウェル) ----
  const rw = hw * 0.9;
  const rimP = [[rimR + 0.016, -rw], [rimR + 0.006, -rw - 0.004], [rimR - 0.004, -rw + 0.004], [rimR - 0.006, -rw + 0.03], [rimR - 0.02, -rw * 0.35], [rimR - 0.024, 0], [rimR - 0.02, rw * 0.35], [rimR - 0.006, rw - 0.03], [rimR - 0.004, rw - 0.004], [rimR + 0.006, rw + 0.004], [rimR + 0.016, rw]];
  const rimG = lathe(rimP, 160);
  const rimBack = lathe(rimP.map(([r, x]) => [r - 0.006, x]).reverse(), 160);

  // ---- スポーク 10本: 付け根は細く、リムへ向かって広がり、少し前へ反る。中央に浅い溝 ----
  const parts = [rimG, rimBack];
  const hubR = front ? 0.062 : 0.075, rIn = rimR - 0.022;
  for (let i = 0; i < W.spokes; i++) {
    const a = (i / W.spokes) * Math.PI * 2;
    const sh = new THREE.Shape(), sweep = 0.05, n = 10;
    const left = [], right = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, r = hubR * 0.7 + (rIn + 0.004 - hubR * 0.7) * t;   // 付け根はハブの中から(v0.39: 端が棘のように出ていた)
      const wdt = 0.0065 + 0.003 * t + (t > 0.9 ? (t - 0.9) * 0.06 : 0);   // v0.42: 写真Sのスポークは前の約半分の幅   // リムの所で少し広がる
      const ang = a + sweep * t * t;
      const cx = Math.cos(ang) * r, cy = Math.sin(ang) * r, nx = -Math.sin(ang), ny = Math.cos(ang);
      left.push([cx + nx * wdt, cy + ny * wdt]); right.push([cx - nx * wdt, cy - ny * wdt]);
    }
    sh.moveTo(...left[0]); for (const p of left.slice(1)) sh.lineTo(...p); for (const p of right.reverse()) sh.lineTo(...p); sh.closePath();
    const thick = front ? 0.024 : 0.03;
    parts.push(extrudeYZ(sh, thick, 0, 0.003, 4));
  }
  // ---- ハブ ----
  const hubP = [[0.018, -hw * 0.75], [hubR * 0.65, -hw * 0.75], [hubR * 0.7, -hw * 0.6], [hubR, -0.025], [hubR, 0.025], [hubR * 0.7, hw * 0.6], [hubR * 0.65, hw * 0.75], [0.018, hw * 0.75]];
  parts.push(lathe(hubP, 64));
  addMesh(merge(parts), M.wheel, 'wheel');
  if (W.stripe) {   // リムの縁の内側の緑の細い線(写真S の前輪。後輪は写真で見えないので無し)
    const St = W.stripe, sm = new THREE.MeshStandardMaterial({ name: 'rim-stripe', color: St.color, metalness: 0.3, roughness: 0.35 });
    addMesh(merge([1, -1].map((sg) => new THREE.RingGeometry(rimR + St.dr - St.w, rimR + St.dr, 160).rotateY(sg * Math.PI / 2).translate(sg * (rw + St.dx), 0, 0))), sm, 'rim-stripe'); }   // 横を向いた細い輪(タイヤの横の面がリムの縁にかぶるので、縁の内側に置く)

  // ---- 車軸・ナット ----
  const nut = new THREE.CylinderGeometry(0.016, 0.018, 0.02, 24).rotateZ(Math.PI / 2);   // 丸い車軸のふた
  addMesh(merge([new THREE.CylinderGeometry(0.012, 0.012, W.w + 0.16, 16).rotateZ(Math.PI / 2), nut.clone().translate(-(W.w / 2 + 0.07), 0, 0), nut.clone().translate(W.w / 2 + 0.07, 0, 0)]), M.alloy, 'axle');

  // ---- ブレーキの円盤(右 = -X): 外の輪に3列の小さな穴、内側に5本腕の黒い台、浮動ピン ----
  const dO = front ? 0.155 : 0.11, dI = front ? 0.124 : 0.08,   // v0.41: 前の制動面は外周の細い帯(r12)
    dx = -(hw * 0.78 + 0.01);
  const ring = new THREE.Shape(circle(dO, 160).getPoints());
  ring.holes.push(circle(dI, 96, 0, 0, true));
  const rows = front ? [[0.134, 40, 0.0042], [0.146, 40, 0.0040]] : [[0.088, 30, 0.0035], [0.1, 30, 0.0035]];
  rows.forEach(([r, n, hr], k) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + k * (Math.PI / n) * 0.66; ring.holes.push(circle(hr, 8, Math.cos(a) * r, Math.sin(a) * r, true)); } });
  addMesh(extrudeYZ(ring, 0.005, dx, 0.0006, 48), M.disc, 'brake-disc');
  // 台: 5本腕
  const car = new THREE.Shape(), arms = 5, cr = 0.045;
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * Math.PI * 2, k = Math.max(0, Math.cos(a * arms)) ** 3;
    const r = cr + (dI + 0.008 - cr) * k; i === 0 ? car.moveTo(Math.cos(a) * r, Math.sin(a) * r) : car.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  car.holes.push(circle(0.016, 24, 0, 0, true));
  for (let i = 0; i < arms; i++) { const a = (i / arms) * Math.PI * 2 + Math.PI / arms; car.holes.push(circle(front ? 0.021 : 0.013, 20, Math.cos(a) * 0.074, Math.sin(a) * 0.074, true)); }   // 大きな窓5つ(r12)
  addMesh(extrudeYZ(car, 0.006, dx, 0.001, 24), M.carrier, 'disc-carrier');
  const bolts = [];
  for (let i = 0; i < arms; i++) {   // 浮動ピン(台の腕の先)と、ハブへ留めるボルト
    const a = (i / arms) * Math.PI * 2, r = dI + 0.002;
    bolts.push(new THREE.CylinderGeometry(0.0075, 0.0075, 0.012, 12).rotateZ(Math.PI / 2).translate(dx, Math.sin(a) * r, Math.cos(a) * r));
    const b = (i / arms) * Math.PI * 2 + Math.PI / arms;
    bolts.push(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 6).rotateZ(Math.PI / 2).translate(dx - 0.004, Math.sin(b) * 0.034, Math.cos(b) * 0.034));
  }
  addMesh(merge(bolts), M.bolt, 'disc-bolts');
  if (front) {   // ABS の歯車(円盤の内側、ハブの横)
    const tone = new THREE.Shape(); tone.absarc(0, 0, 0.058, 0, Math.PI * 2, false); tone.holes.push(circle(0.04, 48, 0, 0, true));
    for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2; const h = new THREE.Path(); const r0 = 0.044, r1 = 0.054, da = 0.03; h.moveTo(Math.cos(a - da) * r0, Math.sin(a - da) * r0); h.lineTo(Math.cos(a + da) * r0, Math.sin(a + da) * r0); h.lineTo(Math.cos(a + da) * r1, Math.sin(a + da) * r1); h.lineTo(Math.cos(a - da) * r1, Math.sin(a - da) * r1); h.closePath(); tone.holes.push(h); }
    addMesh(extrudeYZ(tone, 0.003, dx - 0.008, 0, 24), M.carrier, 'abs-ring');   // v0.41: ABS の歯車は暗い色(r12)
  } else {   // 後ろ: 左(+X)にスプロケット(歯 41)
    const sp = new THREE.Shape(), teeth = 41, rr = 0.112;
    for (let i = 0; i <= teeth * 4; i++) { const a = (i / (teeth * 4)) * Math.PI * 2, k = i % 4, r = k === 1 || k === 2 ? rr + 0.008 : rr - 0.004; i === 0 ? sp.moveTo(Math.cos(a) * r, Math.sin(a) * r) : sp.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    sp.holes.push(circle(0.045, 32, 0, 0, true));
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; sp.holes.push(circle(0.02, 16, Math.cos(a) * 0.078, Math.sin(a) * 0.078, true)); }
    addMesh(extrudeYZ(sp, 0.006, hw * 0.78 + 0.018, 0.0008, 8), M.alloy, 'sprocket');
  }
  return g;
}

// 前のブレーキのはさみ(2つのピストン、フォークの後ろ)。車軸の座標で返す。x は円盤の位置
export function buildCaliper(M, x, discR, angle = -Math.PI * 0.62, mat = null) {   // angle: 前(+Z)から上へ回る向きの逆(写真S: 前輪は −0.894π = 車軸の後ろ少し上)
  const g = new THREE.Group(); g.name = 'caliper';
  const parts = [];
  const body = new THREE.BoxGeometry(0.05, 0.12, 0.05, 4, 8, 4), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {   // 円盤に沿って弓なりに、角を丸く
    const y = p.getY(i), z = p.getZ(i), ang = (y / 0.12) * 0.75;
    const r = discR - 0.012 + z; p.setXYZ(i, p.getX(i) * (1 - 0.15 * Math.abs(y) / 0.06), Math.sin(ang) * r, Math.cos(ang) * r);
  }
  body.computeVertexNormals(); parts.push(body);
  // ピストンのふくらみ(外側)
  // 外側は平らな角ばった面(v0.41 点検4回目: 半球2つが外へ出ていた。r12 は平ら)
  { const r = discR - 0.012; parts.push(new THREE.BoxGeometry(0.012, 0.1, 0.04).translate(-0.028, 0, r)); }
  const geo = merge(parts); geo.rotateX(angle); geo.translate(x - 0.018, 0, 0);
  const m = new THREE.Mesh(geo, mat || M.caliper); m.castShadow = true; g.add(m);
  // 取り付けの耳とボルト、ブリーダー
  const a = angle, r = discR - 0.01;
  const at = (ang, rr) => [-Math.sin(a + ang) * rr, Math.cos(a + ang) * rr];   // rotateX(a) と同じ向き
  const bolts = [];
  for (const k of [-0.6, 0.6]) { const [y, z] = at(k, r + 0.018); bolts.push(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 6).rotateZ(Math.PI / 2).translate(x + 0.008, y, z)); }
  { const [y, z] = at(-0.25, r + 0.03); bolts.push(new THREE.CylinderGeometry(0.004, 0.004, 0.02, 8).translate(x - 0.02, y + 0.008, z)); }
  const bm = new THREE.Mesh(merge(bolts), M.bolt); g.add(bm);
  return { group: g, hoseAt: (() => { const [y, z] = at(0.3, r + 0.03); return new THREE.Vector3(x - 0.02, y, z); })() };
}
