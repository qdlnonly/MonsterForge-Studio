// Drafts are ordinary sounds, generated from one immutable snapshot.
// Render audio lazily, only for the item being heard or exported.
function openTakes(restore=null){
 if(stroke||gesture||seamDrag||lab||rack)return;
 commit();pause();release();
 const source=copy(soundData(doc)),project=projectSounds(),capacity=soundLimit-project.length;
 const emotions=[{id:'none',name:'Исходная',hint:'Сохрани характер голоса или выбери эмоцию.'},...Character.emotions];
 let emotion=emotions[0],base=source,drafts=[],excluded=new Set();
 const randomSeed=()=>1+Math.floor(Math.random()*999999);
 modal('Эмоции и дубли',
  '<div class="takeGrid"><section><div class="row"><h3>Эмоция</h3><span class="spacer"></span><button id="takeOriginal" class="box">'+I('play',15)+'Оригинал</button></div>'+
  '<div class="emotionGrid">'+emotions.map(m=>'<button data-emotion="'+m.id+'" title="'+esc(m.hint)+'">'+esc(m.name)+'</button>').join('')+'</div>'+
  '<label class="fxSlider"><b>Сила</b><input type="range" min="0" max="100" value="70" id="emotionDepth"><output></output></label>'+
  '<p id="emotionHint"></p><div class="row"><button id="takeBase" class="box">'+I('play',15)+'Слушать</button><button id="applyEmotion" class="primary">Применить к звуку</button></div>'+
  '<div class="takeRule"></div><div class="row"><h3>Различия дублей</h3><span class="spacer"></span><select id="takeCount" aria-label="Количество дублей">'+[4,8,10,12,16,20].map(n=>'<option value="'+n+'"'+(n===10?' selected':'')+'>'+n+' шт.</option>').join('')+'</select></div>'+
  '<label class="fxSlider"><b>Разброс</b><input type="range" min="1" max="100" value="40" id="takeDepth"><output></output></label>'+
  '<div id="takeKinds" class="row">'+[['tone','Тембр'],['gesture','Жест'],['timing','Время']].map(([key,title])=>'<label class="row"><input type="checkbox" data-vary="'+key+'" '+(source.seam&&key==='timing'?'disabled':'checked')+'>'+title+'</label>').join('')+'</div>'+
  '<p id="takeHint"></p><div class="row"><label for="takeSeed">Зерно серии</label><input id="takeSeed" type="number" min="1" max="999999" value="'+randomSeed()+'"><span class="spacer"></span><button id="rerollTakes" class="box">'+I('reset',15)+'Ещё серия</button></div></section>'+
  '<section class="fxBands"><div class="row"><h3 id="takeTitle">Дубли</h3><span class="spacer"></span><label class="row"><input id="allTakes" type="checkbox" checked>Все</label></div>'+
  '<div id="takeList"></div><div id="takeInfo" role="status"></div><div class="row"><button class="box" id="exportTakes">'+I('download',16)+'В WAV</button>'+
  '<span class="spacer"></span><button class="primary" id="addTakes"></button></div></section></div>','soundDialog takeDialog');
 const strength=$('#emotionDepth'),depth=$('#takeDepth'),seed=$('#takeSeed'),count=$('#takeCount'),all=$('#allTakes');
 const flags=()=>Object.fromEntries($$('[data-vary]').map(b=>[b.dataset.vary,b.checked]));
 const selected=()=>drafts.filter((_,i)=>!excluded.has(i));
 const result=$('#takeInfo'),add=$('#addTakes'),save=$('#exportTakes');
 function selection(){
  const n=selected().length;
  all.checked=n===drafts.length&&n>0;all.indeterminate=n>0&&n<drafts.length;all.disabled=!drafts.length;
  add.disabled=!n||n>capacity;save.disabled=!n;
  add.textContent='В проект · '+n;
  result.textContent=n>capacity?'В проекте свободно мест · '+capacity+'. Сними лишние отметки или выбери WAV.':
   !n?'Отметь дубли, которые хочешь оставить.':'Каждый выбранный дубль станет отдельным звуком. Оригинал сохранится.';
  result.classList.toggle('warning',n>capacity)
 }
 function regenerate(){
  release();
  const opts=flags(),ok=Object.values(opts).some(Boolean);
  seed.value=clamp(Math.round(+seed.value||1),1,999999);
  $('#takeHint').textContent=!ok?'Выбери хотя бы одно различие.':source.seam?'Длина цикла и позиции слоёв зафиксированы.':'«Время» меняет длину, смещения и переходы слоёв.';
  $('#takeHint').classList.toggle('warning',!ok);
  const names=new Set(project.map(s=>nameKey(s.name)));
  const suffix=emotion.id==='none'||!+strength.value?'': ' · '+emotion.name;
  drafts=Array.from({length:ok?+count.value:0},(_,index)=>{
   const s=Character.vary(base,{...opts,depth:+depth.value,seed:+seed.value,index});
   let n=index+1;
   do {
    const end=suffix+' · '+String(n++).padStart(2,'0');
    s.name=cutLabel(source.name,64-end.length)+end
   }while(names.has(nameKey(s.name)));
   names.add(nameKey(s.name));return s
  });
  const box=$('#takeList'),scroll=box.scrollTop;
  box.innerHTML=drafts.map((s,i)=>'<div class="row"><input type="checkbox" aria-label="Выбрать дубль '+(i+1)+'" '+(excluded.has(i)?'':'checked')+'><button class="takePreview" title="'+esc(s.name)+'">'+I('play',15)+'<span>'+esc(s.name)+'</span><small>'+soundDetail(s)+'</small></button></div>').join('');
  box.scrollTop=scroll;
  $$('#takeList input').forEach((el,i)=>el.onchange=()=>{if(el.checked)excluded.delete(i);else excluded.add(i);selection()});
  $$('.takePreview').forEach((b,i)=>b.onclick=()=>preview(soundMix(drafts[i]),b));
  selection()
 }
 function choose(play){
  for(const b of $$('[data-emotion]'))b.ariaPressed=b.dataset.emotion===emotion.id;
  strength.disabled=emotion.id==='none';
  $('#applyEmotion').disabled=strength.disabled||!+strength.value;
  base=strength.disabled?source:Character.emote(source,emotion.id,+strength.value);
  $('#emotionHint').textContent=emotion.hint;
  regenerate();
  if(play)$('#takeBase').click()
 }
 for(const r of [strength,depth]){
  const update=()=>{rangeStyle(r);r.nextElementSibling.textContent=r.value+' %'};
  r.oninput=update;update();
  r.onchange=()=>r===strength?choose(true):regenerate()
 }
 for(const b of $$('[data-emotion]'))b.onclick=()=>{emotion=emotions.find(m=>m.id===b.dataset.emotion);choose(true)};
 $('#takeOriginal').onclick=e=>preview(soundMix(source),e.currentTarget);
 $('#takeBase').onclick=e=>preview(soundMix(base),e.currentTarget);
 $('#applyEmotion').onclick=()=>{closeModal();edit(()=>doc.layers=base.layers,true)};
 for(const el of [count,seed,...$$('[data-vary]')])el.onchange=regenerate;
 $('#rerollTakes').onclick=()=>{seed.value=randomSeed();regenerate()};
 all.onchange=()=>{
  excluded.clear();
  $$('#takeList input').forEach((el,i)=>{el.checked=all.checked;if(!all.checked)excluded.add(i)});
  selection()
 };
 add.onclick=()=>{
  const list=selected();
  if(!list.length||list.length>capacity)return;
  closeModal();changeSound(project.concat(list),project.length,true);
  notify('Добавлено дублей · '+list.length+' · Отмена всей серии по Ctrl + Z')
 };
 save.onclick=()=>{
  const list=selected(),snapshot={emotion,excluded,opts:flags(),depth:depth.value,strength:strength.value,
   count:count.value,seed:seed.value,scroll:$('#takeList').scrollTop};
  closeModal();exportSounds(list,()=>openTakes(snapshot))
 };
 if(restore){
  emotion=restore.emotion;excluded=restore.excluded;
  depth.value=restore.depth;strength.value=restore.strength;count.value=restore.count;seed.value=restore.seed;
  for(const el of $$('[data-vary]'))el.checked=restore.opts[el.dataset.vary];
  depth.oninput();strength.oninput()
 }
 choose(false);if(restore)$('#takeList').scrollTop=restore.scroll
}
