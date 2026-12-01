// 描画命令を減らす: 動かない部品を材質ごとに1つの形へまとめる
// owner の下の部品を owner 基準の位置に焼き込み、同じ材質どうしを結合する
// userData.dynamic のついた物(動く車輪・ロッド)とその子、材質が複数の物、インスタンスはそのまま残す
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 鏡写し(負の拡大)で焼き込むと面の向きが裏返るので、三角形の頂点順を入れ替える
function flipWinding(g) {
  for (const a of Object.values(g.attributes)) {
    const s = a.itemSize, arr = a.array;
    for (let t = 0; t < a.count; t += 3) for (let k = 0; k < s; k++) {
      const i1 = (t + 1) * s + k, i2 = (t + 2) * s + k, tmp = arr[i1]; arr[i1] = arr[i2]; arr[i2] = tmp;
    }
  }
}

export function bakeMerge(owner, { castShadow = true, receiveShadow = true } = {}) {
  owner.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(owner.matrixWorld).invert();
  const buckets = new Map(), remove = [], m = new THREE.Matrix4();
  owner.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.userData.keep) return;
    for (let p = o; p && p !== owner; p = p.parent) if (p.userData.dynamic) return;
    m.multiplyMatrices(inv, o.matrixWorld);
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.morphAttributes = {}; g.clearGroups();
    g.applyMatrix4(m);
    if (m.determinant() < 0) flipWinding(g);
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g); remove.push(o);
  });
  // 先に結合を試し、すべて成功したときだけ置き換える(失敗したら元のまま=表示は崩れない)
  const merged = [];
  try {
    for (const [mat, list] of buckets) {
      const g = mergeGeometries(list, false);
      if (!g) throw new Error('結合できない形があります: ' + (mat.name || ''));
      g.computeBoundingSphere(); merged.push([mat, g]);
    }
  } catch (e) {
    console.warn('まとめ処理を中止しました(部品は個別のまま描きます)', e);
    for (const list of buckets.values()) list.forEach((x) => x.dispose());
    for (const [, g] of merged) g.dispose();
    return { removed: 0, added: 0, error: String(e) };
  }
  for (const list of buckets.values()) list.forEach((x) => x.dispose());
  for (const o of remove) o.parent.remove(o);
  let n = 0;
  for (const [mat, g] of merged) {
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'merged_' + (mat.name || n);
    mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow; owner.add(mesh); n++;
  }
  return { removed: remove.length, added: n };
}
