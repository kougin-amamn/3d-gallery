// 降雪(冬だけ): 見ている場所のまわりの箱の中で雪片が舞い落ちる。位置の計算はすべて頂点シェーダー(毎フレームの CPU 負荷なし)
// 走行中は線路沿いに後ろへ流れる
import * as THREE from 'three';

const VS = /* glsl */`
uniform float uTime; uniform float uDrift; uniform vec3 uCenter; uniform vec3 uBox; uniform float uSize; uniform float uScale;
attribute float aRand;
varying float vAlpha;
void main() {
  vec3 p = position * uBox;
  float fall = 0.9 + aRand * 0.7;                              // 落ちる速さ(m/s)
  p.y = mod(p.y - uTime * fall, uBox.y);
  p.x = mod(p.x + sin(uTime * 0.7 + aRand * 6.28) * 0.6 + uDrift, uBox.x);
  p.z = mod(p.z + cos(uTime * 0.5 + aRand * 9.1) * 0.6, uBox.z);
  vec3 world = vec3(uCenter.x - uBox.x * 0.5, uCenter.y, uCenter.z - uBox.z * 0.5) + p;
  vec4 mv = modelViewMatrix * vec4(world, 1.0);
  gl_PointSize = uSize * (0.6 + aRand * 0.8) * uScale / max(-mv.z, 0.5);
  vAlpha = (1.0 - smoothstep(25.0, 45.0, -mv.z)) * smoothstep(0.5, 2.0, -mv.z);   // 遠くと目の前は薄く
  gl_Position = projectionMatrix * mv;
}`;
const FS = /* glsl */`
uniform vec3 uColor; uniform float uOpacity;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.15, d) * vAlpha * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Snowfall {
  constructor(cfg) {
    this.cfg = cfg;
    const n = cfg.count, pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    let s = 1234567;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < n; i++) { pos[i * 3] = r(); pos[i * 3 + 1] = r(); pos[i * 3 + 2] = r(); rnd[i] = r(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uDrift: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...cfg.box) },
        uSize: { value: cfg.size }, uScale: { value: 400 }, uColor: { value: new THREE.Color(cfg.color) }, uOpacity: { value: cfg.opacity },
      },
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 7; this.points.name = 'snowfall';
    this.points.visible = false; this.full = n;
  }
  // amount: 0〜1(画質に合わせて粒の数を減らす)。light: 背景の明るさ(夜は暗く)
  set(on, amount = 1, light = 1) {
    this.points.visible = on;
    this.points.geometry.setDrawRange(0, Math.round(this.full * amount));
    this.mat.uniforms.uColor.value.set(this.cfg.color).multiplyScalar(light);
  }
  update(t, dist, camera, target, heightPx) {
    if (!this.points.visible) return;
    const U = this.mat.uniforms, B = this.cfg.box;
    U.uTime.value = t; U.uDrift.value = -dist % B[0];
    U.uCenter.value.set(target.x, this.cfg.floorY, target.z);
    U.uScale.value = heightPx * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.zoom;
  }
  dispose() { this.points.geometry.dispose(); this.mat.dispose(); }
}
