// 塗装: 迷彩(濃い緑と茶の大きな塗り分け、境目は少しぼかす)と汚れ(下ほど黒い土、継ぎ目の暗さ)。
// 迷彩は部品ごとの座標(車体・砲塔・主砲)で決まるので、砲塔が回っても模様は砲塔に付いたまま動く。
// 色と強さは data/tank.json の paint。
import * as THREE from 'three';

const NOISE = /* glsl */`
float tk_h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float tk_n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(tk_h(i), tk_h(i + vec3(1,0,0)), f.x), mix(tk_h(i + vec3(0,1,0)), tk_h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(tk_h(i + vec3(0,0,1)), tk_h(i + vec3(1,0,1)), f.x), mix(tk_h(i + vec3(0,1,1)), tk_h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float tk_fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * tk_n(p); p *= 2.03; a *= 0.5; } return s; }
`;

// camo: true なら迷彩、false なら単色(灰色の部品など)。どちらにも汚れを足す
export function makePaint(P, { camo = true, color = null, offset = [0, 0, 0], roughness = P.roughness, grime = 1, metal = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: camo ? '#ffffff' : color, roughness, metalness: metal });
  const u = {
    uGreen: { value: new THREE.Color(P.green) }, uBrown: { value: new THREE.Color(P.brown) },
    uScale: { value: P.camoScale }, uEdge: { value: P.camoEdge }, uCut: { value: P.camoCut },
    uOff: { value: new THREE.Vector3(...offset) },
    uDirt: { value: new THREE.Color(P.dirt) }, uDust: { value: new THREE.Color(P.dust) },
    uDirtH: { value: P.dirtHeight }, uGrime: { value: P.grime * grime },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTkP;\nuniform vec3 uOff;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTkP = position + uOff;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vTkP;
uniform vec3 uGreen, uBrown, uDirt, uDust; uniform float uScale, uEdge, uCut, uDirtH, uGrime;
${NOISE}`).replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4( diffuse, opacity );
${camo ? `{ // 迷彩: 大きな形(低い周波数)に、縁のゆらぎを少し足す
  float f = tk_fbm(vTkP * uScale) + (tk_n(vTkP * uScale * 9.0) - 0.5) * 0.05;
  float b = smoothstep(uCut - uEdge, uCut + uEdge, f);
  diffuseColor.rgb = mix(uGreen, uBrown, b);
}` : ''}
{ // 汚れ: 下ほど黒い土、上の方は薄い土ぼこり。むらはノイズで
  float n = tk_fbm(vTkP * 2.3);
  float low = 1.0 - smoothstep(0.0, uDirtH, vTkP.y + (n - 0.5) * 0.35);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDirt, clamp(low * 0.85 * uGrime, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust, clamp((n - 0.45) * 0.5 * uGrime, 0.0, 0.25));
  diffuseColor.rgb *= 0.93 + 0.14 * tk_n(vTkP * 14.0);
}`);
  };
  m.customProgramCacheKey = () => 'tk' + (camo ? 'c' : 'p');
  return m;
}

// 番号の板(架空の番号)。白い文字を、透明な背景に
export function numberTexture(text, sub) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(0,0,0,0)'; x.fillRect(0, 0, 1024, 128);
  x.fillStyle = '#e8e6df';
  x.font = '700 92px "Arial Narrow", "Helvetica Neue", Arial, sans-serif'; x.textBaseline = 'middle';
  x.fillText(text, 20, 66);
  if (sub) { x.font = '700 80px "Hiragino Sans", "Noto Sans JP", sans-serif'; x.fillText(sub, 640, 66); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// 格子(羽板)のテクスチャ: 横の羽板と、その影
export function louverTexture(n = 10) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d');
  for (let i = 0; i < n; i++) {
    const y0 = (i / n) * 256, h = 256 / n;
    const g = x.createLinearGradient(0, y0, 0, y0 + h);
    g.addColorStop(0, '#9a9a90'); g.addColorStop(0.45, '#6d6e66'); g.addColorStop(0.55, '#1c1d1a'); g.addColorStop(1, '#2c2d29');
    x.fillStyle = g; x.fillRect(0, y0, 64, h);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 網(前照灯の覆い)のテクスチャ: 菱形の網目。穴は透明(alphaTest で抜く)
export function meshTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 128, 128);
  x.strokeStyle = '#2b2d2b'; x.lineWidth = 3.2;
  for (let i = -128; i <= 256; i += 16) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 128, 128); x.stroke();
    x.beginPath(); x.moveTo(i, 128); x.lineTo(i + 128, 0); x.stroke();
  }
  x.strokeStyle = '#1b1c1b'; x.lineWidth = 6; x.strokeRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ワイヤーのねじれ模様
export function ropeTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#9a9384'; x.fillRect(0, 0, 64, 64);   // 写真Dの灰色がかった鋼線の色
  x.strokeStyle = '#59544a'; x.lineWidth = 6;
  for (let i = -64; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 40, 64); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 穴の空いた網の板(リヤバスケット): 丸い穴が並ぶ。穴は透明(alphaTest で抜く)
export function perforatedTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128);
  x.globalCompositeOperation = 'destination-out';
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.beginPath(); x.arc(i * 16 + 8 + (j % 2) * 8 - 4, j * 16 + 8, 5.2, 0, Math.PI * 2); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
