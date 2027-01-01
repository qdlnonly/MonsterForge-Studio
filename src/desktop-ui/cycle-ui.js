// Touch only the repeat control we turned on. A subsequent manual L wins.
let previousCycle=false, priorRepeat=null, seamDrag=null, widthTimer=0, joinPreviewRAF=0;
function repeatUI(value){
 looping=value;$('#loop').classList.toggle('on',looping);$('#loop').ariaPressed=looping
}
function matchRepeat(){
 if(previousCycle===doc.seam)return;
 if(doc.seam){priorRepeat=looping;repeatUI(true)}
 else if(priorRepeat!==null){repeatUI(priorRepeat);priorRepeat=null}
 previousCycle=doc.seam
}
function cycleToggle(){
 if(!doc.seam)page='cycle';
 edit(()=>doc.seam=!doc.seam)
}
function shapeLabel(l){
 return doc.seam&&l.live&&l.cycleShape!=='gesture'?(l.source?{hum:'Ровно',breath:'Волна',pulse:'Два пика'}:cycleShapes)[l.cycleShape]:''
}
function selectShape(name){
 if(!active().live)return;
 if(doc.seam&&active().cycleShape===name){if(!voice)start();return}
 edit(l=>{doc.seam=true;l.cycleShape=name;l.mute=false;if(!l.level)l.level=80},!voice)
}
function makeShapeButtons(){
 const icons={gesture:'curve',hum:'signal',breath:'breath',pulse:'growl'};
 $('#loopShapes').innerHTML=Object.entries(cycleShapes).map(([id,label])=>
  '<button data-shape="'+id+'" title="'+(id==='gesture'?'Вернуться к исходному движению слоя':'Попробовать форму без изменения исходного жеста')+'">'+I(icons[id],16)+label+'</button>').join('');
 for(const b of $$('#loopShapes button'))b.onclick=()=>selectShape(b.dataset.shape)
}
function cycleInfo(plan,l){
 const help=$('#joinHint'),button=$('#joinAction');
 function say(msg,label,fn){
  help.textContent=msg;help.title=msg;button.hidden=!label;
  button.textContent=label||'';button.onclick=fn||null
 }
 if(!doc.seam)return say('Замкни текущий звук или выбери готовую форму. Исходный жест сохранится.','Замкнуть',cycleToggle);
 if(l.mute||!l.level)return say('Слой не слышен. Сейчас показан стык остальных слоёв.','Включить слой',()=>edit(a=>{a.mute=false;if(!a.level)a.level=80}));
 if(!spansCycle(l,plan)){
  if(plan.sec>6)return say('Этот слой короче микса. Для непрерывного звука выбери цикл до 6 с.','Слои',openTracks);
  return say('Слой не покрывает весь цикл. Можно растянуть его без изменения высоты.','На весь цикл',()=>edit(a=>{a.offset=0;duration(a,plan.sec)}))
 }
 if(l.fi||l.fo)return say('На краю слоя есть затухание. Оно может создавать пульсацию.','Убрать фейды',()=>edit(a=>a.fi=a.fo=0));
 if(!l.live)return say('Сглаживается готовый звук. Для выбора формы включи живой голос.','Живой голос',()=>edit(a=>a.live=true));
 if(!l.amp[0]&&!l.amp.at(-1))return say('На стыке громкость опущена до нуля. Проверь «Интонацию».','Громкость',()=>{openLab();lab.tab=2;labTab()});
 if(l.cycleShape==='gesture'&&controlPath(l,plan)[0][1]<.16)return say('На стыке низкое значение первой оси. Подними край кривой или попробуй «Ровный гул».','Кривые',()=>tabPage('motion'));
 if(l.mix>=90)return say('Преобладает запись. Её собственный ритм может остаться слышен.','Запись',()=>$('#recordTab').click());
 say('Потяни границы перехода или сравни «До» и «Слушать стык».','Кривые',()=>tabPage('motion'))
}
function drawCycle(){
 matchRepeat();
 const on=doc.seam,plan=loopPlan(doc.layers,true),l=active();
 $('#seamOptions').hidden=!on;$('#seamOptions span').textContent=(doc.seamAuto?'Авто · ':'')+fmt(plan.ms,0)+' мс';
 $('#cycleTab').classList.toggle('enabled',on);
 $('#cycleHelp').hidden=page!=='cycle';$('#gestures').hidden=page==='cycle';
 for(const id of ['#seam','#cycleToggle']){
  const b=$(id);b.classList.toggle('on',on);b.setAttribute('aria-checked',on)
 }
 if(page!=='cycle')return;
 $('#cycleToggle span').textContent=on?'Цикл включён':'Замкнуть звук';
 $('#loopShapes [data-shape=gesture]').title='Вернуться к исходному движению слоя';
 $('#cycle').classList.toggle('inactive',!on);
 for(const id of ['#seamRange','#seamAuto','#joinLeft','#joinRight','#seamTest'])$(id).disabled=!on;
 const allow=l.live;
 for(const b of $$('#loopShapes button')){
  const current=allow&&on&&b.dataset.shape===l.cycleShape;
  const alt={hum:'Ровно',breath:'Волна',pulse:'Два пика'};
  const key=b.dataset.shape;b.lastChild.textContent=l.source&&alt[key]||cycleShapes[key];
  b.classList.toggle('on',current);b.ariaPressed=current;b.disabled=!allow
 }
 paintWidth(plan);cycleInfo(plan,l);
 drawJoin();cyclePosition(position())
}
function paintWidth(plan){
 let r=$('#seamRange'),auto=$('#seamAuto');
 r.max=plan.cap;r.value=plan.ms;rangeStyle(r);
 const text=fmt(plan.ms,0)+' мс';
 $('#seamWidth').textContent=text;r.setAttribute('aria-valuetext',text);
 auto.classList.toggle('on',doc.seamAuto);auto.ariaPressed=doc.seamAuto;
 $('#joinZone').style.width=100*plan.ratio+'%';
 $('#seamOptions span').textContent=(doc.seamAuto?'Авто · ':'')+text;
 for(let b of $$('.joinGrip'))b.title='Потяни для настройки перехода · '+text
}
// Display exactly one period, with its boundary in the middle.
function drawJoin(){
 if(page!=='cycle'||!pcm||lab)return;
 const {c,w,h}=fitCanvas($('#joinGraph'));if(!c||!w||!h)return;
 const y=(h+17)*.5,amp=(h-28)*.48,n=pcm.length;
 c.fillStyle='#c2fbf214';for(let i=1;i<16;i++)c.fillRect(Math.floor(w*i/16),0,1,h);
 c.fillStyle='#a2d8d130';c.fillRect(0,y,w,1);
 let peak=.04;for(const value of pcm)peak=Math.max(peak,Math.abs(value));
 const bars=Math.max(30,Math.floor(w/2.5)),stride=w/bars;
 const profile=[];
 for(let j=0;j<bars;j++){
  const a=Math.floor(n*j/bars),z=Math.floor(n*(j+1)/bars);
  let mx=0,energy=0;
  for(let i=a;i<z;i++){const v=pcm[(i+Math.floor(n/2))%n];mx=Math.max(mx,Math.abs(v));energy+=v*v}
  const hh=Math.max(.6,amp*mx/peak);
  c.fillStyle=j<bars/2?'#8ce2bfaa':'#ffb880b0';
  c.fillRect(j*stride,y-hh,Math.max(1.2,stride*.68),2*hh);
  profile.push(energy/Math.max(1,z-a))
 }
 // Smoothed energy follows the real PCM and remains continuous at the joint.
 const r=clamp(Math.round(.018*sr/n*bars),2,18);
 for(const sign of [-1,1]){
  c.beginPath();
  for(let j=0;j<bars;j++){
   let f=0;for(let k=-r;k<=r;k++)f+=(r+1-Math.abs(k))*profile[(j+k+bars)%bars];
   c.lineTo((j+.5)*stride,y+sign*Math.min(amp,amp*1.65*Math.sqrt(f)/(r+1)/peak))
  }
  c.lineWidth=1.3;c.strokeStyle='#e2f5ea9c';c.stroke()
 }
}
function cyclePosition(t){
 if(page!=='cycle'||!pcm||lab)return;
 let head=$('#joinMark'),x=null;
 if(one?.seamWindow){
  const elapsed=ctx.currentTime-one.now;
  x=.5+(elapsed-one.seamWindow)/(pcm.length/sr)
 }else if(voice||paused)x=(.5+t*sr/pcm.length)%1;
 head.hidden=x===null;if(x!==null)head.style.left=100*clamp(x,0,1)+'%'
}
function auditionJoin(before){
 const b=$(before?'#seamBefore':'#seamTest');
 if(one?.button===b){release();cyclePosition(position());return}
 const plan=loopPlan();
 // The reference uses the same creature, gesture, duration and levels.
 const a=before?mix(doc.layers.map(l=>plan.enabled&&l.live?{...l,path:cycleSource(l)}:l),false).subarray(0,plan.frames):mix(doc.layers);
 const side=Math.min(Math.floor(a.length/2),Math.round(sr*Math.max(.58,plan.ms/2000+.21)));
 const clip=new Float32Array(2*side);clip.set(a.subarray(a.length-side));clip.set(a.subarray(0,side),side);
 for(let i=0;i<240;i++){const k=i/240;clip[i]*=k;clip[clip.length-i-1]*=k}
 preview(clip,b);if(!one)return;
 one.seamWindow=side/sr;
 cancelAnimationFrame(joinPreviewRAF);
 const tick=()=>{cyclePosition(position());if(one?.seamWindow)joinPreviewRAF=requestAnimationFrame(tick)};
 tick()
}
function adjustWidth(ms){
 if(!doc.seam)return;
 const v=clamp(Math.round(ms),20,loopPlan().cap);
 if(!doc.seamAuto&&v===doc.seamMs)return;
 if(one)release();begin();doc.seamAuto=false;doc.seamMs=v;
 paintWidth(loopPlan());clearTimeout(widthTimer);
 // Let the old period continue playing while the pointer is in motion.
 widthTimer=setTimeout(()=>{if(transaction){syncSound();drawTracks()}},100)
}
function widthEnd(cancel=false){
 clearTimeout(widthTimer);
 if(!transaction)return;
 if(cancel){doc=transaction;transaction=null}else commit();
 refresh()
}
function gripStart(e){
 if(!doc.seam||e.button!==0||seamDrag)return;
 const b=e.currentTarget,rect=$('#joinView').getBoundingClientRect(),p=loopPlan();
 e.preventDefault();b.setPointerCapture(e.pointerId);
 seamDrag={id:e.pointerId,x:e.clientX,ms:p.ms,k:(b.id==='joinLeft'?-1:1)*p.sec*2000/rect.width}
}
function endGrip(e,cancel=false){
 if(!seamDrag||e.pointerId!==seamDrag.id)return;
 seamDrag=null;widthEnd(cancel)
}
function installCycle(){
 makeShapeButtons();
 $('#cycleTab').onclick=()=>tabPage('cycle');
 $('#seam').onclick=$('#cycleToggle').onclick=cycleToggle;
 $('#seamOptions').onclick=()=>tabPage('cycle');
 $('#seamAuto').onclick=()=>edit(()=>doc.seamAuto=!doc.seamAuto);
 $('#seamRange').oninput=e=>adjustWidth(+e.target.value);
 $('#seamRange').onchange=()=>widthEnd();
 $('#seamRange').onblur=()=>{if(transaction&&!seamDrag)widthEnd()};
 $('#seamTest').onclick=()=>auditionJoin(false);
 $('#seamBefore').onclick=()=>auditionJoin(true);
 for(const b of $$('.joinGrip')){
  b.onpointerdown=gripStart;
  b.onpointermove=e=>{if(seamDrag?.id===e.pointerId)adjustWidth(seamDrag.ms+(e.clientX-seamDrag.x)*seamDrag.k)};
  b.onpointerup=b.onlostpointercapture=e=>endGrip(e);
  b.onpointercancel=e=>endGrip(e,true);
  b.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();adjustWidth(loopPlan().ms+(e.key==='ArrowRight'?1:-1)*(b.id==='joinLeft'?-1:1)*(e.shiftKey?50:5));widthEnd()
  }
 }
 new ResizeObserver(drawJoin).observe($('#joinView'))
}
