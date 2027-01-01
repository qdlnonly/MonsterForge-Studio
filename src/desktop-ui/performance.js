Object.assign(glyphs,{
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 curve:'M2 19C14 19 10 5 22 5M3 16v6m18-20v6M10 12a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
 paste:'M8 5H5v16h14V5h-3M8 3h8v4H8zM9 12h6m-6 4h4',
 signal:'M2 10v4m4-8v12m4-15v18m4-14v10m4-12v14m4-10v6',
 mouse:'M5 10a7 7 0 1 1 14 0v5a7 7 0 1 1-14 0zm7-7v8m-7 0h14'
});
let page='pad',takeView=false,pathClip=null,stroke=null,liveNode=null,liveReady=null,sendLive=null,monitor=null;
const pad=$('#pad');
function showPicker(open){
 $('#picker').hidden=!open;
 for(let el of $$('body>header,#workbench,footer'))el.inert=open;
 if(open){$('#q').focus();$('#shelf .selected')?.scrollIntoView({block:'nearest'})}
 else $('#browse').focus({preventScroll:true})
}
function drawQuick(){
 if(active().source)return drawSourceQuick(active());
 let p=active().preset, pins=p<24?[0,5,10,14,17,23]:[24,30,32,36,42,45];
 const brief={0:'Титан',1:'Голем',2:'Тролль',3:'Страж',4:'Лев',5:'Волк',6:'Костяной пёс',7:'Гиена',8:'Ящер',9:'Кобра',10:'Дракон',11:'Василиск',12:'Скарабей',13:'Оса',14:'Матка роя',15:'Цикадник',16:'Плакальщица',17:'Дух',18:'Ледяная тень',19:'Рыцарь',20:'Левиафан',21:'Угорь',22:'Охотник',23:'Поющий кит',24:'Орёл',25:'Белая сова',26:'Ворон',27:'Райская птица',28:'Олень',29:'Кабан',30:'Медведь',31:'Древень',32:'Жаба-бык',33:'Тритон',34:'Лягушка',35:'Саламандра',36:'Тираннозавр',37:'Раптор',38:'Длинношей',39:'Птерозавр',40:'Страж',41:'Паровой зверь',42:'Боевой дрон',43:'Заводной паук',44:'Оракул',45:'Змей',46:'Ловец',47:'Звёздный скат'};
 if(!pins.includes(p))pins[(p%24)>>2]=p;
 $('#quick').innerHTML=pins.map(n=>'<button data-p="'+n+'" aria-pressed="'+(p===n)+'" title="Послушать тот же жест · '+names[n]+'">'+face(n)+'<span><b>'+brief[n]+'</b><small>'+({0:'Низкий гул',5:'Дикий вой',10:'Огненный рык',14:'Пульсация',17:'Выдох',23:'Чистый зов'}[n]||traits[n].split(',')[0])+'</small></span></button>').join('');
 for(let b of $$('#quick button'))b.onclick=()=>choose(+b.dataset.p)
}
// A dry, low-latency monitor. The exact length of the take, post FX and
// the layer mix are only known at pointer-up. Never record the microphone.
function LiveMonitor(){
 let synth=null;
 this.message=([kind,l,p,m])=>{
   if(kind==='stop')synth=null;
   if(kind==='start')synth=(l.source?ForgeSources:LiveDSP).create(l,24000);
   if(synth)synth.set(p,m)
 };
 this.fill=buf=>{if(synth)synth.render(buf);else buf.fill(0)}
}
function primeLive(){
 if(liveReady)return liveReady;
 audioReady();
 monitor=ctx.createGain();monitor.gain.value=0;monitor.connect(master);
 return liveReady=(async()=>{
  try{
   const code=$('#liveCode').textContent+'\n;'+LiveMonitor.toString()+'\n'+
    'registerProcessor("monster-live",class extends AudioWorkletProcessor{constructor(){super();this.gen=new LiveMonitor();this.port.onmessage=e=>this.gen.message(e.data)} process(i,o){this.gen.fill(o[0][0]);return true}});';
   await ctx.audioWorklet.addModule('data:text/javascript;charset=utf-8,'+encodeURIComponent(code));
   liveNode=new AudioWorkletNode(ctx,'monster-live',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[1]});
   sendLive=msg=>liveNode.port.postMessage(msg)
  }catch{
   const gen=new LiveMonitor();liveNode=ctx.createScriptProcessor(512,0,1);
   sendLive=msg=>gen.message(msg);liveNode.onaudioprocess=e=>gen.fill(e.outputBuffer.getChannelData(0))
  }
 })()
}
function gesturePoint(e){
 let r=pad.getBoundingClientRect();
 return [clamp(1-(e.clientY-r.top)/r.height,0,1),clamp((e.clientX-r.left)/r.width,0,1)]
}
function elapsed(){return Math.min(6,(performance.now()-stroke.start)/1000)}
function recordPoint(t){
 let rows=stroke.rows,p=stroke.x;
 if(!rows.length||t-rows.at(-1)[0]>=.016)rows.push([t,...p])
}
function moveLive(x){
 if(!stroke)return;
 stroke.x=x;
 if(stroke.armed)sendLive(['move',null,...x]);
 recordPoint(elapsed())
}
function traceFrame(){
 if(!stroke)return;
 let t=elapsed();
 if(stroke.key)moveLive([.32+.65*(1-Math.exp(-t*2.7)),.23+.6*(1-Math.exp(-t*1.6))]);
 else recordPoint(t);
 if(t>=6){endStroke();return}
 $('#meter').style.width=t/6*100+'%';
 const axes=axisNames(stroke.layer);
 $('#readout').textContent=axes[0]+' '+fmt(stroke.x[0]*100,0)+' %   ·   '+axes[1]+' '+fmt(stroke.x[1]*100,0)+' %';
 $('#takeState').textContent='Запись  '+fmt(t)+' / 6 с';
 drawPad();stroke.raf=requestAnimationFrame(traceFrame)
}
function startStroke(e){
 if(stroke||page!=='pad'||!active().live||$('#modal').open||!$('#picker').hidden||gesture||transaction)return;
 let key=e.type==='keydown';
 if(!key){if(e.button)return;pad.setPointerCapture(e.pointerId);pad.focus({preventScroll:true})}
 release();commit();let resume=!!voice;pause(true);audioReady();
 let cur=stroke={start:performance.now(),rows:[],key,resume,pointer:e.pointerId,x:key?[.32,.23]:gesturePoint(e),layer:active()};
 recordPoint(0);pad.classList.add('taking');$('#instrument').classList.add('recording');
 primeLive().then(()=>{
  if(cur!==stroke)return;
  monitor.gain.cancelScheduledValues(ctx.currentTime);monitor.gain.setTargetAtTime(.9,ctx.currentTime,.004);
  liveNode.connect(monitor);sendLive(['start',cur.layer,...cur.x]);cur.armed=true
 }).catch(()=>notify('Прослушивание во время записи недоступно. Нажми пробел после жеста.'));
 traceFrame()
}
// Drop redundant samples in both dimensions together. Sharp changes survive
// even when the pointer has been held still for most of a long take.
function simplifyPath(rows){
 let out=[rows[0]];
 function keep(a,b){
  let dist=.012,k=-1,left=rows[a],right=rows[b];
  for(let i=a+1;i<b;i++){
   let f=(rows[i][0]-left[0])/(right[0]-left[0]);
   let d=Math.max(...[1,2].map(n=>Math.abs(rows[i][n]-left[n]-f*(right[n]-left[n]))));
   if(d>dist){k=i;dist=d}
  }
  if(k!==-1){keep(a,k);keep(k,b)}else out.push(right)
 }
 keep(0,rows.length-1);
 if(out.length>320)out=Array.from({length:320},(_,i)=>out[Math.round(i*(out.length-1)/319)]);
 return out
}
function endStroke(cancel=false){
 if(!stroke)return;
 let t=elapsed(),s=stroke;stroke=null;cancelAnimationFrame(s.raf);
 if(!s.key&&pad.hasPointerCapture(s.pointer))pad.releasePointerCapture(s.pointer);
 if(s.armed){
  monitor.gain.setTargetAtTime(0,ctx.currentTime,.004);
  setTimeout(()=>{if(!stroke){sendLive(['stop']);liveNode.disconnect()}},35)
 }
 pad.classList.remove('taking');$('#instrument').classList.remove('recording');$('#meter').style.width='0';$('#readout').textContent='';
 if(cancel||s.layer!==active()||t<Math.min(.12,layerMinimum(s.layer))){drawPerformance();if(s.resume)start();if(!cancel)notify('Удерживай кнопку мыши и веди по полю, чтобы записать жест');return}
 let len=clamp(Math.round(t*100)/100,layerMinimum(s.layer),6);
 const rows=s.rows.filter(row=>row[0]<t-.004).map(([time,p,m])=>[time/t,p,m]);
 rows.push([1,...s.x]);
 edit(l=>{l.cycleShape='gesture';l.path=simplifyPath(rows);l.drawn=true;l.mute=false;duration(l,len)},s.resume||looping);
 notify('Жест записан · '+fmt(len)+' с. Выбери другой источник или открой «Кривые».')
}
function drawPad(at=null){
 if(page!=='pad'||!active().live||pad.hidden)return;
 const el=$('#grid'), d=window.devicePixelRatio||1,w=el.clientWidth,h=el.clientHeight;
 if(!w||!h)return;
 if(el.width!==Math.round(w*d)||el.height!==Math.round(h*d)){el.width=Math.round(w*d);el.height=Math.round(h*d)}
 const c=el.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);
 const l=active(),a=stroke?stroke.rows:linkedPath(l,doc.seam);
 const current=stroke?stroke.x:at===null?null:atPath(a,at);
 let focus=current||atPath(a,.54);
 let x=focus[1]*w,y=(1-focus[0])*h;
 let glow=c.createRadialGradient(x,y,0,x,y,w*.55);glow.addColorStop(0,current?'#309e8470':'#347b7350');glow.addColorStop(1,'#15615800');c.fillStyle=glow;c.fillRect(0,0,w,h);
 for(let i=1;i<24;i++)for(let j=1;j<12;j++){
  c.fillStyle=i%4||j%3?'#aeebdd48':'#ade4d690';
  c.fillRect(Math.floor(w*i/24),Math.floor(h*j/12),1.5,1.5)
 }
 c.strokeStyle='#c1eeea12';c.lineWidth=1;c.beginPath();
 for(let i=1;i<6;i++){c.moveTo(i*w/6,0);c.lineTo(i*w/6,h)}
 for(let j=1;j<4;j++){c.moveTo(0,j*h/4);c.lineTo(w,j*h/4)}c.stroke();
 c.lineCap=c.lineJoin='round';
 const help=!current&&!l.drawn;
 $('#padHelp').hidden=!help;$('#retakeHint').hidden=!!current||!l.drawn;
 const grad=c.createLinearGradient(0,h,w,0);
 grad.addColorStop(0,'#49b796');grad.addColorStop(.58,'#91ffce');grad.addColorStop(1,'#ffb47c');
 c.globalAlpha=help?.22:.88;
 c.strokeStyle=grad;c.lineWidth=2.4;c.shadowColor='#66ffd3';c.shadowBlur=10;c.beginPath();
 for(let i=0;i<a.length;i++){let px=a[i][2]*w,py=(1-a[i][1])*h;if(!i)c.moveTo(px,py);else c.lineTo(px,py)}
 c.stroke();c.shadowBlur=0;
 for(let row of a){c.beginPath();c.arc(row[2]*w,(1-row[1])*h,help?3:2.4,0,Math.PI*2);c.fillStyle='#c3f6de';c.fill()}
 c.globalAlpha=1;
 if(!current&&l.drawn){x=a[0][2]*w;y=(1-a[0][1])*h}
 if(!help){
  c.lineWidth=1;c.strokeStyle='#b8ffe994';c.beginPath();c.arc(x,y,13,0,Math.PI*2);c.stroke();
  c.fillStyle='#cbffed';c.beginPath();c.arc(x,y,6,0,Math.PI*2);c.fill()
 }
}
function performancePosition(t){
 if(stroke||!active().live)return;
 let u=(t-active().offset)/active().duration;
 let at=(voice||paused)&&u>=0&&u<=1?u:null;
 if(page==='pad')drawPad(at);
 if(page==='motion'){let el=$('#motion .motion-playhead');if(el)el.style.left=at===null?'':100*at+'%'}
}
function remapInput(path,base,plan){
 if(!spansCycle(base,plan))return path;
 const controls=controlPath(base,plan),raw=cycleSource(base),out=path.map(p=>p.slice());
 // A drag in the middle must not bake the derived end caps into a recording.
 for(let k=1;k<=2;k++)if(path[0][k]===controls[0][k]&&path.at(-1)[k]===controls.at(-1)[k]){
  out[0][k]=raw[0][k];out.at(-1)[k]=raw.at(-1)[k]
 }
 return out
}
function motionChange(path,phase,original,viewPlan){
 if(!transaction)begin();
 const base=transaction.layers[doc.selected],plan=loopPlan(transaction.layers);
 let result=remapInput(path,original||base,viewPlan||plan),derived=base.cycleShape!=='gesture'&&plan.enabled;
 if(phase==='commit'&&JSON.stringify(sourceGesture(base,plan))===JSON.stringify(result)){
  Object.assign(active(),base);commit();
  syncSound();drawTracks();drawHero();updateHistory();return
 }
 if(derived)active().cycleEdits[base.cycleShape]=result;
 else {active().path=result;active().drawn=true}
 for(let b of $$('#actions button:not([data-mode])'))b.classList.remove('on');
 if(phase==='commit'){
  commit();if(renderFrame){cancelAnimationFrame(renderFrame);renderFrame=0}
  syncSound(!voice);drawTracks();drawCards();takeLabel();drawCycle()
 }else schedule()
}
function takeLabel(){
 let l=active();
 $('#takeState').textContent=!l.live?'Классика':(shapeLabel(l)||performanceName(l))+'  ·  '+fmt(l.duration)+' с';
 $('#takeState').classList.toggle('saved',!!l.drawn)
}
function drawPerformance(){
 let l=active();drawQuick();takeLabel();
 const [y,x]=axisNames(l);
 $('#padTab').innerHTML=I('signal')+(l.source?'Живой звук':'Живой голос');
 $('#pressure').textContent='↑  '+y;
 $('#jaw').textContent=(l.source?x:'Открыть пасть')+'  →';
 $('#padHelp span').textContent=l.source?.mode==='hit'?'Начни сверху. Опусти мышь и подними для нового удара':l.source?'Вверх — '+y.toLowerCase()+', вправо — '+x.toLowerCase():'Веди вверх для напора, вправо — чтобы открыть пасть';
 pad.ariaLabel='Записать жест. Вверх — '+y.toLowerCase()+', вправо — '+x.toLowerCase()+'. Можно удерживать W.';
 if(l.source)drawSourceActions(l);
 for(let [tab,id] of [['pad','padTab'],['motion','curvesTab'],['cycle','cycleTab'],['versions','variantsTab']]){
  $('#'+id).classList.toggle('on',tab===page);
  $('#'+tab).hidden=page!==tab||(!l.live&&tab!=='versions'&&tab!=='cycle')
 }
 $('#classic').hidden=l.live||page==='versions'||page==='cycle';
 $('#copyPath').disabled=!l.live;$('#pastePath').disabled=!pathClip;
 drawCycle();
 if(page==='motion'&&l.live){
  const plan=loopPlan(),wrap=spansCycle(l,plan),base=copy(l);
  mountMotion($('#motion'),{...l,axes:[y,x],path:controlPath(l,plan),seam:wrap,
   projection:wrap?path=>{
    const raw=remapInput(path,base,plan),next={...base};
    if(base.cycleShape==='gesture')next.path=raw;
    else next.cycleEdits={...base.cycleEdits,[base.cycleShape]:raw};
    const updated=loopPlan(doc.layers.map((x,i)=>i===doc.selected?next:x));
    return {curve:blendPath(raw,updated.ratio),ratio:updated.ratio}
   }:null},(a,phase)=>motionChange(a,phase,base,plan))
 }
 if(page==='pad')drawPad();
}
function tabPage(v){if(one?.seamWindow)release();$('#toast').hidden=true;page=v;drawPerformance();if(page==='versions')drawCards();updateTime()}
function installLive(){
 $('#browse').onclick=()=>showPicker(true);$('#hidePicker').onclick=()=>showPicker(false);
 $('#picker').onclick=e=>{if(e.target===$('#picker'))showPicker(false)};
 $('#padTab').onclick=()=>tabPage('pad');$('#curvesTab').onclick=()=>tabPage('motion');$('#variantsTab').onclick=()=>tabPage('versions');
 $('#library').onclick=gestureLibrary;
 $('#controlsTab').onclick=()=>{takeView=advanced=false;drawTools()};$('#recordTab').onclick=()=>{takeView=true;advanced=false;drawTools()};
 $('#openLab').onclick=openLab;$('#steer').onclick=steer;
 $('#toLive').onclick=()=>edit(l=>l.live=true,true);
 $('#copyPath').onclick=()=>{let l=active();pathClip={path:copy(sourceGesture(l)),duration:l.duration};$('#pastePath').disabled=false;notify('Жест скопирован. Его можно вставить в другой слой или проект.')};
 $('#pastePath').onclick=()=>{if(pathClip){if(page==='versions')page='motion';edit(l=>{l.cycleShape='gesture';l.path=copy(pathClip.path);duration(l,pathClip.duration);l.live=l.drawn=true;l.mute=false},true)}};
 installCycle();
 pad.onpointerdown=startStroke;
 pad.onpointermove=e=>{if(stroke?.pointer===e.pointerId)moveLive(gesturePoint(e))};
 pad.onpointerup=e=>{if(stroke?.pointer===e.pointerId){moveLive(gesturePoint(e));endStroke()}};
 pad.onpointercancel=pad.onlostpointercapture=e=>{if(stroke?.pointer===e.pointerId)endStroke(true)};
 window.addEventListener('blur',()=>endStroke(true));
 window.addEventListener('keyup',e=>{if(e.code==='KeyW'&&stroke?.key)endStroke()});
 window.addEventListener('pointerdown',e=>{if(stroke&&e.target!==pad)endStroke(true)},true);
 new ResizeObserver(()=>performancePosition(position())).observe(pad)
}
