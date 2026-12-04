// 遊園地と夜空: 空・星・地面(芝生・園路・コースの下の砂利・灯りの照り返しを焼き込む)、
// 観覧車、メリーゴーラウンド、屋台、街灯と電球の飾り、木。値は data/coaster.json の park / sky。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// 光る電球の群れ(1回の描画)。phase に沿って明るさの波が流れる
export function makeBulbs(list, radius, chase, uTime) {
  const geo = new THREE.IcosahedronGeometry(radius, 0);   // 小さい電球は20面で十分(光でにじむ)
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const ph = new Float32Array(Math.max(1, list.length));
  list.forEach((b, i) => {
    mesh.setMatrixAt(i, _m.makeTranslation(b.p.x, b.p.y, b.p.z));
    mesh.setColorAt(i, b.c);
    ph[i] = b.ph ?? 0;
  });
  mesh.count = list.length;
  geo.setAttribute('aS', new THREE.InstancedBufferAttribute(ph, 1));
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.uniforms.uChase = { value: new THREE.Vector3(...chase) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aS;\nuniform float uTime;\nuniform vec3 uChase;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = 1.0 - uChase.z * (0.5 + 0.5 * sin(aS * uChase.x - uTime * uChase.y));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * vGlow, opacity );');
  };
  mesh.frustumCulled = false;
  return mesh;
}

