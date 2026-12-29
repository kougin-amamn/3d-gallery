import * as THREE from 'three';
// Split existing batches by world-space tile. Keep the original ground, avoid
// issuing every pebble instance when a tile is out of frame or too distant.
export function tilePebbles(root, size=8) {
  root.updateMatrixWorld(true);
  const sources=[];root.traverse(o=>{if(o.isInstancedMesh && /小石/.test(o.name))sources.push(o);});
  const tiles=[], matrix=new THREE.Matrix4(), world=new THREE.Matrix4(), pos=new THREE.Vector3();
  for(const o of sources) {
    const bins=new Map(), parent=o.parent;
    for(let i=0;i<o.count;i++){
      o.getMatrixAt(i,matrix);world.multiplyMatrices(o.matrixWorld,matrix);pos.setFromMatrixPosition(world);
      const k=Math.floor(pos.x/size)+','+Math.floor(pos.z/size);
      if(!bins.has(k))bins.set(k,[]);bins.get(k).push(matrix.clone());
    }
    for(const matrices of bins.values()){
      const b=new THREE.InstancedMesh(o.geometry,o.material,matrices.length);
      b.name=o.name+' tile';b.matrixAutoUpdate=false;b.matrix.copy(o.matrix);
      matrices.forEach((m,i)=>b.setMatrixAt(i,m));
      b.instanceMatrix.needsUpdate=true;b.castShadow=false;b.receiveShadow=true;
      b.computeBoundingSphere();parent.add(b);tiles.push(b);
    }
    parent.remove(o);o.dispose();
  }
  root.updateMatrixWorld(true);
  const sphere=new THREE.Sphere();
  return {tiles,originalCount:sources.reduce((s,o)=>s+o.count,0),update(camera,level){
    const max=[12,17,24,35,60][level];
    for(const b of tiles){sphere.copy(b.boundingSphere).applyMatrix4(b.matrixWorld);
      b.visible=camera.position.distanceTo(sphere.center)-sphere.radius<max;
    }
  }};
}
