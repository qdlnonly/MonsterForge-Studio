// Master effects work on the complete dry mix. Previewing never changes the project.
let rack=null;
const eqScenes=[
 ['Ровно',[0,0,0,0,0,0,0,0]],
 ['Вес и глубина',[4,3,1,-1,0,0,-1,-2]],
 ['Меньше гула',[-8,-5,-3,-1,0,1,1,0]],
 ['Разборчивость',[-3,-2,-2,-1,1,3,2,0]],
 ['Убрать резкость',[0,1,1,0,-1,-3,-5,-4]],
 ['Тёплый голос',[1,2,2,1,0,-1,-2,-3]],
 ['Воздух',[-2,0,0,0,0,1,3,4]],
 ['Вдали',[-5,-2,0,1,0,-3,-6,-9]]
];
const fxRegions=['Глубина','Бас','Тепло','Корпус','Гласные','Атака','Чёткость','Воздух'];
const dbLabel=x=>(x>0?'+':'')+String(x).replace('.',',');
const fxName=f=>MasterFX.presets.find(p=>p.id===f.preset);
function effectsChanged(){return JSON.stringify(doc.fx)!==JSON.stringify(rack.fx)}
function drawEffectsButton(){
 const b=$('#effects'),on=MasterFX.active(doc.fx,doc.seam);
 b.classList.toggle('hasFx',on);
 b.title='Эффекты, эквалайзер, автоматизация и нормализация · F'+(on?' · '+fxName(doc.fx).name+' · '+doc.soundName:'')
}
function openEffects(){
 if(rack||stroke||gesture||lab)return;
 commit();release();comparing=false;
 const oldpos=position(),resume=!!voice;
 pause(true);
 rack={fx:copy(doc.fx),dry:dryMix(doc.layers),bypass:false,back:[],redo:[],frame:0,entry:null,resume,oldpos};
 const icons=['minus','layers','cube','right','loop','sound','sliders','power','copy','start','heart','signal','growl','grid','curve','breath'];
 modal('Эффекты и громкость',
 '<div id="fxScopeName">'+I('layers',16)+'<b>'+esc(doc.soundName)+'</b><span>Все слои вместе</span></div>'+
 automationPanel()+'<div class="fxColumns"><section class="fxScene"><div class="fxHeading row"><h3>Эффект</h3><span class="spacer"></span><button id="fxClear" title="Сбросить эффект, кривые, EQ и нормализацию">'+I('reset',14)+'Сбросить всё</button></div>'+
 '<div id="fxChoices">'+MasterFX.presets.map((p,i)=>'<button data-fx="'+p.id+'" title="'+esc(p.hint)+'">'+I(icons[i]||'signal',15)+p.name+'</button>').join('')+'</div>'+
 '<p id="fxHint"></p><label class="fxSlider"><b>Сила</b><input type="range" id="fxAmount" min="0" max="100" step="1"><output></output></label></section>'+
 '<section class="fxBands"><div class="fxHeading row"><h3>Эквалайзер</h3><span class="spacer"></span><select id="eqPreset" aria-label="Пресет эквалайзера">'+eqScenes.map((a,i)=>'<option value="'+i+'">'+a[0]+'</option>').join('')+'<option value="-1" disabled>Свой</option></select><button id="eqZero" class="icon" title="Выровнять эквалайзер">'+I('reset',17)+'</button></div>'+
 '<div id="eqPlot"><canvas id="eqPath"></canvas></div><div id="eqSliders">'+MasterFX.bands.map((hz,i)=>'<label title="'+fxRegions[i]+' · '+hz+' Гц"><span>'+ (hz>=1000?hz/1000+' к':hz)+'</span><input type="range" aria-label="'+hz+' Гц, дБ" data-band="'+i+'" min="-12" max="12" step="0.5"><output></output></label>').join('')+'</div>'+
 '<p id="eqHint">Тяни точки или ползунки. Двойной щелчок вернёт полосу к 0 дБ.</p>'+
 '<label class="fxSlider"><b>Выход</b><input type="range" id="fxGain" min="-18" max="6" step="0.5"><output></output></label></section></div>'+
 '<div class="fxFooter row"><button id="fxPlay" class="icon primary"></button><button id="fxLoop" class="icon" title="Повтор прослушивания · L">'+I('loop')+'</button><div id="fxWave"><canvas></canvas><i></i></div><span id="fxTime"></span>'+
 '<button id="fxDry" class="box" title="Сравнить с чистым миксом · A">'+I('compare',16)+'Без обработки</button><span class="spacer"></span><button class="box" id="fxCancel">Отмена</button><button class="primary" id="fxApply">Применить</button></div>','effectsDialog');
 $('#dismiss').onclick=$('#fxCancel').onclick=()=>finishEffects(false);
 $('#fxApply').onclick=()=>finishEffects(true);
 $('#fxPlay').onclick=()=>{flushEffects();toggle()};
 $('#fxLoop').onclick=()=>{$('#loop').click();updateFxControls()};
 $('#fxDry').onclick=()=>{flushEffects();rack.bypass=!rack.bypass;updateFxControls();listenEffects(!voice)};
 $('#fxClear').onclick=()=>fxChoose(()=>rack.fx=MasterFX.fresh());
 for(const b of $$('#fxChoices button'))b.onclick=()=>fxChoose(f=>{f.preset=b.dataset.fx;if(!f.amount&&f.preset!=='clean')f.amount=60});
 $('#eqPreset').onchange=e=>fxChoose(f=>f.eq=eqScenes[+e.target.value][1].slice());
 $('#eqZero').onclick=()=>fxChoose(f=>f.eq=eqScenes[0][1].slice());
 const inputs=[$('#fxAmount'),$('#fxGain'),...$$('#eqSliders input')];
 inputs.forEach((el,i)=>{
  const change=(f,n)=>{if(!i)f.amount=n;else if(i===1)f.gain=n;else f.eq[i-2]=n};
  el.oninput=()=>fxEdit(f=>change(f,Number(el.value)));
  el.onchange=()=>fxCommit(true);
  el.ondblclick=()=>fxChoose(f=>change(f,i?0:60))
 });
 $('#fxWave').onpointerdown=e=>{
  const box=e.currentTarget.getBoundingClientRect();seek(clamp((e.clientX-box.left)/box.width,0,.999)*pcm.length/sr)
 };
 bindEqPlot();bindAutomation();
 rack.observer=new ResizeObserver(()=>{if(rack){drawEQ();drawFxWave();drawAutomation()}});
 rack.observer.observe($('#eqPlot'));rack.observer.observe($('#fxPlot'));
 updateFxControls();listenEffects(false);playIcon();paused=Math.min(oldpos,pcm.length/sr);if(resume)start(paused);else updateTime()
}
function drawFxWave(){wave($('#fxWave canvas'),pcm,rack.bypass?'#c2cacb':'#9aeac7')}
function effectsPosition(t,d){
 if(!$('#fxTime'))return;
 $('#fxCursor').style.left=(38+clamp(t*sr/rack.dry.length,0,1)*($('#fxPlot').clientWidth-54))+'px';
 $('#fxTime').textContent=fmt(t)+' / '+fmt(d)+' с';
 $('#fxWave i').style.left=clamp(100*t/d,0,100)+'%'
}
function listenEffects(restart){
 const t=position(),playing=!!voice;
 const stats={};
 pcm=rack.bypass?rack.dry:MasterFX.process(rack.dry,rack.fx,doc.seam,stats);
 updateMeters(stats);
 if(restart)start(0);
 else if(playing)start(t%(pcm.length/sr));
 else paused=Math.min(paused,pcm.length/sr);
 drawFxWave();updateTime();
 if(!audible(pcm))$('#fxHint').textContent='В миксе тишина. Проверь громкость и включённые слои.'
}
function flushEffects(){
 if(rack.frame){cancelAnimationFrame(rack.frame);rack.frame=0;listenEffects(false)}
}
function updateFxControls(){
 const f=rack.fx,p=fxName(f);
 for(const b of $$('#fxChoices button'))b.ariaPressed=b.dataset.fx===p.id;
 $('#fxHint').textContent=p.hint;
 $('#fxAmount').disabled=p.id==='clean'||!!f.automation.amount.length;
 $('#fxGain').disabled=!!f.automation.gain.length;
 for(const [id,value,unit] of [['fxAmount',f.amount,' %'],['fxGain',f.gain,' дБ']]){
  const el=$('#'+id);el.value=value;rangeStyle(el);
  const auto=f.automation[id==='fxGain'?'gain':'amount'].length>0;
  el.parentElement.title=auto?'Управляется кривой на вкладке «Автоматизация и нормализация»':'';
  el.nextElementSibling.textContent=auto?'Кривая':el.disabled?'—':(id==='fxGain'?dbLabel(value):value)+unit
 }
 $('#eqPreset').value=String(eqScenes.findIndex(a=>a[1].every((v,i)=>v===f.eq[i])));
 $$('#eqSliders input').forEach((el,i)=>{
  const n=f.eq[i];el.value=n;el.nextElementSibling.textContent=dbLabel(n);
  el.setAttribute('aria-valuetext',dbLabel(n)+' дБ')
 });
 $('#fxDry').ariaPressed=rack.bypass;$('#fxDry').classList.toggle('on',rack.bypass);
 $('#fxLoop').classList.toggle('on',looping);$('#fxLoop').ariaPressed=looping;
 $('#fxScopeName span').textContent=rack.bypass?'Чистый микс для сравнения':doc.seam?'Все слои · бесшовный цикл':'Все слои вместе';
 drawEQ();updateAutomation()
}
function fxEdit(fn){
 if(!rack.entry)rack.entry=copy(rack.fx);
 fn(rack.fx);rack.bypass=false;updateFxControls();
 if(!rack.frame)rack.frame=requestAnimationFrame(()=>{if(rack){rack.frame=0;listenEffects(false)}})
}
function fxCommit(play){
 flushEffects();
 if(rack.entry&&JSON.stringify(rack.entry)!==JSON.stringify(rack.fx)){
  rack.back.push(rack.entry);if(rack.back.length>64)rack.back.shift();rack.redo=[]
 }
 rack.entry=null;
 if(play&&!voice)start(0)
}
function fxChoose(fn){fxCommit(false);fxEdit(fn);fxCommit(true)}
function fxMove(redo){
 fxCommit(false);
 const from=redo?rack.redo:rack.back,to=redo?rack.back:rack.redo;
 if(!from.length)return;
 to.push(rack.fx);rack.fx=from.pop();rack.bypass=false;updateFxControls();listenEffects(!voice)
}
function effectsKey(e){
 const ctrl=e.ctrlKey||e.metaKey,k=e.code;
 if(k==='Escape')return;
 if(ctrl&&['KeyZ','KeyY'].includes(k)){
  e.preventDefault();fxMove(k==='KeyY'||e.shiftKey);return
 }
 if(ctrl||e.target.matches('select'))return;
 const id={Space:'fxPlay',KeyL:'fxLoop',KeyA:'fxDry'}[k];
 if(id){e.preventDefault();if(!e.repeat)$('#'+id).click()}
}
function finishEffects(apply){
 if(!rack)return;
 const r=rack,changed=effectsChanged(),t=position(),playing=!!voice;
 if(r.frame)cancelAnimationFrame(r.frame);
 r.observer.disconnect();pause(true);rack=null;closeModal();
 if(apply&&changed)edit(()=>doc.fx=copy(r.fx));else syncSound();
 paused=Math.min(apply?t:r.oldpos,pcm.length/sr);
 if(apply?playing:r.resume)start(paused);else updateTime()
}
// Equal-width octaves. The graph and the number under each point use dB.
function drawEQ(){
 const el=$('#eqPath');if(!el)return;
 const {w,h,c}=fitCanvas(el);if(!c)return;
 const f=rack.fx.eq,x=i=>(i+.5)*w/8,y=db=>h/2-db*(h-30)/24;
 c.font='10px "Segoe UI",sans-serif';c.textBaseline='middle';
 for(let i=0;i<8;i++){c.fillStyle='#b8e4d21c';c.fillRect(Math.round(x(i)),0,1,h)}
 for(let v=-12;v<=12;v+=6){
  c.fillStyle=v?'#b8e4d229':'#b8e4d26b';c.fillRect(0,Math.round(y(v)),w,1);
  c.fillStyle='#9fbab4';c.fillText(dbLabel(v),5,y(v)-6)
 }
 const grad=c.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#52dba565');grad.addColorStop(1,'#52dba508');
 const curve=new Path2D();
 for(let j=0;j<=160;j++){
  const hz=125*2**(j/20-1.5);
  const a=MasterFX.response(f,hz);
  curve.lineTo(w*j/160,y(a))
 }
 c.strokeStyle='#93f1c5';c.lineWidth=2.2;c.stroke(curve);curve.lineTo(w,h);curve.lineTo(0,h);curve.closePath();c.fillStyle=grad;c.fill(curve);
 for(let i=0;i<8;i++){
  c.beginPath();c.arc(x(i),y(f[i]),6,0,Math.PI*2);c.fillStyle='#172c29';c.fill();c.strokeStyle='#a0f4ca';c.stroke()
 }
}
function bindEqPlot(){
 const el=$('#eqPath');
 const band=e=>{const b=el.getBoundingClientRect();return clamp(Math.floor((e.clientX-b.left)*8/b.width),0,7)};
 el.onpointerdown=e=>{
  if(e.button||!e.isPrimary)return;
  const i=band(e),b=el.getBoundingClientRect();el.setPointerCapture(e.pointerId);
  const move=v=>{const db=clamp(Math.round(48*(b.height/2+b.top-v.clientY)/(b.height-30))/2,-12,12);
   fxEdit(f=>f.eq[i]=db)};
  el.onpointermove=move;move(e);
  el.onlostpointercapture=()=>{el.onpointermove=null;if(rack)fxCommit(true)}
 };
 el.ondblclick=e=>fxChoose(f=>f.eq[band(e)]=0)
}
