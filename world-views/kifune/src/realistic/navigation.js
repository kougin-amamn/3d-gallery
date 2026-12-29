import * as THREE from 'three';
// Walk/free movement relative to camera. Ground uses original scene surfaces,
// never assumes the terrain is flat. This is not a full physics/navmesh.
export function makeNavigation({camera,orbit,root,canvas,pad,invalidate,onMove,onMode}){
  const keys=new Set(),held=new Map(),dir=new THREE.Vector3(),right=new THREE.Vector3(),delta=new THREE.Vector3(),ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0),up=new THREE.Vector3(0,1,0);
  const candidates=[],box=new THREE.Box3(),ground=new THREE.Vector3(),normal=new THREE.Vector3(),nm=new THREE.Matrix3();
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh)return;
    if(!/^(地面|道|砂利地|石段|石_段白|石_板|石_白)/.test(o.material?.name||''))return;
    o.geometry.computeBoundingBox();candidates.push({o,box:o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)});
  });
  const map={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',KeyQ:'rise',KeyE:'fall'};
  let mode='walk',last=0, lastGround=0, expectedY=null, active=false;
  const all=()=>new Set([...keys,...held.values()]);
  const clear=()=>{keys.clear();held.clear();active=false;last=0;pad?.querySelectorAll('[data-dir]').forEach(b=>b.classList.remove('held'));};
  function groundAt(x,z,y){
    box.min.set(x-.04,y-5,z-.04);box.max.set(x+.04,y+2.5,z+.04);
    ground.set(x,y+2.5,z);ray.set(ground,down);ray.near=0;ray.far=7.5;
    const hit=ray.intersectObjects(candidates.filter(a=>a.box.intersectsBox(box)).map(a=>a.o),false).find(h=>{
      if(!h.face)return false;nm.getNormalMatrix(h.object.matrixWorld);normal.copy(h.face.normal).applyMatrix3(nm).normalize();
      return normal.y>.35&&h.point.y<=y-.55;
    });return hit?.point.y;
  }
  function editable(e){return /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName||'')||e.target?.isContentEditable;}
  const downKey=e=>{const d=map[e.code];if(!d||editable(e)||e.ctrlKey||e.metaKey||e.altKey)return;e.preventDefault();keys.add(d);invalidate();};
  const upKey=e=>{const d=map[e.code];if(d)keys.delete(d);};
  window.addEventListener('keydown',downKey);window.addEventListener('keyup',upKey);window.addEventListener('blur',clear);document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
  pad?.querySelectorAll('[data-dir]').forEach(b=>{
    b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);held.set(e.pointerId,b.dataset.dir);b.classList.add('held');invalidate();});
    const stop=e=>{held.delete(e.pointerId);b.classList.remove('held');};b.addEventListener('pointerup',stop);b.addEventListener('pointercancel',stop);b.addEventListener('lostpointercapture',stop);
    // Keyboard activation of touch controls still moves a small step.
    b.addEventListener('click',e=>{if(e.detail===0){held.set(-1,b.dataset.dir);invalidate();setTimeout(()=>held.delete(-1),150);}});
  });
  function setMode(v){mode=v;clear();expectedY=null;onMode?.(v);invalidate();}
  function update(now){
    const pressed=all();if(!pressed.size){last=0;active=false;return false;}
    const dt=last?Math.min(.05,Math.max(0,(now-last)/1000)):.016;last=now;
    camera.getWorldDirection(dir);dir.y=0;if(dir.lengthSq()<1e-5)dir.set(0,0,-1);dir.normalize();right.crossVectors(dir,up).normalize();
    delta.set(0,0,0).addScaledVector(dir,(pressed.has('up')?1:0)-(pressed.has('down')?1:0)).addScaledVector(right,(pressed.has('right')?1:0)-(pressed.has('left')?1:0));
    if(mode==='free')delta.y=(pressed.has('rise')?1:0)-(pressed.has('fall')?1:0);
    if(delta.lengthSq()>0)delta.normalize().multiplyScalar((mode==='free'?5:2.2)*dt);else return false;
    if(mode==='walk'&&now-lastGround>85){
      const h=groundAt(camera.position.x+delta.x,camera.position.z+delta.z,camera.position.y);
      lastGround=now;
      if(h!==undefined)expectedY=h+1.65;
      // If ground is absent, retain current height instead of dropping through terrain.
    }
    if(mode==='walk'&&expectedY!==null)delta.y=THREE.MathUtils.clamp(expectedY-camera.position.y,-dt*2.4,dt*2.4);
    camera.position.add(delta);orbit.target.add(delta);camera.updateMatrixWorld();active=true;onMove?.();invalidate();return true;
  }
  return {update,clear,setMode,reset(){clear();expectedY=null;lastGround=0;},get active(){return active;},get mode(){return mode;},groundAt,candidates};
}
