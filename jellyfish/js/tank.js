// 水槽: 背景のグラデーション、天井からの光の円錐、漂う粒(設計書 3)
import * as THREE from 'three';

export function createTank(cfg, U) {
  const group = new THREE.Group(), S = cfg.snow;
  const add = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
  const T = { ...U, uBg: { value: new THREE.Color() } };

  const bg = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: T,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }',
    fragmentShader: `uniform vec3 uBg, uColA, uColB; varying vec3 vD;
      void main(){ float y = vD.y; vec3 c = uBg + uColA * 0.022 * smoothstep(-0.2, 0.9, y) + uColB * 0.008 * exp(-(y + 0.1) * (y + 0.1) * 9.0); gl_FragColor = vec4(c, 1.0); }` }));
  bg.renderOrder = -1; bg.frustumCulled = false; group.add(bg);

  // 光の円錐: 中心ほど明るく(視線と面が向き合う所)、下ほど薄い
  const coneMat = new THREE.ShaderMaterial({ ...add, uniforms: T,
    vertexShader: 'varying vec3 vN, vW; varying float vV; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = uv.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 uColA, uColB; uniform float uTime; varying vec3 vN, vW; varying float vV;
      void main(){ float ndv = clamp(abs(dot(normalize(vN), normalize(cameraPosition - vW))), 0.0, 1.0);
        float sh = 0.75 + 0.25 * sin(atan(vN.z, vN.x) * 7.0 + uTime * 0.25) * sin(vW.y * 0.7 - uTime * 0.3);
        gl_FragColor = vec4(mix(uColA, uColB, 0.25) * pow(ndv, 3.0) * pow(clamp(vV, 0.0, 1.0), 1.6) * 0.045 * sh, 1.0); }` });
  for (const [x, z, rb, tilt] of [[-1.6, -0.8, 3.0, 0.06], [2.0, 0.6, 2.6, -0.08], [0.2, 1.8, 2.2, 0.03]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.45, rb, 13, 48, 1, true), coneMat);
    c.position.set(x, 1.2, z); c.rotation.z = tilt; group.add(c);
  }

  // 漂う粒(マリンスノー): ゆっくり沈み、光の色でまたたく
  const n = S.count, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * S.radius; pos.set([Math.cos(a) * r, rnd() * S.height, Math.sin(a) * r], i * 3); seed[i] = rnd(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const snowU = { ...T, uH: { value: S.height }, uSize: { value: S.size }, uPx: { value: 500 } };
  const snow = new THREE.Points(g, new THREE.ShaderMaterial({ ...add, uniforms: snowU,
    vertexShader: `uniform float uTime, uH, uSize, uPx; uniform vec3 uColA, uColB; attribute float aSeed; varying vec3 vC;
      void main(){ vec3 p = position; p.y = mod(p.y - uTime * (0.04 + aSeed * 0.05), uH) - uH * 0.5; p.x += sin(uTime * 0.2 + aSeed * 40.0) * 0.15;
        float tw = 0.5 + 0.5 * sin(uTime * (0.6 + aSeed) + aSeed * 90.0), edge = smoothstep(0.5, 0.4, abs(p.y) / uH);
        vC = mix(uColA, uColB, aSeed) * (0.15 + 0.5 * tw * tw) * edge;
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0); gl_PointSize = uSize * (0.5 + aSeed) * uPx / max(-mv.z, 0.1); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC * smoothstep(0.5, 0.0, d), 1.0); }' }));
  snow.frustumCulled = false; group.add(snow);

  return { group, uBg: T.uBg, uPx: snowU.uPx, dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); } };
}
