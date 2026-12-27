// 宝箱を開ける演出。Three.js r170 で動作を確認。
//   const chest = new ChestEffect({ scene, gltf, timing });
//   chest.play(rank);            // rank は data/effects.json の ranks の1つ
//   毎フレーム chest.update(dt);
//   chest.itemAnchor に景品の Object3D を add すると、光と一緒に浮かび上がる
import * as THREE from 'three';

const MOUTH = { x: 0.435, z: 0.295, y: 0.415 };   // 箱の口(原点は箱の底の中心、+Z が正面)
const NOISE = /* glsl */`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
vec3 hue(float h){return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.);}`;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 箱の口の形に沿った光の幕。u は周の位置、v は根元0→先端1
function curtain(bottom, top, y0, y1, seg = 96, n = 5) {   // n が大きいほど角が立つ
  const pos = [], uv = [], nor = [], idx = [];
  const rect = (r, u) => {          // 角の丸い四角の周
    const a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const k = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n);
    return [c * k * r[0], s * k * r[1]];
  };
  for (let i = 0; i <= seg; i++) for (let j = 0; j < 2; j++) {
    const u = i / seg, p = rect(j ? top : bottom, u);
    pos.push(p[0], j ? y1 : y0, p[1]); uv.push(u, j);
    const l = Math.hypot(p[0], p[1]) || 1; nor.push(p[0] / l, 0, p[1] / l);
  }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function rayMaterial(shared, density, seed, power) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { ...shared, uAmt: { value: 0 }, uGrow: { value: 0 }, uDen: { value: density }, uSeed: { value: seed }, uPow: { value: power } },
    vertexShader: `varying vec2 vUv;varying float vF;uniform float uGrow;
      void main(){vUv=uv;vec3 p=position;vec4 m=modelViewMatrix*vec4(p,1.);vec3 n=normalize(normalMatrix*normal);vF=abs(dot(n,normalize(-m.xyz)));gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying vec2 vUv;varying float vF;uniform float uAmt,uGrow,uTime,uDen,uSeed,uPow,uRainbow;uniform vec3 uA,uB;${NOISE}
      void main(){
        vec2 c=vec2(cos(vUv.x*6.28318),sin(vUv.x*6.28318));               // 継ぎ目なし
        float s=vn(c*uDen+uSeed+uTime*.10)*.62+vn(c*uDen*2.7-uSeed-uTime*.17)*.38;
        s=smoothstep(.30,.86,s);
        float v=vUv.y/max(uGrow,.001);
        float f=pow(clamp(1.-v,0.,1.),uPow)*smoothstep(0.,.05,vUv.y+.02);
        vec3 col=mix(uA,uB,clamp(v*1.3,0.,1.));
        col=mix(col,mix(vec3(1.),hue(fract(vUv.x*2.+uTime*.12+vUv.y*.25)),.82),uRainbow*smoothstep(.02,.35,v));
        gl_FragColor=vec4(col*(s*.95+.10)*f*smoothstep(.0,.55,vF)*uAmt,1.);
      }`,
  });
}

