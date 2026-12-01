// D51 の形を data/d51.json の部品リストから組み立てる
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeMerge } from './merge.js';

const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- 生成テクスチャ ----------
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// 周期のある値ノイズ(継ぎ目なし)。灰色1枚で粗さ(G)と凹凸(R)を兼ねる
export function noiseTexture(seed, amount, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(size, size); const r = rng(seed);
  const grid = (n) => { const g = []; for (let i = 0; i < n * n; i++) g.push(r()); return g; };
  const octs = [[8, 0.5], [32, 0.3], [128, 0.2]].map(([n, w]) => ({ n, w, g: grid(n) }));
  const smp = (o, x, y) => {
    const fx = x * o.n / size, fy = y * o.n / size, x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0, n = o.n, g = o.g;
    const a = g[(y0 % n) * n + (x0 % n)], b = g[(y0 % n) * n + ((x0 + 1) % n)];
    const c2 = g[((y0 + 1) % n) * n + (x0 % n)], d = g[((y0 + 1) % n) * n + ((x0 + 1) % n)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (a * (1 - sx) + b * sx) * (1 - sy) + (c2 * (1 - sx) + d * sx) * sy;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0; for (const o of octs) v += smp(o, x, y) * o.w;
    const g = Math.round(255 * clamp(1 - amount * v, 0, 1));
    const i = (y * size + x) * 4; img.data[i] = g; img.data[i + 1] = g; img.data[i + 2] = g; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  return t;
}

function speckleTexture(seed, base, spread, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(size, size); const r = rng(seed);
  const col = new THREE.Color(base).convertLinearToSRGB();   // キャンバスには sRGB の値で書く(線形のまま書くと暗く沈む)
  // 石の粒: 小さなセルごとに明るさを変える
  const cell = 6, n = size / cell, lum = []; for (let i = 0; i < n * n; i++) lum.push(1 + (r() - 0.5) * spread);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = lum[Math.floor(y / cell) * n + Math.floor(x / cell)] * (0.92 + r() * 0.16);
    const i = (y * size + x) * 4;
    img.data[i] = clamp(col.r * 255 * k, 0, 255); img.data[i + 1] = clamp(col.g * 255 * k, 0, 255);
    img.data[i + 2] = clamp(col.b * 255 * k, 0, 255); img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 縞鋼板: 斜めの短い突起が交互に並ぶ高さマップ(継ぎ目なし)
export function checkerTexture(size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#5a5a5a'; g.fillRect(0, 0, size, size);
  const cell = size / 4;
  for (let j = -1; j <= 4; j++) for (let i = -1; i <= 4; i++) {
    g.save(); g.translate((i + 0.5) * cell, (j + 0.5) * cell); g.rotate(((i + j) % 2 ? 1 : -1) * Math.PI / 4);
    const grd = g.createLinearGradient(0, -4, 0, 4); grd.addColorStop(0, '#9a9a9a'); grd.addColorStop(0.5, '#e6e6e6'); grd.addColorStop(1, '#9a9a9a');
    g.fillStyle = grd; g.beginPath(); g.roundRect(-cell * 0.36, -cell * 0.11, cell * 0.72, cell * 0.22, cell * 0.11); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return t;
}

// ナンバープレート(黒地・金枠・金文字)
export function makePlate(text, S = { bg: '#0c0c0d', frame: '#e6c47a', text: '#e8c77e' }) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const draw = (t) => {
    const g = c.getContext('2d');
    g.fillStyle = S.bg; g.fillRect(0, 0, 1024, 256);
    g.strokeStyle = S.frame; g.lineWidth = 14; g.strokeRect(16, 16, 992, 224);
    g.fillStyle = S.text; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 190; g.font = `600 ${fs}px Oswald, "Arial Narrow", sans-serif`;
    const spaced = t.split('').join(String.fromCharCode(8202));
    while (g.measureText(spaced).width > 900 && fs > 60) { fs -= 6; g.font = `600 ${fs}px Oswald, "Arial Narrow", sans-serif`; }
    g.fillText(spaced, 512, 136);
    tex.needsUpdate = true;
  };
  draw(text);
  return { tex, draw };
}

// ---------- 形 ----------
// 角の丸い箱: 細かく割った箱の頂点を「内側の箱 + 法線 × 半径」へ動かす(平らな面は平らなまま)
let GEO = { roundSegments: 3, cylSegments: [[0.3, 48], [0.1, 32], [0.03, 18], [0, 12]] };
export function setGeometryDetail(g) { if (g) GEO = { ...GEO, ...g }; }

export function roundBox(sx, sy, sz, r, m = GEO.roundSegments) {
  const g = new THREE.BoxGeometry(sx, sy, sz, 2 * m, 2 * m, 2 * m);
  const h = [sx / 2, sy / 2, sz / 2]; r = Math.min(r, h[0] - 1e-3, h[1] - 1e-3, h[2] - 1e-3);
  const p = g.attributes.position, nrm = g.attributes.normal;
  const v = new THREE.Vector3(), inner = new THREE.Vector3(), d = new THREE.Vector3();
  // 頂点を角の近くに集める(中央は1区間、角に m-1 区間)
  const remap = (u, hh) => { const s = Math.sign(u), a = Math.abs(u) / hh * m; return s * (a <= 1 ? (hh - r) * a : hh - r + r * (a - 1) / (m - 1)); };
  for (let i = 0; i < p.count; i++) {
    v.set(remap(p.getX(i), h[0]), remap(p.getY(i), h[1]), remap(p.getZ(i), h[2]));
    inner.set(clamp(v.x, -h[0] + r, h[0] - r), clamp(v.y, -h[1] + r, h[1] - r), clamp(v.z, -h[2] + r, h[2] - r));
    d.subVectors(v, inner); if (d.lengthSq() < 1e-12) d.fromBufferAttribute(nrm, i); d.normalize();
    v.copy(inner).addScaledVector(d, r);
    p.setXYZ(i, v.x, v.y, v.z); nrm.setXYZ(i, d.x, d.y, d.z);
  }
  return g;
}

function cylGeo(p) {
  const r2 = p.r2 ?? p.r, rm = Math.max(p.r, r2), h = p.len / 2;
  const seg = p.seg ?? GEO.cylSegments.find(([r0]) => rm > r0 || r0 === 0)[1];
  const b = Math.min(0.012, Math.min(p.r, r2) * 0.15, p.len * 0.25);
  let g;
  if (b < 0.002) g = new THREE.CylinderGeometry(p.r, r2, p.len, seg);
  else {
    const prof = [[0, -h], [r2 - b, -h], [r2, -h + b], [p.r, h - b], [p.r - b, h], [0, h]].map(([x, y]) => new THREE.Vector2(x, y));
    g = toCreasedNormals(new THREE.LatheGeometry(prof, seg), 40 * D2R);
  }
  if (p.axis === 'x') g.rotateZ(-Math.PI / 2); // +y → +x(r が前側)
  else if (p.axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

function extrudeGeo(p) {
  const flip = p.plane === 'zy';
  const v2 = ([a, b]) => new THREE.Vector2(flip ? -a : a, b);
  const shape = new THREE.Shape(p.pts.map(v2));
  for (const h of p.holes ?? []) shape.holes.push(new THREE.Path(h.map(v2)));
  const [a0, a1] = flip ? p.range : p.z;
  const bv = p.bevel ?? 0.008;
  const depth = Math.max(0.002, a1 - a0 - 2 * bv);
  let g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: bv, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, bv);
  if (flip) { g.rotateY(Math.PI / 2); g.translate(a0, 0, 0); } else g.translate(0, 0, a0);
  g = toCreasedNormals(g, 30 * D2R);
  return g;
}

function coalGeo(p, seed = 7) {
  const [sx, sy, sz] = p.size; const g = new THREE.PlaneGeometry(sx, sz, 40, 28); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position; const r = rng(seed);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const e = (1 - Math.pow(Math.abs(2 * x / sx), 4)) * (1 - Math.pow(Math.abs(2 * z / sz), 4));
    pos.setY(i, Math.max(0, sy * e + (r() - 0.5) * 0.07 * e));
  }
  g.computeVertexNormals();
  return g;
}

function tubeGeo(p) {
  const v = p.pts.map((q) => new THREE.Vector3(...q));
  let curve;
  if (p.smooth) curve = new THREE.CatmullRomCurve3(v, false, 'centripetal');
  else { curve = new THREE.CurvePath(); for (let i = 0; i < v.length - 1; i++) curve.add(new THREE.LineCurve3(v[i], v[i + 1])); }
  const segs = p.smooth ? v.length * 10 : (v.length - 1) * 2;
  return new THREE.TubeGeometry(curve, segs, p.r, p.r > 0.02 ? 10 : 7, false);
}

function latheGeo(p) {
  let g = new THREE.LatheGeometry(p.prof.map(([r, h]) => new THREE.Vector2(r, h)), 48);
  g = toCreasedNormals(g, 40 * D2R);
  if (p.axis === 'x') g.rotateZ(-Math.PI / 2); else if (p.axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

function torusGeo(p) {
  const g = new THREE.TorusGeometry(p.R, p.tube, 10, 40);
  if (p.axis === 'x') g.rotateY(Math.PI / 2); else if (p.axis === 'y') g.rotateX(Math.PI / 2);
  return g;
}

// 円周上に並ぶボルト(インスタンス化)
function ringMesh(p, mat, s) {
  const g = new THREE.CylinderGeometry(p.r, p.r, p.len, 6);
  if (p.axis === 'x') g.rotateZ(-Math.PI / 2); else if (p.axis === 'z') g.rotateX(Math.PI / 2);
  const m = new THREE.InstancedMesh(g, mat, p.n); const mtx = new THREE.Matrix4();
  for (let i = 0; i < p.n; i++) {
    const a = (i / p.n) * Math.PI * 2, u = p.R * Math.cos(a), w = p.R * Math.sin(a);
    const [x, y, z] = p.pos;
    if (p.axis === 'x') mtx.makeTranslation(x, y + w, (z + u) * s);
    else if (p.axis === 'z') mtx.makeTranslation(x + u, y + w, z * s);
    else mtx.makeTranslation(x + u, y, (z + w) * s);
    m.setMatrixAt(i, mtx);
  }
  m.name = p.name; return m;
}

// ---------- 車輪 ----------
function wheelGeos(w, cfg) {
  const R = w.d / 2, W = cfg.wheelWidth, a = -W / 2, b = W / 2, ri = R - 0.07;
  const prof = [[ri, a], [R + 0.028, a], [R + 0.028, a + 0.022], [R, a + 0.045], [R, b - 0.006], [R - 0.006, b], [ri, b], [ri, a]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  let tire = new THREE.LatheGeometry(prof, 64); tire.rotateX(Math.PI / 2); tire = toCreasedNormals(tire, 35 * D2R);
  const parts = { tire, body: [] };
  const hubR = 0.1 + 0.06 * w.d;
  const hub = new THREE.CylinderGeometry(hubR, hubR, W + 0.05, 24); hub.rotateX(Math.PI / 2); parts.body.push(hub);
  if (w.spokes > 0) {
    const len = ri - hubR + 0.02;
    for (let i = 0; i < w.spokes; i++) {
      const ang = (i + 0.5) / w.spokes * Math.PI * 2;
      const s = new THREE.BoxGeometry(len, 0.03 + 0.03 * w.d, 0.05);
      s.translate(hubR + len / 2 - 0.01, 0, 0.01); s.rotateZ(ang); parts.body.push(s);
    }
    const rim = new THREE.CylinderGeometry(ri + 0.005, ri + 0.005, 0.07, 64, 1, true); rim.rotateX(Math.PI / 2); parts.body.push(rim);
  } else {
    const disc = new THREE.CylinderGeometry(ri + 0.005, ri + 0.005, 0.03, 48); disc.rotateX(Math.PI / 2); parts.body.push(disc);
  }
  if (w.kind === 'driver') {
    const span = (w.main ? 70 : 55) * D2R, rIn = hubR + 0.12, rOut = ri - 0.005;
    const sh = new THREE.Shape();
    sh.absarc(0, 0, rOut, Math.PI - span, Math.PI + span, false);
    sh.absarc(0, 0, rIn, Math.PI + span * 0.8, Math.PI - span * 0.8, true);
    const cw = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false, curveSegments: 16 }); cw.translate(0, 0, -0.025);
    parts.body.push(cw);
    const boss = new THREE.CylinderGeometry(0.11, 0.12, 0.08, 20); boss.rotateX(Math.PI / 2); boss.translate(cfg.rods.crank, 0, b + 0.02);
    parts.body.push(boss);
    const pin = new THREE.CylinderGeometry(0.055, 0.055, w.main ? 0.3 : 0.2, 16); pin.rotateX(Math.PI / 2);
    pin.translate(cfg.rods.crank, 0, b + (w.main ? 0.15 : 0.1)); parts.pin = pin;
  }
  return parts;
}

// ---------- 組み立て ----------
export function buildD51(cfg, M, plate) {
  const root = new THREE.Group(); root.name = 'D51';
  const add = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; root.add(m); return m; };

  for (const p of cfg.parts) {
    const mat = M[p.mat] ?? M.paint;
    if (p.type === 'extrude' || p.type === 'tube') {
      const geo = p.type === 'tube' ? tubeGeo(p) : extrudeGeo(p);
      add(geo, mat, p.name);
      if (p.mirror) add(geo, mat, p.name + '_L').scale.z = -1;
      continue;
    }
    if (p.type === 'ring') {
      for (const s of p.mirror ? [1, -1] : [1]) root.add(ringMesh(p, mat, s));
      continue;
    }
    let geo;
    if (p.type === 'box') {
      const mn = Math.min(...p.size);
      geo = mn >= 0.03 ? roundBox(...p.size, Math.min(0.02, mn * 0.25), 3) : new THREE.BoxGeometry(...p.size);
    }
    else if (p.type === 'roundbox') geo = roundBox(...p.size, p.radius);
    else if (p.type === 'cyl') geo = cylGeo(p);
    else if (p.type === 'coal') geo = coalGeo(p);
    else if (p.type === 'lathe') geo = latheGeo(p);
    else if (p.type === 'torus') geo = torusGeo(p);
    else if (p.type === 'plate') {
      geo = new THREE.BoxGeometry(p.w, p.h, 0.025);
      const mats = [M.paint, M.paint, M.paint, M.paint, plate.mat, M.paint];
      const faces = p.mirror ? [1, -1] : [1];
      for (const s of faces) {
        const m = new THREE.Mesh(geo, mats); m.name = p.name;
        m.position.set(p.pos[0], p.pos[1], p.pos[2] * s);
        if (p.face === '+x') m.rotation.y = Math.PI / 2; else if (s < 0) m.rotation.y = Math.PI;
        root.add(m);
      }
      continue;
    }
    const arr = p.array ?? { n: 1, step: [0, 0, 0] };
    for (let i = 0; i < arr.n; i++) {
      for (const s of p.mirror ? [1, -1] : [1]) {
        const m = new THREE.Mesh(geo, mat); m.name = p.name + (s < 0 ? '_L' : '') + (arr.n > 1 ? '_' + i : '');
        m.position.set(p.pos[0] + arr.step[0] * i, p.pos[1] + arr.step[1] * i, (p.pos[2] + arr.step[2] * i) * s);
        if (p.rot) m.rotation.set(p.rot[0] * D2R, p.rot[1] * D2R, p.rot[2] * D2R);
        if (s < 0) m.scale.z = -1;
        root.add(m);
      }
    }
  }

  // 車輪
  const wz = cfg.wheelZ, rc = cfg.rods.crank, phase = { R: 0, L: Math.PI / 2 };
  const wheelsets = [];
  for (const w of cfg.wheels) {
    const R = w.d / 2, ws = new THREE.Group(); ws.name = 'wheelset_' + w.kind; ws.position.set(w.x, R, 0);
    const g = wheelGeos(w, cfg);
    for (const side of ['R', 'L']) {
      const outer = new THREE.Group(); const inner = new THREE.Group();
      if (side === 'R') { outer.position.z = wz; inner.rotation.z = phase.R; }
      else { outer.position.z = -wz; outer.rotation.y = Math.PI; inner.rotation.z = Math.PI - phase.L; }
      inner.add(new THREE.Mesh(g.tire, M.tire));
      for (const bg of g.body) inner.add(new THREE.Mesh(bg, M.paint));
      if (g.pin) inner.add(new THREE.Mesh(g.pin, M.steel));
      outer.add(inner); ws.add(outer);
    }
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 2 * wz, 16).rotateX(Math.PI / 2), M.darkSteel);
    ws.add(axle); ws.userData.dynamic = true; root.add(ws); wheelsets.push({ g: ws, R, w });
  }

  // ロッド・弁装置
  const R0 = cfg.wheels.find((w) => w.kind === 'driver').d / 2;
  const drivers = cfg.wheels.filter((w) => w.kind === 'driver');
  const main = drivers.find((w) => w.main);
  const rd = cfg.rods;
  const unitBar = (h, t, mat) => { const geo = roundBox(1, h, t, Math.min(0.012, t * 0.3), 3); const m = new THREE.Mesh(geo, mat); m.userData.dynamic = true; root.add(m); return m; };
  const setBar = (m, ax, ay, bx, by, z) => {
    m.position.set((ax + bx) / 2, (ay + by) / 2, z); m.rotation.z = Math.atan2(by - ay, bx - ax); m.scale.x = Math.hypot(bx - ax, by - ay);
  };
  const sides = [['R', 1], ['L', -1]].map(([k, s]) => {
    const xs = drivers.map((w) => w.x), xa = Math.max(...xs), xb = Math.min(...xs);
    const coupling = new THREE.Group(); coupling.name = 'couplingRod_' + k;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(xa - xb + 0.2, 0.11, 0.05), M.steel); bar.position.x = (xa + xb) / 2; coupling.add(bar);
    for (const x of xs) {
      const bs = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 20).rotateX(Math.PI / 2), M.steel); bs.position.x = x; coupling.add(bs);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.08, 10), M.steel); cup.position.set(x, 0.12, 0); coupling.add(cup);
    }
    coupling.position.z = s * rd.couplingZ; coupling.userData.dynamic = true; root.add(coupling);
    const mainRod = unitBar(0.15, 0.05, M.steel);
    const bigEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 20).rotateX(Math.PI / 2), M.steel); root.add(bigEnd);
    const pistonRod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 12).rotateZ(Math.PI / 2), M.steel); root.add(pistonRod);
    const crosshead = new THREE.Mesh(roundBox(0.38, 0.2, 0.13, 0.03, 3), M.steel); root.add(crosshead);
    const eccRod = unitBar(0.07, 0.035, M.steel), radiusRod = unitBar(0.07, 0.035, M.steel);
    const link = new THREE.Mesh(roundBox(0.1, 0.5, 0.05, 0.02, 3), M.steel); root.add(link);
    const lever = unitBar(0.06, 0.035, M.steel), union = unitBar(0.05, 0.03, M.steel);
    for (const o of [bigEnd, pistonRod, crosshead, link]) o.userData.dynamic = true;
    return { s, ph: phase[k], coupling, mainRod, bigEnd, pistonRod, crosshead, eccRod, link, radiusRod, lever, union };
  });

  const cx0 = main.x + Math.sqrt(rd.mainRod ** 2 - (R0 - rd.cylY) ** 2);
  function update(dist) {
    for (const ws of wheelsets) ws.g.rotation.z = -dist / ws.R;
    const rot = -dist / R0;
    for (const S of sides) {
      const th = S.ph + rot, z = S.s;
      const ox = rc * Math.cos(th), oy = rc * Math.sin(th);
      S.coupling.position.set(ox, R0 + oy, z * rd.couplingZ);
      const mx = main.x + ox, my = R0 + oy;
      const cx = mx + Math.sqrt(rd.mainRod ** 2 - (my - rd.cylY) ** 2);
      setBar(S.mainRod, cx, rd.cylY, mx, my, z * rd.mainZ);
      S.bigEnd.position.set(mx, my, z * rd.mainZ);
      S.crosshead.position.set(cx, rd.cylY, z * rd.gearZ);
      S.pistonRod.position.set((cx + rd.cylRearX) / 2, rd.cylY, z * rd.gearZ); S.pistonRod.scale.x = rd.cylRearX - cx;
      // 返りクランク → 偏心棒 → 加減リンク → 合併てこ(簡略化した動き)
      const ex = main.x + rd.returnCrank * Math.cos(th + Math.PI / 2), ey = R0 + rd.returnCrank * Math.sin(th + Math.PI / 2);
      const [px, py] = rd.linkPivot, phi = (ex - main.x) * 0.9;
      const tx = px + 0.22 * Math.sin(phi), ty = py - 0.22 * Math.cos(phi);
      setBar(S.eccRod, ex, ey, tx, ty, z * (rd.gearZ - 0.02));
      S.link.position.set(px, py, z * rd.gearZ); S.link.rotation.z = phi;
      const ux = px - 0.1 * Math.sin(phi), uy = py + 0.1 * Math.cos(phi);
      const [vx, vy] = rd.valveTop;
      setBar(S.radiusRod, ux, uy, vx, vy, z * rd.gearZ);
      const lbx = vx + (cx - cx0) * 0.25, lby = rd.cylY - 0.2;
      setBar(S.lever, vx, vy, lbx, lby, z * (rd.gearZ + 0.03));
      setBar(S.union, lbx, lby, cx, rd.cylY - 0.08, z * (rd.gearZ + 0.03));
    }
  }
  update(0);

  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingSphere();
    const big = o.geometry.boundingSphere.radius * Math.max(...o.scale.toArray().map(Math.abs)) > 0.12;
    o.castShadow = big; o.receiveShadow = true;
  });
  // 描画命令を減らす: 動かない部品は材質ごとに1つに、車輪は1軸ずつ、連結棒は1本ずつまとめる
  const stats = bakeMerge(root);
  for (const ws of wheelsets) bakeMerge(ws.g, { castShadow: false });
  for (const S of sides) bakeMerge(S.coupling);
  for (const o of [root]) o.traverse((m) => { if (m.isInstancedMesh) m.castShadow = false; });
  return { root, update, stats };
}

