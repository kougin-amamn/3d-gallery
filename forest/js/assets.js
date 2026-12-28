// Blender から書き出したデータ(assets/scene.bin と scene.json)を読み、three の形にする
import * as THREE from 'three';
const T = { u16: Uint16Array, i16: Int16Array, u8: Uint8Array, i8: Int8Array, u32: Uint32Array, f32: Float32Array };
export async function loadAssets(onProgress) {
  const M = await (await fetch('./assets/scene.json')).json();
  const res = await fetch('./assets/scene.bin'); if (!res.ok) throw new Error(`assets/scene.bin を読めませんでした (${res.status})`);
  const total = 2.4e6, rd = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(Math.min(got / total, 1)); }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  const arr = (n) => { const a = M.arrays[n]; return new T[a.t](buf.buffer, a.o, a.n); };
  const spread = (n, lo, hi) => { const a = arr(n), k = lo.length, r = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { const c = i % k; r[i] = lo[c] + a[i] / 65535 * (hi[c] - lo[c]); } return r; };
  function mesh(name) {
    const m = M.meshes[name], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(spread(name + '.p', m.lo, m.hi), 3));
    const n = arr(name + '.n'), nf = new Float32Array(n.length); for (let i = 0; i < n.length; i++) nf[i] = n[i] / 127;
    g.setAttribute('normal', new THREE.BufferAttribute(nf, 3)); g.setAttribute('uv', new THREE.BufferAttribute(spread(name + '.uv', m.ul, m.uh), 2));
    g.setAttribute('aX', new THREE.BufferAttribute(arr(name + '.a').slice(), 4, true)); g.setIndex(new THREE.BufferAttribute(arr(name + '.i').slice(), 1)); return g;
  }
  // 株の配置: 種類(形)ごとに [{ geo, P, Q, E, n }]
  function instances(k) {
    const m = M.inst[k], P = spread(k + '.ip', m.lo, m.hi), Q = arr(k + '.iq'), E = arr(k + '.ie'), out = []; let s = 0;
    m.cnt.forEach((n, j) => {
      const p = new Float32Array(n * 4), q = new Float32Array(n * 4), e = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { const a = s + i; for (let c = 0; c < 3; c++) p[i * 4 + c] = P[a * 3 + c]; p[i * 4 + 3] = E[a * 4] / 255 * m.sm; for (let c = 0; c < 4; c++) { q[i * 4 + c] = Q[a * 4 + c] / 32767; e[i * 4 + c] = E[a * 4 + c] / 255; } }
      s += n; out.push({ geo: mesh(k + j), P: p, Q: q, E: e, n });
    });
    return out;
  }
  const lanes = { P: spread('lanes.p', ...M.laneBox), info: M.lanes, N: 64 };
  return { M, mesh, instances, lanes };
}
export async function loadTex(file, { srgb = false, repeat = false } = {}) {
  const t = await new THREE.TextureLoader().loadAsync('./assets/' + file);
  t.colorSpace = THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;   // 色は光の計算の中で線形に直す
}
