// エリミネーターの車体。寸法は data/bike.json(設計書 docs/design/bike.md の寸法表)から。
// 座標: 前 +Z、左 +X、上 +Y、地面 y = 0。部品は「車の座標」で作り、動く部品は動きの中心の群れへ attach する。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (a) => new THREE.Vector3(...a);
const UP = new THREE.Vector3(0, 1, 0);

// ---------- 形の部品 ----------
function rod(a, b, r, seg = 20) {           // a から b への円柱
  const A = V(a), B = V(b), d = B.clone().sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
}
function cone(a, b, r0, r1, seg = 28) {
  const A = V(a), B = V(b), d = B.clone().sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
}
function tube(pts, r, seg = 48, radial = 8, closed = false) {   // 細かさは呼び出しの2倍
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), closed, 'centripetal'), seg * 2, r, Math.max(radial * 2, 10), closed);
}
function rbox(w, h, d, x, y, z, r = 0.02) {   // 角の丸い箱(細かく割った立方体を内側の箱 + 法線×半径へ)
  const g = new THREE.BoxGeometry(w, h, d, 10, 10, 10), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  const hx = Math.max(w / 2 - r, 0), hy = Math.max(h / 2 - r, 0), hz = Math.max(d / 2 - r, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(THREE.MathUtils.clamp(v.x, -hx, hx), THREE.MathUtils.clamp(v.y, -hy, hy), THREE.MathUtils.clamp(v.z, -hz, hz));
    v.sub(c); if (v.lengthSq() > 0) v.normalize().multiplyScalar(r);
    p.setXYZ(i, c.x + v.x + x, c.y + v.y + y, c.z + v.z + z);
  }
  g.computeVertexNormals(); return g;
}
// 断面を並べた立体: sections = [[z, 上, 下, 半幅], ...]。断面は角の丸い四角(超楕円)
function loft(sections0, n = 2.8, steps = 28, bottomFlat = 1.6) {
  steps *= 2;
  // 断面の間を3つに割って、なめらかにつなぐ(Catmull-Rom)
  const sections = [];
  for (let k = 0; k < sections0.length - 1; k++) for (let j = 0; j < 3; j++) {
    const t = j / 3, a = sections0[Math.max(0, k - 1)], b = sections0[k], c = sections0[k + 1], d = sections0[Math.min(sections0.length - 1, k + 2)];
    sections.push(b.map((_, i) => 0.5 * ((2 * b[i]) + (-a[i] + c[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (-a[i] + 3 * b[i] - 3 * c[i] + d[i]) * t * t * t)));
  }
  sections.push(sections0[sections0.length - 1]);
  const pos = [], idx = [];
  const ring = (z, top, bot, hw) => {
    const out = [], my = (top + bot) / 2, hh = (top - bot) / 2;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const e = s < 0 ? 2 / (n * bottomFlat) : 2 / n;
      out.push([Math.sign(c) * Math.abs(c) ** (2 / n) * hw, my + Math.sign(s) * Math.abs(s) ** e * hh, z]);
    }
    return out;
  };
  sections.forEach(([z, t, b, w]) => ring(z, t, b, w).forEach((p) => pos.push(...p)));
  const S = sections.length;
  for (let k = 0; k < S - 1; k++) for (let i = 0; i < steps; i++) {
    const a = k * steps + i, b = k * steps + (i + 1) % steps, c = a + steps, d = b + steps;
    if (sections[k + 1][0] < sections[k][0]) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  for (const [k, flip] of [[0, false], [S - 1, true]]) {   // ふた
    const ci = pos.length / 3, [z, t, b] = sections[k];
    pos.push(0, (t + b) / 2, z);
    const back = sections[1][0] < sections[0][0];
    for (let i = 0; i < steps; i++) {
      const a = k * steps + i, bb = k * steps + (i + 1) % steps;
      (flip !== back) ? idx.push(ci, bb, a) : idx.push(ci, a, bb);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}
function helix(a, b, r, turns, wire) {          // ばね
  const pts = [], A = V(a), B = V(b), n = turns * 16;
  for (let i = 0; i <= n; i++) { const t = i / n, ang = t * turns * Math.PI * 2; pts.push(new THREE.Vector3(A.x + Math.cos(ang) * r, A.y + (B.y - A.y) * t, A.z + Math.sin(ang) * r)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, wire, 6, false);
}

// 材質ごとに集めて1つにまとめる
class Bucket {
  constructor() { this.m = new Map(); }
  add(mat, ...gs) { if (!this.m.has(mat)) this.m.set(mat, []); for (const g of gs) this.m.get(mat).push(g.index ? g.toNonIndexed() : g); }
  build(group, name) {
    for (const [mat, gs] of this.m) {
      gs.forEach((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); });
      const mesh = new THREE.Mesh(mergeGeometries(gs, false), mat);
      mesh.name = name + '-' + (mat.name || 'part'); mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.m.clear();
  }
}

// ---------- テクスチャ ----------
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function treadTex() {   // タイヤの溝(灰色1枚を凹凸と粗さに使う)
  const t = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2a2a2a'; g.lineWidth = 6;
    for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 36); g.lineTo(x + 14, 64); g.lineTo(x, 92); g.stroke(); }
    g.fillStyle = '#3a3a3a'; g.fillRect(0, 60, w, 6);
  }, false);
  t.wrapS = THREE.RepeatWrapping; t.repeat.set(6, 1); return t;
}
function discTex() {    // ブレーキの円盤: 穴の列
  return canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#bfc2c5'; g.fillRect(0, 0, w, w);
    const c = w / 2;
    for (let k = 0; k < 2; k++) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + k * 0.13, r = c * (0.74 + k * 0.12);
      g.fillStyle = '#25272a'; g.beginPath(); g.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, 6.4, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1;
    for (let r = 0.66; r < 1; r += 0.03) { g.beginPath(); g.arc(c, c, c * r, 0, 7); g.stroke(); }
  });
}
function seatTex() {
  const t = canvasTex(512, 512, (g, w, h) => {
    const im = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 120 + (Math.random() * 40 - 20); im.data.set([v, v, v, 255], i * 4); }
    g.putImageData(im, 0, 0);
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); return t;
}