// ---------- 線路 ----------
export function buildTrack(cfg, M) {
  const t = cfg.track, g = new THREE.Group(); g.name = 'track';
  const len = t.from_x - t.to_x, cx = (t.from_x + t.to_x) / 2, rz = t.gauge / 2 + 0.0325;
  for (const s of [1, -1]) {
    for (const [h, w, y] of [[0.045, 0.065, -0.0225], [0.09, 0.018, -0.09], [0.02, 0.13, -0.145]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, w), M.rail); m.position.set(cx, y, s * rz); m.receiveShadow = true; g.add(m);
    }
  }
  // 枕木は見える範囲だけ(遠くは小さすぎて見えない)。レールと道床は山に入るまで続ける
  const [s0, s1] = t.sleeperRange, n = Math.ceil((s1 - s0) / t.sleeperStep) + 2;
  const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.16, 2.0), M.sleeper, n);
  const mtx = new THREE.Matrix4(); const r = rng(3); const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    mtx.makeTranslation(s1 - i * t.sleeperStep, -0.235, (r() - 0.5) * 0.03); sl.setMatrixAt(i, mtx);
    col.setScalar(0.9 + r() * 0.12); sl.setColorAt(i, col);
  }
  sl.receiveShadow = true; sl.castShadow = false;
  const sleepers = new THREE.Group(); sleepers.userData.dynamic = true; sleepers.add(sl); g.add(sleepers);
  const ballastTex = speckleTexture(11, cfg.materials.ballast.color, 0.55);
  M.ballast.map = ballastTex; M.ballast.color.set('#ffffff'); ballastTex.repeat.set(1.6, 1.6); ballastTex.anisotropy = 8;   // 浅い角度で縞が出ないように
  const bp = { plane: 'zy', pts: [[-1.45, -0.16], [-2.2, -0.45], [2.2, -0.45], [1.45, -0.16]], range: [t.to_x, t.from_x], bevel: 0 };
  const ballast = new THREE.Mesh(extrudeGeo(bp), M.ballast); ballast.receiveShadow = true; g.add(ballast);
  // 地面は背景(terrain.js)が受け持つ
  bakeMerge(g, { castShadow: false });
  return {
    group: g,
    scroll(dist) { sleepers.position.x = -(dist % t.sleeperStep); ballastTex.offset.y = -dist * 1.6; },
  };
}

