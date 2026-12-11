// 形を作る共通の道具(bike.js・parts.js で使う)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const V = (a) => new THREE.Vector3(...a);
export const UP = new THREE.Vector3(0, 1, 0);

// ---------- 形の部品 ----------
export function rod(a, b, r, seg = 20) {           // a から b への円柱
  const A = V(a), B = V(b), d = B.clone().sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
}
export function cone(a, b, r0, r1, seg = 28) {
  const A = V(a), B = V(b), d = B.clone().sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
}
export function tube(pts, r, seg = 48, radial = 8, closed = false) {   // 長さ方向は曲がりの数に、周りは太さに合わせる(細い線は少ない角)
  const curve = new THREE.CatmullRomCurve3(pts.map(V), closed, 'centripetal');
  const radialN = r < 0.006 ? 6 : r < 0.012 ? 10 : Math.max(radial, 16);
  return new THREE.TubeGeometry(curve, Math.max(8, Math.round(seg * 1.2)), r, radialN, closed);
}
export function rbox(w, h, d, x, y, z, r = 0.02) {   // 角の丸い箱(細かく割った立方体を内側の箱 + 法線×半径へ)
  const g = new THREE.BoxGeometry(w, h, d, 6, 6, 6), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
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
export function loft(sections0, n = 2.8, steps = 28, bottomFlat = 1.6) {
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
  for (const [k, flip] of [[0, false], [S - 1, true]]) {   // ふた(輪の点を複製して、角の法線を混ぜない)
    const ci = pos.length / 3, [z, t, b] = sections[k];
    pos.push(0, (t + b) / 2, z);
    for (let i = 0; i < steps; i++) pos.push(pos[(k * steps + i) * 3], pos[(k * steps + i) * 3 + 1], pos[(k * steps + i) * 3 + 2]);
    const back = sections[1][0] < sections[0][0];
    for (let i = 0; i < steps; i++) {
      const a = ci + 1 + i, bb = ci + 1 + (i + 1) % steps;
      (flip === back) ? idx.push(ci, bb, a) : idx.push(ci, a, bb);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}
export function helix(a, b, r, turns, wire) {          // ばね
  const pts = [], A = V(a), B = V(b), n = turns * 16;
  for (let i = 0; i <= n; i++) { const t = i / n, ang = t * turns * Math.PI * 2; pts.push(new THREE.Vector3(A.x + Math.cos(ang) * r, A.y + (B.y - A.y) * t, A.z + Math.sin(ang) * r)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, wire, 6, false);
}

// 材質ごとに集めて1つにまとめる
export class Bucket {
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


// 横から見た形(z, y の点)を、x を中心に厚み t で押し出す。bevel は面取り
export function sideShape(pts, x, t, bevel = 0.004, holes = [], bevelSegments = 2) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  for (const h of holes) s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments, curveSegments: 16 });
  g.rotateY(-Math.PI / 2); g.translate(x + t / 2, 0, 0); g.computeVertexNormals(); return g;
}
// 面の向き(法線 n)に置いた円板・リング
export function disk(r, depth, at, n, seg = 40, r0 = 0) {
  const g = r0 > 0 ? new THREE.RingGeometry(r0, r, seg) : new THREE.CylinderGeometry(r, r, depth, seg).rotateX(Math.PI / 2);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...n).normalize());
  return g.applyQuaternion(q).translate(...at);
}