export function makeMaterials(cfg) {
  const C = cfg.colors, L = cfg.lights;
  const m = {
    paint: new THREE.MeshPhysicalMaterial({ name: 'paint', color: C.paint, metalness: 0.55, roughness: 0.42, clearcoat: C.paintSheen, clearcoatRoughness: 0.45 }),
    frame: new THREE.MeshStandardMaterial({ name: 'frame', color: C.frame, metalness: 0.4, roughness: 0.55 }),
    engine: new THREE.MeshStandardMaterial({ name: 'engine', color: C.engine, metalness: 0.35, roughness: 0.6 }),
    cover: new THREE.MeshStandardMaterial({ name: 'cover', color: C.engineCover, metalness: 0.75, roughness: 0.4 }),
    rubber: new THREE.MeshStandardMaterial({ name: 'rubber', color: C.rubber, roughness: 0.92, metalness: 0 }),
    seat: new THREE.MeshStandardMaterial({ name: 'seat', color: C.seat, roughness: 0.78, metalness: 0, bumpMap: seatTex(), bumpScale: 0.6 }),
    chrome: new THREE.MeshStandardMaterial({ name: 'chrome', color: C.chrome, metalness: 1, roughness: 0.12 }),
    alloy: new THREE.MeshStandardMaterial({ name: 'alloy', color: C.alloy, metalness: 0.85, roughness: 0.35 }),
    header: new THREE.MeshStandardMaterial({ name: 'header', color: C.header, metalness: 0.9, roughness: 0.38 }),
    muffler: new THREE.MeshStandardMaterial({ name: 'muffler', color: C.muffler, metalness: 0.6, roughness: 0.45 }),
    mufflerCover: new THREE.MeshStandardMaterial({ name: 'mcover', color: C.mufflerCover, metalness: 0.95, roughness: 0.28 }),
    wheel: new THREE.MeshStandardMaterial({ name: 'wheel', color: C.wheel, metalness: 0.5, roughness: 0.45 }),
    disc: new THREE.MeshStandardMaterial({ name: 'disc', map: discTex(), metalness: 0.9, roughness: 0.32 }),
    spring: new THREE.MeshStandardMaterial({ name: 'spring', color: C.spring, metalness: 0.5, roughness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ name: 'dark', color: '#0b0b0c', roughness: 0.7 }),
    // 灯火(点けると光る)
    headGlass: new THREE.MeshStandardMaterial({ name: 'headGlass', color: '#cfd6dd', metalness: 0.2, roughness: 0.08, emissive: L.head, emissiveIntensity: 0 }),
    reflector: new THREE.MeshStandardMaterial({ name: 'reflector', color: '#e8ecef', metalness: 1, roughness: 0.15, emissive: L.head, emissiveIntensity: 0 }),
    tail: new THREE.MeshStandardMaterial({ name: 'tail', color: '#5a0a08', roughness: 0.25, emissive: L.tail, emissiveIntensity: 0.05 }),
    amber: new THREE.MeshStandardMaterial({ name: 'amber', color: '#c8780e', roughness: 0.25, emissive: '#ff9a1a', emissiveIntensity: 0.05 }),
    meter: new THREE.MeshStandardMaterial({ name: 'meter', color: '#0b1418', roughness: 0.2, emissive: L.meter, emissiveIntensity: 0 }),
    plate: new THREE.MeshStandardMaterial({ name: 'plate', roughness: 0.5, map: canvasTex(512, 320, (g, w, h) => {
      g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2b6b3a'; g.lineWidth = 16; g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#2b6b3a'; g.font = 'bold 68px sans-serif'; g.textAlign = 'center'; g.fillText('夜 な', w / 2, 104);
      g.font = 'bold 128px sans-serif'; g.fillText('2 4 - 0 1', w / 2, 256);
    }) }),
  };
  m.tread = treadTex();
  m.tire = new THREE.MeshStandardMaterial({ name: 'tire', color: C.rubber, roughness: 0.88, bumpMap: m.tread, bumpScale: 2.5 });
  return m;
}

