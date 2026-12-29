import * as THREE from 'three';
import {leafUV} from '../realistic/surfaces.js';
// Preserve the original outline and vertex order. Add one displaced centre per
// leaf, so the actual silhouette stays the same but its surface is no longer flat.
export function curveLeaves(geo,q,kind){
 const a=geo.attributes.position,n=a.count/q;
 if(!Number.isInteger(n)||q<3||q>32||Object.keys(geo.attributes).length!==1)return q;
 leafUV(geo,q);const oldUV=geo.attributes.leafUV;
 const stride=q+1,N=n*stride,arr=new Float32Array(N*3),uv=new Float32Array(N*2),ix=new (N<=65535?Uint16Array:Uint32Array)(n*q*3);
 const c=new THREE.Vector3(),p=new THREE.Vector3(),r=new THREE.Vector3(),v=new THREE.Vector3(),normal=new THREE.Vector3();
 let at=0;const bend=/杉/.test(kind)?.10:/楓/.test(kind)?.075:.12;
 for(let i=0;i<n;i++){const j=i*q,o=i*stride;c.set(0,0,0);normal.set(0,0,0);for(let k=0;k<q;k++)c.add(p.fromBufferAttribute(a,j+k));c.multiplyScalar(1/q);
  let rad=0;for(let k=0;k<q;k++){p.fromBufferAttribute(a,j+k);arr.set([p.x,p.y,p.z],(o+k)*3);uv.set([oldUV.getX(j+k),oldUV.getY(j+k)],(o+k)*2);p.sub(c);rad=Math.max(rad,p.length());r.fromBufferAttribute(a,j+(k+1)%q).sub(c);normal.add(v.crossVectors(p,r));}
  normal.normalize();c.addScaledVector(normal,rad*bend);arr.set([c.x,c.y,c.z],(o+q)*3);uv.set([.5,.5],(o+q)*2);
  for(let k=0;k<q;k++){ix[at++]=o+k;ix[at++]=o+(k+1)%q;ix[at++]=o+q;}
 }
 geo.setAttribute('position',new THREE.BufferAttribute(arr,3));geo.setAttribute('leafUV',new THREE.BufferAttribute(uv,2));geo.setIndex(new THREE.BufferAttribute(ix,1));geo.userData.fan=stride;geo.computeBoundingBox();geo.computeBoundingSphere();return stride;
}