/**
 * 塗装の汚れ(シェーダーで足す): 下回りほど土ぼこりで白っぽく粗く、上を向いた面はすすで暗く粗く、
 * 大きな色むら。土ぼこりの所はクリアコート(薄い艶)も弱くなる。値は materials.*.grime
 */
function addGrime(m, G) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDust = { value: new THREE.Color(G.dust) };
    sh.uniforms.uGrime = { value: new THREE.Vector4(G.dustHeight[0], G.dustHeight[1], G.dustAmount, G.soot) };
    sh.uniforms.uVar = { value: G.variation };
    sh.vertexShader = 'varying vec3 vWPos; varying vec3 vWNrm;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vWNrm = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = `varying vec3 vWPos; varying vec3 vWNrm; uniform vec3 uDust; uniform vec4 uGrime; uniform float uVar;
      float gHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float gNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(gHash(i), gHash(i + vec3(1,0,0)), f.x), mix(gHash(i + vec3(0,1,0)), gHash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(gHash(i + vec3(0,0,1)), gHash(i + vec3(1,0,1)), f.x), mix(gHash(i + vec3(0,1,1)), gHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float gDust = 0.0, gSoot = 0.0;
      ` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float n1 = gNoise(vWPos * 1.7), n2 = gNoise(vWPos * 0.35 + 3.1);
          gDust = smoothstep(uGrime.y, uGrime.x, vWPos.y) * uGrime.z * (0.55 + 0.9 * n1);
          gSoot = smoothstep(0.55, 0.95, vWNrm.y) * uGrime.w * (0.6 + 0.8 * n2);
          diffuseColor.rgb *= 1.0 + (n2 - 0.5) * uVar;
          diffuseColor.rgb = mix(diffuseColor.rgb, uDust, clamp(gDust, 0.0, 1.0));
          diffuseColor.rgb *= 1.0 - gSoot * 0.35;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + gDust * 0.25 + gSoot * 0.15, 0.04, 1.0);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= 1.0 - clamp(gDust * 1.6 + gSoot, 0.0, 0.9);
        #endif`);
  };
  m.customProgramCacheKey = () => 'grime';
}

