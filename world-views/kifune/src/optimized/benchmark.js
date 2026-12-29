import { percentile } from './policy.js';
const $=id=>document.getElementById(id);
const engine=new URLSearchParams(location.search).get('engine')==='legacy'?'legacy':'optimized';
const names=['石段','鳥居','門','境内','拝殿','本殿','俯瞰','龍船閣'];
const key='kifune-benchmark-v1-'+engine, otherKey='kifune-benchmark-v1-'+(engine==='legacy'?'optimized':'legacy');
const start=performance.now(), navigation=performance.getEntriesByType('navigation')[0]?.startTime||0;
let readyTime=null, results=null, running=false;
$('engine-name').textContent=engine==='legacy'?'従来版（元の実装）':'改善版（実験用）';
function read(k){try{return JSON.parse(localStorage.getItem(k));}catch{return null;}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{}}
function show(r){
  if(!r)return;
  const o=read(otherKey), lines=[r.engine+' / '+r.width+'×'+r.height+' / DPR '+r.deviceDpr,
    '準備完了 '+(r.readyMs/1000).toFixed(2)+' 秒',...r.views.map(v=>v.name+' '+v.fps.toFixed(1)+' FPS / p95 '+v.p95.toFixed(1)+'ms / '+v.calls+' calls / '+Math.round(v.triangles/10000)+'万 tris / DPR '+v.dpr.toFixed(2))];
  if(o&&o.width===r.width&&o.height===r.height&&o.deviceDpr===r.deviceDpr){
    lines.push('同端末・同画面サイズで保存された比較結果（自動設定）');
    for(const v of r.views){const old=o.views.find(x=>x.name===v.name);if(!old)continue;const a=engine==='optimized'?v:old,b=engine==='optimized'?old:v;lines.push(v.name+' '+b.fps.toFixed(1)+' → '+a.fps.toFixed(1)+' FPS');}
  } else if(o)lines.push('比較データの画面サイズ/DPRが異なります。');
  $('bench-result').textContent=lines.join('\n');$('bench-copy').disabled=false;
}
try{await import(engine==='legacy'?'../main.js':'./main.js');}catch(e){$('wait').hidden=false;$('say').textContent='WebGL初期化に失敗しました: '+e.message;$('bench-result').textContent=e.message;}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const frame=()=>new Promise(r=>requestAnimationFrame(r));
const until=async()=>{for(let i=0;i<240;i++){if(window.kifune?.ready)return true;await wait(250);}return false;};
const T=window.kifune;
if(T?.renderer&&await until()){
  readyTime=Math.round(performance.now()-navigation);$('bench-run').disabled=false;$('bench-result').textContent='準備完了。テストを開始できます。';results=read(key);if(results)show(results);
  $('bench-run').onclick=async()=>{
    if(running)return;running=true;$('bench-run').disabled=true;$('bench-copy').disabled=true;
    const prev=T.getQuality?.().mode||'自動',prevContinuous=T.continuous;let views=[];
    try{
      T.continuous=true;T.benchmarking=false;await T.time('昼');
      // Use original and optimized automatic policies; log resolution to expose visual trade-offs.
      if(engine==='legacy')delete T.cap;
      T.quality('自動');
      for(const name of names){
        if(document.hidden)throw Error('画面が非表示になりました');
        T.look(name);$('bench-result').textContent=name+'：ウォームアップ中 ('+(views.length+1)+'/8)';
        await wait(2500);let ts=[],calls=[],tri=[],dprs=[], quality=[];
        $('bench-result').textContent=name+'：計測中 ('+(views.length+1)+'/8)';
        let first=await frame(),last=first;
        while(last-first<3000){const n=await frame();if(document.hidden)throw Error('画面が非表示になりました');if(n>last){ts.push(n-last);calls.push(T.renderer.info.render.calls);tri.push(T.renderer.info.render.triangles);dprs.push(T.renderer.getPixelRatio());quality.push(T.getQuality?.()||{cap:T.cap??null,shown:T.plants?.shown||null});}last=n;}
        if(!ts.length)throw Error('フレームが計測できません');
        const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
        views.push({name,fps:1000/avg(ts),p95:percentile(ts,.95),calls:Math.round(avg(calls)),triangles:Math.round(avg(tri)),dpr:avg(dprs),quality:quality.at(-1)});
      }
      results={engine,width:innerWidth,height:innerHeight,deviceDpr:devicePixelRatio,readyMs:readyTime,stageTimings:T.timings||null,views,date:new Date().toISOString()};save(key,results);show(results);
    }catch(e){$('bench-result').textContent='計測中断: '+e.message;}finally{T.continuous=prevContinuous;T.benchmarking=false;T.quality(prev);running=false;$('bench-run').disabled=false;}
  };
  $('bench-copy').onclick=async()=>{if(!results)return;try{await navigator.clipboard.writeText(JSON.stringify({current:results,comparison:read(otherKey)},null,2));$('bench-result').textContent+='\nコピーしました。';}catch{ $('bench-result').textContent=JSON.stringify(results,null,2); }};
}else{$('bench-result').textContent='描画準備が完了しませんでした。';}
