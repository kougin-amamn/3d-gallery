// 雨上がりの夜の街角: 濡れた路面、歩道、ビル、店の灯り、街灯、自動販売機、電柱。
// 道は街区を一周する角の丸い四角。走る道(path)もここで作る。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}

// 角の丸い四角の道(閉じた曲線)
export function makePath(cfg) {
  const S = cfg.street, [x0, z0] = S.loop[0], [, z1] = S.loop[1], [x1] = S.loop[2], r = S.corner;
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
  const pts = [], arc = (cx, cz, a0) => { for (let i = 0; i <= 8; i++) { const a = a0 + (i / 8) * Math.PI / 2; pts.push(new THREE.Vector3(cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r)); } };
  // 右回り(上から見て): x = xb を +z へ → 上の角 → x = xa を -z へ
  const line = (x0_, z0_, x1_, z1_) => { const n = Math.ceil(Math.hypot(x1_ - x0_, z1_ - z0_) / 3); for (let i = 1; i < n; i++) pts.push(new THREE.Vector3(x0_ + (x1_ - x0_) * i / n, 0, z0_ + (z1_ - z0_) * i / n)); };
  arc(xb - r, zb - r, 0); line(xb - r, zb, xa + r, zb); arc(xa + r, zb - r, Math.PI / 2); line(xa, zb - r, xa, za + r);
  arc(xa + r, za + r, Math.PI); line(xa + r, za, xb - r, za); arc(xb - r, za + r, Math.PI * 1.5); line(xb, za + r, xb, zb - r);
  return { curve: new THREE.CatmullRomCurve3(pts, true, 'centripetal'), box: { xa, xb, za, zb, r } };
}

function roundRect(xa, za, xb, zb, r) {
  const s = new THREE.Shape();
  s.moveTo(xa + r, za); s.lineTo(xb - r, za); s.quadraticCurveTo(xb, za, xb, za + r); s.lineTo(xb, zb - r); s.quadraticCurveTo(xb, zb, xb - r, zb);
  s.lineTo(xa + r, zb); s.quadraticCurveTo(xa, zb, xa, zb - r); s.lineTo(xa, za + r); s.quadraticCurveTo(xa, za, xa + r, za);
  return s;
}

