/** Inject V9 material and refractive convergence approximations into Three.js PBR. */
export function attachOptics(mat,plant=false,fish=false,{uTime,uCaustic,uDay,uWaterTint={value:{x:.034,y:.12,z:.10}}}){
  const stripe=fish&&/Tetra.*scale|Tetra.*structural/i.test(mat.name);
  const foliage=/leaf optical tissue|leaf tissue/i.test(mat.name);
  const transmission=/Vallisneria/i.test(mat.name)?.34:/Java fern|Rotala|Cryptocoryne/i.test(mat.name)?.28:/Monte Carlo/i.test(mat.name)?.19:.13;
  mat.onBeforeCompile=sh=>{
   sh.uniforms.uTime=uTime;sh.uniforms.uCaustic=uCaustic;sh.uniforms.uDay=uDay;sh.uniforms.uWaterTint=uWaterTint;
   sh.vertexShader='uniform float uTime; varying vec3 vAquariumWorld;\n'+sh.vertexShader;
   if(plant)sh.vertexShader=sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
     float bend=pow(max(position.y,0.0),1.5)*0.018;
     transformed.x+=sin(uTime*0.7+position.x*0.7+position.z*0.3)*bend;
     transformed.z+=cos(uTime*0.5+position.x)*bend*0.55;`);
   if(fish)sh.vertexShader='attribute vec2 aSwim;\n'+sh.vertexShader;
   if(fish)sh.vertexShader=sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
     float tailWeight=smoothstep(-.22,.84,position.x);
     transformed.z+=sin(aSwim.x-position.x*7.0)*tailWeight*tailWeight*(.055+.11*min(aSwim.y,1.4));
     transformed.y+=sin(aSwim.x*.53-position.x*3.0)*tailWeight*.009;`);
   sh.vertexShader=sh.vertexShader.replace('#include <project_vertex>',`vec4 aq=vec4(transformed,1.0);
     #ifdef USE_INSTANCING
     aq=instanceMatrix*aq;
     #endif
     vAquariumWorld=(modelMatrix*aq).xyz;
     #include <project_vertex>`);
   sh.fragmentShader='uniform float uTime;uniform float uCaustic;uniform float uDay;uniform vec3 uWaterTint;varying vec3 vAquariumWorld;\n'+sh.fragmentShader;
   if(stripe)sh.fragmentShader=sh.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
     float stripeMask=smoothstep(.13,.57,diffuseColor.b-diffuseColor.r);
     float aqFacing=1.0-max(0.0,dot(normal,normalize(vViewPosition)));
     vec3 aqCyan=mix(vec3(.016,.49,.61),vec3(.012,.27,.66),smoothstep(.20,.82,aqFacing));
     vec3 aqViolet=mix(vec3(.025,.035,.24),vec3(.13,.045,.47),aqFacing);
     diffuseColor.rgb=mix(diffuseColor.rgb,mix(aqViolet,aqCyan,uDay),stripeMask);
     roughnessFactor=mix(roughnessFactor,.19,stripeMask);
     metalnessFactor=mix(metalnessFactor,.58,stripeMask);`);
   sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
     // Shallow-water ray convergence from a sum of travelling sine waves.
     // J = I + (1-1/n)*depth*Hessian(surface); inverse determinant approximates flux.
     vec2 p=vAquariumWorld.xz;
     float aqDepth=max(0.,5.4-vAquariumWorld.y);
     vec2 k1=vec2(2.3,.8),k2=vec2(-1.4,2.1),k3=vec2(3.1,-1.8);
     float w1=-.071*sin(dot(k1,p)+uTime*.92);
     float w2=-.065*sin(dot(k2,p)-uTime*.73);
     float w3=-.028*sin(dot(k3,p)+uTime*1.17);
     float hxx=w1*k1.x*k1.x+w2*k2.x*k2.x+w3*k3.x*k3.x;
     float hyy=w1*k1.y*k1.y+w2*k2.y*k2.y+w3*k3.y*k3.y;
     float hxy=w1*k1.x*k1.y+w2*k2.x*k2.y+w3*k3.x*k3.y;
     float d=.2498*aqDepth;
     float detJ=(1.+d*hxx)*(1.+d*hyy)-d*d*hxy*hxy;
     float focus=clamp(1./max(abs(detJ),.38)-1.,0.,1.5);
     float caustic=focus*uCaustic*exp(-aqDepth*.12);
     float up=max(0.0,dot(normal,normalize(mat3(viewMatrix)*vec3(0.,1.,0.))));
     ${foliage?`#if NUM_DIR_LIGHTS > 0
     float backlit=max(0.0,-dot(normal,directionalLights[0].direction));
     outgoingLight+=diffuseColor.rgb * vec3(.82,1.0,.54) * directionalLights[0].color*backlit*${transmission.toFixed(2)};
     #endif`:''}
     // Depth attenuation (illumination path) and camera-path attenuation
     // are distinct from veiling/backscatter. Coefficients are calibrated
     // artistic inverse scene units; not measured water parameters.
     outgoingLight*=exp(-vec3(.023,.010,.007)*aqDepth)*(1.0+caustic*up);
     float opticalDistance=length(vAquariumWorld-cameraPosition);
     vec3 directT=exp(-vec3(.021,.010,.008)*opticalDistance);
     vec3 veilingT=exp(-vec3(.012,.023,.020)*opticalDistance);
     outgoingLight=outgoingLight*directT+uWaterTint*(1.0-veilingT);
     #include <opaque_fragment>`);

  };
  mat.customProgramCacheKey=()=>`aquascape-v9-${plant}-${fish}-${stripe}-${foliage}-${transmission}`;
}
