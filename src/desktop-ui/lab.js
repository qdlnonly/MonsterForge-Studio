glyphs.dna='M3 3c0 12 18 6 18 18M21 3c0 12-18 6-18 18M6 3h12M6 21h12M8 7h8M8 17h8';
let lab=null;
const designControls={
 inertia:['Инерция','Быстро','Плавно','Скорость отклика на движение. Выше — плавнее меняется напор внутри фразы.'],
 cavity:['Резонатор','Короткий','Длинный','Длина резонирующей полости меняет окраску базового голоса.'],
 threshold:['Порог звучания','Легче','Труднее','Напор, при котором голос переходит от выдоха к устойчивому тону.'],
 morph:['Второй голос','Первый голос','Второй голос','Доля второго существа в синтезе. Меняет строение голоса и манеру звучания.'],
 mix:['Запись','Чистый синтез','Только запись','Доля выбранной записи животного или твоего файла. Уменьши, чтобы сильнее слышать гибрид.'],
 pitch:['Высота','−24','+24','Переносит голос и запись до двух октав в любую сторону.',-24,24],
 chest:['Грудной регистр','Тонкий','Массивный','Меняет плотность и вес нижней части синтезированного голоса.'],
 split:['Раздвоение связок','Слитно','Раздельно','Разводит колебания голосовых связок, добавляя второй тон.'],
 f1:['Горло · F1','Глубже','Открытее','Нижний резонанс. Опусти для тёмного гортанного звука.',-12,12],
 f2:['Рот · F2','Глуше','Яснее','Средний резонанс меняет окраску гласной.',-12,12],
 f3:['Верх · F3','Мягче','Звонче','Высокий резонанс отвечает за яркость и звонкость синтеза.',-12,12],
 tension:['Натяжение связок','Свободнее','Плотнее','Чем больше натяжение, тем резче смыкаются связки.'],
 roughness:['Хрип','Ровный','Грубый','Нерегулярность колебаний и шум при смыкании.'],
 air:['Воздух','Плотнее','Больше шума','Добавляет шорох выдоха.'],
 gesture:['Отклик на жест','Ровный тон','Выразительно','Уменьши для ровного тембра. Подними, чтобы напор и пасть сильнее меняли голос.'],
 vibrato:['Дрожание','Стабильно','Тревожно','Сила небольших быстрых колебаний высоты.'],
 sub:['Глубина','Без подтона','Ниже на октаву','Подмешивает низкий голос под основным. Работает и с чистой записью.'],
 pack:['Стая','Одиночный','Многоголосый','Несколько вариантов высоты с небольшим сдвигом по времени.'],
 shell:['Панцирь','Естественный','Звенящий','Подчёркнутые резонансы создают полый, инопланетный звук.'],
 fang:['Оскал','Мягкий','Агрессивный','Усиливает гортанное зерно и насыщение голоса.']
};
const engines={auto:['Как у существа',''],fold:['Связки','Грудной рык'],jet:['Струя воздуха','Свист и вой'],shell:['Панцирь','Треск и гул']};
const voiceOnly=new Set(['threshold','cavity','inertia','morph','chest','split','tension','roughness','air','f1','f2','f3','gesture','vibrato']);
function labChanged(){return lab&&JSON.stringify(lab.before)!==JSON.stringify(lab.now)}
function labDesign(k){return lab.now.source?sourceControl(lab.now,k):designControls[k]}
function labControls(arr){
 return arr.map(k=>{
  const [name,left,right,hint,lo=0,hi=100]=labDesign(k);
  return '<label class="dial" data-field="'+k+'" title="'+hint+'"><span class="row"><b>'+name+'</b><span class="spacer"></span><output></output></span><input aria-label="'+name+'" type="range" min="'+lo+'" max="'+hi+'" step="'+(k==='pitch'?.01:1)+'"><span class="ends"><span>'+left+'</span><span>'+right+'</span></span></label>'
 }).join('')
}
function labValue(k,v){
 const spec=labDesign(k),neg=spec[4]<0;
 if(!Number.isInteger(v))v=+v.toFixed(2);
 if(lab.now.source&&spec[7]!=null)return v+spec[7];
 return (neg&&v>0?'+':'')+v+(neg?' пт':' %')
}
function recipeList(){
 if(lab.before.source){
  return sourceVariants(lab.before).map(([name,hint],i)=>'<button class="mutation" data-mut="'+i+'">'+
   badge(['size','sun','breath','roughness','layers','copy'][i],ForgeSources.group(lab.before).color,21)+'<span><b>'+name+'</b><small>'+hint+'</small></span>'+I('play',13)+'</button>').join('')
 }
 return mutations.map((m,i)=>{
  const id=m.donor===lab.before.preset?m.alt:m.donor;
  return '<button class="mutation" data-mut="'+i+'" title="Послушать превращение '+m.name+'">'+face(id)+'<span><b>'+m.name+'</b><small>'+m.hint+'</small></span>'+I('play',13)+'</button>'
 }).join('')
}
function openLab(){
 if(lab||$('#modal').open)return;
 if(renderFrame){cancelAnimationFrame(renderFrame);renderFrame=0}
 release();commit();
 let base=tone(active()),oldpos=position();
 lab={before:copy(base),now:copy(base),tab:base.source?0:active().live?3:0,back:[],redo:[],previewA:false,solo:true,wasPlaying:!!voice,oldpos,
  focus:null,pending:0,mut:-1,observer:null,entry:null};
 const tabs=base.source?['Параметры','Окраска','Кривые']:['Гибрид и эффекты','Связки и форманты','Интонация',...(active().live?['Источник']:[])];
 const actionsBar='<div class="row labTop"><div class="eyebrow">'+layerTitle(base)+' &nbsp; / &nbsp; '+(performanceName(active()))+' &nbsp; / &nbsp; Слой '+(doc.selected+1)+'</div><div class="spacer"></div><button id="labUndo" class="icon" title="Отменить в конструкторе · Ctrl + Z">'+I('undo')+'</button><button id="labRedo" class="icon" title="Повторить · Ctrl + Y">'+I('redo')+'</button><button id="labReset" title="Вернуться к настройкам на момент открытия">'+I('reset',16)+'Сбросить</button></div>';
 const body='<div class="labGrid"><section class="recipes"><h3>Превращения</h3>'+recipeList()+
  '<button class="box" id="surprise">'+I('dice',18)+''+(base.source?'Случайный вариант':'Случайный гибрид')+'</button></section>'+
  '<section class="labMain"><div class="row labPlayer"><button id="labPlay" class="primary" title="Слушать · Пробел"></button>'+
  '<button class="icon" id="labLoop" title="Включить повтор · L">'+I('loop')+'</button>'+
  '<div id="labWave"><canvas></canvas><i id="labCursor"></i></div><div class="ab"><button id="hearA" title="До открытия конструктора · A">Было</button><button id="hearB" title="Текущая правка · A">Стало</button></div></div>'+
  '<div class="row labLegend"><button id="solo" title="Слушать только источник слоя без смещения и фейдов"></button><span class="spacer"></span><label class="fixTake" title="Оставить текущую долю записи при смене настроек"><input id="keepMix" type="checkbox">Закрепить долю записи</label><span id="labTime"></span></div>'+
  '<nav id="labTabs">'+tabs.map((x,i)=>'<button data-tab="'+i+'">'+x+'</button>').join('')+'</nav>'+
  '<div id="labBody"></div></section></div>'+
  '<div class="row labFoot"><div id="labInfo"></div><span class="spacer"></span><button id="discardLab" class="box">Отмена</button><button id="applyLab" class="primary">'+I('check')+'Применить</button></div>';
 modal(base.source?'Настроить источник':'Изменить голос',body,'laboratory'+(base.source?' sourceLab':''));
 $('#dismiss').insertAdjacentHTML('beforebegin',actionsBar);
 $('#dismiss').onclick=()=>finishLab(false);$('#dismiss').title='Выйти без изменений · Esc';
 $('#discardLab').onclick=()=>finishLab(false);$('#applyLab').onclick=()=>finishLab(true);
 $('#labUndo').onclick=()=>labMove(false);$('#labRedo').onclick=()=>labMove(true);
 $('#labReset').onclick=()=>labChoose(lab.before,-1);
 $('#surprise').onclick=()=>labChoose(base.source?randomSource(lab.before,uid()):randomMutant(lab.before),-2);
 for(let b of $$('.mutation'))b.onclick=()=>labChoose(base.source?variantTone(lab.before,sourceVariants(lab.before)[+b.dataset.mut][2]):mutant(lab.before,+b.dataset.mut),+b.dataset.mut);
 for(let b of $$('#labTabs button'))b.onclick=()=>{lab.tab=+b.dataset.tab;labTab()};
 $('#keepMix').onchange=labButtons;
 $('#labPlay').onclick=()=>{flushLab();toggle()};
 $('#labLoop').onclick=()=>{$('#loop').click();labButtons()};
 $('#hearA').onclick=()=>labCompare(true);$('#hearB').onclick=()=>labCompare(false);
 $('#solo').onclick=()=>{lab.solo=!lab.solo;listenLab(true);labButtons()};
 $('#labWave').onclick=e=>{let box=e.currentTarget.getBoundingClientRect();seek(clamp((e.clientX-box.left)/box.width,0,.998)*pcm.length/sr)};
 lab.observer=new ResizeObserver(()=>{if(lab)labWave()});lab.observer.observe($('#labWave'));
 labTab();paused=0;listenLab(false);playIcon()
}
function labTab(){
 const l=lab.now;
 $$('#labTabs button').forEach(b=>b.classList.toggle('on',+b.dataset.tab===lab.tab));
 let inner='';
 if(l.source&&lab.tab===0){
  inner=sourceOptionMarkup(l,true)+'<div class="labDials trio">'+labControls(['size','power','roughness',...Object.keys(ForgeSources.fields(l))])+'</div>'
 }else if(l.source&&lab.tab===1){
  inner='<div class="labDials trio">'+labControls(['pitch','mix','gesture','sub','pack','shell','fang'])+'</div>'
 }else if(!lab.tab){
  inner='<div class="genePair"><div class="species">'+face(l.preset)+'<span><small>Основа</small><b>'+names[l.preset]+'</b></span></div>'+
   '<div class="cross">'+labControls(['morph'])+'</div>'+
   '<button class="species" id="donor" title="Выбрать другое существо">'+face(l.donor)+'<span><small>Скрестить с</small><b>'+names[l.donor]+'</b></span>'+I('down',15)+'</button></div>'+
   '<div class="labDials">'+labControls(['sub','pack','shell','fang','pitch','mix'])+'</div>'
 }else if(lab.tab===1){
  inner='<div class="labDials trio">'+labControls(['chest','split','tension','f1','f2','f3','roughness','air','mix'])+'</div>'
 }else if(lab.tab===3){
  inner='<div class="excitation"><h3>Как рождается звук</h3><div>'+Object.entries(engines).map(([k,[name,hint]])=>'<button data-engine="'+k+'"><b>'+name+'</b><small>'+(k==='auto'?engines[LiveDSP.mechanism(l.preset)][0]:hint)+'</small></button>').join('')+'</div></div><div class="labDials trio">'+labControls(['threshold','inertia','cavity','pitch','chest','mix'])+'</div>'
 }else{
  inner='<div id="contour"></div><div class="labDials trio low">'+labControls(l.source?['gesture','pitch','mix']:['gesture','vibrato','mix'])+'</div>'
 }
 $('#labBody').innerHTML=inner;
 for(const el of $$('#labBody [data-config]'))el.onchange=()=>{labChange(el.dataset.config,el.value);labCommit(true)};
 for(let btn of $$('[data-engine]'))btn.onclick=()=>{labChange('mechanism',btn.dataset.engine);labCommit(true)};
 if($('#donor'))$('#donor').onclick=donors;
 if($('#contour'))mountContour($('#contour'),{...l,duration:active().duration},(k,v,phase)=>{labChange(k,v);if(phase==='commit')labCommit(true)});
 for(let el of $$('#labBody .dial')){
  let k=el.dataset.field,r=el.querySelector('input');
  r.oninput=()=>labChange(k,+r.value);
  r.onchange=()=>labCommit(true);
  r.onblur=()=>{if(lab?.entry)labCommit(false)};
  r.ondblclick=()=>{labChange(k,layerField(lab.before,k));labCommit(true)};
  el.onpointerenter=()=>labHint(labDesign(k)[3]);
  el.onpointerleave=()=>labHint()
 }
 labButtons()
}
function donors(){
 let sel=$('#donorGrid');
 if(sel){sel.remove();return}
 let current=lab.now.donor;
 sel=document.createElement('div');sel.id='donorGrid';
 sel.innerHTML='<div class="row"><h3>С кем скрестить</h3><span class="spacer"></span><button class="icon" title="Назад">'+I('close')+'</button></div><div>'+names.map((n,p)=>p===lab.now.preset?'':'<button data-p="'+p+'" class="'+(p===current?'on':'')+'">'+face(p)+n+'</button>').join('')+'</div>';
 $('#labBody').append(sel);sel.querySelector('.icon').onclick=()=>sel.remove();
 for(let b of sel.querySelectorAll('[data-p]'))b.onclick=()=>{
  const x={...lab.now,donor:+b.dataset.p,morph:lab.now.morph||65};
  if(x.mix===100&&!$('#keepMix').checked)x.mix=45;
  labChoose(x,-1)
 }
 sel.querySelector('.on')?.scrollIntoView({block:'nearest'})
}
function labHint(msg){
 if(!lab)return;
 let normal=lab.tab===0?'Выбери превращение или нажми на второе существо, чтобы сменить его.':lab.tab===1?'Меняй резонансы отдельно. Двойной щелчок по ручке вернёт её исходное значение.':'Проведи по графику, чтобы задать движение голоса. Длина слоя сохранится.';
 if(lab.tab===3)normal='Выбери, что создаёт колебания. Записанный жест сохранится при смене источника.';
 if(lab.now.source)normal=['Меняй параметры источника. Двойной щелчок по ползунку вернёт исходное значение.','Добавь низкий тон, насыщение или объём. Сравни «Было» и «Стало».','Рисуй изменение высоты или громкости по времени.'][lab.tab];
 if(lab.now.mix===100)normal='Сейчас слышна только запись. Снизь её долю, чтобы услышать синтез.';
 if(lab.previewA)normal='Звучит голос до изменений. Нажми «Стало» или продолжай редактировать.';
 $('#labInfo').textContent=msg||normal
}
function labButtons(){
 const l=lab.now;
 for(let el of $$('#labBody .dial')){
  let k=el.dataset.field,r=el.querySelector('input');
  r.value=layerField(l,k);el.querySelector('output').textContent=labValue(k,layerField(l,k));rangeStyle(r);
  r.disabled=l.mix===100&&(voiceOnly.has(k)||l.source&&(k==='size'||k==='power'||Object.hasOwn(l.source,k)));
  el.classList.toggle('disabled',r.disabled);
  if(k==='morph'){
   let labels=el.querySelectorAll('.ends span');
   labels[0].textContent=(100-l.morph)+' %';labels[1].textContent=l.morph+' %'
  }
 }
 for(let btn of $$('[data-engine]')){btn.classList.toggle('on',l.mechanism===btn.dataset.engine);btn.disabled=l.mix===100}
 if($('#donor'))$('#donor').disabled=l.mix===100&&$('#keepMix').checked;
 for(let b of $$('.mutation'))b.classList.toggle('on',+b.dataset.mut===lab.mut);
 $('#labUndo').disabled=!lab.back.length;$('#labRedo').disabled=!lab.redo.length;$('#labReset').disabled=!labChanged();
 $('#labLoop').classList.toggle('on',looping);$('#labLoop').ariaPressed=looping;
 $('#hearA').classList.toggle('on',lab.previewA);$('#hearB').classList.toggle('on',!lab.previewA);
 $('#solo').innerHTML=(lab.solo?I('sound',15)+(l.source?'Только слой':'Только голос'):I('layers',15)+'Весь микс')+I('random',14);
 $('#solo').title=lab.solo?'Сейчас звучит выбранный слой. Нажми для прослушивания всего микса.':'Сейчас звучат включённые слои. Нажми, чтобы слушать только этот слой.';
 labHint()
}

