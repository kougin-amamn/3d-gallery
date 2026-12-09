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

// タイヤの溝の模様: 中央の縦の細い溝と、左右へ交互に伸びる段のついた横溝(写真の「Z」の形)。灰色1枚を凹凸と粗さに使う
function treadTex(repeat) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#b0b0b0'; g.fillRect(0, 0, c.width, c.height);
  const step = c.width / repeat;
  g.strokeStyle = '#1c1c1c'; g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < repeat; i++) {
    const x = i * step;
    for (const side of [-1, 1]) {
      const y0 = 128 + side * 14, y1 = 128 + side * 70, y2 = 128 + side * 118, dx = side * step * 0.18;
      g.lineWidth = 14; g.beginPath(); g.moveTo(x + (side > 0 ? 0 : step / 2), y0); g.lineTo(x + (side > 0 ? 0 : step / 2) + step * 0.22, y1); g.lineTo(x + (side > 0 ? 0 : step / 2) + step * 0.22 + dx * 0.2, y1 + side * 10); g.lineTo(x + (side > 0 ? 0 : step / 2) + step * 0.42, y2); g.stroke();
    }
    g.lineWidth = 4; g.beginPath(); g.moveTo(x + step * 0.1, 128); g.lineTo(x + step * 0.4, 128); g.stroke();   // 中央の細い溝(切れ目あり)
  }
  // ゴムの細かいむら
  const im = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < im.data.length; i += 4) { const n = (Math.random() - 0.5) * 14; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 16; return t;
}
// 横の面の文字の帯(浮き出た文字に見える細い線)
function sidewallTex() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#a8a8a8'; g.font = 'bold 58px sans-serif';
  for (let k = 0; k < 2; k++) g.fillText('TUBELESS   130/70-18   RADIAL', 80 + k * 1024, 84);
  g.strokeStyle = '#a0a0a0'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 18); g.lineTo(c.width, 18); g.moveTo(0, 110); g.lineTo(c.width, 110); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
}