export function buildStreet(cfg, pathInfo) {
  const S = cfg.street, g = new THREE.Group(); g.name = 'street';
  const { xa, xb, za, zb, r } = pathInfo.box, hw = S.roadW / 2;
  const span = 140, cx = (xa + xb) / 2, cz = (za + zb) / 2;

  // ---- 路面: アスファルト(色)と水たまり(粗さ) ----
  const N = 2048;
  const puddles = [];
  for (let i = 0; i < 120; i++) puddles.push([rnd(), rnd(), 0.004 + rnd() * 0.014, 0.5 + rnd() * 0.5]);
  const color = canvasTex(N, N, (c, w, h) => {
    const im = c.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 34 + rnd() * 22; im.data.set([v * 0.95, v, v * 1.05, 255], i * 4); }
    c.putImageData(im, 0, 0);
  });
  color.wrapS = color.wrapT = THREE.RepeatWrapping; color.repeat.set(span / 24, span / 24);
  const rough = canvasTex(N, N, (c, w, h) => {
    c.fillStyle = '#9a9a9a'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { c.fillStyle = `rgba(255,255,255,${rnd() * 0.15})`; c.fillRect(rnd() * w, rnd() * h, 2, 2); }
    for (const [u, v, rr, d] of puddles) { const gr = c.createRadialGradient(u * w, v * h, 0, u * w, v * h, rr * w * 1.8); gr.addColorStop(0, `rgba(10,10,10,${d})`); gr.addColorStop(1, 'rgba(10,10,10,0)'); c.fillStyle = gr; c.beginPath(); c.ellipse(u * w, v * h, rr * w * 1.8, rr * h * 1.2, 0, 0, 7); c.fill(); }
  }, false);
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping; rough.repeat.copy(color.repeat);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(span, span).rotateX(-Math.PI / 2).translate(cx, 0, cz),
    new THREE.MeshStandardMaterial({ map: color, roughnessMap: rough, roughness: 0.6, metalness: 0.0, envMapIntensity: 0.8 }));
  ground.receiveShadow = true; ground.name = 'ground'; g.add(ground);

  // 白線(中央の破線、横断歩道)
  const lineGeos = [];
  const curve = pathInfo.curve, L = curve.getLength();
  for (let s = 0; s < L; s += 4) {
    const p = curve.getPointAt(s / L), t = curve.getTangentAt(s / L);
    lineGeos.push(new THREE.PlaneGeometry(0.12, 2).rotateX(-Math.PI / 2).rotateY(Math.atan2(t.x, t.z)).translate(p.x, 0.006, p.z));
  }
  for (let i = 0; i < 7; i++) lineGeos.push(new THREE.PlaneGeometry(S.roadW - 1, 0.45).rotateX(-Math.PI / 2).translate(xb, 0.006, zb - r - 4 - i * 0.9).rotateY(0));
  for (let i = 0; i < 7; i++) lineGeos.push(new THREE.PlaneGeometry(0.45, S.roadW - 1).rotateX(-Math.PI / 2).translate(xb - r - 4 - i * 0.9, 0.006, za));
  const lines = new THREE.Mesh(mergeGeometries(lineGeos.map((q) => q.toNonIndexed())), new THREE.MeshStandardMaterial({ color: '#c9c9c2', roughness: 0.45 }));
  lines.receiveShadow = true; g.add(lines);

  // ---- 歩道(縁石つき) ----
  const walkMat = new THREE.MeshStandardMaterial({ color: '#5b5d60', roughness: 0.7 });
  const curbMat = new THREE.MeshStandardMaterial({ color: '#8b8c8a', roughness: 0.6 });
  const inner = roundRect(xa + hw, za + hw, xb - hw, zb - hw, Math.max(0.5, r - hw));
  const innerWalk = new THREE.ExtrudeGeometry(inner, { depth: 0.15, bevelEnabled: false, curveSegments: 12 }).rotateX(Math.PI / 2).translate(0, 0.15, 0);
  const outerShape = roundRect(cx - span / 2, cz - span / 2, cx + span / 2, cz + span / 2, 0);
  outerShape.holes.push(roundRect(xa - hw, za - hw, xb + hw, zb + hw, r + hw));
  const outerWalk = new THREE.ExtrudeGeometry(outerShape, { depth: 0.15, bevelEnabled: false, curveSegments: 12 }).rotateX(Math.PI / 2).translate(0, 0.15, 0);
  for (const geo of [innerWalk, outerWalk]) { const m = new THREE.Mesh(geo, walkMat); m.receiveShadow = true; g.add(m); }
  // 縁石の線
  const curbs = [roundRect(xa + hw, za + hw, xb - hw, zb - hw, Math.max(0.5, r - hw)), roundRect(xa - hw, za - hw, xb + hw, zb + hw, r + hw)].map((sh) => {
    const pts = sh.getSpacedPoints(160).map((p) => new THREE.Vector3(p.x, 0.15, p.y));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 320, 0.09, 4, true).toNonIndexed();
  });
  g.add(new THREE.Mesh(mergeGeometries(curbs), curbMat));

  // ---- ビル(窓の灯り) ----
  const winTex = canvasTex(512, 1024, (c, w, h) => {
    c.fillStyle = '#15171c'; c.fillRect(0, 0, w, h);
    for (let y = 16; y < h; y += 64) for (let x = 16; x < w; x += 64) {
      const lit = rnd() < 0.38, warm = rnd() < 0.7;
      c.fillStyle = lit ? (warm ? `hsl(${30 + rnd() * 15},55%,${40 + rnd() * 20}%)` : `hsl(${195 + rnd() * 20},30%,${45 + rnd() * 15}%)`) : '#0b0d11';
      if (!lit) { c.fillRect(x, y, 36, 40); continue; }
      c.fillRect(x, y, 36, 40);
    }
  });
  winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
  const bldMat = new THREE.MeshStandardMaterial({ color: '#1d2029', roughness: 0.85, emissiveMap: winTex, emissive: '#ffffff', emissiveIntensity: 0.5, map: winTex });
  const blds = [];
  const addB = (x, z, w, d, h) => {
    const geo = new THREE.BoxGeometry(w, h, d).translate(x, h / 2 + 0.15, z);
    const uv = geo.attributes.uv, nrm = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {   // 窓の大きさをビルの大きさに合わせる
      const ny = Math.abs(nrm.getY(i)) > 0.5, nx = Math.abs(nrm.getX(i)) > 0.5;
      uv.setXY(i, ny ? 0 : uv.getX(i) * (nx ? d : w) / 12.8, ny ? 0 : uv.getY(i) * h / 48);
    }
    blds.push(geo);
  };
  // 内側の街区
  const ix0 = xa + hw + S.walkW, ix1 = xb - hw - S.walkW, iz0 = za + hw + S.walkW, iz1 = zb - hw - S.walkW;
  for (let z = iz0; z < iz1 - 4; z += 9) { const h = 8 + rnd() * 18; addB(ix1 - 5, z + 4.5, 10, 8.6, h); addB(ix0 + 5, z + 4.5, 10, 8.6, 6 + rnd() * 14); }
  for (let x = ix0 + 10; x < ix1 - 10; x += 9) { addB(x + 4.5, iz0 + 5, 8.6, 10, 7 + rnd() * 16); addB(x + 4.5, iz1 - 5, 8.6, 10, 7 + rnd() * 16); }
  // 外側
  const ox0 = xa - hw - S.walkW, ox1 = xb + hw + S.walkW, oz0 = za - hw - S.walkW, oz1 = zb + hw + S.walkW;
  for (let z = oz0 - 10; z < oz1 + 10; z += 9.5) { addB(ox1 + 5, z, 10, 9, 7 + rnd() * 22); addB(ox0 - 5, z, 10, 9, 7 + rnd() * 22); }
  for (let x = ox0; x < ox1; x += 9.5) { addB(x + 4.75, oz1 + 5, 9, 10, 8 + rnd() * 20); addB(x + 4.75, oz0 - 5, 9, 10, 8 + rnd() * 20); }
  const bm = new THREE.Mesh(mergeGeometries(blds.map((q) => q.toNonIndexed())), bldMat); bm.receiveShadow = true; g.add(bm);

  // ---- 店の看板(光る) ----
  const signs = []; let shopLights = 0;
  const shopFronts = [];
  const signAt = (i, x, z, rotY) => {
    const sg = S.signs[i % S.signs.length];
    const tex = canvasTex(1024, 320, (c, w, h) => {
      c.fillStyle = sg.bg; c.fillRect(0, 0, w, h);
      c.shadowColor = sg.color; c.shadowBlur = 48; c.fillStyle = sg.color;
      c.font = `700 ${sg.text.length > 4 ? 156 : 192}px "Zen Kaku Gothic New", "Hiragino Sans", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(sg.text, w / 2, h / 2 + 4);
      c.strokeStyle = sg.color; c.lineWidth = 12; c.shadowBlur = 32; c.strokeRect(20, 20, w - 40, h - 40);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 2.2, roughness: 0.4 }));
    m.position.set(x, 3.4, z); m.rotation.y = rotY; g.add(m); signs.push(m);
    // 店の入口の明るい窓
    const ftex = canvasTex(512, 320, (c, w, h) => {   // 2倍の解像度(描く寸法は割合で指定)   // 店の入口: 暖かい店内と、のれん
      const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffe2b0'); gr.addColorStop(1, '#b07a40'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(60,35,15,.55)'; c.fillRect(0, h * 0.62, w, h * 0.12);                 // 台
      for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(40,25,10,.5)'; c.fillRect(40 + i * 80, h * 0.5, 20, h * 0.12); }
      c.fillStyle = sg.color; for (let i = 0; i < 5; i++) c.fillRect(16 + i * 100, 0, 88, h * 0.32);   // のれん
      c.fillStyle = '#1a1410'; c.fillRect(0, 0, 12, h); c.fillRect(w - 12, 0, 12, h); c.fillRect(w / 2 - 6, 0, 12, h);
    });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.2), new THREE.MeshStandardMaterial({ map: ftex, emissiveMap: ftex, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.2 }));
    f.position.set(x, 1.3, z); f.rotation.y = rotY; g.add(f); shopFronts.push({ x, z, color: sg.color, rotY });
    if (shopLights < 3 && Math.abs(z - 6) < 12 && x > 0) { const pl = new THREE.PointLight('#ffc98a', 28, 14, 1.5); pl.position.set(x + Math.sin(rotY) * -1.2 * -1, 2.4, z); pl.position.x = x - Math.sign(x - cx) * 1.5; g.add(pl); shopLights++; }
  };
  // 角のまわりの店(外側の右の並びと、内側)
  const faceO = ox1 - 0.03, faceI = ix1 - 0.02 + 0;
  signAt(0, faceO, 2, -Math.PI / 2); signAt(1, faceO, 11.5, -Math.PI / 2); signAt(2, faceO, 21, -Math.PI / 2); signAt(3, faceO, -8, -Math.PI / 2);
  signAt(4, ix1 + 0.02, 8, Math.PI / 2); signAt(5, ix1 + 0.02, 26, Math.PI / 2);
  signAt(3, xb - 14, oz0 + 0.02, 0); signAt(0, -12, oz1 - 0.02, Math.PI);

  // ---- 街灯(光) ----
  const poleMat = new THREE.MeshStandardMaterial({ color: '#4a4d52', metalness: 0.6, roughness: 0.5 });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#fff', emissive: S.lampColor, emissiveIntensity: 6 });
  const lampLights = [];
  for (const [x, z] of S.lamps) {
    const side = x > cx ? -1 : 1, isTop = z > zb;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 6, 10).translate(x, 3.15, z), poleMat); pole.castShadow = true; g.add(pole);
    const ax = isTop ? 0 : side * 1.4, az = isTop ? -1.4 : 0;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(ax) + 0.1, 0.08, Math.abs(az) + 0.1).translate(x + ax / 2, 6.05, z + az / 2), poleMat); g.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.25).translate(x + ax, 5.98, z + az), lampMat); g.add(head);
    const L = new THREE.PointLight(S.lampColor, S.lampIntensity, 30, 1.5); L.position.set(x + ax, 5.8, z + az); g.add(L); lampLights.push(L);
  }
  // ---- 自動販売機(光る) ----
  const vm = new THREE.Group();
  const vmTex = canvasTex(256, 384, (c0, w, h) => {
    const c = c0;
    c.fillStyle = '#e8eef4'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#d8203a'; c.fillRect(0, 0, w, 40);
    const cols = ['#c33', '#e9a12b', '#2f7fd1', '#3a9a4a', '#8a3fbf', '#ddd'];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
      c.fillStyle = cols[(i + row) % cols.length]; c.fillRect(14 + i * 39, 60 + row * 70, 24, 44);
      c.fillStyle = '#2a2a2a'; c.fillRect(12 + i * 39, 108 + row * 70, 28, 8);
    }
    c.fillStyle = '#20242a'; c.fillRect(20, 290, w - 40, 60);
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.85, 0.75), [poleMat, poleMat, poleMat, poleMat, new THREE.MeshStandardMaterial({ map: vmTex, emissiveMap: vmTex, emissive: '#fff', emissiveIntensity: 1.1, roughness: 0.3 }), poleMat]);
  body.position.set(0, 0.925 + 0.15, 0); vm.add(body);
  vm.position.set(xb + hw + 1.2, 0, -2.2); vm.rotation.y = -Math.PI / 2; g.add(vm);
  const vmLight = new THREE.PointLight('#dfefff', 6, 5, 2); vmLight.position.set(xb + hw + 0.4, 1.2, -2.2); g.add(vmLight);

  // ---- 電柱と電線 ----
  const wirePts = [];
  const poles = [[xb + hw + 0.6, 12], [xb + hw + 0.6, 30], [xb + hw + 0.6, -6]];
  for (const [x, z] of poles) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 9, 10).translate(x, 4.6, z), curbMat); p.castShadow = true; g.add(p); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.4).rotateY(Math.PI / 2).translate(x, 8.4, z), poleMat)); }
  const wireMat = new THREE.LineBasicMaterial({ color: '#08090b' });
  for (let k = -1; k <= 1; k += 2) {
    const pts = [];
    poles.slice().sort((a, b) => a[1] - b[1]).forEach(([x, z], i, arr) => {
      if (i === 0) pts.push(new THREE.Vector3(x + k * 0.6, 8.4, z));
      else { const [px, pz] = arr[i - 1]; for (let t = 1; t <= 12; t++) { const u = t / 12; pts.push(new THREE.Vector3(x + k * 0.6, 8.4 - Math.sin(u * Math.PI) * 0.6, pz + (z - pz) * u)); } }
    });
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  }

  return { group: g, ground, lampLights, signs, shopFronts, vmLight };
}

// 映り込み用の環境: 暗い空と、ネオンの色の板と街灯の点
export function buildEnvScene(cfg) {
  const s = new THREE.Scene(), S = cfg.street;
  s.background = new THREE.Color(S.sky);
  const add = (color, x, y, z, w, h, k = 1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, y, 0); s.add(m); };
  S.signs.forEach((sg, i) => { const a = (i / S.signs.length) * Math.PI * 2; add(sg.color, Math.cos(a) * 12, 3 + (i % 2), Math.sin(a) * 12, 2.4, 0.8, 1.0); });
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + 0.3; add(S.lampColor, Math.cos(a) * 14, 7, Math.sin(a) * 14, 0.8, 0.4, 4); }
  for (let i = 0; i < 40; i++) { const a = rnd() * Math.PI * 2; add(rnd() < 0.7 ? '#ffcf8a' : '#9fd8ff', Math.cos(a) * 18, 3 + rnd() * 14, Math.sin(a) * 18, 0.6, 0.6, 0.8); }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a0c10' })); floor.position.y = -0.5; s.add(floor);
  return s;
}
