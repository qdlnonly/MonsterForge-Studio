// The reference stays in this window. Only the numerical profile goes to the fitter.
(()=>{
 const limit=30*sr, labels=['63','125','250','500','1к','2к','4к','8к'];
 const number=(x,n=0)=>Number.isFinite(x)?fmt(x,n):'—';
 const fields=[
  ['Звучание, мс','activeMs',0],['Атака, мс','attackMs',1],['Спад, мс','decayMs',0],
  ['Основной тон, Гц','pitchHz',0],['Центр спектра, Гц','centroidHz',0],
  ['Уровень RMS, дБFS','rmsDb',1],['Пик, дБFS','peakDb',1]
 ];
 // No object URL, project asset or local storage entry is created.
 let clip=null,family='auto',preset='';
 $('#openReference').onclick=()=>{
  if(stroke||gesture||seamDrag||lab||rack||$('#modal').open)return;
  pause();release();
  modal('Синтез по референсу',`
   <div id="refPanel">
    <input type="file" id="refFile" accept=".wav,audio/wav,audio/x-wav" hidden>
    <div id="refWelcome">
     <button id="refChoose">${I('upload',25)}
      <b>Выбрать WAV или перетащить сюда</b>
      <small>До 60 секунд и 32 МиБ · Моно или стерео</small>
     </button>
     <div>Выдели один звук, например шаг или рык. Studio измерит его атаку, громкость и спектр, а затем подберёт настройки синтеза. Можно также сравнить запись с текущим звуком проекта.</div>
     <small>Запись обрабатывается локально и не добавляется в проект.</small>
    </div>
    <div id="refLoaded" hidden>
     <div class="row refFileRow">
      <b id="refFilename" dir="auto"></b><small id="refLength"></small><span class="spacer"></span>
      <button id="refReplace">${I('folder',16)}Другой WAV</button>
      <button class="icon" id="refClear" aria-label="Убрать запись из памяти" title="Убрать запись из памяти">${I('trash',16)}</button>
     </div>
     <div id="refWave" title="Проведи по волне, чтобы выделить один звук. Границы можно сдвигать.">
      <canvas id="refCanvas"></canvas><div id="refSelection"></div>
     </div>
     <div class="row refRange">
      <label>Начало <input id="refFrom" type="number" step=".001" min="0"> с</label>
      <label>Конец <input id="refTo" type="number" step=".001" min="0"> с</label>
      <button id="refReset" title="Вернуть исходное выделение">${I('reset',15)}Сбросить</button>
      <span class="spacer"></span><small id="refSpan"></small>
     </div>
     <div class="row refControls">
      <button id="refPlayA" class="refA">${I('play',14)}A · Референс</button>
      <button id="refPlayB" class="refB" disabled>${I('play',14)}<span>B · Синтез</span></button>
      <select id="refTake" aria-label="Вариант синтеза для сравнения и добавления в проект" hidden></select>
      <button id="refBest" title="Вернуть вариант с наименьшим расхождением по измерениям" hidden>Лучший по замерам</button>
      <span class="spacer"></span>
      <button id="refCurrent" title="Сравнить с текущим звуком проекта">Сравнить с текущим</button>
      <button id="refReturn" hidden>Вернуть синтез</button>
     </div>
     <div id="refReadings" hidden>
      <table id="refMetrics"><thead><tr><th>Параметр</th><th class="refA">A</th><th class="refB">B</th></tr></thead><tbody></tbody></table>
      <div class="refFeedback">
       <div class="row refHeading"><b>Энергия по частотам</b><span class="spacer"></span><small>Гц</small></div>
       <div id="refBands"></div>
       <div id="refHints"></div>
      </div>
     </div>
     <div id="refNote"></div>
     <div class="row refAction">
      <label>Источник <select id="refFamily"><option value="auto">Автоподбор</option>${sourceGroups.map(g=>'<option value="'+g.id+'">'+esc(g.name)+'</option>').join('')}</select></label>
      <select id="refPreset" aria-label="Базовый звук" title="Базовый звук для подбора" hidden></select>
      <button id="refFit" class="primary"></button>
      <span class="spacer"></span>
      <button id="refCancel" hidden>Остановить</button>
      <button id="refAdd" disabled>${I('plus',17)}Добавить в проект</button>
     </div>
     <small id="refStatus" role="status"></small>
    </div>
    <div id="refError" role="alert" hidden></div>
   </div>`,'referenceDialog');
  const panel=$('#refPanel'),file=$('#refFile'),from=$('#refFrom'),to=$('#refTo'),waveBox=$('#refWave'),
        selection=$('#refSelection'),select=$('#refFamily'),playA=$('#refPlayA'),playB=$('#refPlayB'),
        fit=$('#refFit'),add=$('#refAdd'),current=$('#refCurrent'),back=$('#refReturn'),cancel=$('#refCancel');
  const exact=$('#refPreset'),take=$('#refTake'),best=$('#refBest');
  let session=null,b=null,loading=false;
  const alive=()=>panel.isConnected;
  const fail=(msg='')=>{if(alive()){$('#refError').textContent=msg;$('#refError').hidden=!msg}};
  const status=msg=>{if(alive())$('#refStatus').textContent=msg};
  function presets(){
   exact.hidden=family==='auto';
   exact.innerHTML='<option value="">Любой пресет</option>'+sourceIndex.filter(item=>item.group===family).map(item=>
    '<option value="'+esc(item.id)+'">'+esc(item.title)+'</option>').join('');
   exact.value=preset
  }
  const reroll=()=>clip?.versions?.some(v=>v.family===family&&v.preset===preset);
  const nearest=()=>clip.versions.reduce((a,b)=>a.comparison.distance<=b.comparison.distance?a:b);
  function remember(candidate){
   candidate.number=++clip.attempt;
   clip.last=candidate;
   clip.versions.push(candidate);
   // Keep the five most recent attempts and the nearest measured match.
   if(clip.versions.length>6)clip.versions.splice(nearest()===clip.versions[0]?1:0,1)
  }
  function recall(candidate){
   fail();release();
   clip.last=candidate;
   family=candidate.family;preset=candidate.preset;
   presets();display(candidate)
  }
  take.onchange=()=>recall(clip.versions[+take.value]);
  best.onclick=()=>recall(nearest());
  function controls(){
   const busy=loading||!!session, full=projectSounds().length>=soundLimit;
   for(const el of [from,to,select,exact,take,back,$('#refReplace'),$('#refChoose'),$('#refClear'),$('#refReset')])el.disabled=busy;
   fit.disabled=current.disabled=busy||!clip?.profile;
   playA.disabled=busy||!clip||!validRange();
   playB.disabled=busy||!b;
   cancel.hidden=!session;
   add.hidden=!!session;add.disabled=busy||!b?.sound||full;
   fit.innerHTML=I(reroll()?'dice':'cast',16)+(reroll()?'Ещё вариант':'Синтезировать');
   fit.classList.toggle('primary',!b?.sound||full);
   add.classList.toggle('primary',!!b?.sound&&!full);
   back.hidden=!clip?.last||!!b?.sound;
   current.hidden=!back.hidden;
   take.hidden=best.hidden=!b?.sound||clip.versions.length<2;
   if(!take.hidden){
    const top=nearest();
    best.disabled=busy||b===top;
    take.innerHTML=clip.versions.map((v,i)=>'<option value="'+i+'" title="'+esc(v.sound.layers.map(layerTitle).join(' + '))+'">Вариант '+v.number+(v===top?' ★':'')+'</option>').join('');
    take.value=clip.versions.indexOf(b);
    take.title='В памяти до шести вариантов этого фрагмента. ★ — ближайший по замерам.'
   }
   select.value=family;
   playB.querySelector('span').textContent=b&&!b.sound?'B · Текущий':'B · Синтез';
   playB.title=b?.name||'Сначала запусти синтез или сравнение';
   if(!busy)status(full?'В проекте уже '+soundLimit+' звука. Освободи место, чтобы добавить новый.':
    b?.sound?'Проверено вариантов — '+b.trials+'. Добавится новый звук без исходной записи. Для сравнения нажми A или B.':
    'Добавится отдельный звук с редактируемыми слоями. Запись останется только в памяти окна.')
  }
  function display(next){
   b=next;
   controls();
   const a=clip?.profile;
   $('#refReadings').hidden=!a;
   if(!a){$('#refNote').textContent='';return}
   const comparison=b?.comparison;
   $('#refMetrics tbody').innerHTML=fields.map(([title,key,digits])=>
    '<tr><td>'+title+'</td><td>'+number(a[key],digits)+'</td><td>'+number(b?.profile[key],digits)+'</td></tr>').join('');
   const highest=Math.max(1,...a.bands,...(b?.profile.bands||[]));
   $('#refBands').innerHTML=labels.map((label,i)=>{
    const pct=a.bands[i],other=b?.profile.bands[i];
    const hint=label+' Гц · A '+number(pct,1)+' %'+(b?' · B '+number(other,1)+' %':'');
    return '<div title="'+hint+'" aria-label="'+hint+'"><div><i style="height:'+100*pct/highest+'%"></i>'+
     (b?'<i style="height:'+100*other/highest+'%"></i>':'')+'</div>'+label+'</div>'
   }).join('');
   const length=a.activeMs>6000?'Звучание длиннее 6 с. Синтез сожмёт его до 6 с. ':'';
   $('#refNote').textContent=length+(a.peakDb>0?'Уровень выше 0 дБFS. Для прослушивания громкость снижена.':'');
   const hints=$('#refHints');
   if(!b){
    hints.innerHTML='<b>Что дальше</b><div>Выбери семейство звуков или оставь автоподбор. Нажми «Синтезировать», затем послушай A и B.</div>';
    return
   }
   const head=b.sound?'Синтез · '+b.sound.layers.map(layerTitle).join(' + '):'Текущий звук · '+b.name;
   const tips=comparison.hints.length?comparison.hints:['По основным измерениям звуки близки. Проверь тембр на слух.'];
   hints.innerHTML='<b title="'+esc(head)+'">'+esc(head)+'</b>'+tips.slice(0,3).map(t=>'<div>'+esc(t)+'</div>').join('');
  }
  function validRange(){
   return clip&&clip.left>=0&&clip.right<=clip.pcm.length&&clip.left<clip.right&&clip.right-clip.left<=limit
  }
  function drawSelection(){
   const {pcm,left,right}=clip;
   selection.style.left=100*left/pcm.length+'%';
   selection.style.width=100*Math.max(0,right-left)/pcm.length+'%';
   $('#refSpan').textContent=validRange()?'Выделено '+number((right-left)/sr,3)+' с · Потяни по волне для выбора':'Выбери один фрагмент до 30 с'
  }
  function analyze(){
   fail();release();
   clip.profile=clip.last=null;clip.versions=[];clip.attempt=0;
   if(!validRange())fail('Укажи начало и конец фрагмента в пределах записи. Максимум 30 секунд.');
   else try{
    clip.profile=ForgeReference.analyze(clip.pcm.subarray(clip.left,clip.right))
   }catch{fail('Не удалось измерить звук. Выдели более громкий или длинный фрагмент.')}
   drawSelection();display(null)
  }
  function setRange(left,right){
   clip.left=left;clip.right=right;
   from.value=+(left/sr).toFixed(3);
   to.value=+(right/sr).toFixed(3);
   drawSelection()
  }
  function drawWave(){
   if(!alive()||!clip)return;
   wave($('#refCanvas'),clip.pcm,getComputedStyle(panel).getPropertyValue('--refA'))
  }
  function drawFile(){
   $('#refWelcome').hidden=!!clip;
   $('#refLoaded').hidden=!clip;
   if(!clip){b=null;controls();return}
   $('#refFilename').textContent=clip.name;
   $('#refLength').textContent=number(clip.pcm.length/sr,3)+' с';
   from.max=to.max=Math.ceil(clip.pcm.length/sr*1000)/1000;
   setRange(clip.left,clip.right);drawWave();
   if(!clip.profile)analyze();else display(clip.last)
  }
  async function loadFile(f){
   if(!f||loading||session)return;
   release();fail();
   if(f.size>32*1024*1024)return fail('WAV больше 32 МиБ. Выбери файл меньшего размера.');
   if(!/\.wav$/i.test(f.name))return fail('Выбери WAV с одним или двумя каналами.');
   loading=true;controls();
   try{
    const bytes=await f.arrayBuffer();
    if(!alive())return;
    const pcm=ForgeReference.decode(new Uint8Array(bytes));
    clip={name:f.name,pcm,left:0,right:Math.min(limit,pcm.length)};
    drawFile()
   }catch(err){fail(/[а-яё]/i.test(err.message)?err.message:'Не удалось прочитать WAV. Выбери моно или стерео до 60 секунд в формате PCM или Float32.')}
   finally{loading=false;if(alive())controls()}
  }
  file.onchange=()=>{loadFile(file.files[0]);file.value=''};
  $('#refChoose').onclick=$('#refReplace').onclick=()=>file.click();
  $('#refClear').onclick=()=>{release();clip=null;fail();drawFile()};
  $('#refReset').onclick=()=>{
   const end=Math.min(limit,clip.pcm.length);
   if(clip.left===0&&clip.right===end)return;
   setRange(0,end);analyze()
  };
  panel.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect=loading||session?'none':'copy'};
  panel.ondrop=e=>{e.preventDefault();loadFile(e.dataTransfer.files[0])};
  select.onchange=()=>{family=select.value;preset='';presets();controls()};
  exact.onchange=()=>{preset=exact.value;controls()};
  from.onchange=to.onchange=()=>{
   const sample=el=>Math.min(clip.pcm.length,Math.round(el.valueAsNumber*sr));
   if(!Number.isFinite(from.valueAsNumber)||!Number.isFinite(to.valueAsNumber)||+from.value<0||+to.value<0||+from.value>+from.max||+to.value>+to.max){
    setRange(clip.left,clip.right);fail('Введи время в пределах записи.');return
   }
   const left=sample(from),right=sample(to);
   if(left===clip.left&&right===clip.right)return;
   clip.left=left;clip.right=right;analyze()
  };
  waveBox.onpointerdown=e=>{
   if(e.button||!e.isPrimary||loading||session)return;
   const rect=waveBox.getBoundingClientRect(),n=clip.pcm.length;
   const locate=ev=>Math.round(clamp((ev.clientX-rect.left)/rect.width,0,1)*n);
   const p=locate(e),dl=Math.abs(p-clip.left),dr=Math.abs(p-clip.right);
   const origin=validRange()&&Math.min(dl,dr)<n*9/rect.width?(dl<dr?clip.right:clip.left):p;
   const before=[clip.left,clip.right];
   waveBox.setPointerCapture(e.pointerId);
   release();
   waveBox.onpointermove=ev=>{
    const point=clamp(locate(ev),origin-limit,origin+limit);
    setRange(Math.min(point,origin),Math.max(point,origin))
   };
   waveBox.onlostpointercapture=()=>{
    waveBox.onpointermove=null;
    if(!validRange())setRange(...before);
    if(!alive()){clip.left=before[0];clip.right=before[1];return}
    if(before[0]!==clip.left||before[1]!==clip.right)analyze()
   }
  };
  // Float WAV and sinc resampling can exceed full scale. Keep measurements intact.
  function listenSafe(pcm,button){
   let peak=1;
   for(const x of pcm)peak=Math.max(peak,Math.abs(x));
   preview(peak>1?pcm.map(x=>x/peak):pcm,button)
  }
  playA.onclick=()=>listenSafe(clip.pcm.subarray(clip.left,clip.right),playA);
  playB.onclick=()=>listenSafe(b.pcm,playB);
  current.onclick=()=>{
   fail();release();
   try{
    const pcm=soundMix(soundData(doc)),profile=ForgeReference.analyze(pcm);
    display({name:doc.soundName,pcm,profile,comparison:ForgeReference.compare(clip.profile,profile)})
   }catch{fail('Текущий звук не удалось измерить. Проверь громкость и выключенные слои.')}
  };
  back.onclick=()=>{fail();release();display(clip.last)};
  cancel.onclick=()=>{if(session){session.stop=true;status('Остановка…')}};
  fit.onclick=async()=>{
   if(!clip?.profile||session||loading)return;
   release();fail();
   const run=session={stop:false};
   const cancelled=()=>!alive()||run.stop;
   controls();status('Подбираю тембр, форму и уровень…');
   const options={family};
   if(preset)options.preset=preset;
   if(reroll())options.seed=uid();
   try{
    const result=await ForgeFit.fit(clip.profile,options,{
     cancelled,progress:(done,total)=>{if(!cancelled())status('Сравниваю варианты · '+done+' из '+total)}
    });
    if(cancelled())return;
    const pcm=soundMix(result.sound);
    remember({family,preset,sound:result.sound,pcm,profile:result.profile,comparison:result.comparison,trials:result.trials,name:'Синтез'})
   }catch{if(!cancelled())fail('Синтез не удался. Попробуй другое семейство или выдели более короткий звук.')}
   finally{
    session=null;
    if(alive()){if(!run.stop&&$('#refError').hidden)display(clip.last);else controls()}
   }
  };
  add.onclick=()=>{
   const sounds=projectSounds();
   if(session||loading||!b?.sound||sounds.length>=soundLimit)return;
   const sound=copy(b.sound);
   const stem=cutLabel(clip.name.slice(0,-4).replace(/[\x00-\x1f]/g,'').trim(),50)||'Звук';
   const name=stem+' · Синтез';
   sound.name=sounds.some(s=>nameKey(s.name)===nameKey(name))?otherName(name,1):name;
   sounds.push(sound);closeModal();changeSound(sounds,sounds.length-1,true);
   notify('Добавлен звук «'+sound.name+'». Вернуть проект можно через Ctrl + Z.')
  };
  const observer=new ResizeObserver(drawWave);
  observer.observe(waveBox);
  $('#modal').addEventListener('close',()=>observer.disconnect(),{once:true});
  presets();drawFile()
 }
})();