function glowTexture(kind) {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  const stops = kind === 'smoke' ? [[0, .55], [.4, .32], [1, 0]] : [[0, 1], [.12, .75], [.35, .22], [1, 0]];
  for (const [p, a] of stops) g.addColorStop(p, `rgba(255,255,255,${a})`);
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  if (kind === 'star') {                       // 十字のきらめき
    x.globalCompositeOperation = 'lighter';
    for (const [w, h] of [[S, 5], [5, S]]) {
      const l = w > h ? x.createLinearGradient(0, 0, S, 0) : x.createLinearGradient(0, 0, 0, S);
      l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(.5, 'rgba(255,255,255,1)'); l.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = l; x.fillRect((S - w) / 2, (S - h) / 2, w, h);
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// 火花・漂う光・煙。動きはすべて頂点シェーダーで計算する
function particles(kind, max, shared, map) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(max * 3), b = new Float32Array(max * 4);
  for (let i = 0; i < max; i++) {
    a.set([(Math.random() * 2 - 1) * MOUTH.x * .8, MOUTH.y - .06, (Math.random() * 2 - 1) * MOUTH.z * .8], i * 3);
    b.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }
  g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aR', new THREE.BufferAttribute(b, 4)); g.setDrawRange(0, 0);
  const move = {
    spark: `float life=.9+aR.x*1.5;float t=uT-aR.y*.42;float an=aR.z*6.28318;float sp=.35+aR.w*.95;
      vec3 v=vec3(cos(an)*sp,2.0+aR.x*1.9,sin(an)*sp*.85+.12);p+=v*t+vec3(0.,-1.95*t*t,0.);
      if(p.y<.012&&t>.2){p.y=.012;} vL=t<0.?0.:clamp(1.-t/life,0.,1.);float z=.010+.016*aR.w;vL*=.65+.35*sin(uTime*30.+aR.z*50.);`,
    mote: `float cyc=3.5+aR.x*3.;float t=mod(uT+aR.y*cyc,cyc);float on=step(aR.y*cyc*.0,uT);
      p.y+=t*(.16+.2*aR.z);p.x+=sin(t*1.3+aR.w*20.)*.09*(1.+t*.4)+p.x*t*.13;p.z+=cos(t*1.1+aR.z*20.)*.08+p.z*t*.13;
      vL=on*smoothstep(0.,.6,t)*smoothstep(cyc,cyc*.5,t)*smoothstep(0.,.8,uT)*(.55+.45*sin(uTime*(2.+aR.x*4.)+aR.w*30.));float z=.008+.013*aR.w;`,
    smoke: `float life=1.8+aR.x*1.5;float t=max(0.,uT-aR.y*.35);float e=1.-exp(-t*1.7);
      p.x+=(aR.z*2.-1.)*.62*e;p.z+=(aR.w*2.-1.)*.42*e+.12*e;p.y+=.10*e+(.28+.38*aR.x)*e+.05*t;vL=smoothstep(0.,.18,t)*clamp(1.-t/life,0.,1.);float z=.16+.42*e;`,
  }[kind];
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: kind === 'smoke' ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: { ...shared, uT: { value: -1 }, uMap: { value: map }, uPx: { value: 1000 }, uFade: { value: 1 } },
    vertexShader: `attribute vec4 aR;varying float vL;varying float vH;uniform float uT,uTime,uPx;
      void main(){vec3 p=position;vH=aR.z;${move}
        vec4 q=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=uT<0.?0.:max(1.,z*uPx/-q.z);}`,
    fragmentShader: `varying float vL;varying float vH;uniform sampler2D uMap;uniform vec3 uA,uB;uniform float uRainbow,uFade;${NOISE}
      void main(){float a=texture2D(uMap,gl_PointCoord).a*vL*uFade;if(a<.003)discard;
        vec3 c=mix(uA,uB,vH);c=mix(c,mix(vec3(1.),hue(vH),.75),uRainbow);
        ${kind === 'smoke' ? 'gl_FragColor=vec4(c*(.55+.35*vH),a*.42);' : `gl_FragColor=vec4(c*a*${kind === 'spark' ? '3.2' : '1.8'},1.);`}}`,
  });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.visible = false; return o;
}

