// 後処理: 光の筋(視線に沿って網目を集める)、まぶしさのにじみ、露出・トーンマップ・周辺減光・ディザ(設計書 2.4, 8)
import * as THREE from 'three';
import { UW } from './shaders.js';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const shaftFrag = (steps) => /* glsl */`
#define STEPS ${steps}
${UW}
uniform sampler2D tDepth;
uniform mat4 uInvProj, uCamWorld;
uniform vec3 uCamPos;
uniform float uMaxDist, uScatter, uG, uLod, uContrast, uFrame;
varying vec2 vUv;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  float z = texture2D(tDepth, vUv).r;
  vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vp.xyz /= vp.w;
  vec3 dir = normalize(mat3(uCamWorld) * vp.xyz);
  float tMax = min(length(vp.xyz), uMaxDist);
  if (dir.y > 1e-4) tMax = min(tMax, (uSurfY - uCamPos.y) / dir.y);
  float stepL = tMax / float(STEPS);
  float j = ign(gl_FragCoord.xy);   // 毎コマ同じ並び(動かすとちらつく)
  float mu = dot(dir, uSunW), g = uG;
  float phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) * 0.0796 + 0.02;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    float t = (float(i) + j) * stepL;
    vec3 p = uCamPos + dir * t;
    float below = max(uSurfY - p.y, 0.0);
    vec3 tr = exp(-uExt * (below / max(uSunW.y, 0.25) + t));
    float l = uLod + (1.0 - below / (uSurfY - uFloorY)) * 2.0;
    float k = max(pow(textureLod(uCaust, surfCoord(p) / uTileL, l).r, uContrast) - 0.6, 0.0);   // 筋だけ(一様なかすみは水の色に入っている)
    acc += tr * k * cloudAt(surfCoord(p));
  }
  gl_FragColor = vec4(acc * uSunCol * phase * uScatter * stepL, 1.0);
}`;

const blurFrag = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 0.2270;
  c += (texture2D(tSrc, vUv + uDir * 1.3846).rgb + texture2D(tSrc, vUv - uDir * 1.3846).rgb) * 0.3162;
  c += (texture2D(tSrc, vUv + uDir * 3.2308).rgb + texture2D(tSrc, vUv - uDir * 3.2308).rgb) * 0.0703;
  gl_FragColor = vec4(c, 1.0);
}`;

const downFrag = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThresh, uPre;
varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0 + texture2D(tSrc, vUv - t).rgb + texture2D(tSrc, vUv + t).rgb
         + texture2D(tSrc, vUv + vec2(t.x, -t.y)).rgb + texture2D(tSrc, vUv - vec2(t.x, -t.y)).rgb;
  s /= 8.0;
  if (uPre > 0.0) { s *= uPre; float br = max(s.r, max(s.g, s.b)); s *= max(br - uThresh, 0.0) / max(br, 1e-4); }
  gl_FragColor = vec4(s, 1.0);
}`;
const upFrag = /* glsl */`
uniform sampler2D tSrc, tBase; uniform vec2 uTexel; uniform float uRadius;
varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 s = texture2D(tSrc, vUv + vec2(-2.0 * t.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(2.0 * t.x, 0.0)).rgb
         + texture2D(tSrc, vUv + vec2(0.0, -2.0 * t.y)).rgb + texture2D(tSrc, vUv + vec2(0.0, 2.0 * t.y)).rgb
         + (texture2D(tSrc, vUv + t).rgb + texture2D(tSrc, vUv - t).rgb + texture2D(tSrc, vUv + vec2(t.x, -t.y)).rgb + texture2D(tSrc, vUv - vec2(t.x, -t.y)).rgb) * 2.0;
  gl_FragColor = vec4(s / 12.0 * uRadius + texture2D(tBase, vUv).rgb, 1.0);
}`;

