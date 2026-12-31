import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createSchool} from './swim.js';
import {attachOptics} from './optical-shader.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadPackedGLB} from './packed-glb.js';
const $=id=>document.getElementById(id);
const canvas=$('view'),status=$('status'),progress=$('progress');
const params=new URLSearchParams(location.search);
const initialQuality=['low','high','auto'].includes(params.get('quality'))?params.get('quality'):'auto';
const lowDevice=()=>innerWidth<760||matchMedia('(pointer:coarse)').matches||(navigator.deviceMemory!==undefined&&navigator.deviceMemory<=4);
const lowAsset=q=>q==='low'||q==='auto'&&lowDevice();
async function boot(){
 const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;
 const scene=new THREE.Scene();scene.background=new THREE.Color('#477e70');scene.fog=null;
 const backUniform={low:{value:new THREE.Color('#164749')},high:{value:new THREE.Color('#95d0bf')}};
 const backdrop=new THREE.Mesh(new THREE.PlaneGeometry(52,22),new THREE.ShaderMaterial({uniforms:backUniform,depthWrite:false,vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 vUv;uniform vec3 low;uniform vec3 high;void main(){gl_FragColor=vec4(mix(low,high,smoothstep(.15,.96,vUv.y*.66+vUv.x*.72)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'}));
 backdrop.position.set(0,6,-10);backdrop.renderOrder=-2;scene.add(backdrop);
 const camera=new THREE.PerspectiveCamera(44,1,.1,70);
 const controls=new OrbitControls(camera,canvas);controls.enableDamping=true;controls.dampingFactor=.075;controls.enablePan=false;controls.minPolarAngle=1.13;controls.maxPolarAngle=1.63;controls.minAzimuthAngle=-.62;controls.maxAzimuthAngle=.62;controls.minDistance=6;controls.maxDistance=25;
 function reset(){camera.position.set(.45,5.0,14.15);controls.target.set(.18,2.57,-1.10);controls.update();}
 reset();
 const hemi=new THREE.HemisphereLight(0xc7e9d9,0x766956,1.25);scene.add(hemi);
 const sun=new THREE.DirectionalLight(0xeff8ff,3.0);sun.position.set(-3.8,9.6,.6);sun.target.position.set(0,0,0);scene.add(sun,sun.target);
 sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);Object.assign(sun.shadow.camera,{left:-10,right:10,top:7,bottom:-7,near:.2,far:26});sun.shadow.bias=-.00014;sun.shadow.normalBias=.035;
 const fill=new THREE.DirectionalLight(0xa2d6ca,.75);fill.position.set(.5,5,8.5);scene.add(fill);
 const uTime={value:0},uCaustic={value:.055},uDay={value:1},uWaterTint={value:new THREE.Color('#336a65')};
 const attachWater=(mat,plant,fish)=>attachOptics(mat,plant,fish,{uTime,uCaustic,uDay,uWaterTint});
 const loader=new GLTFLoader();
 const onProgress=e=>{if(e.total)progress.textContent=`読み込み中 ${Math.round(e.loaded/e.total*100)}%`;};
 const habitat=await loader.parseAsync(await loadPackedGLB(lowAsset(initialQuality)?'habitat-mobile':'habitat-high',onProgress),'');scene.add(habitat.scene);
 habitat.scene.traverse(o=>{if(o.isMesh){o.castShadow=!/River[ _]bed|River[ _]pebbles|scattered[ _]quartz|Monte[ _]Carlo|Moss/.test(o.name);o.receiveShadow=true;for(const m of [].concat(o.material)){if(/Botanical|Monte[ _]Carlo|Moss/.test(o.name))m.side=THREE.DoubleSide;attachWater(m,/Vallisneria|Rotala|Cryptocoryne/.test(o.name),false);}}});
 const fishModel=await loader.parseAsync(await loadPackedGLB('tetra'),'');fishModel.scene.updateMatrixWorld(true);
 const groups=[];const N=32;
 fishModel.scene.traverse(o=>{if(!o.isMesh)return;let geo=o.geometry.clone();geo.applyMatrix4(o.matrixWorld);geo.setAttribute('aSwim',new THREE.InstancedBufferAttribute(new Float32Array(N*2),2).setUsage(THREE.DynamicDrawUsage));let m=o.material.clone();m.side=THREE.DoubleSide;if(/Tetra.*scale/i.test(m.name)){m.roughness=.38;m.metalness=.16;if(m.clearcoat!==undefined)m.clearcoat=.025;if(m.normalScale)m.normalScale.set(.38,.38);}if(/fin membrane/i.test(m.name)){m.opacity=.105;m.roughness=.35;}if(/fin rays/i.test(m.name))m.opacity=.22;attachWater(m,false,true);let inst=new THREE.InstancedMesh(geo,m,N);inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);inst.frustumCulled=false;scene.add(inst);groups.push(inst);});
 const rng=(()=>{let n=8271;return()=>((n=(Math.imul(1664525,n)+1013904223)>>>0)/4294967296);})();
 const simulation=createSchool(N);const school=simulation.school;
 const dummy=new THREE.Object3D(),heading=new THREE.Vector3(),axis=new THREE.Vector3(-1,0,0);
 const pelletGeo=new THREE.SphereGeometry(.045,8,6),pelletMat=new THREE.MeshStandardMaterial({color:0x8c6140,roughness:.85});
 let food=[],feedTime=-100,paused=false,t=0,quality=initialQuality,active=N;
 function feed(){feedTime=t;for(let i=0;i<12;i++){let p=new THREE.Mesh(pelletGeo,pelletMat);p.position.set(1.6+(rng()-.5)*1.8,6+rng()*.25,1.6+rng()*.8);scene.add(p);food.push(p);}while(food.length>36)scene.remove(food.shift());}
 function updateFish(dt){
  const feeding=t-feedTime<12 ? Math.max(.001,t-feedTime) : false;
  simulation.step(dt,t,feeding);
  for(let i=0;i<active;i++){
   const a=school[i];dummy.quaternion.copy(a.q);dummy.position.copy(a.p);dummy.scale.setScalar(a.scale);dummy.updateMatrix();
   for(const g of groups){g.setMatrixAt(i,dummy.matrix);g.geometry.attributes.aSwim.setXY(i,a.phase,a.speed);}
  }
  for(const g of groups){g.count=active;g.instanceMatrix.needsUpdate=true;g.geometry.attributes.aSwim.needsUpdate=true;}
  food=food.filter(p=>{p.position.y-=dt*.30;if(p.position.y<.45||t-feedTime>20){scene.remove(p);return false;}return true;});
 }
 const presets={day:{bg:'#163d45',color:0xfff5df,sun:3.1,hemi:1.20,fill:.90,caustic:.055,exposure:1.04,stripe:1},morning:{bg:'#354e43',color:0xffd5a0,sun:2.55,hemi:1.45,fill:.85,caustic:.07,exposure:1.06,stripe:.78},night:{bg:'#102f36',color:0x83c6f6,sun:.75,hemi:.8,fill:.5,caustic:.024,exposure:1.1,stripe:.12}};
 let preset=presets.day;const tmpColor=new THREE.Color();
 function light(dt){const k=1-Math.exp(-dt*1.5);scene.background.lerp(tmpColor.set(preset.bg),k);uWaterTint.value.lerp(tmpColor.set(preset.bg).multiplyScalar(.95),k);backUniform.low.value.lerp(tmpColor.set(preset.bg).multiplyScalar(.55),k);backUniform.high.value.lerp(tmpColor.set(preset.bg).multiplyScalar(2.1),k);sun.color.lerp(tmpColor.setHex(preset.color),k);sun.intensity=THREE.MathUtils.lerp(sun.intensity,preset.sun,k);hemi.intensity=THREE.MathUtils.lerp(hemi.intensity,preset.hemi,k);fill.intensity=THREE.MathUtils.lerp(fill.intensity,preset.fill,k);uCaustic.value=THREE.MathUtils.lerp(uCaustic.value,preset.caustic,k);uDay.value=THREE.MathUtils.lerp(uDay.value,preset.stripe,k);renderer.toneMappingExposure=THREE.MathUtils.lerp(renderer.toneMappingExposure,preset.exposure,k);}
 function resize(){const w=innerWidth,h=innerHeight,ratio=lowAsset(quality)?Math.min(devicePixelRatio,1.15):quality==='high'?Math.min(devicePixelRatio,2):Math.min(devicePixelRatio,1.6);renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=w<h?56:44;camera.updateProjectionMatrix();}
 function applyQuality(){let low=quality==='low'||quality==='auto'&&lowDevice();renderer.shadowMap.enabled=!low;renderer.shadowMap.type=THREE.PCFSoftShadowMap;active=low?20:N;scene.traverse(o=>{if(o.isMesh)for(const m of [].concat(o.material))m.needsUpdate=true;});resize();}
 $('feed').onclick=feed;$('pause').onclick=e=>{paused=!paused;e.target.setAttribute('aria-pressed',String(paused));e.target.textContent=paused?'再生':'一時停止';};$('reset').onclick=reset;$('time').onchange=e=>preset=presets[e.target.value];$('quality').value=initialQuality;$('quality').onchange=e=>{const next=e.target.value;if(lowAsset(next)!==lowAsset(initialQuality)){const u=new URL(location.href);u.searchParams.set('quality',next);location.href=u.toString();return;}quality=next;applyQuality();};
 addEventListener('resize',applyQuality);applyQuality();updateFish(0);renderer.compile(scene,camera);status.classList.add('done');
 const clock=new THREE.Clock();renderer.setAnimationLoop(()=>{const dt=Math.min(clock.getDelta(),.05);if(!paused){t+=dt;uTime.value=t;updateFish(dt);}light(dt);controls.update();renderer.render(scene,camera);});
 window.__aquascape={renderer,scene,camera,controls,school,feed,reset,groups,simulation};
}
boot().catch(e=>{console.error(e);status.classList.add('error');status.textContent='水槽を表示できませんでした：'+e.message;const img=document.createElement('img');img.src='./aquascape-v9-preview.png';img.alt='V9 Blenderレンダリング画像';img.style.cssText='display:block;width:min(85vw,720px);height:auto;margin:12px auto;border-radius:8px';status.append(img);const back=document.createElement('a');back.href='https://3d-gallery.kougin-amann.workers.dev/aquarium/v6/';back.textContent='公開中のV6へ戻る';status.append(back);});
