// Pure policies: no Three.js dependency, deterministic and unit-testable.
export const PIXEL_RATIOS = [.55, .75, 1, 1.25, 1.6];
export const LOD_SCALE = [1.7, 1.3, 1, .8, .6];
export const PROFILES = { '軽い': {res:1,lod:1}, '標準':{res:2,lod:2}, 'きれい':{res:4,lod:4} };
export function adapt(state, ms, target=30) {
  const budget=1000/target, slow=ms>budget*1.12, fast=ms<budget*.76;
  const next={...state, bad:slow?state.bad+1:0, good:fast?state.good+1:0};
  if(next.bad>=2) {
    if(next.res>1) next.res--;
    else if(next.lod>0) next.lod--;
    else if(next.res>0) next.res--;
    next.bad=0; next.good=0;
  } else if(next.good>=4) {
    if(next.lod<3) next.lod++;
    else if(next.res<3) next.res++;
    next.good=0; next.bad=0;
  }
  return next;
}
export function pixels(radius, depth, focal) {
  if(depth <= radius) return Infinity;
  return 2*radius*focal/depth;
}
// 15% hysteresis: maintains previous representation around thresholds.
export function treeLOD(px, level, previous=-1) {
  const s=LOD_SCALE[level], bounds=[300*s,75*s];
  if(previous===0 && px>=bounds[0]*.85) return 0;
  if(previous===1 && px<bounds[0]*1.15 && px>=bounds[1]*.85) return 1;
  if(previous===2 && px<bounds[1]*1.15) return 2;
  return px>=bounds[0]?0:px>=bounds[1]?1:2;
}
export function percentile(values,p) {
  if(!values.length) return null;
  const sorted=[...values].sort((a,b)=>a-b);
  return sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)];
}
