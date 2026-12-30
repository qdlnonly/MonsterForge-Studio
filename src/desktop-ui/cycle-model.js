// The loop lives on the mix timeline. A shorter layer keeps its own start and end.
const cycleShapes={
 gesture:'Мой жест',hum:'Ровный гул',breath:'Дыхание',pulse:'Двойной рык'
};
function shapePoints(name){
 const shapes={
  hum:[[0,.69,.43],[.14,.72,.44],[.28,.73,.47],[.46,.69,.5],[.63,.67,.47],[.79,.65,.42],[.91,.67,.41],[1,.69,.43]],
  breath:[[0,.36,.25],[.1,.4,.29],[.22,.58,.44],[.38,.79,.64],[.48,.81,.72],[.58,.74,.69],[.76,.49,.43],[.9,.38,.28],[1,.36,.25]],
  pulse:[[0,.51,.28],[.1,.58,.36],[.18,.87,.66],[.25,.84,.72],[.39,.55,.37],[.49,.62,.44],[.58,.98,.89],[.67,.88,.84],[.81,.61,.42],[.93,.52,.29],[1,.51,.28]]
 };
 return shapes[name]
}
function cycleSource(l){
 const shape=l.cycleShape||'gesture';
 return shape==='gesture'?l.path:l.cycleEdits?.[shape]||shapePoints(shape)
}
function sourceGesture(l,plan=loopPlan()){
 return plan.enabled&&l.live?cycleSource(l):l.path
}
function spansCycle(l,plan){
 return plan.enabled&&Math.round(l.offset*sr)===0&&Math.round(l.duration*sr)===plan.frames
}
function loopPlan(layers=doc.layers,enabled=doc.seam,settings=doc){
 let heard=layers.filter(l=>!l.mute&&l.level>0), list=heard.length?heard:layers;
 const frames=Math.max(...list.map(l=>Math.round(l.offset*sr)+Math.round(l.duration*sr)));
 const sec=frames/sr,cap=Math.min(2000,Math.floor(450*sec));
 let plan={enabled,frames,sec,cap,ms:0,ratio:0,continuous:0};
 if(!enabled)return plan;
 let risk=.10;
 for(const l of heard){
  if(!spansCycle(l,plan))continue;
  plan.continuous++;
  if(!l.live){risk=Math.max(.56,risk);continue}
  const a=cycleSource(l);
  const delta=(x,y)=>Math.max(Math.abs(x[0]-y[0]),Math.abs(x[1]-y[1]));
  const first=a[0].slice(1),last=a.at(-1).slice(1);
  // Inspect neighbours too. A short existing return can hide a large jump.
  let edge=delta(first,last);
  for(const u of [.035,.075,.13]){
   const left=atPath(a,1-u),right=atPath(a,u);
   edge=Math.max(edge,delta(left,right)*.82,delta(first,right)*.8,delta(last,left)*.8)
  }
  risk=Math.max(risk,edge,Math.abs(l.bend[8]-l.bend[0])/18,Math.abs(l.amp[8]-l.amp[0])/120,l.mix*.006)
 }
 if(!plan.continuous)risk=.6;
 const width=110+Math.min(1.55,sec)*75+clamp(risk,0,1)*Math.min(1020,sec*360);
 plan.ms=clamp(settings.seamAuto!==false?Math.round(width/5)*5:settings.seamMs,20,cap);
 plan.ratio=plan.ms/(sec*1000);
 return plan
}
function seamPivot(path,h){
 const begin=path[0].slice(1),end=path.at(-1).slice(1);
 const nearA=atPath(path,h*.43),nearB=atPath(path,1-h*.43);
 return begin.map((x,k)=>x===end[k]?x:(x+end[k])*.28+(nearA[k]+nearB[k])*.22)
}
function controlPath(l,plan=loopPlan()){
 if(!spansCycle(l,plan))return sourceGesture(l,plan).map(row=>row.slice());
 const a=cycleSource(l),mid=seamPivot(a,plan.ratio*.5);
 return [[0,...mid],...a.slice(1,-1).map(row=>row.slice()),[1,...mid]]
}
// The two halves converge on the same value and tangent. Keep every knot
// outside the transition and fade out the influence of raw jumps at the seam.
function blendPath(a,ratio){
 const h=ratio*.5,mid=seamPivot(a,h),left=atPath(a,1-h),right=atPath(a,h);
 const slope=mid.map((v,k)=>{
  let x=v-left[k],y=right[k]-v;
  const cap=Math.min(v,1-v);return x*y<=0?0:clamp(2*x*y/(x+y),-cap,cap)
 });
 const extra=Math.max(16,Math.ceil(56*ratio));
 const times=new Set(a.map(p=>p[0]));
 for(let i=0;i<=extra;i++){let t=h*i/extra;times.add(t);times.add(1-t)}
 return [...times].sort((a,b)=>a-b).map(t=>{
  const v=atPath(a,t),z=(t>.5?t-1:t)/h,x=Math.abs(z);
  if(x>=1)return [t,...v];
  const w=x*x*x*(10+x*(6*x-15));
  const b=mid.map((m,k)=>m+z*slope[k]);
  return [t,clamp(b[0]+w*(v[0]-b[0]),0,1),clamp(b[1]+w*(v[1]-b[1]),0,1)]
 })
}
function linkedPath(l,seam,plan=loopPlan(doc.layers,seam)){
 return seam&&spansCycle(l,plan)?blendPath(cycleSource(l),plan.ratio):sourceGesture(l,plan)
}
// Nine independent contour knots are interpolated with zero slope at each
// knot by the voice. Join their ends before pitch and level are evaluated.
function closeContour(a,ratio){
 const b=a.slice(),w=ratio*4,mid=(a[0]+a[8])*.5;
 b[0]=b[8]=mid;
 if(w>1){
  const t=1/w,q=t*t*(3-2*t);
  for(const k of [1,7])b[k]=mid+(a[k]-mid)*q
 }
 return b
}
function loopColor(x,l,ms){
 if(!(l.pack||l.shell||l.sub||l.fang))return x;
 // Give delay lines and resonators real history at sample zero.
 const pad=Math.min(x.length,4800),padded=new Float32Array(x.length+2*pad);
 padded.set(x.subarray(x.length-pad));padded.set(x,pad);padded.set(x.subarray(0,pad),x.length+pad);
 const wet=colorVoice(padded,l,true).slice(pad,pad+x.length);
 return Seam.blend(wet,ms)
}
