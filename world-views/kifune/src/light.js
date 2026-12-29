// 朝・昼・夜の空と太陽、灯籠の明かり
import * as THREE from 'three';
import { shared } from './materials.js';
export async function lampVolume() {     // 夜の明かりの届き方(1m の格子)。左半分=明るさ、右半分=向き
  const info = await fetch('data/night-light.json').then(r => r.json()), blob = await fetch('data/night-light.png').then(r => r.blob()), bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); const [w, h, d] = info.size;
  const tex = o => { const t = new THREE.Data3DTexture(new Uint8Array(x.getImageData(o, 0, w, h * d).data), w, h, d); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  shared.lightA.value = tex(0); shared.lightB.value = tex(w); shared.boxMin.value.set(...info.min); shared.boxSize.value.set(w, h, d); shared.lampMax.value = info.max;
}
export function makeLight(scene, renderer, times, lamps) {
  const sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(), c = new THREE.Vector3(12, -5, 15); sun.target.position.copy(c); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 5, far: 220 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06; scene.add(sun, sun.target, hemi); scene.fog = new THREE.Fog('#fff', 1, 2);
  const U = { top: { value: new THREE.Color() }, side: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() }, stars: { value: 0 }, gain: { value: 1 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform vec3 top,side,sunD,sunC;uniform float stars,gain;
float h(vec3 p){return fract(sin(dot(p,vec3(12.98,78.23,37.71)))*43758.5);}
void main(){vec3 n=normalize(d);float t=pow(max(n.y,0.),.7);vec3 c=mix(side,top,t);float s=max(dot(n,sunD),0.);c+=sunC*(pow(s,8.)*.10+pow(s,900.)*2.);
if(stars>0.){vec3 q=floor(n*170.);float k=h(q);vec3 f=fract(n*170.)-.5;c+=step(.996,k)*smoothstep(.22,.0,length(f))*smoothstep(.05,.3,n.y)*vec3(.9,.95,1.)*stars*fract(k*7919.);}
gl_FragColor=vec4(c*gain,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` })); dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);
  // 灯りのにじみ
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(l => l.at), 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(lamps.map(l => l.size), 1));
  const G = { px: { value: 1 }, on: { value: 0 } }, halo = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: G, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float size;uniform float px;varying float f;void main(){vec4 p=modelViewMatrix*vec4(position,1.);float z=-p.z;p.xyz*=max(0.,z-.42)/z;gl_Position=projectionMatrix*p;gl_PointSize=min(420.,size*2.4*px/z);f=smoothstep(.6,3.,z)*max(exp(-z*.035),.3);}',
    fragmentShader: `uniform float on;varying float f;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*5.)*(1.-smoothstep(.75,1.,r));gl_FragColor=vec4(vec3(1.,.50,.18)*a*on*f*.34,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` })); halo.frustumCulled = false; halo.renderOrder = 5; scene.add(halo);
  const pm = new THREE.PMREMGenerator(renderer), env = new Map(), bare = new THREE.Scene();
  let now = null;
  function set(name, materials) {
    const t = now = times.find(t => t.name === name); sun.position.set(...t.sun).multiplyScalar(110 / Math.hypot(...t.sun)).add(c); sun.color.set(t.sunColor); sun.intensity = t.sunPower;
    hemi.color.set(t.skyLight); hemi.groundColor.set(t.groundLight); hemi.intensity = t.fill; U.top.value.set(t.top); U.side.value.set(t.side); U.sunD.value.set(...t.sun).normalize(); U.sunC.value.set(t.sunColor).multiplyScalar(Math.min(1, t.sunPower)); U.stars.value = 0; U.gain.value = 1;
    if (!env.has(name)) { bare.add(dome); env.set(name, pm.fromScene(bare, .02, 1, 900).texture); scene.add(dome); }
    U.stars.value = t.stars; U.gain.value = t.sky; scene.environment = env.get(name); scene.environmentIntensity = t.env; scene.fog.color.set(t.fog); scene.fog.near = t.fogNear; scene.fog.far = t.fogFar; renderer.toneMappingExposure = t.exposure;
    shared.lamps.value = t.lamps; G.on.value = t.lamps; halo.visible = t.lamps > 0; for (const m of materials) if (m.userData.glow) m.emissiveIntensity = m.userData.glow * t.lamps;
    return t;
  }
  return { set, sun, hemi, G, dome, get now() { return now; } };
}
