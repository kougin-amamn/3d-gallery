// 橋に近い木。幹と枝 + 葉の房(手のひら形)。遠い木ほど房を減らし、1つを大きくする
import * as THREE from 'three';
import { U, airy } from './shade.js';
const N = 8000, UZ = { value: 1 }, NEAR = 26, MIN = .045, n_ = o => o.userData.pop === 2 ? .4 : 1, part = D => Math.min(1, Math.max(MIN, (NEAR / D) ** 1.5)); // 下の頂点の式と同じ
function make(seed, pop) {
  let a = seed; const R = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, rr = (x, y) => x + (y - x) * R();
  const pos = [], nor = [], cen = [], q = [], idx = [], K = [], push = (p, n, c, u) => { pos.push(...p); nor.push(...n); cen.push(...c); q.push(...u); return pos.length / 3 - 1; }, norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const M = pop === 2 ? 22 : pop ? 30 : 38; for (let k = 0; k < M; k++) { const f = (k + .5) / M, t = k * 2.4 + rr(-.5, .5), w = 2.8 * Math.sin(Math.PI * Math.min(1, f * .88 + .17)) ** .7 * rr(.55, 1.2) * (pop ? .42 : 1); K.push([Math.cos(t) * w, pop ? 1.9 + 10.8 * f : 2.7 + 5.4 * f + rr(-.3, .3), Math.sin(t) * w, rr(.72, 1.25) * (1.12 - (pop ? .6 : .4) * f) * (pop ? .85 : 1)]); }
  if (pop === 2) K.forEach((c, k) => { const t = k * 2.4, w = 1.25 * Math.sqrt((k + .5) / M); c[0] = Math.cos(t) * w; c[1] = .2 + rr(.35, 1.1) * (1 - .45 * (w / 1.25) ** 2); c[2] = Math.sin(t) * w; c[3] = rr(.42, .68); }); // 低い茂み
  // 幹と枝
  const tube = (P, r0, r1, n) => { let b = -1; P.forEach((p, i) => { const e = norm(P[Math.min(i + 1, P.length - 1)].map((x, j) => x - P[Math.max(i - 1, 0)][j])), s = norm(cross(e, [.3, .2, 1])), t = cross(e, s), r = r0 + (r1 - r0) * i / (P.length - 1); for (let j = 0; j <= n; j++) { const g = j / n * 2 * Math.PI, d = s.map((x, l) => x * Math.cos(g) + t[l] * Math.sin(g)), v = push(p.map((x, l) => x + d[l] * r), d, [0, 0, 0], [j, p[1], .35 + .3 * Math.min(1, i / 2), 2]); if (i && j) idx.push(v - 1, v, v - n - 2, v, v - n - 1, v - n - 2); } }); };
  const top = pop === 2 ? .9 : pop ? 11.5 : 5.6, sw = [rr(-.3, .3), rr(-.3, .3)], axis = y => [sw[0] * Math.sin(y / top * 2.5), y, sw[1] * Math.sin(y / top * 3)]; tube((pop === 2 ? [-.4, .3, .9] : [-.9, 0, .8, 1.8, 2.8, top * .7, top]).map(axis), pop === 2 ? .05 : pop ? .24 : .30, pop === 2 ? .02 : .05, 8);
  K.forEach((c, i) => { if (i % (pop ? 3 : 2)) return; const y = Math.max(pop === 2 ? .1 : 1.5, Math.min(top * .92, c[1] - Math.hypot(c[0], c[2]) * .8 - .3)), s = axis(y); tube([s, s.map((x, j) => x * .45 + c[j] * .55 + (j === 1 ? -.12 : rr(-.15, .15))), c.slice(0, 3)], .085, .018, 5); });
  const bark = idx.length, mid = [0, pop === 2 ? .6 : pop ? 7 : 4.9, 0];
  for (let i = 0; i < N;) { // 房は、茂りの表面近くに。別の茂りの奥になる所は避ける
    const c = K[R() * M | 0], d = norm([rr(-1, 1), rr(-.75, 1), rr(-1, 1)]), f = .55 + .55 * Math.sqrt(R()), p = [c[0] + d[0] * c[3] * f, c[1] + d[1] * c[3] * f * .8, c[2] + d[2] * c[3] * f]; let dep = 0; for (const k of K) if (k !== c) { const l = Math.hypot(p[0] - k[0], (p[1] - k[1]) / .8, p[2] - k[2]) / k[3]; if (l < .95) dep += .95 - l; } if (dep > .75) continue; i++;
    const o = norm([p[0] - mid[0], (p[1] - mid[1]) * .8 + .5, p[2] - mid[2]]), n = norm(d.map((x, j) => x * .75 + o[j] * .55 + rr(-.3, .3))), face = norm(n.map((x, j) => x + rr(-.85, .85) + (j === 1 ? .35 : 0))), s = norm(cross(face, [R() - .5, R() - .5, R() - .5])), t = cross(face, s), z = rr(.10, .17) * (pop === 2 ? .62 : 1), ao = Math.max(.10, (1 - dep * .95) * (.42 + .58 * (d[1] * .5 + .5)) * (.62 + .38 * (pop === 2 ? p[1] * 3 : p[1] - 2) / (pop === 1 ? 10 : 6))), h = R(); let v; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v = push(p.map((e, j) => e + (s[j] * x + t[j] * y) * z - (j === 1 ? .25 * z * (x * x + y * y - 1) : 0)), n, p, [x, y, ao, h]); idx.push(v - 3, v - 2, v - 1, v - 3, v - 1, v); }
  const g = new THREE.BufferGeometry(), F = (k, A, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(A, n)); F('position', pos, 3); F('normal', nor, 3); F('cen', cen, 3); F('q', q, 4); g.setIndex(idx); g.computeBoundingSphere(); g.userData.bark = bark; return g;
}
const mat = () => {
  const m = new THREE.MeshStandardMaterial({ roughness: .82, side: THREE.DoubleSide }), air = airy(true);
  m.onBeforeCompile = s => {
    air(s); s.uniforms.uZ = UZ;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 cen;attribute vec4 q;uniform float uZ,uTime;varying vec4 vQ;varying float vT;')
      .replace('#include <begin_vertex>', `vec3 transformed=position;vQ=q;vec3 O_=modelMatrix[3].xyz;vT=fract(O_.x*.137+O_.z*.311);
 if(q.w<1.5){float D=distance(cameraPosition,O_+vec3(0.,4.,0.))/uZ,k=clamp(pow(${NEAR}./D,1.5),${MIN},1.);transformed=cen+(position-cen)*min(pow(k,-.5),3.4);transformed+=.03*sin(uTime*vec3(1.3,1.7,1.1)+cen.yzx*2.3+O_.x)*smoothstep(2.,6.,cen.y);}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vQ;varying float vT;')
      .replace('#include <color_fragment>', `float lf=0.;if(vQ.w<1.5){lf=1.;float r=length(vQ.xy),a=atan(vQ.y,vQ.x);float e=abs(cos(a*3.5));if(r>.30+.70*pow(e,.55))discard;vec3 c=mix(vec3(.070,.135,.030),vec3(.155,.215,.050),vQ.w);c=mix(c,vec3(.21,.19,.04),vT*vT*.55);diffuseColor.rgb=c*(.78+.35*smoothstep(0.,.9,r))*(.85+.25*pow(e,8.));}
 else diffuseColor.rgb=vec3(.115,.098,.080)*(.7+.5*vn2(vec2(vQ.x*3.,vQ.y*1.5)));`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <aomap_fragment>', 'float ao=.10+.90*vQ.z;reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=ao*.5;reflectedLight.directDiffuse*=mix(1.,.35+.65*vQ.z,lf);')
      .replace('#include <opaque_fragment>', 'outgoingLight+=lf*diffuseColor.rgb*vec3(1.25,1.2,.5)*uSunC*pow(max(dot(normalize(vWp-cameraPosition),uSunD),0.),3.)*vQ.z*.16;\n#include <opaque_fragment>'); // 逆光で葉が透ける
  };
  m.customProgramCacheKey = () => 'ki'; return m;
};
export function trees(L, scene) { // L=[x,y,z,大きさ,ポプラか]
  const G = [make(5, 0), make(23, 0), make(71, 0), make(11, 1), make(37, 2)], m = mat(); return L.map(([x, y, z, s, pop], i) => { const b = pop ? G[2 + pop] : G[i % 3], g = new THREE.BufferGeometry(); for (const k in b.attributes) g.setAttribute(k, b.attributes[k]); g.setIndex(b.index); g.boundingSphere = b.boundingSphere.clone(); g.userData = b.userData; const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = i * 2.4; o.scale.set(s, s * (.94 + .12 * ((i * .618) % 1)), s); o.userData.pop = pop; o.castShadow = o.receiveShadow = true; o.layers.enable(1); scene.add(o); return o; });
}
export function thin(T, cam, zoom, a) { UZ.value = zoom; for (const o of T) { const D = Math.hypot(cam.x - o.position.x, Math.abs(cam.y) - o.position.y - 4, cam.z - o.position.z) / zoom; o.geometry.setDrawRange(0, o.geometry.userData.bark + Math.ceil(N * part(D) * a * n_(o)) * 6); } }
