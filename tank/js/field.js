// 演習場: 黒い火山性の土の地面(ゆるい起伏・履帯の跡とわだち)、奥の針葉樹の林、霧のかかった山並み、曇り空、
// 黄色いロープと杭。値は data/tank.json の field / sky。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function buildField(cfg, path) {
  const F = cfg.field, S = cfg.sky;
  const group = new THREE.Group(); group.name = 'field';

  // ---- 地面の高さ(ゆるい起伏。中央の展示場所は平らに近く) ----
  const heightAt = (x, z) => {
    const r = Math.hypot(x, z);
    const flat = THREE.MathUtils.smoothstep(r, F.flatR, F.flatR + 30);
    return F.relief * (Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.038) * 0.6 + Math.sin(x * 0.11 + z * 0.07) * 0.25) * (0.35 + 0.65 * flat)
      + flat * F.hills * Math.max(0, Math.sin(x * 0.012) + Math.cos(z * 0.015));
  };

  // ---- 地面のテクスチャ: 黒い土、明るい砂利の粒、わだち、履帯の跡 ----
  const T = F.tex;
  const c = document.createElement('canvas'); c.width = T.size; c.height = T.size;
  const x = c.getContext('2d', { willReadFrequently: true });
  const toC = (wx, wz) => [(wx / T.span + 0.5) * T.size, (wz / T.span + 0.5) * T.size];
  const ppm = T.size / T.span;
  x.fillStyle = T.soil; x.fillRect(0, 0, T.size, T.size);
  // 大きなむら
  const r = rng(5);
  for (let i = 0; i < 260; i++) {
    const [u, v] = [r() * T.size, r() * T.size], rad = (8 + r() * 26) * ppm;
    const g = x.createRadialGradient(u, v, 0, u, v, rad);
    const k = r() < 0.3 ? 'rgba(58,52,46,0.08)' : 'rgba(14,12,11,0.14)';
    g.addColorStop(0, k); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(u - rad, v - rad, rad * 2, rad * 2);
  }
  // わだち(演習場を走った跡): 走る道に沿って、2本の暗い帯と、履帯の板の跡
  const trackMarks = (pts, width, gauge, alpha) => {
    for (const side of [-1, 1]) {
      x.strokeStyle = `rgba(10,9,8,${alpha})`; x.lineWidth = width * ppm; x.lineCap = 'round'; x.lineJoin = 'round';
      x.beginPath();
      pts.forEach((p, i) => { const [u, v] = toC(p.x + p.nx * gauge * side, p.z + p.nz * gauge * side); i ? x.lineTo(u, v) : x.moveTo(u, v); });
      x.stroke();
      // 板の跡(短い横線)
      x.strokeStyle = `rgba(60,54,48,${alpha * 0.6})`; x.lineWidth = Math.max(1, 0.05 * ppm);
      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        const cx = p.x + p.nx * gauge * side, cz = p.z + p.nz * gauge * side;
        const [a1, b1] = toC(cx - p.nx * width / 2, cz - p.nz * width / 2), [a2, b2] = toC(cx + p.nx * width / 2, cz + p.nz * width / 2);
        x.beginPath(); x.moveTo(a1, b1); x.lineTo(a2, b2); x.stroke();
      }
    }
  };
  const along = (curve, n, off = 0) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = curve.getPointAt(t), d = curve.getTangentAt(t);
      out.push({ x: p.x + d.z * off, z: p.z - d.x * off, nx: d.z, nz: -d.x });
    }
    return out;
  };
  trackMarks(along(path, 1400), 0.55, 1.3, 0.42);
  trackMarks(along(path, 1400, 2.4), 0.55, 1.3, 0.18);
  for (const ruts of F.ruts) {   // ほかの車が通った跡
    const cv = new THREE.CatmullRomCurve3(ruts.map(([a, b]) => new THREE.Vector3(a, 0, b)));
    trackMarks(along(cv, 600), 0.55, 1.3, 0.25);
  }
  // 細かい粒(明るい火山礫と暗い粒)
  {
    const img = x.getImageData(0, 0, T.size, T.size), d = img.data, rr = rng(9);
    for (let i = 0; i < d.length; i += 4) {
      const n = rr();
      const k = n > 0.992 ? 22 : n < 0.08 ? -14 : (rr() - 0.5) * 10;
      d[i] += k; d[i + 1] += k * 0.95; d[i + 2] += k * 0.9;
    }
    x.putImageData(img, 0, 0);
  }
  // 外側は芝(写真Aの右奥の緑)
  {
    const g = x.createRadialGradient(T.size / 2, T.size / 2, F.grassR * ppm, T.size / 2, T.size / 2, (F.grassR + 14) * ppm);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, F.grass);
    x.fillStyle = g; x.fillRect(0, 0, T.size, T.size);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;

  const geo = new THREE.PlaneGeometry(T.span, T.span, F.segments, F.segments);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.97 });
  // 近くで見ても粗く見えるよう、細かい粒の明暗を足す(世界座標のノイズ)
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nfloat fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }')
      .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec2 q = vWP.xz * 18.0; float g = fh(floor(q)); float g2 = fh(floor(q * 0.31)); diffuseColor.rgb *= 0.82 + 0.3 * g * (0.6 + 0.4 * g2); }');
  };
  const ground = new THREE.Mesh(geo, mat); ground.name = 'ground'; ground.receiveShadow = true;
  group.add(ground);
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: F.outerColor, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.4; group.add(outer);

  // ---- 林(針葉樹) ----
  {
    const rr = rng(21), spots = [];
    for (let i = 0; spots.length < F.trees.count && i < F.trees.count * 10; i++) {
      const a = rr() * Math.PI * 2, d = F.trees.r0 + rr() * (F.trees.r1 - F.trees.r0);
      if (F.trees.gaps.some(([a0, a1]) => a > a0 && a < a1)) continue;
      const tx = Math.cos(a) * d, tz = Math.sin(a) * d;
      spots.push([tx, heightAt(tx, tz), tz, 0.6 + rr() * rr() * 1.4]);
    }
    const parts = [];
    for (let k = 0; k < 4; k++) parts.push(new THREE.ConeGeometry(2.6 - k * 0.5, 4.2, 7).translate(0, 4 + k * 2.6, 0).toNonIndexed());
    parts.push(new THREE.CylinderGeometry(0.25, 0.35, 3, 5).translate(0, 1.5, 0).toNonIndexed());
    const tg = mergeGeometries(parts);
    const trees = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ color: F.trees.color, roughness: 0.95 }), spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    const tc = new THREE.Color();
    spots.forEach(([tx, ty, tz, s], i) => {
      trees.setMatrixAt(i, m.compose(new THREE.Vector3(tx, ty - 0.3, tz), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i), new THREE.Vector3(s * (0.8 + (i % 3) * 0.15), s * (0.85 + ((i * 7) % 5) * 0.12), s)));
      trees.setColorAt(i, tc.set(F.trees.color).multiplyScalar(0.75 + ((i * 13) % 7) * 0.08));
    });
    trees.name = 'trees'; group.add(trees);
    // 広葉樹(丸い樹冠)を混ぜて、林の形を不ぞろいにする
    const blob = mergeGeometries([0, 1, 2].map((k) => new THREE.IcosahedronGeometry(2.4 - k * 0.4, 0).translate((k - 1) * 1.3, 4.5 + k * 1.2, (k % 2) * 0.8)).concat([new THREE.CylinderGeometry(0.25, 0.35, 3, 5).translate(0, 1.5, 0).toNonIndexed()]));
    const nB = Math.round(spots.length * F.trees.broadleaf);
    const broad = new THREE.InstancedMesh(blob, new THREE.MeshStandardMaterial({ color: F.trees.broadColor, roughness: 0.95, flatShading: true }), nB);
    for (let i = 0; i < nB; i++) {
      const a = rr() * Math.PI * 2, dd = F.trees.r0 - 6 + rr() * (F.trees.r1 - F.trees.r0), s = 0.8 + rr() * 0.8;
      const bx = Math.cos(a) * dd, bz = Math.sin(a) * dd;
      broad.setMatrixAt(i, m.compose(new THREE.Vector3(bx, heightAt(bx, bz) - 0.3, bz), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7), new THREE.Vector3(s, s * (0.9 + rr() * 0.4), s)));
      broad.setColorAt(i, tc.set(F.trees.broadColor).multiplyScalar(0.8 + rr() * 0.35));
    }
    broad.name = 'broadleaf'; group.add(broad);
  }

  // ---- 山並み(奥ほど白く霞む。帯状の形を3重に) ----
  S.ridges.forEach((R, idx) => {
    const n = 220, pos = [], col = [];
    const cc = new THREE.Color(R.color).lerp(new THREE.Color(S.fog), R.fade ?? 0), rr = rng(31 + idx);   // 霧で霞んだ色(霧の計算は使わない)
    const ph = [rr() * 6, rr() * 6, rr() * 6];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      let h = R.h * (0.55 + 0.25 * Math.sin(a * 3 + ph[0]) + 0.15 * Math.sin(a * 7 + ph[1]) + 0.07 * Math.sin(a * 17 + ph[2]));
      if (R.peak) { const da = ((a - R.peak[0] + Math.PI) % (Math.PI * 2)) - Math.PI; h += R.peak[1] * Math.exp(-(da * da) / 0.08); }
      const cx = Math.cos(a) * R.r, cz = Math.sin(a) * R.r;
      pos.push(cx, -5, cz, cx, h, cz);
      col.push(cc.r, cc.g, cc.b, cc.r * 1.15, cc.g * 1.15, cc.b * 1.15);
    }
    const idxs = [];
    for (let i = 0; i < n; i++) { const a = i * 2; idxs.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idxs);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    m.renderOrder = -1 + idx * 0.0;
    m.name = 'ridge' + idx; group.add(m);
  });

  // ---- 黄色いロープと杭 ----
  {
    const Rp = F.rope, parts = [], poles = [];
    const corners = Rp.rect;   // [x0, z0, x1, z1]
    const edges = [[corners[0], corners[1], corners[2], corners[1]], [corners[2], corners[1], corners[2], corners[3]], [corners[2], corners[3], corners[0], corners[3]], [corners[0], corners[3], corners[0], corners[1]]];
    for (const [ax, az, bx, bz] of edges) {
      const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / Rp.spacing);
      for (let i = 0; i < n; i++) {
        const u0 = i / n, u1 = (i + 1) / n;
        const x0 = ax + (bx - ax) * u0, z0 = az + (bz - az) * u0, x1 = ax + (bx - ax) * u1, z1 = az + (bz - az) * u1;
        poles.push(new THREE.CylinderGeometry(0.03, 0.03, Rp.h, 5).translate(x0, heightAt(x0, z0) + Rp.h / 2, z0).toNonIndexed());
        const pts = [];
        for (let k = 0; k <= 8; k++) { const u = k / 8, xx = x0 + (x1 - x0) * u, zz = z0 + (z1 - z0) * u; pts.push(new THREE.Vector3(xx, heightAt(xx, zz) + Rp.h - 0.08 - Math.sin(u * Math.PI) * Rp.sag, zz)); }
        parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.012, 4, false).toNonIndexed());
      }
    }
    group.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: Rp.color, roughness: 0.7 })));
    group.add(new THREE.Mesh(mergeGeometries(poles), new THREE.MeshStandardMaterial({ color: Rp.poleColor, roughness: 0.8 })));
  }

  // ---- 曇り空 ----
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2500, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(S.top) }, hor: { value: new THREE.Color(S.horizon) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 vP; void main(){ float h = clamp(vP.y, 0.0, 1.0); gl_FragColor = vec4(mix(hor, top, pow(h, 0.6)), 1.); }',
  }));
  sky.renderOrder = -1; group.add(sky);

  // 時間帯: 空・霧の色と、山並みの明るさ
  const ridges = group.children.filter((o) => o.name.startsWith('ridge'));
  function setTime(t) { sky.material.uniforms.top.value.set(t.top); sky.material.uniforms.hor.value.set(t.horizon); ridges.forEach((o) => o.material.color.set(t.ridge)); }

  return { group, ground, heightAt, setTime };
}
