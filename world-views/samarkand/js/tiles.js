// タイルの模様。先に描いた図版(上半分が色、下半分が高さ)を、釉薬のむらを足しながら、重ねたテクスチャに1枚ずつ写す。
// 番号の図版(p00〜p31)は式で描いた物(build/patterns.js)。ページの中で式から描くと、最初の準備に何分もかかるパソコンがあるため、画像にした。
import * as THREE from 'three';
const G = `precision highp float; uniform sampler2D uImg; uniform float uSS,uRaw; uniform int uN; in vec2 vP; out vec4 o;
float h1(vec2 p){ p=mod(p,997.); vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(mod(i,per)),h1(mod(i+vec2(1,0),per)),f.x),mix(h1(mod(i+vec2(0,1),per)),h1(mod(i+vec2(1,1),per)),f.x),f.y); }
float fb(vec2 p,vec2 per){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p,per); p*=2.; per*=2.; a*=.5; } return s; }
vec3 px(vec2 q,float k){ return textureLod(uImg,vec2(q.x,k+(1.-clamp(q.y,.0006,.9994))*.5),0.).rgb; }
void main(){ vec4 s=vec4(0.); for(int j=0;j<9;j++){ if(j>=uN*uN) break; vec2 k=vec2(float(j%uN),float(j/uN)); vec2 p=vP+(k+.5-float(uN)*.5)/float(uN)*uSS; if(uRaw<.5) p=fract(p); vec3 c=px(p,0.); s+=vec4(c*c,px(p,.5).r); }
  s/=float(uN*uN); vec3 c=sqrt(s.rgb); float h=s.a;
  if(uRaw<.5){ vec2 p=vP; vec2 id=floor(p*6.); float v=h1(id+3.1)-.5,w=fb(p*24.,vec2(24.))-.5,z=fb(p*96.,vec2(96.))-.5,t=smoothstep(.27,.36,z+w*.55); c*=1.+v*.12+w*.30+z*.22*h; c=mix(c,vec3(.62,.56,.47),.07+.10*max(w,0.)); c=mix(c,vec3(.70,.60,.48),t*.55); h*=1.-.5*t; }
  o=vec4(c,h); }`;
const file = l => typeof l === 'string' ? l : `p${String(l).padStart(2, '0')}`;
// 図版は圧縮したまま持っておき、使うときに1枚ずつ開く(まとめて開くと、スマホの記憶が足りなくなる)
export async function loadSheets(layers, base = 'assets/tiles/') { return Promise.all(layers.map(async l => { const r = await fetch(`${base}${file(l)}.webp`); if (!r.ok) throw new Error(`${file(l)} ${r.status}`); return r.blob(); })); }
export async function makeTiles(renderer, size, layers, blobs, onStep = () => { }) {
  const N = layers.length, rt = new THREE.WebGLArrayRenderTarget(size, size, N, { depthBuffer: false });
  Object.assign(rt.texture, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false }); rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uSS: { value: 1 / size }, uImg: { value: null }, uRaw: { value: 0 }, uN: { value: 1 } }, depthTest: false, depthWrite: false, vertexShader: 'in vec3 position; out vec2 vP; void main(){ vP=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: G });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const q = new THREE.Mesh(g, m), sc = new THREE.Scene(), cam = new THREE.Camera(); q.frustumCulled = false; sc.add(q);
  for (let i = 0; i < N; i++) {
    const bm = await createImageBitmap(blobs[i], { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new THREE.Texture(bm); Object.assign(t, { colorSpace: THREE.NoColorSpace, flipY: false, wrapS: THREE.RepeatWrapping, generateMipmaps: false, minFilter: THREE.LinearFilter, needsUpdate: true });
    const raw = typeof layers[i] !== 'string'; m.uniforms.uImg.value = t; m.uniforms.uRaw.value = raw ? 1 : 0; m.uniforms.uN.value = size < 1024 ? 2 : 1;
    if (i === N - 1) rt.texture.generateMipmaps = true; renderer.setRenderTarget(rt, i); renderer.render(sc, cam); renderer.setRenderTarget(null); t.dispose(); bm.close(); onStep((i + 1) / N);
  }
  m.dispose(); g.dispose(); return rt;
}
