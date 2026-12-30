// 画面効果: 景色を1回描く → 霧を1/4の細かさで計算 → 重ねる → 光のにじみ → 色の仕上げ
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';
import * as S from './shaders.js';
class Bloom extends UnrealBloomPass {
  make(renderer, texture) {
    const q = this.fsQuad, draw = (m, t) => { q.material = m; renderer.setRenderTarget(t); q.render(renderer); };
    this.highPassUniforms.tDiffuse.value = texture; this.highPassUniforms.luminosityThreshold.value = this.threshold; draw(this.materialHighPassFilter, this.renderTargetBright); let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) { const m = this.separableBlurMaterials[i], u = m.uniforms; u.colorTexture.value = input.texture; u.direction.value = UnrealBloomPass.BlurDirectionX; draw(m, this.renderTargetsHorizontal[i]); u.colorTexture.value = this.renderTargetsHorizontal[i].texture; u.direction.value = UnrealBloomPass.BlurDirectionY; draw(m, this.renderTargetsVertical[i]); input = this.renderTargetsVertical[i]; }
    const c = this.compositeMaterial.uniforms; c.bloomStrength.value = this.strength; c.bloomRadius.value = this.radius; c.bloomTintColors.value = this.bloomTintColors; draw(this.compositeMaterial, this.renderTargetsHorizontal[0]); return this.renderTargetsHorizontal[0].texture;
  }
}
// 雲のむら。48個四方の立体の画像を、その場で計算する(継ぎ目なし)
function noise3(n = 48) {
  let s = 7; const R = () => { s = Math.imul(s ^ s >>> 15, 1 | s) + 0x6D2B79F5 | 0; return ((s ^ s >>> 14) >>> 0) / 4294967296; }, out = new Float32Array(n * n * n);
  for (const [k, a] of [[3, 1], [6, .55], [12, .30], [24, .15]]) { const g = Float32Array.from({ length: k * k * k }, R); let q = 0; const f = i => { const x = i / n * k, b = Math.floor(x), t = x - b; return [b % k, (b + 1) % k, t * t * (3 - 2 * t)]; }, F = [...Array(n).keys()].map(f); for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const [x0, x1, u] = F[x], [y0, y1, v] = F[y], [z0, z1, w] = F[z], G = (a, b, c) => g[(c * k + b) * k + a]; const l = (a, b, t) => a + (b - a) * t; out[q++] += a * l(l(l(G(x0, y0, z0), G(x1, y0, z0), u), l(G(x0, y1, z0), G(x1, y1, z0), u), v), l(l(G(x0, y0, z1), G(x1, y0, z1), u), l(G(x0, y1, z1), G(x1, y1, z1), u), v), w); } }
  let lo = 9, hi = -9; for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const t = new THREE.Data3DTexture(Uint8Array.from(out, v => (v - lo) / (hi - lo) * 255), n, n, n); Object.assign(t, { format: THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, unpackAlignment: 1, needsUpdate: true }); return t;
}
export function createPost(renderer, scene, camera, U, { msaa, bloomScale, fog }) {
  const H = { type: THREE.HalfFloatType }, rt = new THREE.WebGLRenderTarget(4, 4, { ...H, samples: msaa }); rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
  const fr = new THREE.WebGLRenderTarget(4, 4, { ...H, depthBuffer: false }), fb = new THREE.WebGLRenderTarget(4, 4, { ...H, depthBuffer: false }), mr = new THREE.WebGLRenderTarget(4, 4, { ...H, depthBuffer: false }), uNF = { value: new THREE.Vector2() }, uD = { value: rt.depthTexture }, uR = { value: new THREE.Vector2() };
  const mk = (f, u) => new FullScreenQuad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: S.fsV, fragmentShader: f, depthTest: false, depthWrite: false })), fq = mk(S.fogF, { ...U, uD, uN3: { value: noise3() }, uInv: { value: new THREE.Matrix4() }, uNF, uCam: { value: new THREE.Vector3() }, uFar: { value: 9000 } }), bq = mk(S.fogB, { uF: { value: fr.texture }, uD, uR, uNF }), mq = mk(S.mixF, { uC: { value: rt.texture }, uF: { value: fb.texture }, uD, uR, uNF });
  const bloom = new Bloom(new THREE.Vector2(4, 4), .26, .75, 1.25), out = new THREE.RawShaderMaterial({ uniforms: { tDiffuse: { value: mr.texture }, tBloom: { value: null }, toneMappingExposure: { value: 1 } }, defines: { ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '' }, vertexShader: OutputShader.vertexShader, depthTest: false, depthWrite: false, fragmentShader: OutputShader.fragmentShader.replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse,tBloom;').replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv ); vec4 b = texture2D( tBloom, vUv ); gl_FragColor.rgb += b.rgb * b.a; gl_FragColor.a = 1.;') }), quad = new FullScreenQuad(out), draw = (q, t) => { renderer.setRenderTarget(t); q.render(renderer); };
  return {
    setSize(w, h) { w = Math.round(w); h = Math.round(h); rt.setSize(w, h); mr.setSize(w, h); const a = Math.ceil(w / fog), b = Math.ceil(h / fog); fr.setSize(a, b); fb.setSize(a, b); uR.value.set(a, b); bloom.setSize(w * bloomScale, h * bloomScale); },
    render() { renderer.setRenderTarget(rt); renderer.render(scene, camera); uNF.value.set(camera.near, camera.far); fq.material.uniforms.uInv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); fq.material.uniforms.uCam.value.setFromMatrixPosition(camera.matrixWorld); draw(fq, fr); draw(bq, fb); draw(mq, mr); out.uniforms.tBloom.value = bloom.make(renderer, mr.texture); out.uniforms.toneMappingExposure.value = renderer.toneMappingExposure; renderer.setRenderTarget(null); quad.render(renderer); },
  };
}
