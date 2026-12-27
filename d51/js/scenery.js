// 背景: 空(雲・星)・山並み・地面。切り替えると日差しと映り込み(環境)も合わせて変える
import * as THREE from 'three';
import { Terrain } from './terrain.js';
import { Snowfall } from './snow.js';

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }`;
const SKY_FS = /* glsl */`
uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunSize;
uniform float uTime; uniform float uCover; uniform float uCloudAlpha; uniform vec3 uCloudLit; uniform vec3 uCloudShade; uniform float uStars;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s + 0.03; }
float fbm3(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s + 0.06; }   // 陰影用は粗くてよい
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.45)) : mix(horizon, bottom, clamp(-h * 6.0, 0.0, 1.0));
  // 星(夜だけ): 方向を細かい升目に分け、ところどころの升目に小さな光の点。雲に隠れる
  float stars = 0.0;
  if (uStars > 0.0 && h > 0.02) {
    vec2 sp = vec2(atan(d.z, d.x) / 6.2832 * 1400.0, asin(h) / 1.5708 * 350.0), cell = floor(sp);
    float r = hash(cell);
    if (r > 0.992) {
      vec2 c = cell + 0.2 + 0.6 * vec2(hash(cell + 3.1), hash(cell + 7.7));
      float b = smoothstep(0.32, 0.0, length(sp - c)) * (0.35 + 0.65 * hash(cell + 1.3));
      stars = b * (0.8 + 0.2 * sin(uTime * (2.0 + 3.0 * r) + r * 40.0)) * smoothstep(0.02, 0.15, h);
    }
  }
  float s = max(dot(d, normalize(sunDir)), 0.0);
  col += sunColor * (pow(s, 900.0) * sunSize + pow(s, 12.0) * 0.18);   // 太陽(月)の円盤と周りの明るさ
  // 雲: 空を平らな天井とみなして雑音で雲の形を作り、ゆっくり流す。太陽の側が明るく、厚い所ほど暗い
  if (uCover > 0.0 && h > 0.0) {
    vec2 uv = d.xz / (h + 0.12) * 0.95 + vec2(uTime * 0.005, uTime * 0.0018);
    float n = fbm(uv);
    float cov = smoothstep(1.0 - uCover, 1.0 - uCover + 0.22, n);
    float n2 = fbm3(uv + normalize(sunDir.xz + 1e-4) * 0.09);
    float lit = clamp(0.55 + (n - n2) * 3.5, 0.0, 1.0);
    vec3 cc = mix(uCloudShade, uCloudLit, lit) * (1.12 - 0.35 * cov);
    cc += sunColor * pow(s, 8.0) * 0.35 * (1.0 - cov);                       // 太陽の近くの縁が光る
    float a = cov * uCloudAlpha * smoothstep(0.015, 0.22, h);                // 地平線の近くは薄く
    col = mix(col, cc, a);
    stars *= 1.0 - smoothstep(0.05, 0.4, cov);
  }
  col += vec3(0.85, 0.9, 1.0) * stars * uStars;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export class Scenery {
  constructor(renderer, scene, cfg, sun, M, headlight) {
    this.renderer = renderer; this.scene = scene; this.cfg = cfg; this.sun = sun; this.M = M; this.headlight = headlight;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color() }, sunSize: { value: 1 },
        uTime: { value: 0 }, uCover: { value: 0 }, uCloudAlpha: { value: 1 }, uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() }, uStars: { value: 0 } },
      vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), this.skyMat); this.sky.renderOrder = -10; this.sky.name = 'sky';
    this.terrain = new Terrain(cfg.terrain);
    // 空からの照り返し(夜・夕方の暗い所を持ち上げる)と、運転室の火室の明かり
    this.hemi = new THREE.HemisphereLight('#ffffff', '#000000', 0);
    this.fire = new THREE.PointLight('#ff8a3a', 0, 7, 2); this.fire.position.set(...cfg.firePos);
    // 手前側(見る側)から機関車を照らす補助の光。夜・夕方に黒い車体の形を見せる
    this.fill = new THREE.DirectionalLight('#ffffff', 0); this.fill.position.set(...cfg.fillPos); this.fill.target.position.set(-10, 1.5, 0);
    this.group = new THREE.Group(); this.group.name = 'scenery'; this.snow = new Snowfall(cfg.snow); this.snowAmount = 1; this.snowLight = 1; this.snowing = false;
    this.group.add(this.sky, this.terrain.group, this.hemi, this.fire, this.fill, this.fill.target, this.snow.points);
    scene.add(this.group);
    this.names = Object.keys(cfg.presets); this.current = null;
  }

  // 映り込み用の環境: 同じ空と、地面の色、太陽の明るい点
  makeEnv(p) {
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.skyMat));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(49, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.ground).multiplyScalar(p.groundBounce) }));
    ground.position.y = -2; s.add(ground);
    const tex = this.pmrem.fromScene(s, 0.02).texture;
    ground.geometry.dispose(); ground.material.dispose(); s.children[0].geometry.dispose();
    return tex;
  }

  apply(name) {
    const p = this.cfg.presets[name]; this.current = name;
    const U = this.skyMat.uniforms;
    U.top.value.set(p.top); U.horizon.value.set(p.horizon); U.bottom.value.set(p.ground);
    U.sunColor.value.set(p.sunColor); U.sunSize.value = p.sunDisk;
    U.sunDir.value.set(...p.sunDir).normalize();
    // 雲と星
    U.uCover.value = p.clouds.cover; U.uCloudAlpha.value = p.clouds.alpha; U.uCloudLit.value.set(p.clouds.lit); U.uCloudShade.value.set(p.clouds.shade);
    U.uStars.value = p.stars ? 1 : 0;   // 映り込み(環境)を作る前に
    this.scene.background = null;
    this.scene.fog = new THREE.Fog(p.horizon, p.fog[0], p.fog[1]);
    // 日差し(月明かり)
    this.sun.color.set(p.sunColor); this.sun.intensity = p.sunIntensity;
    this.sun.position.copy(this.sun.target.position).add(new THREE.Vector3(...p.sunDir).normalize().multiplyScalar(this.cfg.sunDistance ?? 25));
    // 映り込み
    const old = this.scene.environment; this.scene.environment = this.makeEnv(p); old?.dispose();
    this.scene.environmentIntensity = p.env;
    this.renderer.toneMappingExposure = p.exposure;
    this.hemi.color.set(p.hemiSky); this.hemi.groundColor.set(p.hemiGround); this.hemi.intensity = p.hemi;
    this.fire.intensity = p.fire;
    this.snowLight = p.snowLight; this.snow.set(this.snowing, this.snowAmount * (this.snowfallAmount ?? 1), this.snowLight);
    this.fill.color.set(p.fillColor); this.fill.intensity = p.fill;
    // 使わない光は外す(光の数だけすべての部品の計算が増える)
    this.fill.visible = p.fill > 0; this.fire.visible = p.fire > 0; this.hemi.visible = p.hemi > 0;

    // 前照灯: 暗いほど強く見せる
    const hl = this.headlight;
    hl.spot.intensity = hl.cfg.intensity * p.headlightBoost; hl.beamMat.uniforms.k.value = hl.cfg.beamOpacity * p.beamBoost;
    this.renderer.shadowMap.needsUpdate = true;
  }

  // 季節(春・夏・秋・冬)。時間帯(青空・夕暮れ・夜)とは別に選べる
  applySeason(name) {
    const s = this.cfg.seasons[name]; this.seasonName = name;
    this.terrain.setSeason(s);
    this.snowing = !!s.snowfall; this.snowfallAmount = s.snowfallAmount ?? 1; this.snow.set(this.snowing, this.snowAmount * this.snowfallAmount, this.snowLight);
    // 道床と枕木: 冬は雪で白っぽく
    this.ballast0 ??= this.M.ballast.color.clone(); this.sleeper0 ??= this.M.sleeper.color.clone();
    const snow = new THREE.Color('#e8ecf2');
    this.M.ballast.color.copy(this.ballast0).lerp(snow, Math.min(1, s.snow * s.trackSnow));
    this.M.sleeper.color.copy(this.sleeper0).lerp(snow, Math.min(1, s.snow * s.trackSnow * 0.85));
    this.renderer.shadowMap.needsUpdate = true;
  }

  scroll(dist) { this.terrain.scroll(dist); }
  setSnowAmount(k) { this.snowAmount = k; this.snow.set(this.snowing, k * (this.snowfallAmount ?? 1), this.snowLight); }
  tick(t, dist, camera, target, heightPx) {
    this.skyMat.uniforms.uTime.value = t;
    this._sd ??= new THREE.Vector3(); this._sc ??= new THREE.Color();
    this._sd.copy(this.sun.position).sub(this.sun.target.position).normalize();
    this._sc.copy(this.sun.color).multiplyScalar(this.sun.intensity * (this.cfg.presets[this.current]?.leafTranslucency ?? this.cfg.leafTranslucency));   // 逆光の透け: 夜の月明かりではほとんど透けない
    this.terrain.tick(t, camera, this._sd, this._sc);
    this.snow.update(t, dist, camera, target, heightPx);
  }

  dispose() {
    this.pmrem.dispose(); this.sky.geometry.dispose(); this.skyMat.dispose();
    this.terrain.dispose(); this.snow.dispose();
  }
}
