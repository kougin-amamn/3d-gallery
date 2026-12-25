// エリミネーターの車体。寸法は data/bike.json(設計書 docs/design/bike.md の寸法表)から。
// 座標: 前 +Z、左 +X、上 +Y、地面 y = 0。部品は「車の座標」で作り、動く部品は動きの中心の群れへ attach する。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildFrame, buildEngine, buildExhaust, buildWiring, buildRear, makePartMaterials } from './parts.js';
import { buildWheel, buildCaliper, makeWheelMaterials } from './wheel.js';

import { V, UP, rod, cone, tube, rbox, loft, helix, Bucket, sideShape, disk } from './shapes.js';

// ---------- テクスチャ ----------
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function seatTex() {
  const t = canvasTex(512, 512, (g, w, h) => {
    const im = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 120 + (Math.random() * 40 - 20); im.data.set([v, v, v, 255], i * 4); }
    g.putImageData(im, 0, 0);
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); return t;
}

function scriptMat() {   // 名前の下の緑の筆記体の飾り(写真S。字は読めないので、流れる線で表す。推定)
  const t = canvasTex(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = '#3d9a5a'; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(40, 190);
    for (let i = 0; i <= 400; i++) { const t = i / 400, a = t * Math.PI * 2 * 7.5;   // 筆記体らしい輪のつながり(横へ進みながら小さな輪を描く)
      const x = 40 + t * 900 - Math.sin(a) * 26, y = 160 - t * 40 + Math.cos(a) * (30 + 18 * Math.sin(t * 9)); g.lineTo(x, y); }
    g.stroke(); g.lineWidth = 6; g.beginPath(); g.moveTo(120, 80); g.quadraticCurveTo(420, 30, 940, 70); g.stroke();
  });
  return new THREE.MeshStandardMaterial({ name: 'tank-script', map: t, transparent: true, metalness: 0.4, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
}
function logoMat() {   // 斜めの字の外形だけを銀で描く(透明の地)
  const t = canvasTex(1024, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = 'italic 700 118px "Noto Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 5; g.strokeStyle = '#d9dde2'; g.strokeText('ELIMINATOR', w / 2, h / 2 + 4);
  });
  return new THREE.MeshStandardMaterial({ name: 'logo', map: t, transparent: true, metalness: 0.6, roughness: 0.3, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
}
export function makeMaterials(cfg) {
  const C = cfg.colors, L = cfg.lights;
  const m = {
    paint: new THREE.MeshPhysicalMaterial({ name: 'paint', color: C.paint, metalness: 0.15, roughness: 0.22, clearcoat: C.paintSheen, clearcoatRoughness: 0.06, side: THREE.DoubleSide }),
    frame: new THREE.MeshStandardMaterial({ name: 'frame', color: C.frame, metalness: 0.4, roughness: 0.55 }),
    engine: new THREE.MeshStandardMaterial({ name: 'engine', color: C.engine, metalness: 0.35, roughness: 0.6 }),
    cover: new THREE.MeshStandardMaterial({ name: 'cover', color: C.engineCover, metalness: 0.75, roughness: 0.4 }),
    rubber: new THREE.MeshStandardMaterial({ name: 'rubber', color: C.rubber, roughness: 0.92, metalness: 0 }),
    seat: new THREE.MeshStandardMaterial({ name: 'seat', color: C.seat, roughness: 0.78, metalness: 0, bumpMap: seatTex(), bumpScale: 0.6 }),
    chrome: new THREE.MeshStandardMaterial({ name: 'chrome', color: C.chrome, metalness: 1, roughness: 0.12 }),
    alloy: new THREE.MeshStandardMaterial({ name: 'alloy', color: C.alloy, metalness: 0.85, roughness: 0.35 }),
    header: new THREE.MeshStandardMaterial({ name: 'header', color: C.header, metalness: 0.9, roughness: 0.38 }),
    muffler: new THREE.MeshStandardMaterial({ name: 'muffler', color: C.muffler, metalness: 0.5, roughness: 0.62 }),
    mufflerCover: new THREE.MeshStandardMaterial({ name: 'mcover', color: C.mufflerCover, metalness: 0.95, roughness: 0.28 }),
    mufflerEnd: new THREE.MeshStandardMaterial({ name: 'muffler-end', color: C.mufflerEnd || '#5c5e62', metalness: 0.8, roughness: 0.45 }),   // マフラーの端と前の覆い(写真 r3: 暗い鉄色)
    mirrorGlass: (() => { const t = canvasTex(128, 128, (g, w, h) => {   // 鏡: 後ろの街の灯りをぼんやり映した絵(乗る人の目から真っ黒に見えたので。v0.40)
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1a2233'); gr.addColorStop(0.55, '#2a2a30'); gr.addColorStop(1, '#3a3532'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (const [x, y, r, c] of [[30, 60, 14, '#c08a40'], [80, 50, 10, '#d7b060'], [105, 70, 8, '#6a88b0'], [55, 40, 6, '#e0c080']]) { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, c); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); } });
      return new THREE.MeshStandardMaterial({ name: 'mirror-glass', color: '#ffffff', map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.08, envMapIntensity: 2 }); })(),
    steel: new THREE.MeshStandardMaterial({ name: 'steel', color: C.steel || '#a8a59e', metalness: 0.9, roughness: 0.35 }),   // エンジンの下の管(少し金がかった銀)
    sideReflector: new THREE.MeshPhysicalMaterial({ name: 'side-reflector', color: '#8a0d0d', metalness: 0.1, roughness: 0.25, clearcoat: 1 }),   // 横の反射板(自分では光らない)
    wheel: new THREE.MeshStandardMaterial({ name: 'wheel', color: C.wheel, metalness: 0.5, roughness: 0.45 }),
    spring: new THREE.MeshStandardMaterial({ name: 'spring', color: C.spring, metalness: 0.3, roughness: 0.45 }),   // v0.42: 白く光りすぎた
    dark: new THREE.MeshStandardMaterial({ name: 'dark', color: '#0b0b0c', roughness: 0.7 }),
    // 灯火(点けると光る)
    headGlass: new THREE.MeshPhysicalMaterial({ name: 'headGlass', color: '#dfe6ec', metalness: 0, roughness: 0.04, transparent: true, opacity: 0.38, clearcoat: 1, depthWrite: false, emissive: L.head, emissiveIntensity: 0 }),
    reflector: new THREE.MeshStandardMaterial({ name: 'reflector', color: '#e8ecef', metalness: 1, roughness: 0.15, side: THREE.DoubleSide, emissive: L.head, emissiveIntensity: 0 }),
    tail: new THREE.MeshStandardMaterial({ name: 'tail', color: '#5a0a08', roughness: 0.25, emissive: L.tail, emissiveIntensity: 0.05 }),
    lens: new THREE.MeshStandardMaterial({ name: 'lens', color: '#3a3b3d', metalness: 0.3, roughness: 0.15, emissive: '#ff9a1a', emissiveIntensity: 0.04 }),
    logo: logoMat(),
    script: scriptMat(),
    amber: new THREE.MeshPhysicalMaterial({ name: 'amber', color: '#626468', metalness: 0.2, roughness: 0.12, clearcoat: 1, emissive: '#ff9a1a', emissiveIntensity: 0 }),   // ウインカーのレンズ: 消えているときは透明に近い灰色(写真S・r12)。点くと橙
    signalBody: new THREE.MeshStandardMaterial({ name: 'signal-body', color: '#5d6064', metalness: 0.45, roughness: 0.42 }),
    signalDark: new THREE.MeshStandardMaterial({ name: 'signal-dark', color: '#38393d', metalness: 0.4, roughness: 0.4 }),   // v0.43: 後ろのウインカーの胴(r1・r3 は黒い細い棒、写真S は灰色に光る → 間の暗い灰色)
    fenderDark: new THREE.MeshStandardMaterial({ name: 'fender-dark', color: '#2a2c2f', metalness: 0.2, roughness: 0.5 }),   // v0.43: 後ろの泥よけ(r1・r3 でタイヤの上の内側は黒)   // 後ろのウインカーの胴と横の板(写真S: つや消しの灰色)
    meter: (() => { const t = canvasTex(256, 256, (g, w, h) => {   // 白黒反転の液晶: 黒地に白の速さの数字・回転の棒・小さな表示(v0.40)
        g.fillStyle = '#05080a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8f4ff'; g.strokeStyle = '#e8f4ff';
        g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 100, Math.PI * 0.8, Math.PI * 1.55); g.stroke();   // 回転の棒(弧)
        g.font = 'bold 86px sans-serif'; g.textAlign = 'center'; g.fillText('0', 128, 160);
        g.font = 'bold 22px sans-serif'; g.fillText('km/h', 128, 190); g.fillText('N', 200, 110);
        g.fillRect(70, 212, 116, 10); });
      return new THREE.MeshStandardMaterial({ name: 'meter', color: '#ffffff', map: t, roughness: 0.2, emissive: L.meter, emissiveMap: t, emissiveIntensity: 0 }); })(),
    plate: new THREE.MeshStandardMaterial({ name: 'plate', roughness: 0.5, map: canvasTex(512, 320, (g, w, h) => {
      g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2b6b3a'; g.lineWidth = 16; g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#2b6b3a'; g.font = 'bold 68px sans-serif'; g.textAlign = 'center'; g.fillText('夜 な', w / 2, 104);
      g.font = 'bold 128px sans-serif'; g.fillText('2 4 - 0 1', w / 2, 256);
    }) }),
  };
  return m;
}

// ---------- 車輪は wheel.js(部品ごとの作り込み) ----------

// ---------- 車体 ----------
export function buildBike(cfg) {
  const M = makeMaterials(cfg); M.W = makeWheelMaterials(cfg.colors); Object.assign(M, makePartMaterials());
  const root = new THREE.Group(); root.name = 'bike';
  const lean = new THREE.Group(); lean.name = 'lean'; root.add(lean);          // 傾き(地面の線のまわり)
  const body = new THREE.Group(); body.name = 'body'; lean.add(body);           // 振動
  const B = new Bucket();
  const Wf = cfg.wheels.front, Wr = cfg.wheels.rear, ay = cfg.wheels.axleY;

  // 後輪
  const rearWheel = buildWheel(Wr, M.W, false); rearWheel.position.set(0, ay, Wr.z); body.add(rearWheel);
  { const ca = THREE.MathUtils.degToRad(Wr.caliperDeg), cx = -(Wr.w / 2 * 0.78 + 0.01), cal = buildCaliper(M.W, cx, 0.11, ca);   // 後ろのはさみ: 円盤の上の後ろ寄り(写真S、v0.36)
    cal.group.position.set(0, ay, Wr.z); body.add(cal.group);
    { const rr = 0.138, py = ay - rr * Math.sin(ca), pz = Wr.z + rr * Math.cos(ca);   // 1ピストンのはさみの胴(円盤の外へ高く出る。写真S でマフラーの上に見える銀の塊)
      B.add(M.W.caliper, rbox(0.034, 0.042, 0.1, cx - 0.02, py, pz + 0.01, 0.01).rotateX(0).translate(0, 0, 0)); }
    const r = 0.11 - 0.012, cp = [cx - 0.03, ay - r * Math.sin(ca), Wr.z + r * Math.cos(ca)];
    B.add(M.cast, tube([[cx - 0.03, ay, Wr.z], [cp[0], (ay + cp[1]) / 2, (Wr.z + cp[2]) / 2], cp], 0.012, 8, 8));   // 支えの板(車軸から)
    B.add(M.hose || M.dark, tube([cp, [cp[0] - 0.01, cp[1] + 0.03, cp[2] + 0.08], [-0.1, ay + 0.12, Wr.z + 0.3]], 0.004, 16, 6)); }   // ホース(前へ)

  // ---- フレーム(黒い鋼管のトレリス、parts.js) ----
  const St = cfg.steer, top = V(St.top), rake = THREE.MathUtils.degToRad(St.rake);
  const axis = new THREE.Vector3(0, -Math.cos(rake), Math.sin(rake));          // ハンドルの軸(上から下へ)
  buildFrame(B, M, cfg, top, axis);

  // ---- エンジン・ラジエーター・排気(parts.js) ----
  const E = new THREE.Group(); E.name = 'engine'; body.add(E);
  const EB = new Bucket();
  buildEngine(EB, M, cfg); buildExhaust(EB, M, cfg); buildWiring(EB, M, cfg);
  EB.build(E, 'engine');

  // ---- スイングアーム・ショック・チェーン・足まわり(parts.js) ----
  buildRear(B, M, cfg);

  // ---- 燃料タンク・シート・側面のふた ----
  const tankGeo = loft(cfg.tank.sections); B.add(M.paint, tankGeo.clone());
  { // タンクの横の名前(銀の線の文字)。細かく割った板の点を、横からの光線でタンクの面へ寄せて貼る
    const TL = cfg.tank.logo, tankMesh = new THREE.Mesh(tankGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    tankMesh.updateMatrixWorld(true);
    const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3();
    const decal = (L, mat, name) => { for (const s of [1, -1]) {
      const g = new THREE.PlaneGeometry(L.w, L.h, 48, 4), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i), v = p.getY(i), z = L.z - s * u, y = L.y + v + L.tilt * (z - L.z);
        rc.set(o.set(s * 0.5, y, z), d.set(-s, 0, 0)); const h = rc.intersectObject(tankMesh)[0];
        p.setXYZ(i, h ? h.point.x + s * 0.0015 : s * L.x, y, z);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.name = name; body.add(m);
    } };
    decal(TL, M.logo, 'tank-logo');
    if (cfg.tank.script) decal(cfg.tank.script, M.script, 'tank-script');
  }
  const seat = loft(cfg.seat.sections, 3.2, 28, 2.2);
  B.add(M.seat, seat);
  if (cfg.seat.pillion) B.add(M.seat, loft(cfg.seat.pillion, 3.2, 24, 2.2));   // 後ろの座席: 運転席と離れた平らで薄い台(写真S、v0.36)
  // 側面の板(写真P): 横から見た形を押し出して左右に置く
  M.panelPaint = M.panelPaint || Object.assign(M.paint.clone(), { side: THREE.FrontSide, name: 'panel-paint' });
  for (const P of cfg.panels) for (const s of [1, -1]) {
    const sh = new THREE.Shape(P.pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const Bv = P.bevel || [0.006, 0.008, 2], eg = new THREE.ExtrudeGeometry(sh, { depth: P.t, bevelEnabled: true, bevelThickness: Bv[0], bevelSize: Bv[1], bevelSegments: Bv[2], curveSegments: 16 });   // v0.43: 板ごとの丸み(横のふたは大きく丸く)
    eg.rotateY(-Math.PI / 2).translate(s * P.x + (s > 0 ? P.t : 0), 0, 0);   // 形の x(= z)→ z、押し出しは -x へ
    B.add(M.panelPaint, eg);   // v0.40: 板は表だけ描く(両面だと面取りの裏の小さな角が白く光った)
  }
  B.add(M.dark, rbox(0.2, 0.18, 0.28, 0, 0.6, -0.45, 0.02));

  // タンクのふた(上、少し前)と左右の名前の飾り
  { const TC = cfg.tank.cap;
    B.add(M.chrome, new THREE.TorusGeometry(0.035, 0.004, 8, 48).rotateX(Math.PI / 2).rotateX(TC.tilt).translate(0, TC.y + 0.002, TC.z));
    B.add(M.dark, new THREE.CylinderGeometry(0.032, 0.033, 0.006, 40).rotateX(TC.tilt).translate(0, TC.y + 0.001, TC.z)); }
  // シートの段(運転席と後ろの席の境)の縫い目
  { const sz = cfg.seat.seamZ; B.add(M.dark, tube([[-0.12, 0.755, sz], [-0.06, 0.778, sz + 0.005], [0, 0.783, sz + 0.006], [0.06, 0.778, sz + 0.005], [0.12, 0.755, sz]], 0.003, 24, 5)); }   // v0.42: 背の上を下げたのに合わせる
  // ---- 後ろの泥よけ・尾灯・番号板・ウインカー ----
  const RF = cfg.rearFender, rfR = Wr.r + 0.045;
  { // 後ろの泥よけ: 厚みのある弓の帯と、左右の縁の短い垂れ(写真S: タイヤに沿う黒い帯。v0.36 関門Eの指摘で、厚みの無い筒から作り直し)
    const sec = (r0, r1, a0, a1, n = 40) => { const o = [], i = [];
      for (let k = 0; k <= n; k++) { const a = THREE.MathUtils.degToRad(a0 + (a1 - a0) * k / n); o.push([Wr.z + r1 * Math.cos(a), ay + r1 * Math.sin(a)]); i.push([Wr.z + r0 * Math.cos(a), ay + r0 * Math.sin(a)]); }
      return o.concat(i.reverse()); };
    const [a0, a1] = RF.arc;
    B.add(M.fenderDark, sideShape(sec(rfR, rfR + 0.006, a0, a1), -RF.w / 2, RF.w, 0.003));   // 写真S: つや消しの暗い灰色(v0.37)
    for (const sg of [1, -1]) B.add(M.fenderDark, sideShape(sec(rfR - RF.skirt, rfR, a0 + 4, a1 - 2), sg * RF.w / 2 - (sg > 0 ? 0.004 : 0), 0.004, 0.002)); }
  // 後ろの覆い(写真S): 後ろの座席の下から尾灯まで
  B.add(M.paint, loft(cfg.tailCowl.sections, 2.6, 24, 1.4));
  const T = cfg.tail;
  B.add(M.dark, rbox(0.12, 0.06, 0.06, T.lamp[0], T.lamp[1], T.lamp[2] + 0.02, 0.02));
  const tailLens = rbox(0.11, 0.045, 0.02, T.lamp[0], T.lamp[1], T.lamp[2] - 0.015, 0.012);
  { const K = T.knob;   // 反射板の下の黒い丸い部品(写真S (68,318))。番号灯の箱と推定
    B.add(M.dark, new THREE.CylinderGeometry(K.r, K.r * 1.1, K.l, 20).rotateZ(Math.PI / 2).translate(...K.p)); B.add(M.dark, new THREE.SphereGeometry(K.r, 16, 10).translate(K.p[0] - K.l / 2, K.p[1], K.p[2])); }
  // 番号板の台: 覆いの下から後ろの下へ吊る。反射板つき
  { const [a, b] = T.plateArm, dz = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dz, dy);   // 尾灯の下から斜め後ろ下へ下りる黒い腕(写真S)
    B.add(M.dark, rbox(0.07, L, 0.025, 0, 0, 0, 0.008).rotateX(Math.atan2(dz, dy)).translate(0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2)); }
  const plate = new THREE.PlaneGeometry(T.plateSize[0], T.plateSize[1]).rotateY(Math.PI).rotateX(T.plateTilt).translate(T.plate[0], T.plate[1], T.plate[2]);
  B.add(M.dark, rbox(T.plateSize[0] + 0.02, T.plateSize[1] + 0.02, 0.01, 0, 0, 0, 0.004).rotateX(T.plateTilt).translate(T.plate[0], T.plate[1], T.plate[2] + 0.008));
  // 後ろのウインカー(写真S 5倍): 後ろへ向いた灰色の細長い砲弾形。付け根は覆いの下(z -0.98)、先(z -1.17)にレンズ
  const Rs = T.rearSignal, rearAmber = [];
  for (const s of [1, -1]) {
    B.add(M.dark, rod([s * 0.03, Rs.y, Rs.z0 + 0.02], [s * Rs.x, Rs.y, Rs.z0 - 0.02], 0.008));
    B.add(M.signalDark, new THREE.LatheGeometry(Rs.profile.map(([r, l]) => new THREE.Vector2(r, l)), 24).rotateX(-Math.PI / 2).translate(s * Rs.x, Rs.y, Rs.z0 - 0.02));
    const L = Rs.profile[Rs.profile.length - 1][1];
    rearAmber.push(new THREE.SphereGeometry(Rs.lens, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).translate(s * Rs.x, Rs.y, Rs.z0 - 0.02 - L));
  }
  // 番号板の台の横の灰色の板(写真S: 覆いの下からタイヤに沿って後ろへ下がる。長穴2つ)
  { const Fp = T.sidePlate, holes = Fp.holes.map(([z, y, a, b]) => { const p = new THREE.Path(); p.absellipse(z, y, a, b, 0, Math.PI * 2, false, 0); return p; });
    for (const s of [1, -1]) B.add(M.signalBody, sideShape(Fp.zy, s * Fp.x, 0.005, 0.002, holes)); }
  // 反射板: 番号板の台の左右に横向きの赤い丸(写真S: (-1.102, 0.569))と、台の左右をつなぐ腕
  const reflector = mergeGeometries([1, -1].map((s) => new THREE.CylinderGeometry(T.reflectorR || 0.017, T.reflectorR || 0.017, 0.006, 24).rotateZ(Math.PI / 2).translate(s * T.reflector[0], T.reflector[1], T.reflector[2])));
  B.add(M.dark, rod([-T.reflector[0], T.reflector[1], T.reflector[2] + 0.01], [T.reflector[0], T.reflector[1], T.reflector[2] + 0.01], 0.008));

  B.build(body, 'body');
  const tailMesh = new THREE.Mesh(tailLens, M.tail); tailMesh.name = 'tail-lamp'; body.add(tailMesh);
  const plateMesh = new THREE.Mesh(plate, M.plate); body.add(plateMesh);
  const ambR = new THREE.Mesh(mergeGeometries(rearAmber), M.amber); body.add(ambR);
  body.add(new THREE.Mesh(reflector, M.sideReflector));   // v0.40: 尾灯と別の材質(ライトを点けても光らない)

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
  // 前へのずれ(オフセット)は、車軸からハンドルの軸までの距離から求める(角度と車軸の位置が決まれば一つに決まる)
  const forkOffset = axleF.clone().sub(top).dot(fwd);
  const legTop = top.clone().addScaledVector(axis, -0.03).addScaledVector(fwd, forkOffset);
  const alongToAxle = axleF.clone().sub(legTop).dot(axis);
  const legBot = legTop.clone().addScaledVector(axis, alongToAxle);
  for (const s of [1, -1]) {
    const off = new THREE.Vector3(s * St.forkX, 0, 0);
    const a = legTop.clone().add(off), m = legTop.clone().addScaledVector(axis, alongToAxle * 0.55).add(off), b = legBot.clone().add(off).addScaledVector(axis, 0.03);
    SB.add(M.chrome, rod(a.toArray(), m.toArray(), 0.021, 32));
    // 下の筒(つや消しの暗い灰色)、上の端の黒いゴムの輪、下の車軸の台(はさむボルト2)、上のふた
    SB.add(M.cast, cone(m.clone().addScaledVector(axis, -0.01).toArray(), b.toArray(), 0.031, 0.029, 32));
    SB.add(M.rubber, cone(m.clone().addScaledVector(axis, -0.022).toArray(), m.clone().addScaledVector(axis, 0.0).toArray(), 0.026, 0.032, 32));
    const ab = legBot.clone().add(off);
    SB.add(M.cast, new THREE.CylinderGeometry(0.03, 0.03, 0.05, 24).rotateZ(Math.PI / 2).translate(ab.x, ab.y, ab.z));
    for (const d of [-0.018, 0.018]) SB.add(M.bolt, disk(0.006, 0.006, [ab.x + s * 0.026, ab.y - 0.03, ab.z + d], [s, 0, 0], 6));
    SB.add(M.bolt, disk(0.014, 0.012, a.clone().addScaledVector(axis, -0.022).toArray(), axis.clone().negate().toArray(), 6));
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
  const glass = new THREE.SphereGeometry(H.r * 0.97, 80, 20, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.22).translate(hc.x, hc.y, hc.z - 0.004);
  for (const s of [1, -1]) {   // ライトの台(フォークから)と耳のボルト
    SB.add(M.frame, rod([s * (St.forkX - 0.01), H.y + 0.02, H.z - 0.12], [s * (H.r * 0.9), H.y, H.z - 0.06], 0.01));
    SB.add(M.frame, disk(0.016, 0.02, [s * (H.r * 1.02 + 0.006), H.y, H.z - 0.06], [s, 0, 0], 24));
    SB.add(M.bolt, disk(0.007, 0.006, [s * (H.r * 1.02 + 0.017), H.y, H.z - 0.06], [s, 0, 0], 6));
  }
  // LEDの中: 内側の輪、横の帯、真ん中のレンズ(写真r12)
  SB.add(M.chrome, new THREE.TorusGeometry(H.r * 0.62, 0.004, 8, 72).translate(hc.x, hc.y, hc.z - 0.02));
  SB.add(M.dark, rbox(H.r * 1.7, 0.012, 0.008, hc.x, hc.y - H.r * 0.18, hc.z - 0.02, 0.003));
  SB.add(M.chrome, rbox(H.r * 1.6, 0.004, 0.004, hc.x, hc.y - H.r * 0.18 + 0.008, hc.z - 0.016, 0.0015));
  SB.add(M.dark, new THREE.CylinderGeometry(H.r * 0.22, H.r * 0.24, 0.02, 32).rotateX(Math.PI / 2).translate(hc.x, hc.y + H.r * 0.18, hc.z - 0.025));
  // 前のウインカー: 透明の弾丸形(中は橙)、フォークの上の留め具の横から
  const FS = cfg.frontSignal;
  for (const s of [1, -1]) {
    SB.add(M.frame, rod([s * (St.forkX + 0.02), FS.y, FS.z], [s * (FS.x - 0.03), FS.y, FS.z + 0.005], 0.007, 12));
    SB.add(M.dark, cone([s * (FS.x - 0.035), FS.y, FS.z + 0.005], [s * (FS.x - 0.015), FS.y, FS.z + 0.012], 0.01, 0.014, 20).rotateY(0));
  }
  const frontAmber = [1, -1].map((s) => new THREE.CapsuleGeometry(0.0135, 0.026, 8, 20).rotateZ(Math.PI / 2).rotateY(-s * 0.35).translate(s * FS.x, FS.y, FS.z + 0.02));
  // ハンドル
  const Bc = cfg.bar, cl = Bc.clamp, gp = Bc.grip;
  SB.add(M.frame, rod([0, cl[1] - 0.05, cl[2] + 0.02], cl, 0.018));   // ライザー
  SB.add(M.frame, tube([[-gp[0], gp[1], gp[2]], [-gp[0] * 0.72, gp[1] + 0.025, gp[2] + 0.02], [-0.15, cl[1], cl[2] - 0.005], [0, cl[1] + 0.005, cl[2]], [0.15, cl[1], cl[2] - 0.005], [gp[0] * 0.72, gp[1] + 0.025, gp[2] + 0.02], gp], Bc.r, 60, 10));
  for (const s of [1, -1]) {
    const gEnd = new THREE.Vector3(s * gp[0], gp[1], gp[2]), gIn = new THREE.Vector3(s * (gp[0] - 0.13), gp[1] + 0.012, gp[2] + 0.012);
    SB.add(M.rubber, rod(gIn.toArray(), gEnd.toArray(), 0.017, 12));
    // スイッチの箱: 上下2つ割り、ボタン(右は赤い停止スイッチ)
    const swc = [s * (gp[0] - 0.16), gp[1] + 0.012, gp[2] + 0.015];
    SB.add(M.dark, rbox(0.055, 0.03, 0.06, swc[0], swc[1] + 0.012, swc[2], 0.012), rbox(0.055, 0.028, 0.058, swc[0], swc[1] - 0.016, swc[2], 0.012));
    SB.add(M.cover, rbox(0.012, 0.012, 0.018, swc[0] + s * 0.03, swc[1] - 0.005, swc[2] - 0.012, 0.004), rbox(0.016, 0.01, 0.012, swc[0], swc[1] - 0.03, swc[2] - 0.02, 0.003));
    if (s < 0) SB.add(M.badge, rbox(0.018, 0.012, 0.014, swc[0] + 0.005, swc[1] + 0.03, swc[2] - 0.01, 0.004));
    // レバー: 台(ペルチ)と黒い棒
    const perch = [s * (gp[0] - 0.2), gp[1] + 0.005, gp[2] + 0.03];
    SB.add(M.dark, rbox(0.035, 0.03, 0.035, ...perch, 0.01));
    SB.add(M.dark, tube([[perch[0], perch[1] - 0.005, perch[2] + 0.03], [s * (gp[0] - 0.08), gp[1] - 0.01, gp[2] + 0.09], [s * (gp[0] + 0.01), gp[1] - 0.015, gp[2] + 0.075]], 0.0065, 20, 8));
    SB.add(M.dark, rbox(0.02, 0.012, 0.012, s * (gp[0] + 0.008), gp[1] - 0.015, gp[2] + 0.075, 0.005));
    // ハンドルの端の重り
    SB.add(M.dark, new THREE.CylinderGeometry(0.019, 0.02, 0.025, 24).rotateZ(Math.PI / 2).translate(s * (gp[0] + 0.012), gp[1], gp[2]));
    // ミラー
    const Mr = cfg.mirror, mc2 = [s * Mr.x, Mr.top - Mr.r, Mr.stemFrom[2] + 0.02];
    SB.add(M.frame, tube([[s * Mr.stemFrom[0], Mr.stemFrom[1] + 0.02, Mr.stemFrom[2]], [s * (Mr.stemFrom[0] + 0.012), mc2[1] - Mr.r - 0.05, Mr.stemFrom[2] + 0.005], [s * (Mr.stemFrom[0] + 0.04), mc2[1] - Mr.r - 0.02, Mr.stemFrom[2] + 0.006], [s * Mr.x, mc2[1] - Mr.r * 0.95, mc2[2] - 0.005]], 0.0075, 20, 6));   // 柄はまっすぐ上へ(写真S)
    SB.add(M.frame, new THREE.CylinderGeometry(Mr.r, Mr.r, 0.025, 56).rotateX(Math.PI / 2).translate(...mc2));
    SB.add(M.mirrorGlass, new THREE.CircleGeometry(Mr.r * 0.9, 56).rotateY(Math.PI).translate(mc2[0], mc2[1], mc2[2] - 0.0135));   // v0.40: 鏡は街の灯りを強めに映す(乗る人の目から真っ黒に見えた)
  }
  // メーター
  const meterAt = cfg.bar.meter || [0, cl[1] + 0.05, cl[2] + 0.06];   // v0.41: ヘッドライトのすぐ後ろ上(写真S・ref・r12)
  SB.add(M.frame, rod([0, meterAt[1] - 0.06, meterAt[2] - 0.03], [0, meterAt[1] - 0.01, meterAt[2] - 0.005], 0.012, 12));   // メーターの柱
  SB.add(M.frame, new THREE.CylinderGeometry(0.05, 0.045, 0.04, 28).rotateX(-0.57).translate(...meterAt));   // v0.40: 面と同じ向きに(前は 25°ずれていた)
  const meterFace = new THREE.CircleGeometry(0.042, 28).rotateX(-Math.PI / 2 - 0.57).translate(meterAt[0], meterAt[1] + 0.022, meterAt[2] - 0.012);
  // 前のブレーキの油の器(右): 四角い黒い器とふたのねじ(写真r12)
  { const p = [-(gp[0] - 0.2), gp[1] + 0.045, gp[2] + 0.03];   // v0.42: レバーの台(ペルチ)の上に一体で載せる(r12。前は別の箱が棒の上に乗っていた)
    SB.add(M.dark, rbox(0.04, 0.032, 0.046, ...p, 0.007), rbox(0.044, 0.006, 0.05, p[0], p[1] + 0.018, p[2], 0.003));
    SB.add(M.dark, rbox(0.03, 0.03, 0.032, p[0], p[1] - 0.025, p[2], 0.008));   // 台とのつなぎ
    for (const dz of [-0.016, 0.016]) SB.add(M.bolt, disk(0.004, 0.004, [p[0], p[1] + 0.022, p[2] + dz], [0, 1, 0], 6));
    SB.add(M.cover, disk(0.008, 0.002, [p[0], p[1], p[2] - 0.024], [0, 0, -1], 16)); }   // 後ろ向きの丸い窓
  // 線(アクセル・クラッチ・ブレーキの管): ハンドルから下のフレームへ弧を描く
  for (const [x0, x1] of [[-0.2, -0.06], [0.2, 0.07], [-0.17, -0.09]]) SB.add(M.hose, tube([[x0, gp[1], gp[2] + 0.04], [x0 * 0.9, gp[1] + 0.02, gp[2] + 0.16], [x1, cl[1] - 0.06, cl[2] + 0.08], [x1, top.y - 0.12, top.z + 0.12], [x1 * 0.9, top.y - 0.18, top.z + 0.135], [x1 * 0.8, top.y - 0.247, top.z + 0.129]], 0.0045, 40, 6));   // v0.42: フォークの後ろを下りてフレームの中へ(写真S)
  // 上の留め具のボルト4本と、真ん中の軸のナット
  { const c = legTop.clone().addScaledVector(axis, -0.02), up = axis.clone().negate();
    for (const s of [1, -1]) for (const d of [-0.025, 0.025]) { const p = c.clone().add(new THREE.Vector3(s * (St.forkX + 0.035), 0, 0)).addScaledVector(fwd, d - 0.02); SB.add(M.bolt, disk(0.006, 0.008, p.toArray(), up.toArray(), 6)); }
    SB.add(M.bolt, disk(0.016, 0.01, top.clone().addScaledVector(up, 0.01).toArray(), up.toArray(), 6)); }
  // メーターの縁(銀)
  SB.add(M.chrome, new THREE.TorusGeometry(0.046, 0.004, 8, 48).rotateX(-Math.PI / 2 - 0.57).translate(meterAt[0], meterAt[1] + 0.021, meterAt[2] - 0.012));
  // 前の泥よけ
  const FF = cfg.frontFender, ffR = Wf.r + FF.gap;
  { const g = new THREE.CylinderGeometry(ffR, ffR, FF.w, 120, 12, true, THREE.MathUtils.degToRad(FF.arcDeg[0]), THREE.MathUtils.degToRad(FF.arcDeg[1] - FF.arcDeg[0]));
    { const p = g.attributes.position;   // 断面を丸く: 幅の端ほど車輪の方へ下げる(写真の深い泥よけ)
      for (let i = 0; i < p.count; i++) { const t = p.getY(i) / (FF.w / 2), k = (ffR - FF.drop * t * t) / ffR; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
      g.computeVertexNormals(); }
    g.rotateZ(Math.PI / 2).translate(axleF.x, axleF.y, axleF.z); SB.add(M.paint, g);
    for (const s of [1, -1]) SB.add(M.frame, rbox(0.032, 0.07, 0.045, s * FF.bracket[0], FF.bracket[1], FF.bracket[2], 0.008)); }   // v0.41(点検4回目): 縁から突き出た棒をやめ、フォークの下の筒の上の端で泥よけを抱える台に(写真S・r12)
  // 前のブレーキのはさみ(右、フォークの後ろ)
  SB.build(sGroup, 'steer');
  const headGlass = new THREE.Mesh(glass, M.headGlass); headGlass.name = 'headlight-glass'; sGroup.add(headGlass);
  const headRefl = new THREE.Mesh(refl, M.reflector); sGroup.add(headRefl);
  const meterMesh = new THREE.Mesh(meterFace, M.meter); sGroup.add(meterMesh);
  const ambF = new THREE.Mesh(mergeGeometries(frontAmber), M.amber); sGroup.add(ambF);   // v0.39: 前も消えているときは透明に近い灰色(写真 r12)
  const frontWheel = buildWheel(Wf, M.W, true); frontWheel.position.copy(axleF); sGroup.add(frontWheel);
  { // 前のブレーキのはさみとホース(フォークに付く。車輪とは一緒に回らない)
    const cal = buildCaliper(M.W, -(Wf.w / 2 * 0.78 + 0.01), 0.155, THREE.MathUtils.degToRad(cfg.wheels.front.caliperDeg), new THREE.MeshStandardMaterial({ name: 'caliper-front', color: '#3c3e42', metalness: 0.5, roughness: 0.45 })); cal.group.position.copy(axleF); sGroup.add(cal.group);   // v0.41: 前は黒に近い暗い灰色(r12)
    const h0 = cal.hoseAt.clone().add(axleF), legL = legTop.clone().add(new THREE.Vector3(-St.forkX - 0.03, 0, 0)).addScaledVector(axis, alongToAxle * 0.45);
    sGroup.add(new THREE.Mesh(tube([h0.toArray(), h0.clone().add(new THREE.Vector3(-0.02, 0.12, -0.04)).toArray(), legL.toArray(), legTop.clone().add(new THREE.Vector3(-0.05, 0.02, -0.06)).toArray()], 0.0055, 30, 6), M.W.hose));
  }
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
  // v0.40(点検3回目): 点光源は影が無く車体を通り抜けて後輪や前の路面まで赤くしたので、後ろ下向きのスポットに
  const tailLight = new THREE.SpotLight(Lc.tail, 0, 1.4, THREE.MathUtils.degToRad(50), 0.6, 2); tailLight.position.set(0, T.lamp[1], T.lamp[2] - 0.09); body.add(tailLight);
  tailLight.target.position.set(0, 0.1, T.lamp[2] - 1.2); body.add(tailLight.target);

  // ---- サイドスタンド(左) ----
  const Sd = cfg.stand, stand = new THREE.Group(); stand.name = 'stand'; stand.position.set(...Sd.pivot); body.add(stand);
  const leg = new THREE.Mesh(mergeGeometries([   // v0.40(点検3回目): 写真S の平たく少し曲がった脚と広い足の板
    rbox(0.034, Sd.len * 0.55, 0.014, 0, -Sd.len * 0.275, 0, 0.005).toNonIndexed(),
    rbox(0.03, Sd.len * 0.5, 0.013, 0, -Sd.len * 0.25, 0, 0.005).rotateZ(0.08).translate(0, -Sd.len * 0.5, 0).toNonIndexed(),
    rbox(0.07, 0.01, 0.05, 0.01, -Sd.len - 0.004, 0, 0.004).toNonIndexed()]), M.frame);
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