// ---------- 車輪 ----------
function buildWheel(W, M, front) {
  const g = new THREE.Group(), B = new Bucket();
  // タイヤ: 断面を回した形(回す軸は Y、あとで X へ向ける)
  const prof = [];
  for (let i = 0; i <= 32; i++) {
    const a = -Math.PI / 2 + (i / 32) * Math.PI, hw = W.w / 2;
    prof.push(new THREE.Vector2(W.rim + 0.012 + (W.r - W.rim - 0.012) * (0.55 + 0.45 * Math.cos(a)) , hw * 0.98 * Math.sin(a)));
  }
  const tire = new THREE.LatheGeometry(prof, 144).rotateZ(Math.PI / 2);
  B.add(M.tire, tire);
  // リム・スポーク・ハブ
  const rimP = [[W.rim - 0.022, -W.w * 0.42], [W.rim + 0.012, -W.w * 0.42], [W.rim + 0.012, -W.w * 0.36], [W.rim, -W.w * 0.34], [W.rim, W.w * 0.34], [W.rim + 0.012, W.w * 0.36], [W.rim + 0.012, W.w * 0.42], [W.rim - 0.022, W.w * 0.42]].map(([r, y]) => new THREE.Vector2(r, y));
  B.add(M.wheel, new THREE.LatheGeometry(rimP, 128).rotateZ(Math.PI / 2));
  for (let i = 0; i < W.spokes; i++) {
    const a = (i / W.spokes) * Math.PI * 2, r0 = 0.06, r1 = W.rim - 0.02;
    const s = new THREE.BoxGeometry(0.03, r1 - r0, 0.028).translate(0, (r0 + r1) / 2, 0).rotateX(a);
    B.add(M.wheel, s);
  }
  B.add(M.wheel, new THREE.CylinderGeometry(0.07, 0.07, W.w * 0.7, 20).rotateZ(Math.PI / 2));
  B.add(M.alloy, new THREE.CylinderGeometry(0.022, 0.022, W.w * 0.9 + 0.12, 10).rotateZ(Math.PI / 2));   // 車軸
  // ブレーキの円盤(右側 = -X)
  const dr = front ? [0.155, 0.095] : [0.12, 0.07];
  const disc = new THREE.RingGeometry(dr[1], dr[0], 96, 1).rotateY(-Math.PI / 2).translate(-W.w * 0.42 - 0.012, 0, 0);
  // UV を円盤の絵に合わせる
  const p = disc.attributes.position, uv = disc.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getZ(i) / (2 * dr[0]), 0.5 + p.getY(i) / (2 * dr[0]));
  const discMesh = new THREE.Mesh(disc, M.disc); discMesh.material.side = THREE.DoubleSide; g.add(discMesh);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; B.add(M.alloy, rod([-W.w * 0.42 - 0.012, Math.cos(a) * 0.06, Math.sin(a) * 0.06], [-W.w * 0.42 - 0.012, Math.cos(a) * (dr[1] + 0.005), Math.sin(a) * (dr[1] + 0.005)], 0.008, 6)); }
  if (!front) {   // 後ろ: 左にスプロケット
    const sp = new THREE.CylinderGeometry(0.11, 0.11, 0.008, 40).rotateZ(Math.PI / 2).translate(W.w * 0.42 + 0.02, 0, 0);
    B.add(M.alloy, sp);
  }
  B.build(g, front ? 'front-wheel' : 'rear-wheel');
  return g;
}

