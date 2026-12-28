// D51 498: GLB を読み込み、走った距離から車輪・ロッド・弁装置の位置を決める
// GLB の座標は 前=+Z。このサイトの D51 は 前=+X なので、向きと位置を合わせて置く(data/d51.json の loco)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export class Loco {
  static async load(cfg, name, onProgress) {
    const f = cfg.models[name];
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(f.url, (e) => onProgress?.(Math.min(1, e.loaded / f.bytes)));
    return new Loco(gltf, cfg, name);
  }
  constructor(gltf, cfg, name) {
    this.cfg = cfg; this.name = name;
    this.root = new THREE.Group(); this.root.name = 'D51'; this.root.add(gltf.scene);
    gltf.scene.rotation.y = Math.PI / 2; gltf.scene.position.x = cfg.x;
    // 動き Run(動輪とロッド)と SmallWheels(先輪・従輪・炭水車)は、どちらも1秒で車輪1回転
    this.mixer = new THREE.AnimationMixer(gltf.scene);
    const act = (n) => { const a = this.mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, n)); a.play(); a.paused = true; return a; };
    this.run = act('Run'); this.small = act('SmallWheels');
    this.materials = {};
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (!this.materials[m.name]) { this.materials[m.name] = m; weather(m, cfg.weather); }
      o.receiveShadow = !m.transparent;
      o.castShadow = cfg.shadowMaterials.includes(m.name) && (o.name.startsWith('Body') || o.parent.name.startsWith('Body'));   // 影は車体の大きな面だけ
    });
    this.update(0);
  }
  update(dist) {
    const f = (v) => v - Math.floor(v), D = Math.PI * this.cfg.wheelDiameter;
    this.run.time = f(dist / D); this.small.time = f(dist / (Math.PI * this.cfg.smallWheelDiameter)); this.mixer.update(0);
  }
  // 映り込みの強さ: 黒い車体は映り込みで形が見えるので、背景とは別に決める
  setEnv(texture, strength) { for (const m of Object.values(this.materials)) { m.envMap = texture; m.envMapIntensity = strength; m.needsUpdate = true; } }
  // 窓: 夜は運転室の明かりで内側が暖かく見える
  setCabin(level) { const g = this.materials.glass; g.emissive.set(this.cfg.cabinColor); g.emissiveIntensity = level; }
  dispose() {
    this.mixer.stopAllAction();
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    Object.values(this.materials).forEach((m) => m.dispose());
  }
}

