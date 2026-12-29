// 接地影: タイヤが路面に触れる所のすぐ下に、小さく濃い影を敷く(太陽の影だけだと浮いて見えるため)。全車共通。
import * as THREE from 'three';
export function makeContact(cfg) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), im = x.createImageData(64, 64);
  for (let i = 0; i < 4096; i++) { const r = Math.hypot(i % 64 - 31.5, (i >> 6) - 31.5) / 31.5, k = Math.max(0, 1 - r); im.data[i * 4 + 3] = 255 * k * k * (3 - 2 * k); }
  x.putImageData(im, 0, 0); const map = new THREE.CanvasTexture(c), geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), group = new THREE.Group(); group.name = 'contact';
  const add = ({ size, opacity }) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: '#000', transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.scale.set(size[0], 1, size[1]); m.position.y = cfg.lift; m.renderOrder = 1; group.add(m); return m; };
  const front = add(cfg.tyre), twin = add(cfg.tyre), rear = add(cfg.tyre), under = add(cfg.body), p = new THREE.Vector3();
  return { group, fit(bike) { const at = (o) => { let z = 0; for (; o && o !== bike.object; o = o.parent) { p.set(0, 0, z).applyQuaternion(o.quaternion).add(o.position); z = p.z; } return z; }; const t = (bike.rig?.track ?? 0) / 2; front.position.z = twin.position.z = at(bike.front); front.position.x = -t; twin.position.x = t; twin.visible = t > 0; rear.position.z = at(bike.rear); under.position.z = (front.position.z + rear.position.z) / 2; } };
}