// ---------- 車体 ----------
export function buildBike(cfg) {
  const M = makeMaterials(cfg);
  const root = new THREE.Group(); root.name = 'bike';
  const lean = new THREE.Group(); lean.name = 'lean'; root.add(lean);          // 傾き(地面の線のまわり)
  const body = new THREE.Group(); body.name = 'body'; lean.add(body);           // 振動
  const B = new Bucket();
  const Wf = cfg.wheels.front, Wr = cfg.wheels.rear, ay = cfg.wheels.axleY;

  // 後輪
  const rearWheel = buildWheel(Wr, M, false); rearWheel.position.set(0, ay, Wr.z); body.add(rearWheel);

  // ---- フレーム(黒い鋼管) ----
  const St = cfg.steer, top = V(St.top), rake = THREE.MathUtils.degToRad(St.rake);
  const axis = new THREE.Vector3(0, -Math.cos(rake), Math.sin(rake));          // ハンドルの軸(上から下へ)
  const headBot = top.clone().addScaledVector(axis, 0.2);
  B.add(M.frame, rod(top.toArray(), headBot.toArray(), 0.035, 14));
  const pv = cfg.pivot;
  for (const s of [1, -1]) {
    const x = (v) => v * s;
    B.add(M.frame, tube([[0, top.y - 0.1, top.z + 0.01], [x(0.08), 0.84, 0.05], [x(0.11), 0.76, -0.20], [x(0.12), 0.66, -0.30], [x(0.12), pv[1] + 0.06, pv[2]]], 0.016));
    B.add(M.frame, tube([[0, headBot.y + 0.02, headBot.z], [x(0.09), 0.64, 0.33], [x(0.11), 0.46, 0.26], [x(0.12), 0.40, 0.16]], 0.016));
    B.add(M.frame, rod([x(0.11), 0.84, -0.06], [x(0.12), 0.52, 0.10], 0.012), rod([x(0.12), 0.74, -0.24], [x(0.12), 0.46, -0.05], 0.012));
    // 後ろのフレーム(シートの下)とショックの上の留め具
    B.add(M.frame, tube([[x(0.11), 0.74, -0.26], [x(0.11), 0.70, -0.60], [x(0.09), 0.70, -0.92]], 0.013));
    B.add(M.frame, rod([x(0.12), pv[1] + 0.06, pv[2] - 0.02], [x(0.12), cfg.shock.y1 + 0.03, cfg.shock.z + 0.04], 0.013));
    // ピボットの板
    B.add(M.frame, rbox(0.03, 0.2, 0.14, x(0.125), pv[1] + 0.02, pv[2], 0.01));
  }

  // ---- エンジン(並列2気筒、ほぼ黒い塊) ----
  const E = new THREE.Group(); E.name = 'engine'; body.add(E);
  const EB = new Bucket();
  EB.add(M.engine, rbox(0.32, 0.24, 0.44, 0, 0.31, 0.0, 0.05));                   // クランクケース
  EB.add(M.engine, rbox(0.30, 0.2, 0.2, 0, 0, 0, 0.03).rotateX(-0.25).translate(0, 0.48, 0.15));   // シリンダー
  EB.add(M.engine, rbox(0.32, 0.1, 0.24, 0, 0.6, 0.18, 0.03));                     // ヘッド
  EB.add(M.cover, rbox(0.3, 0.05, 0.22, 0, 0.67, 0.17, 0.02));                     // ヘッドのふた
  EB.add(M.cover, new THREE.CylinderGeometry(0.11, 0.115, 0.03, 32).rotateZ(Math.PI / 2).translate(-0.175, 0.32, -0.05));   // クラッチのふた(右)
  EB.add(M.cover, new THREE.CylinderGeometry(0.08, 0.085, 0.03, 28).rotateZ(Math.PI / 2).translate(0.175, 0.3, 0.12));     // 発電機のふた(左)
  EB.add(M.engine, rbox(0.22, 0.06, 0.3, 0, 0.18, -0.02, 0.02));                   // 油の皿
  for (let i = 0; i < 6; i++) EB.add(M.cover, rbox(0.31, 0.006, 0.16, 0, 0.41 + i * 0.022, 0.11 + i * 0.005, 0.002));   // 縁の線
  // ラジエーターと左右の覆い
  const R = cfg.radiator;
  EB.add(M.dark, rbox(R.w, R.h, 0.05, 0, R.top - R.h / 2, R.z, 0.01));
  EB.add(M.cover, new THREE.PlaneGeometry(R.w - 0.03, R.h - 0.03).translate(0, R.top - R.h / 2, R.z + 0.026));
  for (const s of [1, -1]) EB.add(M.paint, rbox(0.02, R.h + 0.04, 0.24, 0, 0, 0, 0.008).rotateY(s * 0.12).translate(s * (R.w / 2 + 0.01), R.top - R.h / 2, R.z - 0.06));
  // 排気: 2本の管が前から下へ回り、エンジンの下で集まって右のマフラーへ
  const X = cfg.exhaust;
  for (const s of [1, -1]) EB.add(M.header, tube([[s * 0.06, 0.6, 0.25], [s * 0.07, 0.5, 0.31], [s * 0.06, 0.3, 0.30], [s * 0.045, 0.2, 0.24], [s * 0.02, X.collectorY + 0.03, X.collectorZ + 0.08], [0, X.collectorY + 0.03, X.collectorZ - 0.05]], 0.02, 40, 10));
  EB.add(M.header, rbox(0.17, 0.07, 0.24, 0, X.collectorY + 0.035, X.collectorZ - 0.12, 0.03));
  const Mu = cfg.muffler, mf = V(Mu.from), mt = V(Mu.to);
  EB.add(M.header, tube([[0, X.collectorY + 0.04, X.collectorZ - 0.24], [-0.1, 0.19, -0.26], mf.clone().add(new THREE.Vector3(0.02, -0.01, 0.06)).toArray(), mf.toArray()], 0.026, 24, 10));
  const mc = mf.clone().lerp(mt, Mu.coverTo);
  EB.add(M.mufflerCover, cone(mf.toArray(), mc.toArray(), Mu.r * 0.92, Mu.r * 1.02, 24));
  EB.add(M.muffler, cone(mc.toArray(), mt.toArray(), Mu.r * 1.02, Mu.r * 0.95, 24));
  EB.add(M.mufflerCover, cone(mt.toArray(), mt.clone().add(mt.clone().sub(mf).normalize().multiplyScalar(0.03)).toArray(), Mu.r * 0.95, Mu.r * 0.7, 24));
  EB.add(M.dark, new THREE.CircleGeometry(Mu.r * 0.45, 16).lookAt(mt.clone().sub(mf)).translate(...mt.clone().add(mt.clone().sub(mf).normalize().multiplyScalar(0.031)).toArray()));
  EB.build(E, 'engine');

  // ---- スイングアーム・ショック・チェーン ----
  for (const s of [1, -1]) {
    const a = [s * 0.11, pv[1], pv[2]], b = [s * 0.11, ay, Wr.z];
    B.add(M.frame, rod(a, b, 0.022, 10));
    const S = cfg.shock, sx = s * S.x;
    B.add(M.spring, helix([sx, S.y0 + 0.05, S.z], [sx, S.y1 - 0.06, S.z], 0.03, 9, 0.006));
    B.add(M.frame, rod([sx, S.y0, S.z], [sx, S.y1, S.z], 0.016), rod([sx, S.y1 - 0.08, S.z], [sx, S.y1, S.z], 0.026));
  }
  { // チェーン(左)
    const cx = 0.115, f = [cx, 0.37, -0.12], rf = 0.045, rr = 0.11;
    const pts = [[cx, f[1] + rf, f[2]], [cx, ay + rr, Wr.z + 0.02], [cx, ay + rr * 0.7, Wr.z - rr * 0.75], [cx, ay - rr * 0.7, Wr.z - rr * 0.75], [cx, ay - rr, Wr.z + 0.02], [cx, f[1] - rf, f[2]], [cx, f[1], f[2] + rf]];
    B.add(M.dark, tube(pts, 0.008, 80, 5, true));
  }

  // ---- 燃料タンク・シート・側面のふた ----
  B.add(M.paint, loft(cfg.tank.sections));
  const seat = loft(cfg.seat.sections, 3.2, 28, 2.2);
  B.add(M.seat, seat);
  // 側面の板(写真P): 横から見た形を押し出して左右に置く
  for (const P of cfg.panels) for (const s of [1, -1]) {
    const sh = new THREE.Shape(P.pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const eg = new THREE.ExtrudeGeometry(sh, { depth: P.t, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 2, curveSegments: 16 });
    eg.rotateY(-Math.PI / 2).translate(s * P.x + (s > 0 ? P.t : 0), 0, 0);   // 形の x(= z)→ z、押し出しは -x へ
    B.add(M.paint, eg);
  }
  B.add(M.dark, rbox(0.2, 0.18, 0.28, 0, 0.6, -0.45, 0.02));

  // ---- 後ろの泥よけ・尾灯・番号板・ウインカー ----
  const RF = cfg.rearFender, rfR = Wr.r + 0.045;
  { const g = new THREE.CylinderGeometry(rfR, rfR, RF.w, 80, 4, true, THREE.MathUtils.degToRad(RF.arcDeg[0]), THREE.MathUtils.degToRad(RF.arcDeg[1] - RF.arcDeg[0]));
    g.rotateZ(Math.PI / 2).translate(0, ay, Wr.z); B.add(M.paint, g); }
  // 後ろの覆い(写真S): 後ろの座席の下から尾灯まで
  B.add(M.paint, loft(cfg.tailCowl.sections, 2.6, 24, 1.4));
  const T = cfg.tail;
  B.add(M.dark, rbox(0.12, 0.06, 0.06, T.lamp[0], T.lamp[1], T.lamp[2] + 0.02, 0.02));
  const tailLens = rbox(0.11, 0.045, 0.02, T.lamp[0], T.lamp[1], T.lamp[2] - 0.015, 0.012);
  // 番号板の台: 覆いの下から後ろの下へ吊る。反射板つき
  B.add(M.dark, rbox(0.09, 0.03, 0.2, 0, T.signalY - 0.03, T.lamp[2] - 0.06, 0.01).rotateX(0.0));
  B.add(M.dark, rod([0, T.signalY - 0.03, T.lamp[2] - 0.12], [0, T.plate[1] + T.plateSize[1] / 2, T.plate[2] + 0.01], 0.014));
  const plate = new THREE.PlaneGeometry(T.plateSize[0], T.plateSize[1]).rotateY(Math.PI).rotateX(-0.2).translate(T.plate[0], T.plate[1], T.plate[2]);
  B.add(M.dark, rbox(T.plateSize[0] + 0.02, T.plateSize[1] + 0.02, 0.01, 0, 0, 0, 0.004).rotateX(-0.2).translate(T.plate[0], T.plate[1], T.plate[2] + 0.008));
  for (const s of [1, -1]) B.add(M.dark, rod([s * 0.03, T.signalY, T.signalZ + 0.02], [s * T.signalX, T.signalY, T.signalZ], 0.007));
  const rearAmber = [1, -1].map((s) => new THREE.SphereGeometry(0.02, 12, 8).scale(1.5, 1, 1).translate(s * (T.signalX + 0.02), T.signalY, T.signalZ));
  const reflector = new THREE.CircleGeometry(0.025, 16).rotateY(Math.PI).translate(-0.08, T.plate[1] + 0.09, T.plate[2] - 0.005);

  // ---- 足をのせる所・ペダル ----
  const P = cfg.peg;
  for (const s of [1, -1]) {
    B.add(M.rubber, rod([s * 0.13, P.y, P.z], [s * P.x, P.y, P.z], 0.016));
    B.add(M.frame, rod([s * 0.12, P.y + 0.08, P.z + 0.04], [s * 0.15, P.y, P.z], 0.012));
    B.add(M.rubber, rod([s * 0.13, 0.33, -0.56], [s * 0.22, 0.33, -0.56], 0.012));   // 後ろの人の足
  }
  B.add(M.frame, tube([[-0.16, P.y, P.z + 0.02], [-0.19, P.y + 0.02, P.z + 0.18], [-0.2, P.y + 0.05, P.z + 0.28]], 0.008));   // ブレーキペダル(右)
  B.add(M.frame, tube([[0.16, P.y + 0.06, P.z - 0.02], [0.19, P.y + 0.08, P.z + 0.16], [0.2, P.y + 0.09, P.z + 0.26]], 0.008));  // ギアのペダル(左)

  B.build(body, 'body');
  const tailMesh = new THREE.Mesh(tailLens, M.tail); tailMesh.name = 'tail-lamp'; body.add(tailMesh);
  const plateMesh = new THREE.Mesh(plate, M.plate); body.add(plateMesh);
  const ambR = new THREE.Mesh(mergeGeometries(rearAmber), M.amber); body.add(ambR);
  body.add(new THREE.Mesh(reflector, M.tail));

  // ---- ハンドルまわり(ハンドルの軸のまわりに回る) ----
  const steerPivot = new THREE.Group(); steerPivot.name = 'steer-pivot';
  steerPivot.position.copy(top);
  steerPivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), axis);   // 群れの -Y がハンドルの軸
  body.add(steerPivot);
  const steer = new THREE.Group(); steer.name = 'steer'; steerPivot.add(steer);
  body.updateMatrixWorld(true);
  const SB = new Bucket(), sGroup = new THREE.Group();   // 車の座標で作り、最後に steer へ attach
  const fwd = new THREE.Vector3(0, Math.sin(rake), Math.cos(rake));                // 軸に直角な前
  const axleF = new THREE.Vector3(0, ay, Wf.z);
  // フォーク: 軸と平行、前へずらす
  const legTop = top.clone().addScaledVector(axis, -0.03).addScaledVector(fwd, St.forkOffset);
  const alongToAxle = axleF.clone().sub(legTop).dot(axis);
  const legBot = legTop.clone().addScaledVector(axis, alongToAxle);
  for (const s of [1, -1]) {
    const off = new THREE.Vector3(s * St.forkX, 0, 0);
    const a = legTop.clone().add(off), m = legTop.clone().addScaledVector(axis, alongToAxle * 0.55).add(off), b = legBot.clone().add(off).addScaledVector(axis, 0.03);
    SB.add(M.chrome, rod(a.toArray(), m.toArray(), 0.021, 16));
    SB.add(M.frame, cone(m.clone().addScaledVector(axis, -0.02).toArray(), b.toArray(), 0.031, 0.03, 16));
  }
  // 上と下の留め具(三つ叉)
  const clampAt = (d, h) => { const c = legTop.clone().addScaledVector(axis, d); return rbox(St.forkX * 2 + 0.09, h, 0.09, 0, 0, 0, 0.015).applyQuaternion(steerPivot.quaternion).translate(c.x, c.y, c.z - 0.02); };
  SB.add(M.frame, clampAt(0.0, 0.035), clampAt(0.17, 0.045));
  // ヘッドライト
  const H = cfg.headlight, hc = new THREE.Vector3(0, H.y, H.z);
  const bucketP = [[0.0, -H.depth], [H.r * 0.65, -H.depth], [H.r * 0.95, -H.depth * 0.45], [H.r * 1.02, -0.01], [H.r * 1.02, 0.0]].map(([r, y]) => new THREE.Vector2(r, y));
  SB.add(M.paint, new THREE.LatheGeometry(bucketP, 80).rotateX(Math.PI / 2).translate(hc.x, hc.y, hc.z));
  SB.add(M.chrome, new THREE.TorusGeometry(H.r * 1.0, 0.009, 12, 96).translate(hc.x, hc.y, hc.z + 0.004));
  const refl = new THREE.LatheGeometry([[0.012, -0.05], [H.r * 0.5, -0.035], [H.r * 0.92, 0.0]].map(([r, y]) => new THREE.Vector2(r, y)), 80).rotateX(Math.PI / 2).translate(hc.x, hc.y, hc.z - 0.008);
  const glass = new THREE.SphereGeometry(H.r * 0.97, 80, 20, 0, Math.PI * 2, 0, 0.5).rotateX(Math.PI / 2).scale(1, 1, 0.35).translate(hc.x, hc.y, hc.z - 0.005);
  for (const s of [1, -1]) {   // ライトの台(フォークから)
    SB.add(M.frame, rod([s * (St.forkX - 0.01), H.y + 0.02, H.z - 0.12], [s * (H.r * 0.9), H.y, H.z - 0.06], 0.01));
    SB.add(M.dark, rod([s * 0.1, H.y - 0.06, H.z - 0.09], [s * 0.15, H.y - 0.06, H.z - 0.09], 0.008));   // 前のウインカーの棒
  }
  const frontAmber = [1, -1].map((s) => new THREE.SphereGeometry(0.022, 12, 8).scale(1.4, 1, 1).translate(s * 0.165, H.y - 0.06, H.z - 0.09));
  // ハンドル
  const Bc = cfg.bar, cl = Bc.clamp, gp = Bc.grip;
  SB.add(M.frame, rod([0, cl[1] - 0.05, cl[2] + 0.02], cl, 0.018));   // ライザー
  SB.add(M.chrome, tube([[-gp[0], gp[1], gp[2]], [-gp[0] * 0.72, gp[1] + 0.025, gp[2] + 0.02], [-0.15, cl[1], cl[2] - 0.005], [0, cl[1] + 0.005, cl[2]], [0.15, cl[1], cl[2] - 0.005], [gp[0] * 0.72, gp[1] + 0.025, gp[2] + 0.02], gp], Bc.r, 60, 10));
  for (const s of [1, -1]) {
    const gEnd = new THREE.Vector3(s * gp[0], gp[1], gp[2]), gIn = new THREE.Vector3(s * (gp[0] - 0.13), gp[1] + 0.012, gp[2] + 0.012);
    SB.add(M.rubber, rod(gIn.toArray(), gEnd.toArray(), 0.017, 12));
    SB.add(M.dark, rbox(0.06, 0.05, 0.05, s * (gp[0] - 0.16), gp[1] + 0.02, gp[2] + 0.02, 0.012));   // スイッチ
    SB.add(M.alloy, tube([[s * (gp[0] - 0.17), gp[1] + 0.01, gp[2] + 0.06], [s * (gp[0] - 0.06), gp[1] - 0.005, gp[2] + 0.1], [s * (gp[0] + 0.01), gp[1] - 0.01, gp[2] + 0.085]], 0.008, 16, 6));   // レバー
    // ミラー
    const Mr = cfg.mirror, mc2 = [s * Mr.x, Mr.top - Mr.r, Mr.stemFrom[2] + 0.02];
    SB.add(M.frame, tube([[s * Mr.stemFrom[0], Mr.stemFrom[1] + 0.02, Mr.stemFrom[2]], [s * (Mr.stemFrom[0] + 0.015), Mr.top - Mr.r * 2.6, Mr.stemFrom[2] - 0.01], [s * (Mr.x - 0.01), mc2[1] - Mr.r * 0.9, mc2[2] - 0.02]], 0.0075, 20, 6));
    SB.add(M.frame, new THREE.CylinderGeometry(Mr.r, Mr.r, 0.025, 56).rotateX(Math.PI / 2).translate(...mc2));
    SB.add(M.chrome, new THREE.CircleGeometry(Mr.r * 0.9, 56).rotateY(Math.PI).translate(mc2[0], mc2[1], mc2[2] - 0.0135));
  }
  // メーター
  const meterAt = [0, cl[1] + 0.05, cl[2] + 0.06];
  SB.add(M.frame, new THREE.CylinderGeometry(0.05, 0.045, 0.04, 28).rotateX(-1.0).translate(...meterAt));
  const meterFace = new THREE.CircleGeometry(0.042, 28).rotateX(-Math.PI / 2 - 0.57).translate(meterAt[0], meterAt[1] + 0.022, meterAt[2] - 0.012);
  // 前の泥よけ
  const FF = cfg.frontFender, ffR = Wf.r + 0.028;
  { const g = new THREE.CylinderGeometry(ffR, ffR, FF.w, 80, 4, true, THREE.MathUtils.degToRad(FF.arcDeg[0]), THREE.MathUtils.degToRad(FF.arcDeg[1] - FF.arcDeg[0]));
    g.rotateZ(Math.PI / 2).translate(axleF.x, axleF.y, axleF.z); SB.add(M.paint, g);
    for (const s of [1, -1]) SB.add(M.frame, rod([s * 0.08, ay + 0.1, Wf.z - 0.05], [s * 0.08, ay + ffR - 0.02, Wf.z - 0.1], 0.008)); }
  // 前のブレーキのはさみ(右、フォークの後ろ)
  SB.add(M.frame, rbox(0.04, 0.12, 0.07, 0, 0, 0, 0.015).rotateX(0.5).translate(-Wf.w * 0.42 - 0.03, ay + 0.1, Wf.z - 0.11));
  SB.build(sGroup, 'steer');
  const headGlass = new THREE.Mesh(glass, M.headGlass); headGlass.name = 'headlight-glass'; sGroup.add(headGlass);
  const headRefl = new THREE.Mesh(refl, M.reflector); sGroup.add(headRefl);
  const meterMesh = new THREE.Mesh(meterFace, M.meter); sGroup.add(meterMesh);
  const ambF = new THREE.Mesh(mergeGeometries(frontAmber), M.amber); sGroup.add(ambF);
  const frontWheel = buildWheel(Wf, M, true); frontWheel.position.copy(axleF); sGroup.add(frontWheel);
  // 車の座標で作ったものを、回る群れへ移す(見た目の位置はそのまま)
  for (const c of [...sGroup.children]) steer.attach(c);

  // ヘッドライトの光(路面を照らす)
  const Lc = cfg.lights;
  const headSpot = new THREE.SpotLight(Lc.head, 0, 40, THREE.MathUtils.degToRad(Lc.headAngleDeg), 0.45, 1.4);
  headSpot.position.copy(hc).add(new THREE.Vector3(0, 0, 0.06));
  headSpot.castShadow = true; headSpot.shadow.mapSize.set(2048, 2048); headSpot.shadow.bias = -0.0005; headSpot.shadow.camera.near = 0.2;
  const spotT = new THREE.Object3D(); spotT.position.copy(hc).add(new THREE.Vector3(0, -0.85, 6));
  sGroup.add(headSpot, spotT); headSpot.target = spotT;
  steer.attach(headSpot); steer.attach(spotT);
  const tailLight = new THREE.PointLight(Lc.tail, 0, 2.2, 2); tailLight.position.set(0, T.lamp[1], T.lamp[2] - 0.1); body.add(tailLight);

  // ---- サイドスタンド(左) ----
  const Sd = cfg.stand, stand = new THREE.Group(); stand.name = 'stand'; stand.position.set(...Sd.pivot); body.add(stand);
  const leg = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.014, 0.016, Sd.len, 10).translate(0, -Sd.len / 2, 0).toNonIndexed(), new THREE.BoxGeometry(0.05, 0.012, 0.035).translate(0, -Sd.len, 0).toNonIndexed()]), M.frame);
  leg.castShadow = true; stand.add(leg);
  // 出したとき: 足の先が、車を左へ傾けたときの地面に着く向き
  const lr = THREE.MathUtils.degToRad(Sd.leanDeg), foot = new THREE.Vector3(0.31, 0.31 * Math.tan(lr), Sd.pivot[2] + 0.06);
  const dDown = foot.clone().sub(V(Sd.pivot)).normalize(), dUp = new THREE.Vector3(0.05, 0.08, -1).normalize();
  const qDown = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dDown), qUp = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dUp);

  return {
    root, lean, body, engine: E, steer, steerPivot, frontWheel, rearWheel, stand, M, headSpot, tailLight,
    standQ: (t) => stand.quaternion.slerpQuaternions(qUp, qDown, t),
    standLean: lr,
  };
}
