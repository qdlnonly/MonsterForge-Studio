let messageTimer;
function notify(msg){clearTimeout(messageTimer);$('#toast').textContent=msg;$('#toast').hidden=false;messageTimer=setTimeout(()=>$('#toast').hidden=true,3300)}
function face(id){const p=id%24;return '<span class="face'+(id>=24?' secondAtlas':'')+'" style="--x:'+(p%6*20)+'%;--y:'+(Math.floor(p/6)*100/3)+'%">'+I('play',23)+'</span>'}
function heart(p){return '<button class="heart icon '+(likes.has(p)?'on':'')+'" title="'+(likes.has(p)?'Убрать из избранного':'В избранное')+'">'+I('heart',17)+'</button>'}
function drawShelf(){
 let q=$('#q').value.trim().toLowerCase(),count=0;
 $('#likes').classList.toggle('on',favorites);$('#filter').classList.toggle('on',family>=0);
 $('#newVoices').ariaPressed=family===-2;
 $('#family').innerHTML=family<0?'':'<button class="hot">'+families[family]+I('close',13)+'</button>';
 $('#family').onclick=()=>{family=-1;drawShelf()};
 $('#shelf').innerHTML=names.map((n,p)=>{
  if(favorites&&!likes.has(p)||family>=0&&(p>>2)!==family||family===-2&&p<24||![n,traits[p],families[p>>2]].join(' ').toLowerCase().includes(q))return '';
  count++;
  return '<div class="voice '+(active().preset===p?'selected':'')+'" data-p="'+p+'" tabindex="0" role="button" aria-label="'+n+'" title="Выбрать и послушать · '+n+'">'+face(p)+'<div class="vtxt"><b>'+n+'</b><small>'+traits[p]+'</small></div>'+heart(p)+'</div>'
 }).join('')||'<div class="empty">'+(favorites?'Добавь голоса в избранное кнопкой с сердцем.':'Ничего не найдено')+'<button class="box" id="clearfilter">Все голоса</button></div>';
 $('#count').textContent=count;
 for(let v of $$('.voice')){let p=+v.dataset.p;v.onclick=e=>{if(e.target.closest('.heart'))star(p);else {showPicker(false);choose(p)}};v.onkeydown=e=>{if(e.key==='Enter'&&e.target===v)v.click()}}
 if(!count)$('#clearfilter').onclick=()=>{family=-1;favorites=false;$('#q').value='';drawShelf()}
}
function drawHero(){
 drawEngineBar();
 if(active().source)return drawSourceHero(active());
 let l=active(),p=l.preset;
 $('#hero').innerHTML=face(p)+'<div><div class="eyebrow">Слой '+(doc.selected+1)+(l.morph?' · '+names[l.donor]+' '+l.morph+' %':'')+'</div><h1>'+names[p]+'</h1></div>'+heart(p)+'<button id="compare" title="Сравнить с исходным тембром · A">'+I('compare',17)+'<span>Сравнить</span></button>';
 $('#hero .heart').onclick=()=>star(p);$('#compare').onclick=compare;
 drawQuick();
 $('#actions').innerHTML=Object.entries(actions).map(([k,name])=>'<button data-action="'+k+'" title="Применить готовый жест · '+name+'" class="'+(k===l.action&&!l.drawn&&!shapeLabel(l)?'on':'')+'">'+I(k,17)+name+'</button>').join('');
 for(let b of $$('#actions button'))b.onclick=()=>changeAction(b.dataset.action)
}
function highlight(){
 let t=JSON.stringify(tone(active()));
 for(let [i,v] of choices(active()).entries()){
  let card=$$('.ver')[i],on=t===JSON.stringify(v.x);
  card.classList.toggle('on',on);card.ariaPressed=on;
  if(page==='versions'&&card.dataset.led!==String(on)){card.dataset.led=String(on);wave(card.querySelector('canvas'),render({...active(),...v.x}),on?'#a1f2c9':'#a2bcb6')}
 }
 updateHistory()
}
function drawCards(){
 let l=active(),v=choices(l);
 $('#cards').innerHTML=v.map(({name},i)=>'<button class="ver" title="Применить и слушать · '+(i+1)+'"><span class="row">'+I('play')+name+'<kbd>'+(i+1)+'</kbd></span><canvas></canvas></button>').join('');
 $$('.ver').forEach((el,i)=>el.onclick=()=>applyOption(i));highlight()
}
const props={
 size:['Размер','Меньше','Больше','size','Увеличь, чтобы голос стал ниже и массивнее. Длина не изменится.'],
 power:['Сила','Спокойнее','Агрессивнее','power','Больше напора и громкости. Уровень без смены тембра регулируется отдельно.'],
 roughness:['Хрип','Чище','Грубее','roughness','Для ровного звучания снизь хрип. Если осталось шипение, уменьши воздух.'],
 duration:['Длительность','0,2 с','6 с','clock','Длина выбранного слоя без сдвига высоты.',.2,6,.01,' с'],
 mix:['Доля записи','Синтез','Запись','', 'Подмешай запись, чтобы добавить естественное звучание.'],
 air:['Воздух','Плотнее','Больше шума','breath','Шум выдыхаемого воздуха.'],
 vibrato:['Дрожание','Ровнее','Неустойчивее','','Колебания голоса внутри фразы.'],
 tension:['Напряжение','Свободнее','Напряжённее','','Напряжение голосовых связок.'],
 pitch:['Высота','Ниже','Выше','','Сдвиг синтеза и записи в полутонах.',-24,24,.01,' пт'],
 formant:['Форманты','Темнее','Светлее','','Сдвиг резонансов в полутонах.',-12,12,1,' пт'],
 grain:['Зерно','Слитнее','Дробнее','','Нарезка и рассеивание фрагментов записи.'],
 level:['Уровень слоя','Тише','Громче','sound','Меняет уровень в миксе.',0,150],
 offset:['Начало','0 с','12 с','clock','Время начала слоя.',0,12,.01,' с'],
 fi:['Нарастание','Сразу','Медленно','','Плавный вход слоя.',0,6,.01,' с'],
 fo:['Затухание','Сразу','Медленно','','Плавный выход слоя.',0,6,.01,' с'],
 bi:['Изгиб входа','Быстро','Поздно','','Форма нарастания.',.2,4,.05,''],
 bo:['Изгиб выхода','Поздно','Быстро','','Форма затухания.',.2,4,.05,'']
};
function rangeStyle(r){r.style.setProperty('--progress',((+r.value-r.min)/Math.max(.0001,r.max-r.min)*100)+'%')}
function knobSpec(k,l=active()){
 if(k==='duration'&&layerMinimum(l)<.2){
  const spec=props.duration.slice();spec[1]='0,05 с';spec[5]=layerMinimum(l);return spec
 }
 const field=l.source&&sourceControl(l,k);
 if(!field)return props[k];
 return [field[0],field[1],field[2],props[k]?.[3]||'',field[3],field[4],field[5],field[6]??props[k]?.[7],field[7]??props[k]?.[8]]
}
function unit(k,v){let a=knobSpec(k);return fmt(v,k==='duration'&&v<.2?3:(a[7]&&a[7]<1||!Number.isInteger(v))?2:0)+(a[8]??' %')}
function bound(k,l){return k==='fi'?l.duration-l.fo:k==='fo'?l.duration-l.fi:knobSpec(k,l)[6]??100}
function knobs(keys){let l=active();return keys.map(k=>{
 let [name,low,high,icon,hint,min=0,max=100,step=1]=knobSpec(k,l);
 let disabled=(k==='grain'&&!l.mix||k==='bi'&&!l.fi||k==='bo'&&!l.fo||l.mix===100&&(l.source?!['duration','pitch','level','offset','fi','fo','bi','bo','grain','mix'].includes(k):['roughness','tension','air','formant','vibrato'].includes(k)));
 return '<div class="knob '+(disabled?'muted':'')+'" data-key="'+k+'" title="'+hint+'"><div class="label">'+(icon?I(icon,17):'')+name+'<button class="numeric" title="Ввести точное значение" '+(disabled?'disabled':'')+'>'+unit(k,layerField(l,k))+'</button></div><input aria-label="'+name+'" type="range" min="'+min+'" max="'+bound(k,l)+'" step="'+step+'" value="'+layerField(l,k)+'" '+(disabled?'disabled':'')+'><div class="ends"><span>'+low+'</span><span>'+high+'</span></div></div>'
}).join('')}
function duration(l,n){
 n=clamp(n,layerMinimum(l),6);
 let span=l.fi+l.fo;if(span>n){l.fi=Math.floor(n*100*l.fi/span)/100;l.fo=Math.floor((n-l.fi)*100+.001)/100}
 l.duration=n
}
function changeKnob(k,v){let l=active();v=clamp(v,knobSpec(k,l)[5]??0,bound(k,l));if(k==='duration'){if(transaction){l.fi=transaction.layers[doc.selected].fi;l.fo=transaction.layers[doc.selected].fo}duration(l,v)}else setLayerField(l,k,v)}
function attachKnobs(){
 for(let node of $$('.knob')){
  let k=node.dataset.key,r=node.querySelector('input'),b=node.querySelector('button');
  rangeStyle(r);
  r.oninput=()=>{begin();changeKnob(k,+r.value);rangeStyle(r);b.textContent=unit(k,+r.value);schedule()};
  r.onchange=()=>{
   commit();if(renderFrame){cancelAnimationFrame(renderFrame);renderFrame=0;syncSound();drawTracks();highlight()}if(k==='duration'){drawPerformance();drawCards()}
   if(['mix','fi','fo','duration'].includes(k)){let focused=document.activeElement===r;drawTools();if(wide)details();if(focused)document.querySelector((wide?'#detail ':'#tools ')+'.knob[data-key="'+k+'"] input')?.focus({preventScroll:true})}
   if(!voice&&(['size','power','roughness','mix','pitch','formant','tension','vibrato','air','grain'].includes(k)||active().source&&Object.hasOwn(active().source,k)))syncSound(true)
  };
  r.onblur=()=>{if(transaction)commit()};
  b.onclick=()=>{
   let e=document.createElement('input');e.type='text';e.className='numeric';e.value=String(layerField(active(),k));b.replaceWith(e);e.focus();e.select();
   let done=false;function finish(save){if(done)return;done=true;let n=Number(e.value.replace(',','.'));e.replaceWith(b);
    if(save&&Number.isFinite(n)&&e.value.trim()){r.value=String(n);r.oninput();r.onchange()}}
   e.onkeydown=ev=>{if(['Enter','Escape'].includes(ev.key)){ev.preventDefault();ev.stopPropagation();finish(ev.key==='Enter')}};e.onblur=()=>finish(true)
  }
 }
}
function drawTools(){
 let l=active(),tool=$('#tools');
 let opts=[...fieldIds,...takes.keys()].map(id=>'<option value="'+esc(id)+'" '+(id===l.recording?'selected':'')+'>'+esc(label(id))+'</option>').join('');
 $('#controlsTab').classList.toggle('on',!takeView&&!advanced);$('#recordTab').classList.toggle('on',takeView);
 $('#recordTab').textContent=(l.source?'Запись':'Животные')+(l.mix?' · '+Math.round(l.mix)+'%':'');
 const primary=l.source?[...sourceMain(l),'duration']:['size','power','roughness','duration'];
 const extended=l.source?['size','power','roughness','pitch',...Object.keys(ForgeSources.fields(l))].filter(k=>!primary.includes(k)):['pitch','formant','air','vibrato','tension'];
 $('#advanced').textContent=l.source?'Детали':'Тембр';
 tool.innerHTML='<div id="simple" '+(takeView||advanced?'hidden':'')+'>'+(l.source?sourceOptionMarkup(l):'')+knobs(primary)+
 '</div><div class="part" '+(takeView?'':'hidden')+'><div class="label">'+I(l.source?'sound':'paw',19)+'Подмешать запись</div><div id="source" class="row"><select id="animal" aria-label="Подмешать запись">'+opts+'</select><button class="icon box" title="Слушать чистую запись" id="raw">'+I('play',15)+'</button><button class="icon box" title="Загрузить свою запись" id="loadrec">'+I('upload',16)+'</button></div>'+knobs(['mix','grain'])+'<small>Выбери запись или загрузи файл. Готовый микс слышен при воспроизведении.</small></div>'+
 '<div id="moretools" '+(advanced&&!takeView?'':'hidden')+'>'+(advanced?knobs(extended)+(l.mix===100?'<small>Снизь долю записи, чтобы услышать синтез.</small>':''):'')+'</div>';
 for(const sel of $$('#tools [data-config]'))sel.onchange=()=>edit(o=>setLayerField(o,sel.dataset.config,sel.value),true);
 if(advanced&&!l.source)tool.insertAdjacentHTML('beforeend','<button id="synthMode">'+(l.live?'Перейти к классическому синтезу':'Включить живой голос')+'</button>');
 if($('#synthMode'))$('#synthMode').onclick=()=>edit(l=>l.live=!l.live,true);
 $('#advanced').classList.toggle('on',advanced);$('#advanced').onclick=()=>{advanced=!advanced;takeView=false;drawTools();tool.scrollTop=0};
 $('#loadrec').onclick=()=>$('#audiofile').click();
 $('#animal').onchange=e=>edit(l=>{l.recording=e.target.value;if(!l.mix)l.mix=40;l.mute=false},true);
 $('#raw').onclick=e=>preview(sample(active().recording),e.currentTarget);
 if(!advanced||takeView)tool.scrollTop=0;attachKnobs()
}
function refresh(play=false){
 if(renderFrame){cancelAnimationFrame(renderFrame);renderFrame=0}
 release();drawEffectsButton();drawSoundBar();drawShelf();drawHero();drawTools();drawPerformance();drawTracks();if(wide)details();drawCards();syncSound(play);updateHistory()
}
function popup(anchor,items){
 let el=$('#popover');el.hidden=false;el.innerHTML=items.map(([ico,txt,fn,on])=>'<button class="'+(on?'on':'')+'">'+I(ico,17)+txt+'</button>').join('');
 let b=anchor.getBoundingClientRect();
 Object.assign(el.style,{left:clamp(b.right-el.offsetWidth,8,innerWidth-el.offsetWidth-8)+'px',top:clamp(b.bottom+6,10,innerHeight-el.offsetHeight-10)+'px'});
 [...el.children].forEach((btn,i)=>btn.onclick=()=>{el.hidden=true;items[i][2]()})
}
