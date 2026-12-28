// 描画の流れ: 光の網目 → 水面に映る森 → 本体 → 光の筋 → にじみ → 色の仕上げ
import * as THREE from 'three';
import * as S from './shaders.js';
export function createPost(renderer, U, cfg) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const mk = (f, u, d) => new THREE.ShaderMaterial({ vertexShader: S.quadVert, fragmentShader: f, uniforms: u, defines: d ?? {}, depthTest: false, depthWrite: false }), v = (x) => ({ value: x });
  const pass = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(scene, cam); };
  const half = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const SH = cfg.shafts, shaft = mk(S.shaftFrag, { ...U, tDepth: v(null), uInvPV: v(new THREE.Matrix4()), uCam: v(new THREE.Vector3()), uDensity: v(SH.density), uG: v(SH.g), uMax: v(SH.maxDist), uFrame: v(0) }, { STEPS: 24 });
  const blur = mk(S.blurFrag, { tSrc: v(null), uDir: v(new THREE.Vector2()) }), down = mk(S.downFrag, { tSrc: v(null), uTexel: v(new THREE.Vector2()), uPre: v(0) }), up = mk(S.upFrag, { tSrc: v(null), tBase: v(null), uTexel: v(new THREE.Vector2()) });
  const comp = mk(S.compFrag, { tScene: v(null), tShaft: v(null), tBloom: v(null), uExposure: v(1), uBloom: v(0), uAspect: v(1) });
  let rt, sa, sb, D = [], Up = [], refl, q, W = 1, H = 1; const vcam = new THREE.PerspectiveCamera(), pv = new THREE.Matrix4(), plane = new THREE.Vector3();
  function setup(Q, w, h) {
    q = Q; W = w; H = h; [rt, sa, sb, refl, ...D, ...Up].forEach((r) => { r?.depthTexture?.dispose(); r?.dispose(); });
    rt = half(w, h, { depthBuffer: true, samples: Q.msaa, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    sa = half(w * Q.shaftScale, h * Q.shaftScale); sb = half(w * Q.shaftScale, h * Q.shaftScale); if (shaft.defines.STEPS !== Q.shaftSteps) { shaft.defines.STEPS = Q.shaftSteps; shaft.needsUpdate = true; }
    refl = Q.reflect ? half(w * Q.reflect, h * Q.reflect, { depthBuffer: true }) : null; D = []; Up = []; if (Q.bloom) for (let i = 1; i <= 5; i++) { D.push(half(w >> i, h >> i)); if (i < 5) Up.push(half(w >> i, h >> i)); }
    comp.uniforms.uAspect.value = w / h;
  }
  function reflect(world, extra, camera, waterY) {
    world.surfU.uHasRefl.value = refl ? 1 : 0; if (!refl) return;
    vcam.position.copy(camera.position); vcam.position.y = 2 * waterY - vcam.position.y; camera.getWorldDirection(plane); plane.y *= -1; vcam.up.set(0, -1, 0); vcam.lookAt(plane.add(vcam.position)); vcam.updateMatrixWorld(); vcam.projectionMatrix.copy(camera.projectionMatrix); vcam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    world.surfU.uReflM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
    const hid = world.group.children.filter((o) => !world.refl.includes(o)); hid.forEach((o) => { o.visible = false; }); world.surfU.uRefl.value = null;
    renderer.setRenderTarget(refl); renderer.clear(); renderer.render(extra, vcam); hid.forEach((o) => { o.visible = true; }); world.surfU.uRefl.value = refl.texture;
  }
  function render(main, camera, exposure, frame) {
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(main, camera);
    const u = shaft.uniforms; u.tDepth.value = rt.depthTexture; pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); u.uInvPV.value.copy(pv).invert(); u.uCam.value.copy(camera.position); u.uFrame.value = frame % 8; pass(shaft, sa);
    for (let i = 0; i < 2; i++) { const k = i ? 2 : 1; blur.uniforms.tSrc.value = sa.texture; blur.uniforms.uDir.value.set(k / sa.width, 0); pass(blur, sb); blur.uniforms.tSrc.value = sb.texture; blur.uniforms.uDir.value.set(0, k / sa.height); pass(blur, sa); }
    let low = null; if (D.length) { let s = rt.texture, w = W, h = H; D.forEach((d, i) => { down.uniforms.tSrc.value = s; down.uniforms.uTexel.value.set(1 / w, 1 / h); down.uniforms.uPre.value = i ? 0 : cfg.bloom.threshold; pass(down, d); s = d.texture; w = d.width; h = d.height; });
      low = D[D.length - 1]; for (let i = D.length - 2; i >= 0; i--) { up.uniforms.tSrc.value = low.texture; up.uniforms.tBase.value = D[i].texture; up.uniforms.uTexel.value.set(1 / low.width, 1 / low.height); pass(up, Up[i]); low = Up[i]; } }
    const c = comp.uniforms; c.tScene.value = rt.texture; c.tShaft.value = sa.texture; c.tBloom.value = low?.texture ?? null; c.uBloom.value = low ? cfg.bloom.strength / 3 : 0; c.uExposure.value = exposure; pass(comp, null);
  }
  return { setup, reflect, render };
}