export class ChestEffect {
  constructor({ scene, gltf, timing, shadows = true, calm = false }) {
    this.timing = timing; this.calm = calm; this.group = new THREE.Group(); scene.add(this.group);
    this.shared = { uTime: { value: 0 }, uA: { value: new THREE.Color('#fff') }, uB: { value: new THREE.Color('#fff') }, uRainbow: { value: 0 } };
    this.t = 0; this.state = 'closed'; this.rank = null; this.shake = 0; this.dim = 1; this.listeners = {};
    // 口から立ちのぼる光(3枚重ねて厚みを出す)
    this.rays = [[.92, 1.55, 1.55, 3.4, 1, 1.5], [.72, 1.25, 1.75, 4.6, 7, 1.7], [.45, .80, 1.95, 3.0, 13, 1.9]].map(([a, b, h, den, seed, pw], i) => {
      const m = new THREE.Mesh(curtain([MOUTH.x * a, MOUTH.z * a], [MOUTH.x * b * 1.25, MOUTH.z * b * 1.45], MOUTH.y - .05, MOUTH.y + h), rayMaterial(this.shared, den, seed, pw));
      m.renderOrder = 5 + i; m.visible = false; this.group.add(m); return m;
    });
    // 閉じたフタの合わせ目からもれる光
    this.leaks = [[.10, 0], [.17, 4]].map(([w, seed]) => {
      const m = new THREE.Mesh(curtain([.503, .361], [.503 + w, .361 + w], .4175, .4175 + w * .55, 256, 60), rayMaterial(this.shared, 6, seed, 1.6));
      m.visible = false; m.renderOrder = 4; this.group.add(m); return m;
    });
    this.seam = new THREE.Mesh(curtain([.5012, .3587], [.5012, .3587], .4155, .4189, 256, 200), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...this.shared, uAmt: { value: 0 } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 vUv;uniform float uAmt,uTime,uRainbow;uniform vec3 uA;${NOISE}
        void main(){vec3 c=mix(uA,mix(vec3(1.),hue(fract(vUv.x*2.+uTime*.2)),.7),uRainbow);float n=.55+.45*vn(vec2(vUv.x*40.,uTime*3.));gl_FragColor=vec4(c*uAmt*n*3.,1.);}`,
    }));
    this.seam.visible = false; this.group.add(this.seam);
    // 箱の中の光。影を落とすので、開いた口の方向だけが照らされる
    this.light = new THREE.PointLight('#fff', 0, 5, 1.7); this.light.position.set(0, .30, .02);
    if (shadows) { this.light.castShadow = true; this.light.shadow.mapSize.set(512, 512); this.light.shadow.camera.near = .03; this.light.shadow.camera.far = 5; this.light.shadow.bias = -.004; this.light.shadow.normalBias = .01; this.light.shadow.radius = 4; }
    this.fill = new THREE.PointLight('#fff', 0, 4, 1.8); this.fill.position.set(0, 1.0, .35);
    this.group.add(this.light, this.fill);
    const glow = glowTexture('glow');
    this.sparks = particles('spark', 520, this.shared, glow); this.motes = particles('mote', 220, this.shared, glow); this.smoke = particles('smoke', 60, this.shared, glowTexture('smoke'));
    this.group.add(this.sparks, this.motes, this.smoke);
    const sp = (map) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); s.visible = false; return s; };
    this.halo = sp(glow); this.halo.position.set(0, .5, 0); this.halo.renderOrder = 7;
    this.itemAnchor = new THREE.Group(); this.star = sp(glowTexture('star')); this.star.renderOrder = 8; this.itemAnchor.add(this.star);
    this.group.add(this.halo, this.itemAnchor);
    this.setModel(gltf);
  }

  on(name, fn) { this.listeners[name] = fn; return this; }

  setModel(gltf) {
    if (this.model) this.group.remove(this.model);
    this.model = gltf.scene; this.group.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model); this.action = this.mixer.clipAction(gltf.animations[0]);
    this.action.setLoop(THREE.LoopOnce); this.action.clampWhenFinished = true; this.length = gltf.animations[0].duration;
    this.action.play(); this.action.paused = true; this.seek(this.state === 'open' ? this.length : 0);
  }
  seek(t) { this.action.enabled = true; this.action.time = Math.min(this.length, Math.max(0, t)); this.mixer.update(0); }

  play(rank) {
    if (this.state !== 'closed') return false;
    this.rank = rank; this.t = 0; this.state = 'opening';
    const [a, b] = rank.colors; this.shared.uA.value.set(a); this.shared.uB.value.set(b); this.shared.uRainbow.value = rank.rainbow;
    this.light.color.set(a).lerp(new THREE.Color(b), .5); this.fill.color.copy(this.light.color); this.halo.material.color.set(a); this.star.material.color.set(a);
    this.sparks.geometry.setDrawRange(0, rank.sparks); this.motes.geometry.setDrawRange(0, rank.motes); this.smoke.geometry.setDrawRange(0, rank.smoke);
    return true;
  }
  close() { if (this.state !== 'open') return false; this.state = 'closing'; this.c = 0; return true; }

  setPixelHeight(px, fovDeg) { for (const p of [this.sparks, this.motes, this.smoke]) p.material.uniforms.uPx.value = px / (2 * Math.tan(fovDeg * Math.PI / 360)); }

  update(dt) {
    this.shared.uTime.value += dt;
    const T = this.timing, r = this.rank;
    if (this.state === 'closed' || !r) { this.dim += (1 - this.dim) * Math.min(1, dt * 4); this.shake = 0; return; }
    let k = 1;                                         // 閉じるときに全体を消す係数
    if (this.state === 'closing') {
      this.c += dt; k = 1 - smooth(0, .45, this.c); this.t += dt;
      this.seek(this.length * (1 - smooth(.15, 1.05, this.c)));
      if (this.c > 1.1) { this.state = 'closed'; this.seek(0); k = 0; this.listeners.closed?.(); }
    } else {
      this.t += dt; this.seek(this.t);
      if (this.state === 'opening' && this.t >= this.length) { this.state = 'open'; this.listeners.opened?.(r); }
    }
    const t = this.t, tb = t - T.burst, flick = .92 + .08 * Math.sin(t * 9.1) * Math.sin(t * 5.3);
    const leak = r.leak * smooth(T.leakStart, T.lockOpen, t) * (1 - smooth(T.lidOpen, T.lidOpen + .10, t)) * (.72 + .28 * Math.sin(t * 24) * Math.sin(t * 13)) * k;
    for (const m of this.leaks) { m.visible = leak > .002; m.material.uniforms.uAmt.value = leak * .95; m.material.uniforms.uGrow.value = 1; }
    this.seam.visible = leak > .002; this.seam.material.uniforms.uAmt.value = leak;
    const open = smooth(0, .32, tb), punch = tb > 0 ? Math.exp(-tb * 3.2) : 0;
    this.rays.forEach((m, i) => {
      const u = m.material.uniforms; u.uAmt.value = r.rays * open * (.42 + punch * 1.0) * flick * k * (i === 2 ? .8 : .62);
      u.uGrow.value = .25 + .75 * smooth(0, .55, tb); m.visible = u.uAmt.value > .002; m.rotation.y = Math.sin(t * .25 + i) * .05;
    });
    this.light.intensity = r.light * open * (.55 + punch * 1.0) * flick * k * .5; this.fill.intensity = r.light * open * (.10 + punch * .25) * k;
    for (const [p, n] of [[this.sparks, r.sparks], [this.motes, r.motes], [this.smoke, r.smoke]]) { p.visible = n > 0 && tb > 0 && k > .01; p.material.uniforms.uT.value = tb; p.material.uniforms.uFade.value = k; }
    this.halo.visible = r.star > 0 && tb > 0; this.halo.material.opacity = Math.min(1, (this.calm ? .12 : .34) * punch * r.rays * k + .10 * open * r.rays * k); this.halo.scale.setScalar(.9 + 1.5 * smooth(0, .4, tb));
    const s = smooth(T.starRise, T.starRise + .9, t); this.itemAnchor.position.set(0, .30 + .56 * s + Math.sin(t * 1.6) * .018 * s, .03);
    this.star.visible = r.star > 0 && s > 0; this.star.material.opacity = Math.min(1, s * 1.2) * k; this.star.scale.setScalar(r.star * s * (.34 + .04 * Math.sin(t * 4.2))); this.star.material.rotation = Math.sin(t * .6) * .12;
    this.dim += ((k < 1 ? 1 : r.dim) - this.dim) * Math.min(1, dt * (t < T.lidOpen ? 2.2 : 3));
    const pre = smooth(.1, .5, t) * (1 - smooth(.62, .8, t)) * .25;
    this.shake = this.calm ? 0 : r.shake * (pre + (tb > 0 ? Math.exp(-tb * 6) : 0));
  }
}
