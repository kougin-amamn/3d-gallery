// 画面効果。シーンを1回だけ描いて、光のにじみと色の仕上げを最後の1枚でまとめて重ねる。
// (EffectComposer では MSAA の画面を2回まとめ直していたので、その分を省く。見た目は同じ)
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';

class Bloom extends UnrealBloomPass {
  // にじみだけを作り、元の画面へは重ねない
  make(renderer, texture) {
    const q = this.fsQuad, draw = (m, t) => { q.material = m; renderer.setRenderTarget(t); q.render(renderer); };
    this.highPassUniforms.tDiffuse.value = texture; this.highPassUniforms.luminosityThreshold.value = this.threshold;
    draw(this.materialHighPassFilter, this.renderTargetBright);
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i], u = m.uniforms;
      u.colorTexture.value = input.texture; u.direction.value = UnrealBloomPass.BlurDirectionX; draw(m, this.renderTargetsHorizontal[i]);
      u.colorTexture.value = this.renderTargetsHorizontal[i].texture; u.direction.value = UnrealBloomPass.BlurDirectionY; draw(m, this.renderTargetsVertical[i]);
      input = this.renderTargetsVertical[i];
    }
    const c = this.compositeMaterial.uniforms; c.bloomStrength.value = this.strength; c.bloomRadius.value = this.radius; c.bloomTintColors.value = this.bloomTintColors;
    draw(this.compositeMaterial, this.renderTargetsHorizontal[0]);
    return this.renderTargetsHorizontal[0].texture;
  }
}

export function createPost(renderer, scene, camera, { msaa, bloomScale }) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: msaa, resolveDepthBuffer: false });
  const bloom = new Bloom(new THREE.Vector2(4, 4), .34, .75, 1.15);
  const out = new THREE.RawShaderMaterial({
    uniforms: { tDiffuse: { value: rt.texture }, tBloom: { value: null }, toneMappingExposure: { value: 1 } }, defines: { ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '' },
    vertexShader: OutputShader.vertexShader, depthTest: false, depthWrite: false,
    fragmentShader: OutputShader.fragmentShader.replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse,tBloom;').replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv ); vec4 b = texture2D( tBloom, vUv ); gl_FragColor.rgb += b.rgb * b.a; gl_FragColor.a = 1.;') });
  const quad = new FullScreenQuad(out);
  return {
    setSize(w, h) { rt.setSize(Math.round(w), Math.round(h)); bloom.setSize(w * bloomScale, h * bloomScale); },
    render() { renderer.setRenderTarget(rt); renderer.render(scene, camera); out.uniforms.tBloom.value = bloom.make(renderer, rt.texture); out.uniforms.toneMappingExposure.value = renderer.toneMappingExposure; renderer.setRenderTarget(null); quad.render(renderer); },
  };
}