const compFrag = /* glsl */`
uniform sampler2D tScene, tShaft, tBloom;
uniform float uExposure, uBloom, uVig, uAspect, uFrame, uUseBloom;
varying vec2 vUv;
vec3 neutral(vec3 color) {   // Khronos PBR Neutral: 色相を保ったまま明るい所を丸める
  const float sc = 0.76, de = 0.15;
  float x = min(color.r, min(color.g, color.b));
  float off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= off;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < sc) return color;
  float d = 1.0 - sc, np = 1.0 - d * d / (peak + d - sc);
  color *= np / peak;
  float g = 1.0 - 1.0 / (de * (peak - np) + 1.0);
  return mix(color, vec3(np), g);
}
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec3 c = texture2D(tScene, vUv).rgb + texture2D(tShaft, vUv).rgb;
  c *= uExposure;
  if (uUseBloom > 0.5) c += texture2D(tBloom, vUv).rgb * uBloom;
  c = neutral(max(c, 0.0));
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
  c *= mix(1.0, smoothstep(1.25, 0.25, length(q)), uVig);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (h12(gl_FragCoord.xy + fract(uFrame * 0.618) * 97.0) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export function createPost(renderer, U, S, B, P) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const fsScene = new THREE.Scene(); fsScene.add(quad);
  const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
  const rtOpt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };

  const shared = { ...U };
  const shaftU = { ...shared, tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() }, uMaxDist: { value: S.maxDist }, uScatter: { value: S.scatter }, uG: { value: S.g },
    uLod: { value: S.lod }, uContrast: { value: S.contrast }, uFrame: { value: 0 } };
  let shaftMat = null, steps = 0;
  const blurMat = mk(blurFrag, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
  const downMat = mk(downFrag, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: B.threshold }, uPre: { value: 0 } });
  const upMat = mk(upFrag, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: B.radius } });
  const compMat = mk(compFrag, { tScene: { value: null }, tShaft: { value: null }, tBloom: { value: null }, uExposure: { value: 1 },
    uBloom: { value: B.strength }, uVig: { value: P.vignette }, uAspect: { value: 1 }, uFrame: { value: 0 }, uUseBloom: { value: 1 } });

  let sceneRT = null, shaftA = null, shaftB = null, down = [], up = [], cfg = null, W = 0, H = 0;

  function setQuality(q) { cfg = q; if (q.shaftSteps !== steps) { steps = q.shaftSteps; shaftMat?.dispose(); shaftMat = mk(shaftFrag(steps), shaftU); } if (W) setSize(W, H, true); }
  function setSize(w, h, force) {
    if (!force && w === W && h === H) return;
    W = w; H = h;
    sceneRT?.dispose(); shaftA?.dispose(); shaftB?.dispose(); down.forEach((r) => r.dispose()); up.forEach((r) => r.dispose());
    const depth = new THREE.DepthTexture(w, h); depth.type = THREE.UnsignedIntType;
    sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: cfg.msaa, depthTexture: depth, depthBuffer: true });
    const sw = Math.max(2, Math.round(w * cfg.shaftScale)), sh = Math.max(2, Math.round(h * cfg.shaftScale));
    shaftA = new THREE.WebGLRenderTarget(sw, sh, rtOpt); shaftB = new THREE.WebGLRenderTarget(sw, sh, rtOpt);
    down = []; up = [];
    let bw = w >> 1, bh = h >> 1;
    for (let i = 0; i < 5; i++) { down.push(new THREE.WebGLRenderTarget(Math.max(bw, 2), Math.max(bh, 2), rtOpt)); up.push(new THREE.WebGLRenderTarget(Math.max(bw, 2), Math.max(bh, 2), rtOpt)); bw >>= 1; bh >>= 1; }
    compMat.uniforms.uAspect.value = w / h;
  }
  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, cam); }

  let frame = 0;
  function render(scene, camera, exposure) {
    frame++;
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);
    // 光の筋
    shaftU.tDepth.value = sceneRT.depthTexture;
    shaftU.uInvProj.value.copy(camera.projectionMatrixInverse);
    shaftU.uCamWorld.value.copy(camera.matrixWorld);
    shaftU.uCamPos.value.copy(camera.position);
    shaftU.uFrame.value = frame;
    pass(shaftMat, shaftA);
    for (let i = 0; i < 3; i++) {
      blurMat.uniforms.tSrc.value = shaftA.texture; blurMat.uniforms.uDir.value.set(S.blur / shaftA.width, 0); pass(blurMat, shaftB);
      blurMat.uniforms.tSrc.value = shaftB.texture; blurMat.uniforms.uDir.value.set(0, S.blur / shaftA.height); pass(blurMat, shaftA);
    }
    // まぶしさのにじみ
    if (cfg.bloom) {
      let src = sceneRT.texture;
      for (let i = 0; i < down.length; i++) {
        downMat.uniforms.tSrc.value = src; downMat.uniforms.uTexel.value.set(1 / (i === 0 ? W : down[i - 1].width), 1 / (i === 0 ? H : down[i - 1].height));
        downMat.uniforms.uPre.value = i === 0 ? exposure : 0;
        pass(downMat, down[i]); src = down[i].texture;
      }
      let low = down[down.length - 1].texture;
      for (let i = down.length - 2; i >= 0; i--) {
        upMat.uniforms.tSrc.value = low; upMat.uniforms.tBase.value = down[i].texture;
        upMat.uniforms.uTexel.value.set(1 / down[i + 1].width, 1 / down[i + 1].height);
        pass(upMat, up[i]); low = up[i].texture;
      }
      compMat.uniforms.tBloom.value = low;
    }
    compMat.uniforms.tScene.value = sceneRT.texture;
    compMat.uniforms.tShaft.value = shaftA.texture;
    compMat.uniforms.uExposure.value = exposure;
    compMat.uniforms.uUseBloom.value = cfg.bloom ? 1 : 0;
    compMat.uniforms.uFrame.value = frame;
    pass(compMat, null);
  }
  function dispose() {
    [sceneRT, shaftA, shaftB, ...down, ...up].forEach((r) => r?.dispose());
    [shaftMat, blurMat, downMat, upMat, compMat].forEach((m) => m?.dispose()); quad.geometry.dispose();
  }
  return { setQuality, setSize, render, dispose, get sceneRT() { return sceneRT; } };
}
