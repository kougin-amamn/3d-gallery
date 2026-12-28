// 魚: テトラの群れは Blender で作った「木をよける道筋」を流れ、触れると散って戻る。エンゼルは漂う
import * as THREE from 'three';
import * as S from './shaders.js';
import { mulberry } from './world.js';
export function createFish(U, cfg, A, tex) {
  const group = new THREE.Group(), F = cfg.fish, R = mulberry(21);
  function kind(name, n, t, mask, iris, spine, bend, emit) {
    const src = A.mesh(name), solid = A.M.meshes[name].solid * 3, all = src.index.count, a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage);
    const mk = (from, count) => { const g = new THREE.InstancedBufferGeometry(); g.index = new THREE.BufferAttribute(src.index.array.slice(from, from + count), 1); for (const k of ['position', 'normal', 'uv', 'aX']) g.setAttribute(k, src.getAttribute(k)); g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = n; return g; };
    const u = { ...U, uTex: { value: t }, uMask: { value: mask }, uIris: { value: new THREE.Vector3(...iris) }, uSpine: { value: new THREE.Vector2(...spine) }, uBend: { value: bend }, uEmit: { value: emit } };
    const body = new THREE.Mesh(mk(0, solid), new THREE.ShaderMaterial({ vertexShader: S.fishVert, fragmentShader: S.fishFrag, uniforms: u, side: THREE.DoubleSide }));
    const fins = new THREE.Mesh(mk(solid, all - solid), new THREE.ShaderMaterial({ vertexShader: S.fishVert, fragmentShader: S.fishFrag, defines: { FIN: 1 }, uniforms: u, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    for (const o of [body, fins]) { o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = name; group.add(o); } fins.renderOrder = 2;
    return { a, b, n, set(c) { body.geometry.instanceCount = fins.geometry.instanceCount = c; }, body, fins };
  }
  const L = A.lanes, NL = L.info.length, list = [];
  const order = [...Array(NL).keys()].sort(() => R() - 0.5);   // 画質を下げたとき、均等に減らす
  for (const j of order) for (let k = 0; k < F.slots; k++) list.push({ j, s: L.info[j][0] + k * F.cell, len: L.info[j][1], size: 0.86 + 0.26 * R(), p: [R() * 6.28, R() * 6.28, R() * 6.28], tail: R() * 6.28, tf: 0.85 + 0.3 * R(), o: new THREE.Vector3(), v: new THREE.Vector3(), pos: new THREE.Vector3(), boost: 0 });
  const tetra = kind('tetra', list.length, tex.tetra, tex.tetraMask, [.78, .80, .80], [.5, 1 / .36], F.bend, .30), angel = kind('angel', cfg.angels.length, tex.angel, tex.angelMask, [.75, .16, .05], [.5208, 1 / .74], .04, .05);
  let live = list.length; const wrap = F.cell * F.slots, P = L.P, N = L.N, ss = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
  const tmp = new THREE.Vector3(), dir = new THREE.Vector3(), aT = cfg.angels.map(() => 0);
  function at(j, s, len, out) { const f = Math.min(Math.max(s / len, 0), 1) * (N - 1), i = Math.min(Math.floor(f), N - 2), t = f - i, o = (j * N + i) * 3; out.set(P[o] + (P[o + 3] - P[o]) * t, P[o + 1] + (P[o + 4] - P[o + 1]) * t, P[o + 2] + (P[o + 5] - P[o + 2]) * t); return out; }
  function update(t, dt) {
    const pace = F.speed * (1 + 0.18 * Math.sin(t * 0.21));
    for (let i = 0; i < live; i++) {
      const f = list[i]; f.boost *= Math.exp(-dt * 1.1); f.s = (f.s + dt * pace * (1 + f.boost * 1.3)) % wrap;
      const s = f.s + 0.16 * Math.sin(t * 0.8 + f.p[0]) + 0.05 * Math.sin(t * 2.3 + f.p[1]);
      at(f.j, s, f.len, f.pos); at(f.j, s + 0.12, f.len, tmp); dir.subVectors(tmp, f.pos); if (dir.lengthSq() < 1e-6) dir.set(-1, 0, 0); dir.normalize();
      f.v.addScaledVector(f.o, -F.return * dt).multiplyScalar(Math.exp(-F.damp * dt)); f.o.addScaledVector(f.v, dt);
      f.pos.x += f.o.x; f.pos.y += f.o.y + 0.045 * Math.sin(t * 0.8 + f.p[2]) + 0.02 * Math.sin(t * 2.3 + f.p[0]); f.pos.z += f.o.z + 0.05 * Math.sin(t * 1.6 + f.p[1]);
      dir.y = dir.y * 0.7 + 0.07 * Math.cos(t * 0.8 + f.p[2]); dir.z += 0.16 * Math.sin(t * 1.5 + f.p[2]); dir.addScaledVector(f.v, 0.55).normalize(); if (Math.abs(dir.y) > 0.75) { dir.y *= 0.6; dir.normalize(); }
      f.tail += dt * 6.283 * F.tail * f.tf * (1 + f.boost * 1.6);
      const g = f.size * ss(0, .45, s) * ss(0, .45, f.len - s); tetra.a.setXYZW(i, f.pos.x, f.pos.y, f.pos.z, g); tetra.b.setXYZW(i, dir.x, dir.y, dir.z, f.tail);
    }
    tetra.a.needsUpdate = tetra.b.needsUpdate = true;
    cfg.angels.forEach((g, i) => { const a = t * 0.42 + g.phase; aT[i] += dt * 6.283 * g.tail * (1 + 0.25 * Math.sin(a * 1.7));
      angel.a.setXYZW(i, g.pos[0] + g.sway * Math.sin(a), g.pos[1] + 0.07 * Math.sin(a * 1.3) + 0.02 * Math.sin(a * 2.9), g.pos[2] + 0.05 * Math.sin(a + 1), g.scale);
      angel.b.setXYZW(i, g.dir[0], g.dir[1] + 0.05 * Math.sin(a * 1.3 + 1.5), g.dir[2] + 0.16 * Math.sin(a + 0.6), aT[i]); }); angel.a.needsUpdate = angel.b.needsUpdate = true;
  }
  function scatter(ray) {   // 触れた所に近い魚が離れる
    let n = 0; const c = new THREE.Vector3();
    for (let i = 0; i < live; i++) { const f = list[i]; ray.closestPointToPoint(f.pos, c); const d = c.distanceTo(f.pos); if (d > F.scatterRadius || c.distanceTo(ray.origin) < .3) continue; const k = 1 - d / F.scatterRadius; tmp.subVectors(f.pos, c); if (tmp.lengthSq() < 1e-5) tmp.set(R() - .5, R() - .5, 0); tmp.normalize(); tmp.z *= .5; tmp.y *= .8; f.v.addScaledVector(tmp, F.scatterPush * k); f.boost = Math.max(f.boost, k); n++; }
    return n;
  }
  return { group, update, scatter, setQuality(q) { live = Math.min(q.lanes, NL) * F.slots; tetra.set(live); }, get live() { return live; }, list };
}
