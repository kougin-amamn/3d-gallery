// 森: 地形・流木・石・草・奥の光る面・水面・泡。動かない物の影は最初に1回だけ描く
import * as THREE from 'three';
import * as S from './shaders.js';
export function createWorld(U, cfg, A, tex) {
  const group = new THREE.Group(), mats = [], sm = (o) => { const m = new THREE.ShaderMaterial(o); mats.push(m); return m; };
  const refl = [];            // 水面に映す物
  const add = (g, m, name, inRefl = true) => { const o = new THREE.Mesh(g, m); o.name = name; o.frustumCulled = false; o.matrixAutoUpdate = false; group.add(o); if (inRefl) refl.push(o); return o; };
  const solids = ['terrain', 'wood', 'stone'].map((n, i) => add(A.mesh(n), sm({ vertexShader: S.solidVert, fragmentShader: S.solidFrag, defines: { KIND: i }, uniforms: { ...U, uDetail: { value: tex.detail }, uGrain: { value: tex.grain } } }), n));
  const plants = [];
  for (const [k, p] of [...Object.entries(cfg.plants), ['pebble', null]]) {
    for (const [j, I] of A.instances(k).entries()) {
      I.geo.computeBoundingBox(); const g = new THREE.InstancedBufferGeometry(); g.index = I.geo.index; for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, I.geo.getAttribute(a));
      g.setAttribute('iP', new THREE.InstancedBufferAttribute(I.P, 4)); g.setAttribute('iQ', new THREE.InstancedBufferAttribute(I.Q, 4)); g.setAttribute('iE', new THREE.InstancedBufferAttribute(I.E, 4)); g.instanceCount = I.n;
      const u = { ...U, uSway: { value: p ? p.sway : 0 }, uHeight: { value: Math.max(I.geo.boundingBox.max.y, 0.05) }, uGrow: { value: 1 } };
      if (p) Object.assign(u, { uA: { value: new THREE.Vector3(...p.a) }, uB: { value: new THREE.Vector3(...p.b) }, uTip: { value: new THREE.Vector3(...p.tip) }, uTrans: { value: p.trans }, uVein: { value: p.part === 'leaf' ? 1 : 0 }, uSoft: { value: k === 'grass' ? 0.55 : k === 'moss' ? 0.45 : 0.15 } });
      const o = add(g, sm({ vertexShader: S.plantVert, fragmentShader: p ? S.plantFrag : S.pebbleFrag, uniforms: u, side: p ? THREE.DoubleSide : THREE.FrontSide }), k + j, !!p && p.part !== 'ground');
      plants.push({ o, n: I.n, thin: p?.part === 'ground' || !p, u });
    }
  }
  // 奥の面と左右の壁
  const wall = (v, side) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); add(g, sm({ vertexShader: S.wallVert, fragmentShader: S.wallFrag, uniforms: { ...U, uSide: { value: side } }, side: THREE.DoubleSide }), 'wall'); };
  const h = A.M.waterY + 0.3; wall([[-6.4, 0, -3], [6.4, 0, -3], [6.4, h, -3], [-6.4, h, -3]], 0); wall([[-6, 0, -3], [-6, 0, 3], [-6, h, 3], [-6, h, -3]], 1); wall([[6, 0, 3], [6, 0, -3], [6, h, -3], [6, h, 3]], 1); wall([[-6, 0, 3.02], [6, 0, 3.02], [6, h, 3.02], [-6, h, 3.02]], 1);
  // 水面
  const sg = new THREE.PlaneGeometry(12.4, 6.4, 150, 78); sg.rotateX(-Math.PI / 2); sg.translate(0, A.M.waterY, 0);
  const surfU = { ...U, uReflM: { value: new THREE.Matrix4() }, uRefl: { value: null }, uHasRefl: { value: 0 } };
  const surface = add(sg, sm({ vertexShader: S.surfVert, fragmentShader: S.surfFrag, uniforms: surfU, side: THREE.DoubleSide }), 'surface', false);
  // 泡と粒
  const pts = (P, Sd, rise) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(Sd, 4));
    const o = new THREE.Points(g, sm({ vertexShader: S.pointVert, fragmentShader: S.pointFrag, uniforms: { ...U, uRise: { value: rise } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); o.frustumCulled = false; o.renderOrder = 5; o.name = rise ? 'bubbles' : 'dust'; group.add(o); return o; };
  const R = mulberry(7), bp = [], bs = []; for (const s of A.M.bubbles) for (let i = 0; i < 17; i++) { bp.push(...s); bs.push(R(), R(), R(), 0.010 + 0.020 * R() * R()); }
  const bubbles = pts(bp, bs, 1), dp = [], ds = []; for (let i = 0; i < cfg.dust; i++) { dp.push(R() * 11 - 5.5, 0.8 + R() * 4.1, R() * 5.4 - 2.8); ds.push(R(), R(), R(), 0.003 + 0.0045 * R() * R()); }
  const dust = pts(dp, ds, 0);

  function setQuality(q) {
    for (const p of plants) { const f = p.thin ? q.plants : 1; p.o.geometry.instanceCount = Math.ceil(p.n * f); p.u.uGrow.value = Math.pow(f, -0.22); }
    dust.geometry.setDrawRange(0, q.dust);
  }
  // 影: 太陽から見た奥行き
  function bakeShadow(renderer) {
    const rt = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: new THREE.DepthTexture(2048, 2048, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const c = new THREE.OrthographicCamera(-7.6, 7.6, 5.6, -5.6, 1, 24), sun = U.uSun.value; c.position.set(0, 2.2, 0).addScaledVector(sun, 12); c.up.set(0, 0, -1); c.lookAt(0, 2.2, 0); c.updateMatrixWorld();
    const hid = [surface, bubbles, dust, ...group.children.filter((o) => o.name === 'wall' || o.name.startsWith('pebble'))]; hid.forEach((o) => { o.visible = false; });
    // 影の画像を描いている間は、影を読まないように空の画像へ差し替える
    const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true; U.uShadow.value = blank;
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(group, c); renderer.setRenderTarget(null); hid.forEach((o) => { o.visible = true; });
    U.uShadow.value = rt.depthTexture; U.uShadowM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); return rt;
  }
  return { group, solids, plants, refl, surface, surfU, bubbles, dust, setQuality, bakeShadow };
}
export function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
