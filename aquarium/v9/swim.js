/* Original fish behavior inspired by observations of real neon tetras:
   individual hover/burst/glide, staggered turns, loose schooling.
   Parameters are artistic approximations, not fitted biological measurements. */
import * as THREE from 'three';
const V=()=>new THREE.Vector3();
const clamp=THREE.MathUtils.clamp;
const YAX=new THREE.Vector3(0,1,0), FORWARD=new THREE.Vector3(-1,0,0);
const makeRng=(seed)=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
export function createSchool(n=32,seed=8271){
 const rng=makeRng(seed);
 const school=Array.from({length:n},(_,i)=>{
  let lane=i%3,x=1.4+(lane-1)*1.65+(rng()-.5)*1.8;
  return {p:new THREE.Vector3(x,2.1+rng()*1.63,1.65+rng()*1.65),v:new THREE.Vector3((rng()-.5)*.5,0,0),q:new THREE.Quaternion(),target:V(),phase:rng()*Math.PI*2,scale:.25+rng()*.08,clock:0,turn:0,mode:'glide',lane,speed:.2,dir:new THREE.Vector3(-1,0,0)};
 });
 const force=school.map(V),target=V(),sep=V(),avg=V(),cohesion=V(),diff=V(),desired=V(),q=new THREE.Quaternion(),up=V();
 // conservative hardscape volumes in Three.js coordinates (actual model geometry is more complex).
 const obstacles=[[-4.3,2.0,-1.40,2.75,2.6,1.95],[-3.8,4.7,-1.7,1.85,2.0,1.25],[5.1,.95,-1.6,2.1,1.2,1.45],[3.9,1.05,-1.0,1.4,.9,1.05]];
 function choose(a,t){
  const centerX=1.45+Math.sin(t*.10+a.lane*.45)*1.45+(a.lane-1)*.95;
  a.target.set(clamp(centerX+(rng()-.5)*2.5,-1.9,5.8),2.05+rng()*1.85,1.45+rng()*2.15);
  let r=rng();a.mode=r<.22?'hover':r<.40?'burst':'glide';a.clock=a.mode==='burst'?.38+rng()*.5:a.mode==='hover'?.45+rng()*1.1:1.15+rng()*2.5;
  if(a.mode==='hover')a.target.copy(a.p);
 }
 function step(dt,t,feeding=false){
  for(let i=0;i<school.length;i++){
   const a=school[i];a.clock-=dt;if(a.clock<=0)choose(a,t);
   target.copy(a.target);
   if(feeding){target.lerp(new THREE.Vector3(1.6+(a.lane-1)*.7,Math.max(1.7,5.4-feeding*.23),1.7+(i%7)*.13),.78);}
   desired.copy(target).sub(a.p);let dist=desired.length(),speed=feeding?.99:a.mode==='burst'?1.10:a.mode==='hover'?.09:.41;
   if(dist>0.001)desired.multiplyScalar(Math.min(speed,dist*.8)/dist);
   sep.set(0,0,0);avg.set(0,0,0);cohesion.set(0,0,0);let k=0;
   for(let j=0;j<school.length;j++){if(i===j)continue;const b=school[j];diff.copy(a.p).sub(b.p);let d=diff.length();if(d<.58&&d>.001)sep.addScaledVector(diff,(.58-d)/(d*.58));if(d<1.95){avg.add(b.v);cohesion.add(b.p);k++;}}
   if(k){desired.lerp(avg.multiplyScalar(1/k),.21);desired.addScaledVector(cohesion.multiplyScalar(1/k).sub(a.p).clampLength(0,.65),.13);}
   desired.addScaledVector(sep,.75);
   for(const [x,y,z,rx,ry,rz] of obstacles){diff.set((a.p.x-x)/rx,(a.p.y-y)/ry,(a.p.z-z)/rz);let d=diff.length();if(d<1.17&&d>.001){diff.set(diff.x/rx,diff.y/ry,diff.z/rz).normalize();desired.addScaledVector(diff,(1.17-d)*1.75);}}
   // keep fish in open front/middle water, gently turn away from boundaries.
   if(a.p.x>5.8)desired.x-=(a.p.x-5.8)*1.6;if(a.p.x< -2.3)desired.x+=(-2.3-a.p.x)*1.6;
   if(a.p.y<1.35)desired.y+=(1.35-a.p.y)*1.8;if(a.p.y>4.8)desired.y-=(a.p.y-4.8)*1.7;
   if(a.p.z<.95)desired.z+=(.95-a.p.z)*1.8;if(a.p.z>3.7)desired.z-=(a.p.z-3.7)*1.8;
   force[i].copy(desired).clampLength(0,1.35);
  }
  for(let i=0;i<school.length;i++){
   const a=school[i];a.v.lerp(force[i],1-Math.exp(-dt*3.1));a.p.addScaledVector(a.v,dt);a.speed=a.v.length();
   a.p.x=clamp(a.p.x,-2.85,6.3);a.p.y=clamp(a.p.y,1.1,5.1);a.p.z=clamp(a.p.z,.72,4.1);
   if(a.speed>.055){desired.copy(a.v).normalize();a.dir.lerp(desired,1-Math.exp(-dt*3.8)).normalize();}
   q.setFromUnitVectors(FORWARD,a.dir);up.crossVectors(FORWARD,a.dir);a.q.slerp(q,1-Math.exp(-dt*4.8));
   a.phase+=dt*(5.5+8.5*a.speed);a.turn=clamp(a.dir.y,-.5,.5);
  }
 }
 return {school,step};
}