function stripes(colors, w = 256, h = 64, n = 12, vertical = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  for (let i = 0; i < n; i++) {
    x.fillStyle = colors[i % colors.length];
    if (vertical) x.fillRect((i * w) / n, 0, w / n + 1, h); else x.fillRect(0, (i * h) / n, w, h / n + 1);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildPark(line, cfg) {
  const K = cfg.park, S = cfg.sky;
  const group = new THREE.Group(); group.name = 'park';
  const uTime = { value: 0 };
  const glows = [];   // 地面に焼き込む灯り [x, z, 半径, 色, 強さ]
  const movers = [];  // 毎フレーム動かすもの

  // ---------- 空と星 ----------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(S.zenith) }, mid: { value: new THREE.Color(S.horizon) }, glow: { value: new THREE.Color(S.cityGlow) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 glow; varying vec3 vP; void main(){ float h = max(vP.y, 0.0); vec3 c = mix(mid, top, pow(h, 0.45)); c += glow * exp(-max(vP.y,0.0) * 14.0) * 0.9; if (vP.y < 0.0) c = mid * 0.6; gl_FragColor = vec4(c, 1.); }',
  }));
  sky.name = 'sky'; sky.renderOrder = -10; group.add(sky);
  {
    const r = rng(7), n = S.stars, p = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = r() * Math.PI * 2, v = Math.acos(1 - r() * 0.95);   // 上半分(地平線近くは少なめ)
      const d = 1400;
      p.set([Math.sin(v) * Math.cos(u) * d, Math.cos(v) * d, Math.sin(v) * Math.sin(u) * d], i * 3);
      const b = 0.4 + r() ** 3 * 1.6, w = r();
      col.set([b * (0.85 + w * 0.15), b * 0.92, b * (1.0 - w * 0.12)], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false, toneMapped: false, depthWrite: false }));
    stars.name = 'stars'; stars.renderOrder = -9; group.add(stars);
  }

  // ---------- 観覧車 ----------
  {
    const W = K.wheel;
    const wg = new THREE.Group(); wg.position.set(W.x, W.hub, W.z); wg.rotation.y = W.yaw; wg.name = 'wheel';
    const frame = new THREE.MeshStandardMaterial({ color: W.frameColor, metalness: 0.6, roughness: 0.4 });
    const rot = new THREE.Group(); wg.add(rot);
    const parts = [];
    for (const z of [-W.depth / 2, W.depth / 2]) {
      parts.push(new THREE.TorusGeometry(W.radius, 0.22, 8, 96).translate(0, 0, z));
      parts.push(new THREE.TorusGeometry(W.radius * 0.55, 0.12, 6, 64).translate(0, 0, z));
      for (let i = 0; i < W.spokes; i++) {
        const a = (i / W.spokes) * Math.PI * 2;
        const sp = new THREE.CylinderGeometry(0.07, 0.07, W.radius, 5); sp.translate(0, W.radius / 2, 0); sp.rotateZ(a); sp.translate(0, 0, z);
        parts.push(sp);
      }
    }
    const hub = new THREE.CylinderGeometry(1.1, 1.1, W.depth + 0.6, 16); hub.rotateX(Math.PI / 2); parts.push(hub);
    rot.add(new THREE.Mesh(mergeGeometries(parts), frame));
    // 脚(A字が前後に2組)
    const legs = [];
    for (const z of [-W.depth / 2 - 0.8, W.depth / 2 + 0.8]) for (const sx of [-1, 1]) {
      const lg = new THREE.CylinderGeometry(0.28, 0.38, Math.hypot(W.hub, W.legSpread), 8);
      lg.translate(0, -Math.hypot(W.hub, W.legSpread) / 2, 0); lg.rotateZ(sx * Math.atan2(W.legSpread, W.hub)); lg.translate(0, 0, z);
      legs.push(lg);
    }
    wg.add(new THREE.Mesh(mergeGeometries(legs), frame));
    // ゴンドラ(いつも下向きにぶら下がる)
    const cabGeo = new THREE.CylinderGeometry(0.9, 1.1, 1.6, 10); cabGeo.translate(0, -1.3, 0);
    const cabs = new THREE.InstancedMesh(cabGeo, new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.2 }), W.cabins);
    for (let i = 0; i < W.cabins; i++) cabs.setColorAt(i, new THREE.Color(W.cabinColors[i % W.cabinColors.length]));
    wg.add(cabs);
    // 電球: 外輪とスポーク。虹色が回る
    const bl = [];
    for (const z of [-W.depth / 2, W.depth / 2]) {
      for (let i = 0; i < W.rimBulbs; i++) {
        const a = (i / W.rimBulbs) * Math.PI * 2;
        bl.push({ p: new THREE.Vector3(Math.cos(a) * (W.radius + 0.3), Math.sin(a) * (W.radius + 0.3), z), c: new THREE.Color().setHSL(i / W.rimBulbs, 0.85, 0.6).multiplyScalar(W.intensity), ph: a * 6 });
      }
      for (let i = 0; i < W.spokes; i++) {
        const a = (i / W.spokes) * Math.PI * 2;
        for (let k = 1; k <= 6; k++) bl.push({ p: new THREE.Vector3(-Math.sin(a) * W.radius * k / 7, Math.cos(a) * W.radius * k / 7, z), c: new THREE.Color(W.spokeColor).multiplyScalar(W.intensity * 0.8), ph: k * 1.3 });
      }
    }
    rot.add(makeBulbs(bl, 0.14, [1, 3, 0.55], uTime));
    const hubLight = new THREE.PointLight(W.lightColor, W.lightIntensity, 70, 1.5); hubLight.position.set(0, 0, W.depth / 2 + 3); wg.add(hubLight);
    group.add(wg);
    glows.push([W.x, W.z, W.radius * 1.3, W.glowColor, 0.55]);
    movers.push((t) => {
      rot.rotation.z = t * W.speed;
      for (let i = 0; i < W.cabins; i++) {
        const a = (i / W.cabins) * Math.PI * 2 + t * W.speed;
        cabs.setMatrixAt(i, _m.makeTranslation(Math.cos(a) * W.radius, Math.sin(a) * W.radius, 0));
      }
      cabs.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------- メリーゴーラウンド ----------
  {
    const M = K.carousel;
    const cg = new THREE.Group(); cg.position.set(M.x, 0, M.z); cg.name = 'carousel';
    const spin = new THREE.Group(); cg.add(spin);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(M.radius + 0.4, M.radius + 0.6, 0.6, 40), new THREE.MeshStandardMaterial({ color: M.baseColor, roughness: 0.6 }));
    base.position.y = 0.3; cg.add(base);
    const roofTex = stripes(M.roofColors, 512, 64, 24);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(M.radius + 0.8, M.roofHeight, 24, 1, true), new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.5, side: THREE.DoubleSide }));
    roof.position.y = M.height + M.roofHeight / 2; spin.add(roof);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(M.radius + 0.8, M.radius + 0.8, 0.9, 24, 1, true), new THREE.MeshStandardMaterial({ map: stripes(M.roofColors, 512, 32, 48), roughness: 0.5, side: THREE.DoubleSide }));
    skirt.position.y = M.height - 0.1; spin.add(skirt);
    const gold = new THREE.MeshStandardMaterial({ color: M.poleColor, metalness: 1, roughness: 0.3 });
    const center = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, M.height, 16), new THREE.MeshStandardMaterial({ color: M.centerColor, roughness: 0.5 }));
    center.position.y = M.height / 2; spin.add(center);
    const poles = [], horses = [];
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < M.horses; i++) {
      const a = (i / M.horses) * Math.PI * 2 + ring * 0.3, r = M.radius * (ring ? 0.55 : 0.85);
      const pg = new THREE.CylinderGeometry(0.05, 0.05, M.height - 0.6, 6); pg.translate(Math.cos(a) * r, M.height / 2 + 0.3, Math.sin(a) * r); poles.push(pg);
      horses.push({ a, r, ph: i * 1.7 + ring });
    }
    spin.add(new THREE.Mesh(mergeGeometries(poles), gold));
    const hGeo = new THREE.BoxGeometry(0.35, 0.55, 1.1);
    const hm = new THREE.InstancedMesh(hGeo, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1 }), horses.length);
    horses.forEach((h, i) => hm.setColorAt(i, new THREE.Color(M.horseColors[i % M.horseColors.length])));
    spin.add(hm);
    const bl = [];
    for (let i = 0; i < M.bulbs; i++) {
      const a = (i / M.bulbs) * Math.PI * 2;
      bl.push({ p: new THREE.Vector3(Math.cos(a) * (M.radius + 0.85), M.height - 0.55, Math.sin(a) * (M.radius + 0.85)), c: new THREE.Color(M.bulbColor).multiplyScalar(M.intensity), ph: i });
      if (i % 2 === 0) bl.push({ p: new THREE.Vector3(Math.cos(a) * (M.radius * 0.45), M.height + M.roofHeight * 0.55, Math.sin(a) * (M.radius * 0.45)), c: new THREE.Color(M.bulbColor).multiplyScalar(M.intensity * 0.8), ph: i + 3 });
    }
    spin.add(makeBulbs(bl, 0.1, [0.9, 5, 0.6], uTime));
    const l = new THREE.PointLight(M.lightColor, M.lightIntensity, 30, 1.5); l.position.y = M.height - 1; cg.add(l);
    group.add(cg);
    glows.push([M.x, M.z, M.radius * 2.2, M.lightColor, 0.7]);
    movers.push((t) => {
      spin.rotation.y = t * M.speed;
      horses.forEach((h, i) => hm.setMatrixAt(i, _m.compose(_p.set(Math.cos(h.a) * h.r, 1.3 + Math.sin(t * 2.2 + h.ph) * 0.35, Math.sin(h.a) * h.r), _q.setFromAxisAngle(_s.set(0, 1, 0), -h.a), _s.set(1, 1, 1))));
      _s.set(1, 1, 1);
      hm.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------- 屋台 ----------
  {
    const T = K.stalls;
    const body = [], awn = [];
    const fronts = [];
    const bodyMat = new THREE.MeshStandardMaterial({ color: T.bodyColor, roughness: 0.8 });
    const bl = [];
    T.list.forEach((s, i) => {
      const g = new THREE.Group(); g.position.set(s[0], 0, s[1]); g.rotation.y = s[2];
      const b = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 2.4), bodyMat); b.position.y = 1.3; g.add(b);
      const a = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 1.4), new THREE.MeshStandardMaterial({ map: stripes(T.awnings[i % T.awnings.length], 128, 32, 8), roughness: 0.6 }));
      a.position.set(0, 2.75, 1.65); a.rotation.x = 0.28; g.add(a);
      const front = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.glowColors[i % T.glowColors.length]).multiplyScalar(T.intensity), toneMapped: false }));
      front.position.set(0, 1.45, 1.21); g.add(front);
      g.updateMatrixWorld(true);
      for (let k = 0; k < 7; k++) bl.push({ p: new THREE.Vector3(-1.6 + k * 0.53, 2.45, 2.25).applyMatrix4(g.matrixWorld), c: new THREE.Color(T.bulbColor).multiplyScalar(T.intensity), ph: k + i });
      group.add(g);
      glows.push([s[0] + Math.sin(s[2]) * 2, s[1] + Math.cos(s[2]) * 2, 7, T.glowColors[i % T.glowColors.length], 0.5]);
    });
    group.add(makeBulbs(bl, 0.07, [1.2, 2, 0.3], uTime));
  }

  // ---------- 街灯と、街灯をつなぐ電球の飾り ----------
  {
    const P = K.lamps;
    const posts = [];
    for (const path of P.paths) {
      const [x0, z0, x1, z1] = path, len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / P.spacing));
      for (let i = 0; i <= n; i++) posts.push(new THREE.Vector3(x0 + (x1 - x0) * i / n, 0, z0 + (z1 - z0) * i / n));
    }
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, P.height, 6); poleGeo.translate(0, P.height / 2, 0);
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: P.poleColor, metalness: 0.7, roughness: 0.4 }), posts.length);
    posts.forEach((p, i) => poles.setMatrixAt(i, _m.makeTranslation(p.x, 0, p.z)));
    group.add(poles);
    const bl = posts.map((p, i) => ({ p: new THREE.Vector3(p.x, P.height + 0.25, p.z), c: new THREE.Color(P.color).multiplyScalar(P.intensity), ph: i }));
    // 隣の街灯へ、たるんだ線に沿って電球を並べる
    let pi = 0;
    for (const path of P.paths) {
      const [x0, z0, x1, z1] = path, len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / P.spacing));
      for (let i = 0; i < n; i++) {
        const a = posts[pi + i], b = posts[pi + i + 1];
        for (let k = 1; k < P.stringBulbs; k++) {
          const u = k / P.stringBulbs;
          bl.push({ p: new THREE.Vector3(a.x + (b.x - a.x) * u, P.height - 0.3 - Math.sin(u * Math.PI) * P.sag, a.z + (b.z - a.z) * u), c: new THREE.Color(P.stringColors[(i * P.stringBulbs + k) % P.stringColors.length]).multiplyScalar(P.intensity * 0.8), ph: k * 0.9 + i });
        }
      }
      pi += n + 1;
    }
    group.add(makeBulbs(bl, 0.11, [0.7, 1.5, 0.35], uTime));
    for (const p of posts) glows.push([p.x, p.z, 6, P.color, 0.35]);
  }

  // ---------- 木(コースと園路から離れた所に) ----------
  {
    const Tr = K.trees, r = rng(11);
    const near = (x, z, d) => { for (let i = 0; i < line.N; i += 6) { const p = line.pos[i]; if ((p.x - x) ** 2 + (p.z - z) ** 2 < d * d) return true; } return false; };
    const spots = [];
    for (let i = 0; spots.length < Tr.count && i < Tr.count * 20; i++) {
      const x = Tr.area[0] + r() * (Tr.area[2] - Tr.area[0]), z = Tr.area[1] + r() * (Tr.area[3] - Tr.area[1]);
      if (near(x, z, Tr.clear)) continue;
      if (Tr.keepOut.some(([cx, cz, rr]) => (x - cx) ** 2 + (z - cz) ** 2 < rr * rr)) continue;
      spots.push([x, z, 0.7 + r() * 0.7]);
    }
    const crown = new THREE.ConeGeometry(2.4, 7, 7); crown.translate(0, 5.5, 0);
    const crown2 = new THREE.ConeGeometry(1.9, 5, 7); crown2.translate(0, 8.4, 0);
    const trunk = new THREE.CylinderGeometry(0.25, 0.35, 2.4, 5); trunk.translate(0, 1.2, 0);
    const tg = mergeGeometries([crown, crown2]);
    const crowns = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ color: Tr.color, roughness: 0.95 }), spots.length);
    const trunks = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: '#2b2019', roughness: 1 }), spots.length);
    spots.forEach(([x, z, s], i) => { _m.compose(_p.set(x, 0, z), _q.identity(), _s.set(s, s * (0.9 + (i % 3) * 0.1), s)); crowns.setMatrixAt(i, _m); trunks.setMatrixAt(i, _m); });
    _s.set(1, 1, 1);
    group.add(crowns, trunks);
  }

  // ---------- 地面(芝生・園路・コースの下の砂利・灯りの照り返し) ----------
  const G = K.ground;
  const [gx0, gz0, gx1, gz1] = G.area;
  const gw = gx1 - gx0, gh = gz1 - gz0;
  const cw = G.texSize, ch = Math.round(G.texSize * gh / gw);
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const x = c.getContext('2d', { willReadFrequently: true });
  const toC = (wx, wz) => [((wx - gx0) / gw) * cw, ((wz - gz0) / gh) * ch];
  const ppm = cw / gw;
  x.fillStyle = G.grass; x.fillRect(0, 0, cw, ch);
  { // 芝のむら
    const img = x.getImageData(0, 0, cw, ch), d = img.data, r = rng(3);
    for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 14; d[i] += n; d[i + 1] += n * 1.2; d[i + 2] += n * 0.6; }
    x.putImageData(img, 0, 0);
  }
  // コースの下の砂利
  x.strokeStyle = G.gravel; x.lineWidth = G.gravelWidth * ppm; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath();
  for (let i = 0; i <= line.N; i += 2) { const p = line.pos[i % line.N]; const [u, v] = toC(p.x, p.z); i ? x.lineTo(u, v) : x.moveTo(u, v); }
  x.stroke();
  // 園路
  x.strokeStyle = G.path; x.lineWidth = G.pathWidth * ppm;
  for (const [x0, z0, x1, z1] of K.lamps.paths) { x.beginPath(); x.moveTo(...toC(x0, z0)); x.lineTo(...toC(x1, z1)); x.stroke(); }
  for (const [px, pz, pr] of G.plazas) { x.fillStyle = G.path; x.beginPath(); const [u, v] = toC(px, pz); x.arc(u, v, pr * ppm, 0, Math.PI * 2); x.fill(); }
  // 灯りの照り返し(加算)
  x.globalCompositeOperation = 'lighter';
  const glow = (wx, wz, rad, col, k) => {
    const [u, v] = toC(wx, wz), cc = new THREE.Color(col);
    const g = x.createRadialGradient(u, v, 0, u, v, rad * ppm);
    const rgb = `${Math.round(cc.r * 255)},${Math.round(cc.g * 255)},${Math.round(cc.b * 255)}`;
    g.addColorStop(0, `rgba(${rgb},${k})`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(u - rad * ppm, v - rad * ppm, rad * ppm * 2, rad * ppm * 2);
  };
  const f = {};
  for (let s = 0; s < line.L; s += G.trackGlowStep) {
    line.frameAt(s, f);
    const h = Math.max(0, f.pos.y);
    const col = cfg.build.bulbs.colors[f.tag] ?? cfg.build.bulbs.colors.default;
    glow(f.pos.x, f.pos.z, 3 + h * 0.45, col, G.trackGlow / (1 + h * 0.12));
  }
  for (const g of glows) glow(...g);
  x.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: G.emissive }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(gx0 + gw / 2, 0, gz0 + gh / 2); ground.name = 'ground';
  group.add(ground);
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshStandardMaterial({ color: G.outer, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.05; group.add(outer);

  return {
    group, uTime,
    update(t) { uTime.value = t; for (const m of movers) m(t); },
  };
}