export function makeMaterials(cfg) {
  setGeometryDetail(cfg.geometry);
  const M = {}; let seed = 1;
  for (const [k, v] of Object.entries(cfg.materials)) {
    const opt = {
      color: v.color, roughness: v.roughness, metalness: v.metalness,
      emissive: v.emissive ?? '#000000', emissiveIntensity: v.emissiveIntensity ?? 0,
    };
    const m = v.clearcoat ? new THREE.MeshPhysicalMaterial({ ...opt, clearcoat: v.clearcoat, clearcoatRoughness: v.clearcoatRoughness ?? 0.1 })
      : new THREE.MeshStandardMaterial(opt);
    if (v.rough_var) {
      const nt = noiseTexture(seed++ * 97, v.rough_var); nt.repeat.set(2, 2);
      m.roughnessMap = nt;
    }
    if (v.grime) addGrime(m, v.grime);
    if (v.pattern === 'checker') { const ct = checkerTexture(); ct.repeat.set(8, 8); m.bumpMap = ct; m.bumpScale = 1.5; }
    if (k === 'coal') m.flatShading = true;
    if (v.opacity !== undefined) { m.transparent = true; m.opacity = v.opacity; m.depthWrite = false; }
    m.name = k; M[k] = m;
  }
  return M;
}