function labWave(){
 const el=$('#labWave canvas');
 if(el&&pcm)wave(el,pcm,lab.previewA?'#b8bfce':'#96e6c1')
}
function listenLab(restart){
 const l=lab.previewA?lab.before:lab.now,t=position(),layer={...active(),...l};
 const list=lab.solo?[{...layer,level:100,mute:false,fi:0,fo:0,offset:0}]:doc.layers.map((item,i)=>i===doc.selected?layer:item);
 pcm=mix(list);
 if(restart)start(0);
 else if(voice)start(t%(pcm.length/sr));
 else paused=Math.min(paused,pcm.length/sr);
 labWave();updateTime();
 if(!audible(pcm))labHint(lab.solo?'Здесь тишина. Проверь кривую громкости.':'В миксе тишина. Включи режим «Только голос».')
}
function flushLab(){
 if(lab.pending){cancelAnimationFrame(lab.pending);lab.pending=0;listenLab(false)}
}
function labSnapshot(){return {now:copy(lab.now),mut:lab.mut}}
function labChange(k,v){
 if(!lab.entry)lab.entry=labSnapshot();
 setLayerField(lab.now,k,v);lab.previewA=false;lab.mut=-1;labButtons();
 if(labDesign(k))labHint(labDesign(k)[3]);
 if(!lab.pending)lab.pending=requestAnimationFrame(()=>{if(lab){lab.pending=0;listenLab(false)}})
}
function labCommit(play){
 if(!lab)return;
 flushLab();
 if(lab.entry&&JSON.stringify(lab.entry.now)!==JSON.stringify(lab.now)){
  lab.back.push(lab.entry);
  if(lab.back.length>60)lab.back.shift();
  lab.redo=[]
 }
 lab.entry=null;labButtons();
 if(play&&!voice)start()
}
function labChoose(tone,selected){
 labCommit(false);lab.entry=labSnapshot();lab.mut=selected;
 const savedMix=lab.now.mix;
 lab.now=copy(tone);
 if($('#keepMix').checked&&tone!==lab.before)lab.now.mix=savedMix;
 lab.previewA=false;
 labCommit(false);labTab();listenLab(true)
}
function labMove(redo){
 if(lab.entry)return;
 let from=redo?lab.redo:lab.back,to=redo?lab.back:lab.redo;
 if(!from.length)return;
 let old=from.pop();to.push(labSnapshot());
 lab.now=old.now;lab.mut=old.mut;lab.previewA=false;
 labTab();listenLab(!voice)
}
function labCompare(a){
 flushLab();lab.previewA=a;labButtons();listenLab(!voice)
}
function finishLab(apply){
 if(!lab)return;
 flushLab();let before=lab,changed=labChanged(),playing=!!voice;
 const positionInMix=lab.solo?position()+active().offset:position();
 const returnPreview=apply&&changed&&before.previewA;
 before.observer.disconnect();pause(true);lab=null;
 closeModal();comparing=false;
 if(apply&&changed){
  edit(l=>{Object.assign(l,before.now);l.basis=copy(before.now);l.batch=0});
  if(playing)start(returnPreview?0:positionInMix%Math.max(.001,pcm.length/sr));
  if(active().mute||!active().level)notify('Настройки применены. Включи слой и проверь его уровень.')
 }else{
  syncSound();paused=before.oldpos;
  if(before.wasPlaying)start(before.oldpos);
  else updateTime()
 }
}
function labShortcut(e){
 if(lab.entry)return;
 let ctrl=e.ctrlKey||e.metaKey,k=e.code,fn;
 if(k==='Escape'&&$('#donorGrid')){e.preventDefault();$('#donorGrid').remove();return}
 if(ctrl&&k==='KeyZ')fn=()=>labMove(e.shiftKey);
 else if(ctrl&&k==='KeyY')fn=()=>labMove(true);
 else if(ctrl&&k==='Enter')fn=()=>finishLab(true);
 else if(!ctrl){
  if(k==='Space')fn=()=>$('#labPlay').click();
  if(k==='KeyL')fn=()=>$('#labLoop').click();
  if(k==='KeyA')fn=()=>labCompare(!lab.previewA);
  if(k==='KeyR')fn=()=>$('#surprise').click();
  if(/^Digit[1-6]$/.test(k))fn=()=>$$('.mutation')[+k.at(-1)-1].click()
 }
 if(fn){e.preventDefault();if(!e.repeat)fn()}
}
