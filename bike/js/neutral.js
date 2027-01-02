// 黒い部品が空の青に染まって紺色に見えないよう、映り込みと空の光の色みだけを抑える(明るさは変えない)
export function neutral(m, keep, dim = 1) {      // dim = 映り込みの強さ。つやのある黒が灰色に浮くときだけ下げる。色ごとに変えるときは { value } を渡す
  const base = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => {
    base.call(m, s, r); const live = typeof dim === 'object'; if (live) { s.uniforms.uDim = dim; s.fragmentShader = `uniform float uDim;\n${s.fragmentShader}`; } const lum = (v) => `${v} = mix(vec3(dot(${v}, vec3(.30, .59, .11))), ${v}, ${keep});`;
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#if defined(RE_IndirectDiffuse)
      ${lum('irradiance')} ${lum('iblIrradiance')}
      #endif
      #if defined(RE_IndirectSpecular)
      ${lum('radiance')} ${live ? 'radiance *= uDim;' : dim === 1 ? '' : `radiance *= ${dim.toFixed(2)};`}
      #endif
      #include <lights_fragment_end>`);
  };
  m.customProgramCacheKey = () => `${key}-neutral-${keep}-${typeof dim === 'object' ? 'live' : dim}`;
}
// 車体のすべての材質に。磨いた金属は景色が映るので、色みを半分残す
export const neutralAll = (mats) => { for (const [k, x] of Object.entries(mats)) neutral(x, /^(chrome|mirror|ecov)$/.test(k) ? .5 : .1); };
