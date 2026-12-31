let ctx,master,voice=null,one=null,looping=false,pcm,paused=0,anim,renderFrame=0,auditionOnDrag=false;
function audioReady(){
 if(!ctx){ctx=new AudioContext({latencyHint:'interactive',sampleRate:24000});master=ctx.createGain();master.gain.value=+$('#volume').value/100;master.connect(ctx.destination)}
 if(ctx.state==='suspended')ctx.resume()
}
function soundNode(a,repeat,offset){
 audioReady();let b=ctx.createBuffer(1,a.length,sr);b.copyToChannel(a,0);
 let source=ctx.createBufferSource(),g=ctx.createGain();
 // At a protected onset play the same attack that is written to WAV.
 // Seeking and jumping into an active loop still need a short ramp.
 if(offset>0||a[0]!==0){
  g.gain.setValueAtTime(0,ctx.currentTime);g.gain.linearRampToValueAtTime(1,ctx.currentTime+.008)
 }
 source.buffer=b;source.loop=repeat;source.connect(g);g.connect(master);
 let now=ctx.currentTime;source.start(now,offset);
 return{source,g,now,offset,d:b.duration}
}
function endNode(v){if(!v)return;v.source.onended=null;let t=ctx.currentTime;v.g.gain.cancelScheduledValues(t);v.g.gain.setTargetAtTime(0,t,.004);v.source.stop(t+.024)}
function position(){if(!voice)return paused;let p=Math.max(0,ctx.currentTime-voice.now+voice.offset);return voice.source.loop?p%voice.d:Math.min(p,voice.d)}
function preview(a,button){
 pause();if(one?.button===button){release();return}release();
 let o=soundNode(a,false,0);o.button=button;button.classList.add('on');o.source.onended=()=>{if(one===o){o.button.classList.remove('on');one=null}};one=o;
}
function release(){if(one){endNode(one);one.button.classList.remove('on');one=null}}
function start(offset=0){
 release();if(!pcm)return;endNode(voice);
 let v=soundNode(pcm,looping,offset>=pcm.length/sr-.001?0:Math.max(0,offset));
 voice=v;
 v.source.onended=()=>{if(voice!==v)return;voice=null;paused=0;updateTime();playIcon()};
 playIcon();cancelAnimationFrame(anim);animate()
}
function pause(reset=false){
 paused=reset?0:position();endNode(voice);voice=null;playIcon();cancelAnimationFrame(anim);updateTime()
}
function toggle(){if(voice)pause();else start(paused)}
function playIcon(){
 for(let b of [$('#play'),$('#wideplay'),$('#labPlay'),$('#fxPlay')])if(b){b.innerHTML=I(voice?'pause':'play',19);b.title=voice?'Пауза · Пробел':'Слушать · Пробел';b.ariaLabel=b.title}
}
function animate(){updateTime();if(voice)anim=requestAnimationFrame(animate)}
function updateTime(){
 if(!pcm)return;
 let t=position(),d=pcm.length/sr;
 if(rack){effectsPosition(t,d);return}
 performancePosition(t);cyclePosition(t);
 if($('#labTime')){$('#labTime').textContent=fmt(t)+' / '+fmt(d)+' с';$('#labCursor').style.left=clamp(100*t/d,0,100)+'%'}$('#time b').textContent=fmt(t);$('#time em').textContent=fmt(d)+' с';
 $('#cursor').style.left=clamp(100*t/d,0,100)+'%';$('#scope').setAttribute('aria-valuenow',fmt(t));
 for(let el of $$('.trackline'))el.style.left=Math.min(100,100*t/Number(el.dataset.scale))+'%';
}
function syncSound(play=false){
 let list=doc.layers;if(comparing)list=list.map((l,i)=>i===doc.selected?{...l,...l.origin}:l);
 pcm=mix(list);
 let t=position();
 if(play)start(0);
 else if(voice)start(t>=pcm.length/sr?t%(pcm.length/sr):t);
 else paused=Math.min(paused,pcm.length/sr);
 $('#mode').textContent=comparing?'Слушаешь исходный голос':list.every(l=>l.mute||!l.level)?'Все слои выключены':'';
 $('#compare').classList.toggle('on',comparing);$('#compare span').textContent=comparing?'К правкам':'Сравнить';
 $('#scope').setAttribute('aria-valuemax',String(pcm.length/sr));
 updateTime();drawScope();if(page==="cycle")drawCycle()
}
function compare(){
 if($('#compare').disabled)return;
 comparing=!comparing;syncSound(!voice)
}
function schedule(){
 if(renderFrame)return;
 renderFrame=requestAnimationFrame(()=>{renderFrame=0;syncSound();drawTracks();highlight()})
}
function fitCanvas(el){
 let w=el.clientWidth,h=el.clientHeight,d=window.devicePixelRatio||1;
 if(!w||!h)return{};
 el.width=Math.round(w*d);el.height=Math.round(h*d);
 let c=el.getContext('2d');c.scale(d,d);return{w,h,c}
}
function wave(el,data,color,grid=false){
 let {w,h,c}=fitCanvas(el);if(!c||!data)return;
 let inner=grid?h-25:h,mid=inner/2;
 if(grid){
   let sec=data.length/sr,step=[.05,.1,.2,.25,.5,1,2,3,5,10].find(s=>s*w/sec>=62)||10;
   c.font='11px "Segoe UI",sans-serif';c.textBaseline='middle';
   for(let j=0;j<=4*sec/step;j++){
     let x=Math.round(j*step*w/(4*sec))+.5;
     c.fillStyle=j%4?'#ffffff08':'#ffffff14';c.fillRect(x,0,1,inner+4);
     c.fillStyle='#484a54';c.fillRect(x,inner,1,j%4?3:6);
     if(j%4===0&&x<w-34){c.fillStyle='#979bab';c.fillText(fmt(j*step/4,step%0.1>.001&&step%0.1<.099?2:1),x+6,inner+12)}
   }
   for(let j=1;j<=5;j++){c.fillStyle=j===3?'#a565465e':'#ffffff09';c.fillRect(0,Math.round(j*inner/6),w,1)}
 }
 let bins=grid?Math.floor(w*(window.devicePixelRatio||1)):Math.max(5,Math.round(w/(h>25?3:2)));
 let stride=w/bins;
 let max=.001;
 for(let i=0;i<data.length;i++)max=Math.max(max,Math.abs(data[i]));
 let k=inner*(grid?.46:.49)/Math.max(grid?.51:.35,max);
 if(grid){let grad=c.createLinearGradient(0,0,0,inner);grad.addColorStop(0,'#ffb881');grad.addColorStop(.47,'#ff7548');grad.addColorStop(.59,'#ff7444');grad.addColorStop(1,'#ff9d64');c.fillStyle=grad}
 else c.fillStyle=color;
 for(let i=0;i<bins;i++){
    let lo=0,hi=0;
    for(let j=Math.floor(i*data.length/bins),e=Math.floor((i+1)*data.length/bins);j<e;j++){
      let v=data[j];if(v>hi)hi=v;else if(v<lo)lo=v;
    }
    if(!grid){hi=Math.max(.018,hi,-lo);lo=-hi}
    c.fillRect(i*stride,mid-hi*k,grid?stride+.2:Math.max(1,stride*.65),Math.max(1,(hi-lo)*k));
 }
}
function drawScope(){wave($('#wave'),pcm,'#8ddfc5',false)}
function seek(t){if(voice)start(t);else{paused=t;updateTime()}}
function listen(){
 let sc=$('#scope');sc.onpointerdown=e=>{
  if(e.button)return;sc.setPointerCapture(e.pointerId);let box=sc.getBoundingClientRect();
  function scrub(v){seek(clamp((v.clientX-box.left)/box.width,0,.999)*pcm.length/sr)}
  scrub(e);sc.onpointermove=scrub;sc.onlostpointercapture=()=>sc.onpointermove=null;
 };
 sc.onkeydown=e=>{if(['ArrowRight','ArrowLeft'].includes(e.key))seek(clamp(position()+(e.key==='ArrowRight'?.05:-.05),0,pcm.length/sr))};
 $('#play').onclick=toggle;$('#rewind').onclick=()=>seek(0);
 $('#loop').onclick=()=>{let p=position();priorRepeat=null;repeatUI(!looping);if(voice)start(p)};
 let v=$('#volume'),previous=v.value;
 v.oninput=()=>{rangeStyle(v);$('#vol').innerHTML=I(+v.value?'sound':'mute');if(master)master.gain.setTargetAtTime(v.value/100,ctx.currentTime,.01)};
 v.oninput();$('#vol').onclick=()=>{if(+v.value){previous=v.value;v.value=0}else v.value=previous;v.oninput()}
}