export function makeWheelMaterials(C) {
  const tread = treadTex(36), side = sidewallTex();
  return {
    tread: new THREE.MeshStandardMaterial({ name: 'tread', color: '#2a2a2b', roughness: 0.9, bumpMap: tread, bumpScale: 8, roughnessMap: tread, map: tread }),
    side: new THREE.MeshStandardMaterial({ name: 'sidewall', color: '#262627', roughness: 0.8, bumpMap: side, bumpScale: 1.5 }),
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
  const rc = (rimR + 0.014 + W.r) / 2 + 0.01, Rr = W.r - rc, N = 48;
  const bead = (sgn) => [rimR + 0.012, sgn * hw * 0.78];
  sideP.push(bead(-1));
  for (let i = 0; i <= N; i++) {
    const th = (-110 + (220 * i) / N) * Math.PI / 180, r = rc + Rr * Math.cos(th), x = hw * Math.sin(th);
    if (Math.abs(th) <= 0.76) crown.push([r, x]); if (Math.abs(th) >= 0.74) sideP.push([r, x]);   // 境目は両方に入れて、すき間を作らない
  }
  sideP.push(bead(1));
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(Math.PI / 2);
  const tCrown = lathe(crown, 240);
  { // 接地面の UV: 周りの向き(u)と幅の向き(v)
    const p = tCrown.attributes.position, uv = tCrown.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.atan2(p.getY(i), p.getZ(i)) / (Math.PI * 2) + 0.5), 0.5 + p.getX(i) / (hw * 2 * 0.95));
  }
  const sideL = sideP.filter((q) => q[1] < 0), sideR = sideP.filter((q) => q[1] > 0);   // 片側ずつ
  const tSide = merge([lathe(sideL, 240), lathe(sideR, 240)]);   // 接地面と同じ分割(境目の頂点をそろえる)
  { const p = tSide.attributes.position, uv = tSide.attributes.uv;
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getY(i), p.getZ(i)); uv.setXY(i, Math.atan2(p.getY(i), p.getZ(i)) / (Math.PI * 2) + 0.5, (r - rimR) / (W.r - rimR)); } }
  // 内側(リムに隠れる所)をふさぐ
  const tInner = lathe([[rimR + 0.016, hw * 0.86], [rimR + 0.014, -hw * 0.86]], 120);
  const addMesh = (geo, mat, name) => { const m = new THREE.Mesh(strip(geo), mat); m.name = name; m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  addMesh(tCrown, M.tread, 'tire-tread'); addMesh(tSide, M.side, 'tire-side'); addMesh(tInner, M.tread, 'tire-inner');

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
      const t = k / n, r = hubR * 0.9 + (rIn + 0.004 - hubR * 0.9) * t;
      const wdt = 0.012 + 0.006 * t + (t > 0.9 ? (t - 0.9) * 0.12 : 0);   // リムの所で少し広がる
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

  // ---- 車軸・ナット ----
  const nut = new THREE.CylinderGeometry(0.016, 0.018, 0.02, 24).rotateZ(Math.PI / 2);   // 丸い車軸のふた
  addMesh(merge([new THREE.CylinderGeometry(0.012, 0.012, W.w + 0.16, 16).rotateZ(Math.PI / 2), nut.clone().translate(-(W.w / 2 + 0.07), 0, 0), nut.clone().translate(W.w / 2 + 0.07, 0, 0)]), M.alloy, 'axle');

  // ---- ブレーキの円盤(右 = -X): 外の輪に3列の小さな穴、内側に5本腕の黒い台、浮動ピン ----
  const dO = front ? 0.155 : 0.11, dI = front ? 0.118 : 0.08, dx = -(hw * 0.78 + 0.01);
  const ring = new THREE.Shape(circle(dO, 160).getPoints());
  ring.holes.push(circle(dI, 96, 0, 0, true));
  const rows = front ? [[0.127, 40, 0.0042], [0.137, 40, 0.0042], [0.147, 40, 0.0040]] : [[0.088, 30, 0.0035], [0.1, 30, 0.0035]];
  rows.forEach(([r, n, hr], k) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + k * (Math.PI / n) * 0.66; ring.holes.push(circle(hr, 8, Math.cos(a) * r, Math.sin(a) * r, true)); } });
  addMesh(extrudeYZ(ring, 0.005, dx, 0.0006, 48), M.disc, 'brake-disc');
  // 台: 5本腕
  const car = new THREE.Shape(), arms = 5, cr = 0.045;
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * Math.PI * 2, k = Math.max(0, Math.cos(a * arms)) ** 3;
    const r = cr + (dI + 0.008 - cr) * k; i === 0 ? car.moveTo(Math.cos(a) * r, Math.sin(a) * r) : car.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  car.holes.push(circle(0.016, 24, 0, 0, true));
  for (let i = 0; i < arms; i++) { const a = (i / arms) * Math.PI * 2 + Math.PI / arms; car.holes.push(circle(0.013, 16, Math.cos(a) * 0.072, Math.sin(a) * 0.072, true)); }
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
    addMesh(extrudeYZ(tone, 0.003, dx - 0.008, 0, 24), M.disc, 'abs-ring');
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
export function buildCaliper(M, x, discR, angle = -Math.PI * 0.62) {   // angle: 前(+Z)から上へ回る向きの逆(写真S: 前輪は −0.894π = 車軸の後ろ少し上)
  const g = new THREE.Group(); g.name = 'caliper';
  const parts = [];
  const body = new THREE.BoxGeometry(0.05, 0.12, 0.05, 4, 8, 4), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {   // 円盤に沿って弓なりに、角を丸く
    const y = p.getY(i), z = p.getZ(i), ang = (y / 0.12) * 0.75;
    const r = discR - 0.012 + z; p.setXYZ(i, p.getX(i) * (1 - 0.15 * Math.abs(y) / 0.06), Math.sin(ang) * r, Math.cos(ang) * r);
  }
  body.computeVertexNormals(); parts.push(body);
  // ピストンのふくらみ(外側)
  for (const ang of [-0.2, 0.2]) { const r = discR - 0.01; parts.push(new THREE.SphereGeometry(0.02, 16, 10).scale(0.6, 1, 1).translate(-0.022, Math.sin(ang) * r, Math.cos(ang) * r)); }
  const geo = merge(parts); geo.rotateX(angle); geo.translate(x - 0.018, 0, 0);
  const m = new THREE.Mesh(geo, M.caliper); m.castShadow = true; g.add(m);
  // 取り付けの耳とボルト、ブリーダー
  const a = angle, r = discR - 0.01;
  const at = (ang, rr) => [-Math.sin(a + ang) * rr, Math.cos(a + ang) * rr];   // rotateX(a) と同じ向き
  const bolts = [];
  for (const k of [-0.6, 0.6]) { const [y, z] = at(k, r + 0.018); bolts.push(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 6).rotateZ(Math.PI / 2).translate(x + 0.008, y, z)); }
  { const [y, z] = at(-0.25, r + 0.03); bolts.push(new THREE.CylinderGeometry(0.004, 0.004, 0.02, 8).translate(x - 0.02, y + 0.008, z)); }
  const bm = new THREE.Mesh(merge(bolts), M.bolt); g.add(bm);
  return { group: g, hoseAt: (() => { const [y, z] = at(0.3, r + 0.03); return new THREE.Vector3(x - 0.02, y, z); })() };
}
