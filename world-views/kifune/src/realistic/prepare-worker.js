self.onmessage=()=>{
  const n = 64, out = new Uint8Array(n * n * n), acc = new Float32Array(n * n * n); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, sm = t => t * t * (3 - 2 * t);
  for (const [c, a] of [[8, .5], [16, .28], [32, .15], [64, .07]]) {
    const g = Float32Array.from({ length: c * c * c }, rnd), at = (x, y, z) => g[(z % c) * c * c + (y % c) * c + x % c], s = c / n;
    for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const X = x * s, Y = y * s, Z = z * s, x0 = X | 0, y0 = Y | 0, z0 = Z | 0, u = sm(X - x0), v = sm(Y - y0), w = sm(Z - z0), L = (p, q, t) => p + (q - p) * t;
      acc[i] += a * L(L(L(at(x0, y0, z0), at(x0 + 1, y0, z0), u), L(at(x0, y0 + 1, z0), at(x0 + 1, y0 + 1, z0), u), v), L(L(at(x0, y0, z0 + 1), at(x0 + 1, y0, z0 + 1), u), L(at(x0, y0 + 1, z0 + 1), at(x0 + 1, y0 + 1, z0 + 1), u), v), w);
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = acc[i] * 255;
  self.postMessage({n,out},[out.buffer]);
};
