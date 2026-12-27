// 効果: 前照灯の点灯、蒸気と煙。どちらも切り替えられる独立した部品
import * as THREE from 'three';

function radialTexture(stops, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- 前照灯 ----------
export class Headlight {
  constructor(cfg, M) {
    const h = cfg; this.cfg = h; this.M = M;
    this.group = new THREE.Group(); this.group.name = 'headlightFx';
    const [x, y, z] = h.pos;
    // 前方を照らすスポットライト(影は落とさない)
    this.spot = new THREE.SpotLight(h.color, h.intensity, 0, h.angle, h.penumbra, 2);
    this.spot.position.set(x - 0.05, y, z);
    this.spot.target.position.set(x + 20, y - 20 * Math.tan(h.tilt * Math.PI / 180), z);
    this.group.add(this.spot, this.spot.target);
    // レンズの前のにじみ(正面から見たときだけ見える)
    this.glowMat = new THREE.SpriteMaterial({
      map: radialTexture([[0, 'rgba(255,248,225,1)'], [0.18, 'rgba(255,236,190,0.75)'], [0.5, 'rgba(255,220,160,0.18)'], [1, 'rgba(255,210,150,0)']]),
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.glow = new THREE.Sprite(this.glowMat); this.glow.scale.setScalar(h.glowSize); this.glow.position.set(x + 0.03, y, z);
    this.glow.renderOrder = 10; this.group.add(this.glow);
    // 光の筋: 先が開いた円錐。縁は視線との角度でぼかし、先ほど薄くする
    const len = h.beamLength, geo = new THREE.CylinderGeometry(0.17 + len * Math.tan(h.beamAngle), 0.17, len, 40, 1, true).translate(0, len / 2, 0).rotateZ(-Math.PI / 2);
    this.beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { tint: { value: new THREE.Color(h.color) }, k: { value: h.beamOpacity }, len: { value: len } },
      vertexShader: 'varying vec3 n, e; varying float d; void main() { d = position.x; vec4 p = modelViewMatrix * vec4(position, 1.0); e = -p.xyz; n = normalMatrix * normal; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 tint; uniform float k, len; varying vec3 n, e; varying float d; void main() { float f = pow(abs(dot(normalize(n), normalize(e))), 2.2), t = d / len; gl_FragColor = vec4(tint * k * f * pow(1.0 - t, 1.8) / (0.35 + t * 2.5), 1.0); }',
    });
    this.beam = new THREE.Mesh(geo, this.beamMat); this.beam.position.set(x - 0.02, y, z); this.beam.frustumCulled = false;
    this.beam.rotation.z = -h.tilt * Math.PI / 180; this.beam.renderOrder = 9; this.group.add(this.beam);
    this.forward = new THREE.Vector3(1, 0, 0); this.tmp = new THREE.Vector3();
    this.set(true);
  }
  set(on) {
    this.on = on; this.group.visible = on;
    this.M.bulb.emissiveIntensity = on ? this.cfg.bulbOn : this.cfg.bulbOff;
    this.M.lens.emissive.set(on ? this.cfg.color : '#000000'); this.M.lens.emissiveIntensity = on ? 0.8 : 0;
  }
  update(camera, t) {
    if (!this.on) return;
    // 正面からの角度でにじみの強さを変え、わずかに揺らす
    this.tmp.copy(camera.position).sub(this.glow.position).normalize();
    const f = Math.max(0, this.tmp.dot(this.forward));
    this.glowMat.opacity = Math.pow(f, 2.5) * (0.96 + 0.04 * Math.sin(t * 23));
    this.glow.scale.setScalar(this.cfg.glowSize * (0.6 + 0.6 * f));
  }
  dispose() { this.glowMat.map.dispose(); this.glowMat.dispose(); this.beam.geometry.dispose(); this.beamMat.dispose(); }
}

// ---------- 蒸気と煙 ----------
// 板ポリゴンをインスタンス化し、頂点シェーダーでカメラに向ける。奥から順に描くよう毎フレーム並べ替える
const VS = /* glsl */`
attribute vec3 iPos; attribute float iSize; attribute float iAlpha; attribute float iRot; attribute float iShade;
varying vec2 vUv; varying float vAlpha; varying float vShade;
#include <fog_pars_vertex>
void main() {
  vUv = uv; vAlpha = iAlpha; vShade = iShade;
  vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
  float c = cos(iRot), s = sin(iRot);
  mvPosition.xy += mat2(c, s, -s, c) * position.xy * iSize;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FS = /* glsl */`
uniform sampler2D map; uniform vec3 litColor; uniform vec3 shadeColor;
varying vec2 vUv; varying float vAlpha; varying float vShade;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  // 上側を明るく、下側を影色に(粒の中の陰影)
  vec3 col = mix(shadeColor, litColor, clamp(vUv.y * 0.8 + 0.25, 0.0, 1.0)) * vShade;
  gl_FragColor = vec4(col, t.a * vAlpha);
  if (gl_FragColor.a < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function puffTexture(seed = 5, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // 柔らかい塊を重ねて綿のような形に
  for (let i = 0; i < 20; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * size * 0.2, rad = size * (0.13 + r() * 0.17);
    const x = size / 2 + Math.cos(a) * d, y = size / 2 + Math.sin(a) * d;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.5)'); grd.addColorStop(0.6, 'rgba(255,255,255,0.3)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); return t;
}

export class Steam {
  constructor(cfg) {
    this.cfg = cfg; this.max = cfg.maxParticles; this.on = true;
    this.p = []; // 生きている粒
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
    const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = mk(3); this.aSize = mk(1); this.aAlpha = mk(1); this.aRot = mk(1); this.aShade = mk(1);
    geo.setAttribute('iPos', this.aPos); geo.setAttribute('iSize', this.aSize); geo.setAttribute('iAlpha', this.aAlpha);
    geo.setAttribute('iRot', this.aRot); geo.setAttribute('iShade', this.aShade);
    geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        map: { value: null }, litColor: { value: new THREE.Color(cfg.litColor) }, shadeColor: { value: new THREE.Color(cfg.shadeColor) },
      }]),
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: true,
    });
    this.mat.uniforms.map.value = puffTexture(); // merge は値を複製するので、テクスチャは後から入れる
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.name = 'steam';
    this.acc = {}; this.order = []; this.gates = {}; this.tmp = new THREE.Vector3();
    this.rng = (() => { let s = 12345; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  }
  gate(name, open) { this.gates[name] = open; }
  set(on) { this.on = on; if (!on) { this.p.length = 0; this.mesh.geometry.instanceCount = 0; } }
  emit(e, n, run) {
    const r = this.rng;
    const cap = Math.round(this.max * (this.rateScale ?? 1));
    for (let i = 0; i < n && this.p.length < cap; i++) {
      for (const side of e.mirror ? [1, -1] : [1]) {
        if (this.p.length >= cap) break;
        const sp = e.spread;
        const v = [e.vel[0] + (r() - 0.5) * sp, e.vel[1] + (r() - 0.5) * sp, (e.vel[2] + (r() - 0.5) * sp) * side];
        const k = run ? e.runBoost ?? 1 : 1;
        this.p.push({
          x: e.pos[0] + (r() - 0.5) * e.jitter, y: e.pos[1] + (r() - 0.5) * e.jitter, z: (e.pos[2] + (r() - 0.5) * e.jitter) * side,
          vx: v[0] * k, vy: v[1] * k, vz: v[2] * k,
          age: 0, life: (run && e.runLife ? e.runLife : e.life) * (0.75 + r() * 0.5),
          s0: (run && e.runSize ? e.runSize : e.size)[0], s1: (run && e.runSize ? e.runSize : e.size)[1] * (0.8 + r() * 0.4),
          a0: e.alpha * (run && e.runAlpha ? e.runAlpha / e.alpha : 1), rot: r() * 6.28, vr: (r() - 0.5) * 0.8,
          shade: (run && e.runShade !== undefined ? e.runShade : e.shade) * (0.9 + r() * 0.2), drag: e.drag, rise: e.rise,
        });
      }
    }
  }
  // dt 秒進める。speed は走行速度(m/s)、phase は動輪の回転角(ドレンの吹き出しを合わせる)
  update(dt, speed, phase, camera) {
    if (!this.on) return;
    const run = speed > 0.01;
    for (const e of this.cfg.emitters) {
      let rate = (run ? e.runRate : e.idleRate) * (this.rateScale ?? 1);
      if (e.gate && !this.gates[e.gate]) rate = 0;
      if (e.pulse && run) rate *= Math.pow(Math.max(0, Math.sin(phase * 2)), 4) * 3; // 1回転で2回(左右で計4回)
      this.acc[e.name] = (this.acc[e.name] ?? 0) + rate * dt;
      const n = Math.floor(this.acc[e.name]); this.acc[e.name] -= n;
      if (n > 0) this.emit(e, n, run);
    }
    const wind = -speed * this.cfg.windFactor + this.cfg.idleWind;
    const P = this.p;
    for (let i = P.length - 1; i >= 0; i--) {
      const q = P[i]; q.age += dt;
      if (q.age >= q.life) { P[i] = P[P.length - 1]; P.pop(); continue; }
      const d = Math.exp(-q.drag * dt);
      q.vx = wind + (q.vx - wind) * d; q.vz *= d; q.vy = q.vy * d + q.rise * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.vr * dt;
    }
    // カメラから遠い順に並べる
    const cp = camera.position;
    for (const q of P) q.d = (q.x - cp.x) ** 2 + (q.y - cp.y) ** 2 + (q.z - cp.z) ** 2;
    P.sort((a, b) => b.d - a.d);
    const pos = this.aPos.array, sz = this.aSize.array, al = this.aAlpha.array, ro = this.aRot.array, sh = this.aShade.array;
    for (let i = 0; i < P.length; i++) {
      const q = P[i], t = q.age / q.life;
      pos[i * 3] = q.x; pos[i * 3 + 1] = q.y; pos[i * 3 + 2] = q.z;
      sz[i] = q.s0 + (q.s1 - q.s0) * Math.sqrt(t);
      al[i] = q.a0 * Math.min(1, t * 8) * Math.pow(1 - t, 1.6);
      ro[i] = q.rot; sh[i] = q.shade;
    }
    for (const a of [this.aPos, this.aSize, this.aAlpha, this.aRot, this.aShade]) a.needsUpdate = true;
    this.mesh.geometry.instanceCount = P.length;
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.uniforms.map.value.dispose(); this.mat.dispose(); }
}
