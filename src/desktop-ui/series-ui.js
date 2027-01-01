// Per-layer variation, with lazy preview and the same renderer as project WAVs.
function openSeries(restore=null){
 if(stroke||gesture||seamDrag||lab||rack)return;
 commit();pause();release();
 const source=copy(soundData(doc)),project=projectSounds(),capacity=soundLimit-project.length;
 const state=restore?.state||ForgeSeries.settings(source);
 let excluded=restore?.excluded||new Set(),variants=[];
 const many=source.layers.length>1;
 const title=source.layers.map((l,i)=>'<option value="'+i+'">'+(i+1)+' · '+esc(layerTitle(l))+(l.mute?' · выкл.':'')+'</option>').join('');
 modal('Серия вариантов',
  '<div class="seriesTop">'+
  '<label>Что изменить<select id="seriesTarget">'+title+(many?'<option value="-1">Все слои вместе</option>':'')+'</select></label>'+
  '<label>Имя файлов<input id="seriesPrefix" maxlength="61" autocomplete="off" spellcheck="false"></label>'+
  '<label>Количество<input id="seriesCount" type="number" min="1" max="64" step="1"></label>'+
  '<label title="Одинаковый код и исходник повторяют серию">Код серии<input id="seriesSeed" type="number" min="1" max="999999" step="1"></label>'+
  '<button class="box" id="seriesReroll" title="Получить другие варианты с теми же настройками">'+I('dice',16)+'Ещё</button></div>'+
  '<div class="seriesGrid"><section><div class="row seriesHead"><h3>Что варьировать</h3><span class="spacer"></span><button id="seriesReset">Сбросить</button></div>'+
  '<div id="seriesFields"></div><small id="seriesHelp"></small></section>'+
  '<section><div class="row seriesHead"><label class="row"><input id="seriesAll" type="checkbox" checked>Все варианты</label><span class="spacer"></span>'+
  '<button id="seriesOriginal" class="box" title="Послушать неизменённый звук">'+I('play',15)+'Оригинал</button></div>'+
  '<div id="seriesList"></div></section></div>'+
  '<div class="seriesBottom row"><small id="seriesInfo" role="status"></small><span class="spacer"></span><button class="box" id="addSeries"></button>'+
  '<button class="primary" id="exportSeries"></button></div>','seriesDialog');
 const list=$('#seriesList'),fields=$('#seriesFields'),all=$('#seriesAll'),target=$('#seriesTarget');
 const code=$('#seriesSeed'),count=$('#seriesCount'),prefix=$('#seriesPrefix');
 const info=$('#seriesInfo'),add=$('#addSeries'),save=$('#exportSeries');
 target.value=state.target;target.disabled=!many;
 count.value=state.count;code.value=state.seed;prefix.value=state.prefix;
 const choices=()=>variants.filter((s,i)=>!excluded.has(i));
 const layer=s=>s.layers[state.target===-1?s.selected:state.target];
 function update(){
  const n=choices().length,muted=state.target>=0&&(layer(source).mute||!layer(source).level);
  all.disabled=variants.length===0;all.checked=n>0&&n===variants.length;all.indeterminate=n>0&&!all.checked;
  add.disabled=!n||n>capacity;save.disabled=!n;
  add.textContent='В проект · '+n;
  save.innerHTML=I('download',16)+'Экспорт WAV · '+n;
  info.textContent=!variants.length?'Включи хотя бы одно изменение и задай разброс.':
   !n?'Отметь нужные варианты справа.':
   muted?'Слой выключен или его уровень равен нулю. Проверь оригинал.':
   n>capacity?'Свободных мест в проекте · '+capacity+'. Можно выгрузить всю серию в WAV.':
   'Оригинал сохранится. В проект попадут отдельные звуки со всеми слоями.';
  info.classList.toggle('warning',!n||muted||n>capacity)
 }
 function summary(s){
  const l=layer(s),b=layer(source),summary=[];
  if(state.ranges.power)summary.push('сила '+fmt(l.power,1));
  if(state.ranges.pitch){
   const ratio=(2**((l.pitch-b.pitch)/12)-1)*100;
   summary.push('тон '+(ratio>0?'+':'')+fmt(ratio,1)+' %')
  }
  if(state.ranges.duration)summary.push(fmt(l.duration,l.duration<.2?3:2)+' с');
  if(state.ranges.contact)summary.push('контакт '+l.source.contact);
  if(!summary.length&&state.ranges.seed)summary.push('зерно '+l.seed);
  return summary.join('  ·  ')||esc(layerTitle(l))
 }
 function drawRows(){
  const scroll=list.scrollTop;
  list.innerHTML=variants.map((s,i)=>'<div class="row seriesRow"><label class="row"><input type="checkbox" aria-label="Выбрать '+esc(s.name)+'" '+(excluded.has(i)?'':'checked')+'>'+
    '<span><b title="'+esc(s.name)+'.wav">'+esc(s.name)+'.wav</b><small>'+summary(s)+'</small></span></label>'+
    '<button class="icon seriesPlay" title="Слушать '+esc(s.name)+'">'+I('play',16)+'</button></div>').join('')||
    '<div class="seriesEmpty">Сейчас все параметры зафиксированы.</div>';
  list.scrollTop=scroll;
  $$('.seriesPlay').forEach((b,i)=>b.onclick=()=>preview(soundMix(variants[i]),b));
  $$('#seriesList input').forEach((el,i)=>el.onchange=()=>{
   if(el.checked)excluded.delete(i);else excluded.add(i);
   update()
  });
  update()
 }
 function redraw(){
  release();
  state.count=clamp(Math.round(+count.value||1),1,64);
  state.seed=clamp(Math.round(+code.value||1),1,999999);
  state.prefix=ForgeSeries.prefix(prefix.value);
  for(const k of ['count','seed','prefix'])({count,seed:code,prefix})[k].value=state[k];
  variants=ForgeSeries.generate(source,state);
  drawRows()
 }
 function controls(){
  const dials=ForgeSeries.controls(source,state.target);
  const primary=dials.filter(d=>['power','pitch','duration','contact','seed'].includes(d.key));
  const others=dials.filter(d=>!primary.includes(d));
  function row(d){
   const k=d.key,on=!!state.ranges[k],seed=k==='seed',v=state.ranges[k]||d.initial;
   return '<div class="seriesDial" data-dial="'+k+'" title="'+esc(d.hint)+'">'+
    '<label class="row"><input type="checkbox" '+(on?'checked':'')+'><span>'+esc(d.name)+'</span></label>'+
    (seed?'<span class="seriesSeedHint"></span>':
     '<input type="range" min="0" max="'+d.max+'" step="'+d.step+'" aria-label="Разброс · '+esc(d.name)+'" value="'+v+'">'+
     '<label class="spread">±<input type="number" min="0" max="'+d.max+'" step="'+d.step+'" aria-label="Точный разброс · '+esc(d.name)+'" value="'+v+'"><span>'+d.unit+'</span></label>')+'</div>'
  }
  fields.innerHTML=primary.map(row).join('')+'<details><summary>Ещё параметры · '+others.length+'</summary>'+others.map(row).join('')+'</details>';
  for(const el of $$('.seriesDial')){
   const key=el.dataset.dial;
   const box=el.querySelector('[type=checkbox]'),slider=el.querySelector('[type=range]'),exact=el.querySelector('[type=number]');
   function sync(){
    el.classList.toggle('fixed',!box.checked);
    if(slider){
     slider.disabled=exact.disabled=!box.checked;
     rangeStyle(slider);
    }else el.querySelector('.seriesSeedHint').textContent=box.checked?'Новое у каждого варианта':'Как в оригинале'
   }
   function commitValue(){
    if(box.checked)state.ranges[key]=slider?+slider.value:1;
    else delete state.ranges[key];
    sync();redraw()
   }
   box.onchange=commitValue;
   if(slider){
    slider.oninput=()=>{rangeStyle(slider);exact.value=slider.value};
    slider.onchange=commitValue;
    exact.onchange=()=>{slider.value=exact.value||0;exact.value=slider.value;commitValue()}
   }
   sync()
  }
  $('#seriesHelp').textContent='Сними галочку, чтобы зафиксировать параметр. «п.» — пункты шкалы.'+
    (source.seam?' Длина и переходы цикла зафиксированы.':'')+
    (state.target===-1?' Общий разброс для всех слоёв. Числа справа для выбранного слоя.':'')
 }
 $('#seriesReset').onclick=()=>{
  state.ranges=ForgeSeries.settings(source,state.target).ranges;
  controls();redraw()
 };
 target.onchange=()=>{
  const defaults=ForgeSeries.settings(source,+target.value);
  if(state.prefix===ForgeSeries.settings(source,state.target).prefix)prefix.value=defaults.prefix;
  state.target=+target.value;state.ranges=defaults.ranges;
  controls();redraw()
 };
 for(const el of [count,code,prefix])el.onchange=redraw;
 $('#seriesReroll').onclick=()=>{code.value=uid();excluded.clear();redraw()};
 $('#seriesOriginal').onclick=e=>preview(soundMix(source),e.currentTarget);
 all.onchange=()=>{
  excluded.clear();
  $$('#seriesList input').forEach((el,i)=>{el.checked=all.checked;if(!all.checked)excluded.add(i)});
  update()
 };
 add.onclick=()=>{
  const selected=choices();
  if(!selected.length||selected.length>capacity)return;
  closeModal();changeSound(project.concat(ForgeSeries.projectNames(selected,project)),project.length,true);
  notify('Добавлено звуков · '+selected.length+' · Отмена всей серии по Ctrl + Z')
 };
 save.onclick=()=>{
  const selected=choices();
  if(!selected.length)return;
  const snapshot={state,excluded,rows:list.scrollTop,advanced:fields.querySelector('details').open,dials:fields.scrollTop};
  closeModal();exportSounds(selected,()=>openSeries(snapshot),true)
 };
 controls();redraw();
 if(restore){
  fields.querySelector('details').open=restore.advanced;
  fields.scrollTop=restore.dials;list.scrollTop=restore.rows
 }
}
