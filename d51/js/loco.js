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
      if (!this.materials[m.name]) { this.materials[m.name] = m; shade(m); }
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

// 頂点カラーには、あらかじめ計算した陰(部品のすき間の暗さ)が入っている。塗装の色ではなく、映り込みと空の光だけに掛ける
function shade(m) {
  if (!m.vertexColors) return;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '')
      .replace('#include <aomap_fragment>', 'float shade = vColor.r; reflectedLight.indirectDiffuse *= shade; reflectedLight.indirectSpecular *= shade * mix(shade, 1.0, 0.35);');
  };
  m.customProgramCacheKey = () => 'd51-shade';
}
