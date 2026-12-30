// 円柱の水槽(設計書 5): 暗い部屋、上から照らされた水の柱、縁ほど映り込むアクリル、上下の光の輪、台、漂う粒
import * as THREE from 'three';

export function createTank(cfg, U) {
  const group = new THREE.Group(), S = cfg.snow, Tk = cfg.tank, R = Tk.radius, H = Tk.height;
  const add = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
  const T = { ...U, uBg: { value: new THREE.Color() }, uR: { value: R }, uH: { value: H } };
  const VW = 'varying vec3 vW, vN, vL; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vL = position; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }';

  // 部屋: ほぼ黒。床だけ、水槽の光をうっすら受ける
  const room = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: T,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }',
    fragmentShader: 'uniform vec3 uBg, uColA; varying vec3 vD; void main(){ gl_FragColor = vec4(uBg + uColA * 0.006 * smoothstep(0.3, -0.2, vD.y), 1.0); }' }));
  room.renderOrder = -2; room.frustumCulled = false; group.add(room);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ ...add, uniforms: T,
    vertexShader: VW, fragmentShader: 'uniform vec3 uColA, uColB; uniform float uR; varying vec3 vW; void main(){ float d = length(vW.xz); gl_FragColor = vec4(mix(uColA, uColB, 0.3) * 0.05 * exp(-max(d - uR, 0.0) * 2.2), 1.0); }' }));
  floor.position.y = -H / 2 - Tk.base; group.add(floor);

  // 台と上ぶた(光を通さない)
  const dark = new THREE.MeshBasicMaterial({ color: 0x050507 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.04, R + 0.06, Tk.base, 96), dark); base.position.y = -H / 2 - Tk.base / 2; group.add(base);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.04, R + 0.04, Tk.cap, 96), dark); cap.position.y = H / 2 + Tk.cap / 2; group.add(cap);

  // 水の柱: 奥の内側の面。上ほど明るく(上からの光)、ゆるい光のゆらぎ
  const water = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 128, 1, true), new THREE.ShaderMaterial({ ...add, side: THREE.BackSide, uniforms: T, vertexShader: VW,
    fragmentShader: `uniform vec3 uColA, uColB; uniform float uTime, uH; varying vec3 vW, vN, vL;
      void main(){ float y = clamp(vL.y / uH + 0.5, 0.0, 1.0), a = atan(vL.z, vL.x);
        float caust = 0.85 + 0.15 * sin(a * 9.0 + uTime * 0.21 + sin(y * 7.0 - uTime * 0.17) * 1.5) * sin(a * 5.0 - uTime * 0.13);
        float g = (y - 0.05) * 6.0;
        vec3 c = uColA * (0.012 + 0.07 * y * y * sqrt(y)) * caust + uColB * 0.012 * exp(-g * g);
        gl_FragColor = vec4(c, 1.0); }` }));
  group.add(water);
  // 上からの光の筋(水の中だけ)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.75, R * 0.98, H, 64, 1, true), new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide, uniforms: T, vertexShader: VW,
    fragmentShader: `uniform vec3 uColA; uniform float uTime, uH; varying vec3 vW, vN, vL;
      void main(){ float ndv = clamp(abs(dot(normalize(vN), normalize(cameraPosition - vW))), 0.0, 1.0), y = clamp(vL.y / uH + 0.5, 0.0, 1.0);
        float st = 0.7 + 0.3 * sin(atan(vL.z, vL.x) * 11.0 + uTime * 0.1);
        gl_FragColor = vec4(uColA * ndv * ndv * ndv * ndv * y * y * 0.025 * st, 1.0); }` }));
  group.add(shaft);

  // アクリル: 縁ほど映り込む(フレネル)。部屋の照明の細い映り込みを2本
  const acrylic = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.012, R + 0.012, H, 160, 1, true), new THREE.ShaderMaterial({ ...add, side: THREE.FrontSide, uniforms: T, vertexShader: VW,
    fragmentShader: `uniform vec3 uColA, uColB; uniform float uH; varying vec3 vW, vN, vL;
      void main(){ vec3 V = normalize(cameraPosition - vW), N = normalize(vN); float ndv = clamp(dot(N, V), 0.0, 1.0);
        float f = 1.0 - ndv, fres = 0.02 + 0.98 * f * f * f * f * f;
        vec3 Rf = reflect(-V, N); float a = atan(Rf.z, Rf.x);
        float panel = smoothstep(0.985, 1.0, cos(a - 0.6)) + 0.6 * smoothstep(0.99, 1.0, cos(a + 2.1));
        float y = clamp(vL.y / uH + 0.5, 0.0, 1.0);
        vec3 c = (mix(uColB, vec3(1.0), 0.5) * 0.10 * fres + vec3(0.9, 0.95, 1.0) * panel * 0.035) * smoothstep(0.0, 0.06, y) * smoothstep(1.0, 0.94, y);
        gl_FragColor = vec4(c, 1.0); }` }));
  group.add(acrylic);
  // 上下の光の輪(アクリルの縁が光を通す)
  const ringMat = new THREE.ShaderMaterial({ ...add, uniforms: T, vertexShader: VW, fragmentShader: 'uniform vec3 uColA, uColB; void main(){ gl_FragColor = vec4(mix(uColA, uColB, 0.5) * 0.35, 1.0); }' });
  for (const [y, k] of [[H / 2, 1], [-H / 2, 0.55]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.012, 0.004 * k + 0.002, 8, 160).rotateX(Math.PI / 2), ringMat); ring.position.y = y; group.add(ring);
  }
  // 水面(下から見ると明るい円)
  const surf = new THREE.Mesh(new THREE.CircleGeometry(R, 96).rotateX(Math.PI / 2), new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide, uniforms: T, vertexShader: VW,
    fragmentShader: 'uniform vec3 uColA; uniform float uR, uTime; varying vec3 vW; void main(){ float d = clamp(length(vW.xz) / uR, 0.0, 1.0); float w = 0.8 + 0.2 * sin(vW.x * 20.0 + uTime * 0.6) * sin(vW.z * 17.0 - uTime * 0.5); gl_FragColor = vec4(uColA * 0.11 * (1.0 - d * d) * w, 1.0); }' }));
  surf.position.y = H / 2 - 0.03; group.add(surf);

  // 漂う粒(水槽の中だけ)
  const n = S.count, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (R - 0.02); pos.set([Math.cos(a) * r, rnd() * H, Math.sin(a) * r], i * 3); seed[i] = rnd(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const snowU = { ...T, uSize: { value: S.size }, uPx: { value: 500 }, uSwirl: { value: Tk.swirl } };
  const snow = new THREE.Points(g, new THREE.ShaderMaterial({ ...add, uniforms: snowU,
    vertexShader: `uniform float uTime, uH, uR, uSize, uPx, uSwirl; uniform vec3 uColA, uColB; attribute float aSeed; varying vec3 vC;
      void main(){ vec3 p = position; float r = length(p.xz), a = atan(p.z, p.x) + uTime * uSwirl / uR;
        p.xz = vec2(cos(a), sin(a)) * r; p.y = mod(p.y - uTime * (0.004 + aSeed * 0.006), uH) - uH * 0.5;
        float tw = 0.5 + 0.5 * sin(uTime * (0.5 + aSeed) + aSeed * 90.0), y = p.y / uH + 0.5;
        vC = mix(uColA, uColB, aSeed) * (0.08 + 0.4 * tw * tw) * (0.4 + 0.6 * y) * smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.95, y);
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_PointSize = uSize * (0.5 + aSeed) * uPx / max(-mv.z, 0.1); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC * smoothstep(0.5, 0.0, d), 1.0); }' }));
  snow.frustumCulled = false; group.add(snow);

  return { group, uBg: T.uBg, uPx: snowU.uPx, dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); } };
}
