import * as THREE from 'three';
// Second, camera-local static depth map. Existing directional shadow remains
// as the far shadow. Refresh only when time or the local region changes.
export function makeNearShadow(renderer,scene){
  const n=1536,rt=new THREE.WebGLRenderTarget(n,n,{depthBuffer:true,depthTexture:new THREE.DepthTexture(n,n,THREE.UnsignedIntType)}),cam=new THREE.OrthographicCamera(-20,20,20,-20,.2,115),depth=new THREE.MeshDepthMaterial({side:THREE.DoubleSide});
  const U={nearMap:{value:rt.depthTexture},nearMatrix:{value:new THREE.Matrix4()},nearOn:{value:0},nearTexel:{value:1/n}};
  const ctr=new THREE.Vector3(),last=new THREE.Vector3(Infinity,Infinity,Infinity),direction=new THREE.Vector3(0,1,0),look=new THREE.Vector3(),bias=new THREE.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
  let dirty=true,stamp=-Infinity;
  return {uniforms:U,invalidate(){dirty=true;},setSun(t){direction.set(...t.sun).normalize();dirty=true;},update(camera,enabled,now){
    if(!enabled){U.nearOn.value=0;return;}
    camera.getWorldDirection(look);look.y=0;look.normalize();ctr.copy(camera.position).addScaledVector(look,8);ctr.x=Math.round(ctr.x/6)*6;ctr.z=Math.round(ctr.z/6)*6;ctr.y=Math.round(ctr.y/6)*6;
    if(!dirty&&ctr.distanceToSquared(last)<35){U.nearOn.value=1;return;}
    if(!dirty&&now-stamp<600)return;
    cam.position.copy(ctr).addScaledVector(direction,55);cam.lookAt(ctr);cam.updateMatrixWorld(true);cam.updateProjectionMatrix();U.nearMatrix.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const hidden=[],oldTarget=renderer.getRenderTarget(),oldMat=scene.overrideMaterial,oldShadow=renderer.shadowMap.enabled,oldClear=renderer.autoClear;
    scene.traverse(o=>{if((o.isMesh||o.isPoints)&&o.visible&&!o.castShadow){hidden.push(o);o.visible=false;}});
    try{scene.overrideMaterial=depth;renderer.shadowMap.enabled=false;renderer.autoClear=true;renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,cam);last.copy(ctr);dirty=false;stamp=now;U.nearOn.value=1;}
    finally{renderer.setRenderTarget(oldTarget);renderer.autoClear=oldClear;renderer.shadowMap.enabled=oldShadow;scene.overrideMaterial=oldMat;hidden.forEach(o=>o.visible=true);}
  }};
}
export const NEAR_GLSL=`
uniform sampler2D nearMap;uniform mat4 nearMatrix;uniform float nearOn,nearTexel;
float localShadow(vec3 p,vec3 n){
 if(nearOn<.5)return 1.;
 vec3 c=(nearMatrix*vec4(p+n*.025,1.)).xyz;
 if(any(lessThan(c,vec3(.006)))||any(greaterThan(c,vec3(.994))))return 1.;
 float d=c.z-.0007;float s=0.;
 s+=step(d,texture2D(nearMap,c.xy+vec2(-.65,-.65)*nearTexel).r);
 s+=step(d,texture2D(nearMap,c.xy+vec2(.65,-.65)*nearTexel).r);
 s+=step(d,texture2D(nearMap,c.xy+vec2(-.65,.65)*nearTexel).r);
 s+=step(d,texture2D(nearMap,c.xy+vec2(.65,.65)*nearTexel).r);
 float edge=min(min(c.x,1.-c.x),min(c.y,1.-c.y));return mix(1.,.27+.73*s*.25,smoothstep(.008,.09,edge));
}`;
