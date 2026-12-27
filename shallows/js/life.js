// 生き物と漂うもの: 小魚の群れ、大きめの魚、漂う粒と夜光虫、泡(設計書 3)
import * as THREE from 'three';
import * as SH from './shaders.js';
import { rng } from './world.js';

// 体長 1 の魚。+z が頭。尾びれは二股
function fishGeometry() {
  const RING = 14, SEG = 12, z0 = -0.4, z1 = 0.5;
  const P = [], I = [];
  for (let i = 0; i <= SEG; i++) {
    const u = i / SEG, z = z0 + (z1 - z0) * u;
    const hh = 0.011 + 0.082 * Math.pow(Math.sin(Math.PI * Math.min(u * 0.93 + 0.03, 1)), 0.75);
    const hw = hh * 0.42;
    for (let k = 0; k < RING; k++) {
      const a = (k / RING) * Math.PI * 2;
      P.push(Math.cos(a) * hw, Math.sin(a) * hh - (Math.sin(a) < 0 ? hh * 0.08 : 0), z);
    }
  }
  const nose = P.length / 3; P.push(0, 0.002, z1 + 0.025);
  for (let i = 0; i < SEG; i++) for (let k = 0; k < RING; k++) {
    const a = i * RING + k, b = i * RING + (k + 1) % RING, c = a + RING, d = b + RING;
    I.push(a, c, b, b, c, d);
  }
  for (let k = 0; k < RING; k++) I.push(SEG * RING + k, nose, SEG * RING + (k + 1) % RING);
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); body.setIndex(I); body.computeVertexNormals();
  // ひれ(法線は横向き。裏から見たらシェーダーで反転)
  const fins = [
    [0, 0.012, -0.4], [0, 0.115, -0.63], [0, 0, -0.53],
    [0, -0.012, -0.4], [0, 0, -0.53], [0, -0.105, -0.62],
    [0, 0.012, -0.4], [0, 0, -0.53], [0, -0.012, -0.4],
    [0, 0.085, 0.12], [0, 0.085, -0.12], [0, 0.13, -0.02],
    [0, -0.07, -0.05], [0, -0.07, -0.22], [0, -0.1, -0.16],
  ];
  const bp = body.getAttribute('position').array, bn = body.getAttribute('normal').array, bi = body.index.array;
  const vc = bp.length / 3;
  const pos = new Float32Array(bp.length + fins.length * 3), nrm = new Float32Array(pos.length);
  pos.set(bp); nrm.set(bn);
  fins.forEach((v, i) => { pos.set(v, (vc + i) * 3); nrm.set([1, 0, 0], (vc + i) * 3); });
  const idx = Array.from(bi); for (let i = 0; i < fins.length; i++) idx.push(vc + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setIndex(idx);
  return g;
}

