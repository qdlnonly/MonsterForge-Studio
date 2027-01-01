let tabSignature='',lastSource=-1;
const nameKey=s=>s.trim().normalize().toLowerCase();
function validSoundName(s){
 return typeof s==='string'&&s.length>0&&s.length<=64&&s===s.trim()&&!/[\x00-\x1f]/.test(s)
}
function cutLabel(s,n){return s.slice(0,n).replace(/[\uD800-\uDBFF]$/,'').trimEnd()}
function otherName(source,number){
 const used=new Set(projectSounds().map(s=>nameKey(s.name)));
 for(let i=number;;i++){
  const suffix=i===1?' (копия)':' (копия '+i+')';
  const name=source?cutLabel(source,64-suffix.length)+suffix:'Звук '+i;
  if(!used.has(nameKey(name)))return name
 }
}
function drawSoundBar(){
 const sounds=projectSounds(),nav=$('#soundTabs');
 const signature=JSON.stringify([doc.soundIndex,...sounds.map(s=>[s.name,s.seam])]);
 if(signature===tabSignature)return;
 tabSignature=signature;
 $('#soundList b').textContent=sounds.length;
 $('#demoSound').hidden=sounds.length!==1;
 $('#copyElement').hidden=sounds.length<2;
 $('#addSound').disabled=$('#cloneSound').disabled=sounds.length>=soundLimit;
 $('#deleteSound').disabled=$('#copyElement').disabled=sounds.length<2;
 $('#copyElement').title=sounds.length<2?'Добавь второй звук, чтобы переносить слои и настройки':'Скопировать слой, тембр, жест или другие настройки из другого звука';
 nav.innerHTML=sounds.map((s,i)=>'<button data-index="'+i+'" aria-pressed="'+(i===doc.soundIndex)+'" title="'+esc(s.name)+(s.seam?' · Цикл':'')+'">'+I(s.seam?'loop':'growl',15)+'<span>'+esc(s.name)+'</span></button>').join('');
 const b=nav.children[doc.soundIndex];
 if(b.offsetLeft<nav.scrollLeft)nav.scrollLeft=b.offsetLeft;
 else if(b.offsetLeft+b.offsetWidth>nav.scrollLeft+nav.clientWidth)nav.scrollLeft=b.offsetLeft+b.offsetWidth-nav.clientWidth
}
function changeSound(sounds,index,record=false){
 if(stroke||gesture||seamDrag)return;
 const resume=!!voice;pause(true);release();commit();
 if(record)begin();
 lastSource=record&&index<sounds.length-1?-1:doc.soundIndex;
 doc=workOn(doc.title,sounds,index);comparing=false;
 page=doc.seam?'cycle':'pad';takeView=false;
 if(record)commit();
 refresh(resume)
}
function switchSound(index){
 if(index!==doc.soundIndex)changeSound(projectSounds(),index)
}
function nameDialog(mode){
 const rename=mode==='rename',clone=mode==='clone',sounds=projectSounds(),l=active();
 if(!rename&&sounds.length>=soundLimit)return;
 const motionOptions=l.source?Object.fromEntries(Object.entries(ForgeSources.paths).map(([k,a])=>[k,a[0]])):actions;
 const defaultMotion=l.source?ForgeSources.preset(l).motion:'growl';
 const help=rename?'Это имя будет на вкладке и в имени WAV.':clone?'У копии будут свои слои, кривые и настройки цикла. Их можно менять независимо.':'Один слой с источником «'+esc(layerTitle(l))+'» и записью выбранного слоя. Жест и кривые можно настроить заново.';
 modal(rename?'Переименовать звук':clone?'Дублировать звук':'Новый звук','<form id="soundForm"><label>Название звука<input id="soundName" class="field" placeholder="Например, Погоня" maxlength="64" required></label>'+
 (rename||clone?'':'<label>Начальный жест<select id="newAction">'+Object.keys(motionOptions).map(k=>'<option value="'+k+'" '+(k===defaultMotion?'selected':'')+'>'+motionOptions[k]+'</option>').join('')+'</select></label>')+
 '<p id="soundHint" aria-live="polite"></p><div class="row"><button type="button" class="box" id="soundCancel">Отмена</button><span class="spacer"></span><button class="primary" id="confirmSound">'+(rename?'Готово':clone?'Создать копию':'Создать звук')+'</button></div></form>','soundDialog');
 const input=$('#soundName');input.value=rename?doc.soundName:otherName(clone?doc.soundName:'',clone?1:sounds.length+1);
 function validate(){
  const name=input.value.trim(),duplicate=sounds.some((s,i)=>(!rename||i!==doc.soundIndex)&&nameKey(s.name)===nameKey(name));
  const error=duplicate?'Этот звук уже есть в проекте. Выбери другое имя.':!validSoundName(name)?'Введи название звука.':'';
  $('#confirmSound').disabled=!!error;$('#soundHint').classList.toggle('warning',!!error);$('#soundHint').innerHTML=error||help;
  return !error
 }
 input.oninput=validate;validate();input.focus();input.select();
 $('#soundCancel').onclick=closeModal;
 $('#soundForm').onsubmit=e=>{
  e.preventDefault();if(!validate())return;
  const name=input.value.trim(),action=$('#newAction')?.value;
  closeModal();
  if(rename){edit(()=>doc.soundName=name);return}
  if(clone)sounds.push({...soundData(doc),name});
  else{
   const base=l.source?sourceLayer(l.source.id):fresh(l.preset,action);
   if(l.source)base.path=ForgeSources.path(action);
   const next=Object.assign(base,copy(tone(l)),{live:l.live,bend:Array(9).fill(0),amp:Array(9).fill(100)});
   next.origin=copy(tone(next));next.basis=copy(next.origin);
   sounds.push({...soundData(initial()),name,layers:[next]})
  }
  changeSound(sounds,sounds.length-1,true)
 }
}
function deleteSound(){
 const sounds=projectSounds();if(sounds.length<2)return;
 modal('Удалить звук?','<p>«'+esc(doc.soundName)+'» и все его слои будут удалены из проекта. Вернуть их можно через Ctrl + Z.</p><div class="row"><button id="keepSound" class="box">Отмена</button><span class="spacer"></span><button class="box warning" id="removeSound">'+I('trash')+'Удалить звук</button></div>','soundDialog');
 $('#keepSound').onclick=closeModal;
 $('#removeSound').onclick=()=>{
  closeModal();sounds.splice(doc.soundIndex,1);changeSound(sounds,Math.min(doc.soundIndex,sounds.length-1),true);lastSource=-1
 }
}
function soundDetail(s){
 const plan=loopPlan(s.layers,s.seam,s);
 return fmt(plan.sec+MasterFX.tailFrames(s.fx,s.seam)/sr)+' с'+(s.seam?' · Цикл':'')
}
function soundList(){
 const sounds=projectSounds();
 modal('Звуки проекта','<input id="findSound" class="field" type="search" placeholder="Найти по названию" aria-label="Найти звук"><div class="soundRows">'+sounds.map((s,i)=>
  '<div class="soundRow row"><button class="icon listenSound" title="Послушать '+esc(s.name)+'">'+I('play',16)+'</button><button class="switchRow" data-index="'+i+'" aria-pressed="'+(i===doc.soundIndex)+'"><span>'+esc(s.name)+'</span><small>'+soundDetail(s)+'</small>'+I(i===doc.soundIndex?'check':'right',16)+'</button></div>').join('')+'<p id="noSounds" hidden>Звуков с таким названием нет.</p></div><button id="demoList" class="box">'+I('folder',16)+'Открыть пример «Ледяной дракон»</button>','soundDialog');
 $('#demoList').onclick=()=>{closeModal();openDragon()};
 listenRows(sounds);
 for(const b of $$('.switchRow'))b.onclick=()=>{closeModal();switchSound(+b.dataset.index)};
 $('#findSound').oninput=e=>{
  let count=0;
  $$('.soundRow').forEach((el,i)=>{el.hidden=!nameKey(sounds[i].name).includes(nameKey(e.target.value));if(!el.hidden)count++});
  $('#noSounds').hidden=!!count
 };
 $('#findSound').focus()
}
function soundMix(s){return mix(s.layers,s.seam,s)}
function listenRows(sounds){
 $$('.listenSound').forEach((b,i)=>b.onclick=()=>preview(soundMix(sounds[i]),b))
}
const copyKinds={
 layer:['Слой целиком','Добавится отдельный слой с тембром, жестом, записью, кривыми и положением на шкале. Режим цикла останется у текущего звука.'],
 voice:['Источник и тембр','Заменит источник и его настройки. Движение, запись, длительность и кривые останутся прежними.'],
 gesture:['Жест и длительность','Перенесёт движение по обеим осям и длину фразы. Оси подстроятся под текущий источник. Длинные переходы сократятся до длины слоя.'],
 curves:['Кривые высоты и громкости','Перенесёт кривые высоты и громкости из настроек источника. Длительность и переходы останутся прежними.'],
 recording:['Запись, подмес и зерно','Скопирует исходную запись и её настройки. В проекте хранится один экземпляр каждой загруженной записи.'],
 cycle:['Форма и настройки цикла','Перенесёт режим и ширину стыка для всего звука и форму цикла для выбранного слоя. Исходный жест сохранится.'],
 fx:['Эффект и эквалайзер','Перенесёт эффект, его кривые, эквалайзер, выходной уровень и нормализацию на весь звук. Слои останутся прежними.'],
 timing:['Положение, длина и переходы','Перенесёт смещение, длину слоя, режим «Ровная громкость», время и форму нарастания и затухания.']
};
function copyInto(destination,s,source,kind){
 if(kind==='fx'){destination.fx=copy(s.fx);return}
 const gesturePath=kind==='gesture'?sourceGesture(source,loopPlan(s.layers,s.seam,s)):null;
 const l=destination.layers[destination.selected];
  if(kind==='layer'){destination.layers.push(copy(source));destination.selected=destination.layers.length-1;return}
  if(kind==='cycle'){
   for(const k of ['seam','seamAuto','seamMs'])destination[k]=s[k];
   l.cycleShape=source.cycleShape;l.cycleEdits=copy(source.cycleEdits);return
  }
  if(kind==='gesture'){
   l.path=copy(gesturePath);l.live=true;l.drawn=source.drawn||sourceGroup(l)!==sourceGroup(source)||source.cycleShape!=='gesture';l.action=source.action;
   duration(l,source.duration);l.cycleShape='gesture';return
  }
  const fields={voice:[...toneKeys.filter(k=>!['mix','grain','recording','bend','amp'].includes(k)),'live'],curves:['bend','amp'],recording:['recording','mix','grain'],timing:['offset','duration','fi','fo','bi','bo']}[kind];
  for(const k of fields)l[k]=copy(source[k]);
  if(kind==='voice'){
   const fromSource=!!l.source;
   if(source.source)l.source=copy(source.source);else delete l.source;
   l.origin=copy(tone(l));
   if(source.source||fromSource)l.drawn=true
  }
  if(kind==='timing')l.steady=!!source.steady;
  if(kind==='timing'||kind==='voice')duration(l,l.duration);
  if(kind!=='timing'){l.basis=copy(tone(l));l.batch=0}

}
function applyPart(s,source,kind){
 edit(()=>{
  copyInto(doc,s,source,kind);
  if(kind==='cycle')page='cycle';
  if(kind==='gesture')page='motion'
 },true)
}
function copyDialog(){
 const sounds=projectSounds();if(sounds.length<2)return;
 const destination='«'+esc(doc.soundName)+'»';
 modal('Взять из другого звука','<div class="partForm"><label>Из какого звука<div class="row"><select id="fromSound">'+sounds.map((s,i)=>i===doc.soundIndex?'':'<option value="'+i+'">'+esc(s.name)+'</option>').join('')+'</select><button class="icon box" id="listenFrom" title="Послушать исходный звук" type="button">'+I('play',16)+'</button></div></label>'+
 '<label>Исходный слой<select id="fromLayer"></select></label><label>Что скопировать<select id="copyKind">'+Object.entries(copyKinds).map(([k,a])=>'<option value="'+k+'">'+a[0]+'</option>').join('')+'</select></label></div>'+
 '<div class="toSound"><b id="copyTarget"></b><p id="copyHint"></p></div><div class="row"><button class="box" id="copyCancel">Отмена</button><span class="spacer"></span><button class="box" id="previewPart">'+I('play',15)+'Слушать результат</button><button id="applyElement" class="primary"></button></div>','soundDialog');
 const from=$('#fromSound'),layer=$('#fromLayer'),kind=$('#copyKind');
 const current=()=>sounds[+from.value];
 if(sounds[lastSource]&&lastSource!==doc.soundIndex)from.value=String(lastSource);
 if(doc.layers.length>=8)kind.value='voice';
 function updateHint(){
  const append=kind.value==='layer',full=append&&doc.layers.length>=8;
  layer.disabled=kind.value==='fx';
  $('#copyTarget').innerHTML='В '+destination+' · '+(kind.value==='fx'?'все слои':append?'новый слой':'слой '+(doc.selected+1)+' · '+esc(layerTitle(active())));
  $('#copyHint').textContent=full?'В этом звуке уже 8 слоёв. Выбери отдельные настройки или освободи слой.':copyKinds[kind.value][1];
  $('#copyHint').classList.toggle('warning',full);
  $('#previewPart').disabled=$('#applyElement').disabled=full;$('#applyElement').innerHTML=I(append?'plus':'paste',16)+(append?'Добавить слой':'Скопировать')
 }
 function sourceChanged(){
  release();
  layer.innerHTML=current().layers.map((l,i)=>'<option value="'+i+'">'+(i+1)+' · '+esc(layerTitle(l))+' · '+performanceName(l)+' · '+fmt(l.duration)+' с'+(l.mute?' · выкл.':'')+'</option>').join('');
  layer.value=String(current().selected);updateHint()
 }
 $('#listenFrom').onclick=e=>preview(soundMix(current()),e.currentTarget);
 $('#previewPart').onclick=e=>{
  const result=copy(soundData(doc)),s=current();
  copyInto(result,s,s.layers[+layer.value],kind.value);
  const a=soundMix(result);
  if(!audible(a)){$('#copyHint').textContent='В результате тишина. Проверь, включены ли слои и есть ли громкость.';return}
  preview(a,e.currentTarget)
 };
 from.onchange=sourceChanged;kind.onchange=layer.onchange=()=>{release();updateHint()};sourceChanged();
 $('#copyCancel').onclick=closeModal;
 $('#applyElement').onclick=()=>{
  const s=current(),what=kind.value,source=s.layers[+layer.value];
  if(what==='layer'&&doc.layers.length>=8)return;
  lastSource=+from.value;closeModal();applyPart(s,source,what);
  notify('Из «'+s.name+'» · '+copyKinds[what][0]+' · Отменить Ctrl + Z')
 }
}
function openDragon(){replaceDocument(...checkProject(dragonExample()))}
function installSounds(){
 $('#demoSound').onclick=openDragon;
 const nav=$('#soundTabs');
 nav.onclick=e=>{const b=e.target.closest('button');if(b)switchSound(+b.dataset.index)};
 nav.ondblclick=e=>{if(e.target.closest('button'))nameDialog('rename')};
 nav.onwheel=e=>{if(nav.scrollWidth>nav.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();nav.scrollLeft+=e.deltaY}};
 $('#soundList').onclick=soundList;
 $('#addSound').onclick=()=>nameDialog('new');$('#cloneSound').onclick=()=>nameDialog('clone');$('#renameSound').onclick=()=>nameDialog('rename');
 $('#deleteSound').onclick=deleteSound;$('#copyElement').onclick=copyDialog;$('#exportSounds').onclick=exportSounds
}