// むらのもと: 小さな立体の雑音(1回の読み取りで1段ぶんの雑音になる)
let grain = null;
function grainTexture() {
  if (grain) return grain;
  const n = 32, d = new Uint8Array(n * n * n); let s = 7; for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s >>> 24; }
  grain = new THREE.Data3DTexture(d, n, n, n); grain.format = THREE.RedFormat; grain.minFilter = grain.magFilter = THREE.LinearFilter; grain.wrapS = grain.wrapT = grain.wrapR = THREE.RepeatWrapping; grain.unpackAlignment = 1; grain.needsUpdate = true; return grain;
}
// 頂点カラーには、あらかじめ計算した陰(部品のすき間の暗さ)が入っている。塗装の色ではなく、映り込みと空の光だけに掛ける
// 使用感: 足回りの土ぼこり、上面のすす、側面の水あかの筋、すき間のさび、つやのむら。強さは素材ごとに data/d51.json の loco.weather
const PARS = /* glsl */`
uniform highp sampler3D uGrain; uniform vec4 uW; uniform vec3 uW2; uniform vec3 cDust, cSoot, cLime, cRust; varying vec3 vWp, vOp; float wRough = 0.0, wMetal = 1.0;
float gn(vec3 p) { return texture(uGrain, p / 32.0).r; }
float fb(vec3 p) { return gn(p) * 0.5 + gn(p * 2.1 + 3.7) * 0.3 + gn(p * 4.3 + 8.1) * 0.2; }
`;
const WEAR = /* glsl */`
{
  vec3 wn = normalize(inverseTransformDirection(normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0), viewMatrix));
  #ifdef USE_COLOR
    float ao = vColor.r;
  #else
    float ao = 1.0;
  #endif
  float n1 = fb(vOp * 2.2), n2 = fb(vOp * 9.0 + 5.0), n3 = gn(vOp * 46.0), side = 1.0 - abs(wn.y), y = vWp.y;
  // 塗装のつやのむら
  float wear = uW2.x; diffuseColor.rgb *= mix(1.0, 0.72 + 0.56 * n1, wear); diffuseColor.rgb += vec3(0.010, 0.0092, 0.0082) * wear * smoothstep(0.42, 0.68, n2);
  wRough += wear * (0.10 + 0.34 * smoothstep(0.32, 0.66, n1 * 0.6 + n2 * 0.4));
  // すき間のさび
  float rust = uW.w * smoothstep(0.52, 0.70, n2 * 0.65 + n1 * 0.35 + (0.55 - ao) * 0.22) * smoothstep(0.95, 0.45, ao); diffuseColor.rgb = mix(diffuseColor.rgb, cRust * (0.55 + 0.9 * n3), rust * 0.6); wRough += rust * 0.4; wMetal *= 1.0 - rust * 0.8;
  // 側面を流れた水あかの筋(上から下へ細く消える)
  float col = gn(vec3(vWp.x * 17.0, 3.0, vWp.z * 3.0)), len = gn(vec3(vWp.x * 5.0, 9.0, 1.0)), start = 2.35 + 1.0 * gn(vec3(vWp.x * 1.3, 5.0, 2.0));
  float st = smoothstep(0.62, 0.86, col) * smoothstep(0.0, 0.10, start - y) * smoothstep(0.35 + 1.5 * len, 0.05, start - y) * smoothstep(0.45, 0.8, side); st *= uW.z * (0.5 + 0.8 * n2);
  diffuseColor.rgb = mix(diffuseColor.rgb, cLime, st * 0.55); wRough += st * 0.4;
  // 上を向いた面のすすと灰
  float soot = uW.y * smoothstep(0.10, 0.85, wn.y + (n1 - 0.5) * 0.7) * smoothstep(1.5, 2.6, y); diffuseColor.rgb = mix(diffuseColor.rgb, cSoot * (0.6 + 0.9 * n2), soot * 0.85); wRough += soot * 0.45; wMetal *= 1.0 - soot * 0.6;
  // 足回りの土ぼこり: 低いほど、すき間と上向きの面ほど厚い
  float dust = uW.x * smoothstep(1.9, 0.1, y + (n1 - 0.5) * 0.7) * (0.62 + 0.38 * smoothstep(0.30, 0.65, n2)) * (0.75 + 0.45 * max(wn.y, 0.0) + 0.25 * (1.0 - ao)); dust = clamp(dust, 0.0, 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, cDust * (0.8 + 0.4 * n3), dust); wRough += dust * 0.55; wMetal *= 1.0 - dust * 0.9;
  // 金属の油と曇り
  diffuseColor.rgb *= mix(1.0, 0.38 + 0.75 * smoothstep(0.28, 0.70, n2 * 0.6 + n1 * 0.4), uW2.y); wRough += uW2.y * 0.20 * (1.0 - n1);
}`;
function weather(m, W) {
  const w = W?.[m.name], v = m.vertexColors; if (!v && !w) return;
  m.onBeforeCompile = (s) => {
    let f = s.fragmentShader.replace('#include <color_fragment>', w ? WEAR : '');
    if (v) f = f.replace('#include <aomap_fragment>', 'float shade = vColor.r; reflectedLight.indirectDiffuse *= shade; reflectedLight.indirectSpecular *= shade * mix(shade, 1.0, 0.35);');
    if (w) {
      f = PARS + f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + wRough, 0.05, 1.0);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= wMetal;');
      s.vertexShader = 'varying vec3 vWp, vOp;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vOp = transformed * length(modelMatrix[0].xyz) + 40.0;');
      const c = (h) => ({ value: new THREE.Color(h) });
      Object.assign(s.uniforms, { uGrain: { value: grainTexture() }, uW: { value: new THREE.Vector4(w.dust ?? 0, w.soot ?? 0, w.streak ?? 0, w.rust ?? 0) }, uW2: { value: new THREE.Vector3(w.wear ?? 0, w.oil ?? 0, 0) }, cDust: c(W.colors.dust), cSoot: c(W.colors.soot), cLime: c(W.colors.lime), cRust: c(W.colors.rust) });
    }
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `d51-${v ? 'shade' : ''}${w ? '-wear' : ''}`;
}