export function createLife(U, cfg, world) {
  const group = new THREE.Group();
  const W = cfg.water, r = rng(91);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  function fishKind(def, count) {
    const geo = fishGeometry();
    const aFish = new Float32Array(count * 4);
    geo.setAttribute('aFish', new THREE.InstancedBufferAttribute(aFish, 4));
    const mat = new THREE.ShaderMaterial({ vertexShader: SH.fishVert, fragmentShader: SH.fishFrag, side: THREE.DoubleSide,
      uniforms: { ...U, uBack: { value: new THREE.Color(def.back) }, uBelly: { value: new THREE.Color(def.belly) }, uStripe: { value: new THREE.Color(def.stripe) } } });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    const fish = [];
    for (let i = 0; i < count; i++) {
      const len = def.length[0] + (def.length[1] - def.length[0]) * r();
      fish.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), len, tail: r() * 6.28, amp: 0.05 + r() * 0.02, bank: 0 });
      aFish.set([r() * 6.28, 0, 0.05, len], i * 4);
    }
    return { mesh, fish, aFish, attr: geo.getAttribute('aFish'), def };
  }
  function writeFish(k, dt) {
    k.fish.forEach((f, i) => {
      const sp = f.v.length();
      f.tail += dt * (3.5 + sp / f.len * 1.6);
      k.aFish[i * 4 + 1] = f.tail; k.aFish[i * 4 + 2] = f.amp * (0.6 + Math.min(sp / (k.def.speed * 1.2), 1) * 0.6);
      Z.copy(f.v).normalize();
      M.lookAt(Z, new THREE.Vector3(), UP);
      Q.setFromRotationMatrix(M);
      Q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), f.bank));
      S.setScalar(f.len);
      M.compose(f.p, Q, S);
      k.mesh.setMatrixAt(i, M);
    });
    k.mesh.instanceMatrix.needsUpdate = true; k.attr.needsUpdate = true;
  }

  // ---- 小魚の群れ ----
  const SC = cfg.fish.school;
  const school = fishKind(SC, SC.count);
  const c0 = new THREE.Vector3(...SC.center);
  school.fish.forEach((f) => { f.p.set(c0.x + SC.radius + (r() - 0.5) * 1.5, c0.y + (r() - 0.5) * 0.8, c0.z + (r() - 0.5) * 1.5); f.v.set(0, 0, SC.speed); });
  const tmp = new THREE.Vector3(), coh = new THREE.Vector3(), ali = new THREE.Vector3(), sep = new THREE.Vector3(), goal = new THREE.Vector3();
  function stepSchool(t, dt) {
    const th = (t / SC.lapSeconds) * Math.PI * 2;
    goal.set(c0.x + Math.cos(th) * SC.radius, c0.y + Math.sin(th * 0.7) * 0.5, c0.z + Math.sin(th) * SC.radius * 0.8);
    const F = school.fish;
    for (const f of F) {
      coh.set(0, 0, 0); ali.set(0, 0, 0); sep.set(0, 0, 0); let n = 0;
      for (const o of F) {
        if (o === f) continue;
        tmp.subVectors(o.p, f.p); const d = tmp.length();
        if (d < 1.1) { coh.add(o.p); ali.add(o.v); n++; if (d < 0.22) sep.addScaledVector(tmp, -(0.22 - d) / Math.max(d, 0.01)); }
      }
      const acc = tmp.set(0, 0, 0);
      if (n) { coh.divideScalar(n).sub(f.p); acc.addScaledVector(coh, 0.5); ali.divideScalar(n).sub(f.v); acc.addScaledVector(ali, 0.9); }
      acc.addScaledVector(sep, 6.0);
      acc.addScaledVector(goal.clone().sub(f.p), 0.22);
      const floor = world.heightAt(f.p.x, f.p.z) + 0.7;
      if (f.p.y < floor) acc.y += (floor - f.p.y) * 3;
      if (f.p.y > W.surfaceY - 1.0) acc.y -= (f.p.y - (W.surfaceY - 1.0)) * 3;
      const prevDir = f.v.clone().normalize();
      f.v.addScaledVector(acc, dt);
      const sp = THREE.MathUtils.clamp(f.v.length(), SC.speed * 0.55, SC.speed * 1.3);
      f.v.setLength(sp);
      f.v.y *= 0.96;
      const turn = prevDir.cross(f.v.clone().normalize()).y / Math.max(dt, 1e-3);
      f.bank += (THREE.MathUtils.clamp(-turn * 0.25, -0.6, 0.6) - f.bank) * Math.min(dt * 3, 1);
      f.p.addScaledVector(f.v, dt);
    }
    writeFish(school, dt);
  }

  // ---- 大きめの魚: ゆったり8の字 ----
  const BG = cfg.fish.big;
  const big = fishKind(BG, BG.count);
  const paths = big.fish.map((f, i) => ({ rx: 8 + r() * 5, rz: 6 + r() * 4, y: 1.0 + r() * 1.4, ph: r() * 6.28, w: BG.speed / 9, cx: (r() - 0.5) * 4, cz: (r() - 0.5) * 4 - 1, s: i % 2 ? 1 : -1 }));
  const pathAt = (q, t, out) => out.set(q.cx + Math.sin(q.w * t * q.s + q.ph) * q.rx, q.y + Math.sin(q.w * t * 1.7 + q.ph) * 0.35, q.cz + Math.sin(2 * q.w * t * q.s + q.ph) * q.rz * 0.5);
  function stepBig(t, dt) {
    big.fish.forEach((f, i) => {
      pathAt(paths[i], t, f.p); pathAt(paths[i], t + 0.5, tmp);
      f.v.subVectors(tmp, f.p).multiplyScalar(2);
      const fl = world.heightAt(f.p.x, f.p.z) + 0.5; if (f.p.y < fl) f.p.y = fl;
    });
    writeFish(big, dt);
  }

  // ---- 漂う粒 ----
  const P = cfg.particles, maxMotes = 4000;
  const mp = new Float32Array(maxMotes * 3), ms = new Float32Array(maxMotes * 4);
  for (let i = 0; i < maxMotes; i++) { mp.set([r() * 100, r() * 100, r() * 100], i * 3); ms.set([r(), r(), r(), r()], i * 4); }
  const mg = new THREE.BufferGeometry();
  mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('aSeed', new THREE.BufferAttribute(ms, 4));
  const moteU = { ...U, uBox: { value: new THREE.Vector3(...P.box) }, uSize: { value: P.size } };
  const motes = new THREE.Points(mg, new THREE.ShaderMaterial({ vertexShader: SH.moteVert, fragmentShader: SH.moteFrag, uniforms: moteU,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  motes.frustumCulled = false; group.add(motes);

  // ---- 泡 ----
  const B = cfg.bubbles, maxB = 80;
  const bp = new Float32Array(maxB * 3), bs = new Float32Array(maxB);
  const bubbles = Array.from({ length: maxB }, () => ({ alive: false, p: new THREE.Vector3(), s: 0, v: 0, ph: 0 }));
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('position', new THREE.BufferAttribute(bp, 3).setUsage(THREE.DynamicDrawUsage));
  bgeo.setAttribute('aSize', new THREE.BufferAttribute(bs, 1).setUsage(THREE.DynamicDrawUsage));
  const bmesh = new THREE.Points(bgeo, new THREE.ShaderMaterial({ vertexShader: SH.bubbleVert, fragmentShader: SH.bubbleFrag, uniforms: U,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  bmesh.frustumCulled = false; group.add(bmesh);
  const vents = B.vents.map((v) => ({ p: new THREE.Vector3(...v), next: 3 + r() * B.interval[1], queue: 0, gap: 0 }));
  let onBubble = null;
  function stepBubbles(dt, camPos) {
    for (const v of vents) {
      v.next -= dt;
      if (v.next <= 0) { v.queue = Math.round(B.burst[0] + r() * (B.burst[1] - B.burst[0])); v.next = B.interval[0] + r() * (B.interval[1] - B.interval[0]); }
      if (v.queue > 0 && (v.gap -= dt) <= 0) {
        const b = bubbles.find((x) => !x.alive);
        if (b) {
          b.alive = true; b.p.copy(v.p).add(new THREE.Vector3((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.03));
          b.s = 0.006 + r() * 0.01; b.v = B.rise * (0.7 + r() * 0.5); b.ph = r() * 6.28;
          onBubble?.(b.s, b.p.distanceTo(camPos));
        }
        v.queue--; v.gap = 0.08 + r() * 0.25;
      }
    }
    bubbles.forEach((b, i) => {
      if (b.alive) {
        b.ph += dt * 9;
        b.p.y += b.v * dt; b.p.x += Math.sin(b.ph) * 0.05 * dt; b.p.z += Math.cos(b.ph * 0.8) * 0.05 * dt;
        b.s *= 1 + dt * 0.04;
        if (b.p.y > W.surfaceY - 0.03) b.alive = false;
      }
      bp.set([b.p.x, b.p.y, b.p.z], i * 3); bs[i] = b.alive ? b.s * 2 : 0;
    });
    bgeo.attributes.position.needsUpdate = true; bgeo.attributes.aSize.needsUpdate = true;
  }

  return {
    group,
    update(t, dt, camPos) { stepSchool(t, dt); stepBig(t, dt); stepBubbles(dt, camPos); },
    setMoteCount(c) { mg.setDrawRange(0, Math.min(c, maxMotes)); },
    set onBubble(fn) { onBubble = fn; },
    dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); },
  };
}
