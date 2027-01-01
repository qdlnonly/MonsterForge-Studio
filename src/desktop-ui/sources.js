// Source tabs, quick picks and the searchable, non-destructive catalogue.
Object.assign(glyphs,{
 fire:'M12 22c4 0 8-3 8-8 0-4-2-7-5-9 0 2 0 3-2 4 0-4-1-6-4-8 1 7-5 8-5 14 0 4 3 7 8 7Zm0 0c-4-2-3-6 0-9 0 2 5 5 0 9Z',
 water:'M12 2C10 6 4 12 4 15a8 7 0 0 0 16 0c0-3-6-9-8-13zm-4 13c0 2 1 3 3 3',
 rain:'M6 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 4 4 0 0 1 1 8m-8-2-2 3m6-4-2 4m5 1-2 4m-5-2-1 2m-5-3-1 2',
 wind:'M2 8h9a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M4 16h10a3 3 0 1 1-3 3',
 arc:'M14 2 4 14h7l-1 8 10-13h-7zM3 5l2 1M2 9h2m17 6h2m-4 3 2 1',
 storm:'M6 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 4 4 0 0 1 1 8m-6-4-4 6h5l-3 5 6-7h-5',
 gear:'M10 3V1h4v2l4 2 2-1 2 4-2 2v4l2 2-2 4-2-1-4 2v2h-4v-2l-4-2-2 1-2-4 2-2v-4L2 8l2-4 2 1zM8 12a4 4 0 1 1 8 0 4 4 0 1 1-8 0',
 motor:'M6 4h12v14H6zM9 4V2h6v2m-5 14v4m4-4v4M9 8v6m6-6v6M3 9v5m18-5v5',
 rotor:'M10 12C-1 10 5 1 7 3l5 7m0 0c2-11 11-5 9-3l-7 5m0 0c11 2 5 11 3 9l-5-7m0 0C10 25 1 19 3 17l7-5m0 0a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
 engine:'M6 8h2l2-3h6l2 3h2v10h-9l-3-3H5V8zm-4 2v4m0-2h3m8-7V2m-3 0h6m6 8v6m-7-8-4 5h4l-2 3',
 turbine:'M2 12a10 10 0 1 1 20 0 10 10 0 1 1-20 0M9 12a3 3 0 1 1 6 0 3 3 0 1 1-6 0M12 9l4-6m-2 7 7-1m-6 3 6 4m-9-1-4 6m2-7-7 1m6-3L3 8m7 2L8 3m6 11 2 7',
 piston:'M5 3h14v8H5zM5 6h14m-9 5v5m4-5v5M9 19a3 3 0 1 1 6 0 3 3 0 1 1-6 0M2 2v13m20-13v13',
 tube:'M4 13 14 3a5 5 0 0 1 7 7L11 20M3 16a5 5 0 1 1 10 0 5 5 0 1 1-10 0M6 16a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
 plate:'M2 9 14 4l8 6-12 5zM2 13l8 6 12-5M10 15v4',
 bell:'M10 5V3h4v2M5 15c2-1 0-10 7-10s5 9 7 10l2 3H3zM10 21h4',
 bowl:'M2 10a10 10 0 0 0 20 0zM8 21h8M5 6l12-3',
 bar:'m3 16 13-13 5 5-13 13zM4 15l5 5M6 12l5 5',
 block:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
 box:'M3 7l9-4 9 4v11l-9 3-9-3zM3 7l9 4 9-4m-9 4v10M8 5l9 4v5',
 ball:'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M8 11a5 5 0 0 1 4-4M4 20h3m8 0h5',
 hit:'m4 18 10-10 3 3L7 21zM12 5l5 5 4-4-5-4zM3 9l2 2M8 5v3M2 14h2',
 rub:'M2 16q4-8 9-3t11-3M5 8h10m-3-3 3 3-3 3M5 20h10',
 roll:'M6 11a6 6 0 1 1 12 0 6 6 0 1 1-12 0M3 20h18M10 11h4m-2-2v4',
 scratch:'m3 19 6-14m0 14 6-14m0 14 6-14',
 break:'M10 3H4v18h5l4-7-5-3 5-8h7v18h-6',
 vibrate:'M2 10v4m4-8v12m4-15v18m4-17v16m4-14v12m4-8v4',
 arrow:'M5 12h14m-6-6 6 6-6 6',
});
const voices={id:'creature',name:'Существа',icon:'paw',color:'#82d6b1'};
const sourceOrder=['material','machine','element','magic','scifi','impact','movement','interface','ambience'];
const sourceGroups=[voices,...Array.from(ForgeSources.groups.values()).sort((a,b)=>sourceOrder.indexOf(a.id)-sourceOrder.indexOf(b.id))];
const sourceIndex=names.map((title,i)=>({id:'voice-'+i,title,tag:traits[i],group:'creature',p:i,search:families[i>>2]}))
 .concat([...ForgeSources.bank.values()]);
const lastPreset=new Map();
const catalogKey=item=>item.p??item.id;
const sourceStarred=item=>likes.has(catalogKey(item));
function badge(kind,color,size=25){
 return '<span class="sourceIcon" style="--accent:'+color+'">'+I(kind,size)+'</span>'
}
function presetBadge(item){
 if(item.group==='creature')return face(item.p);
 const g=ForgeSources.groups.get(item.group);
 return badge(item.icon||g.icon,item.color||g.color)
}
function selectSource(id,add=false){
 if(stroke||gesture||seamDrag)return;
 if(add&&doc.layers.length>=8)return;
 const item=sourceIndex.find(s=>s.id===id);
 if(!item)return;
 if(!add&&id===sourceId(active())){comparing=false;syncSound(true);return}
 lastPreset.set(item.group,id);
 if(!add&&!active().source&&item.group==='creature'){choose(item.p);return}
 takeView=advanced=false;
 edit(l=>{
  if(add){
   const next=sourceLayer(id);
   next.level=78;
   doc.selected=doc.layers.push(next)-1;
  }else{
   doc.layers[doc.selected]=replaceSource(l,id,doc.layers.length>1||doc.seam)
  }
 },true);
 if(add)$('#tracks').scrollIntoView({block:'nearest'});
 else if(active().drawn)notify('Твой жест сохранён · '+layerTitle(active()))
}
function installSources(){
 const bar=$('#engines');
 bar.innerHTML=sourceGroups.map(g=>'<button data-group="'+g.id+'" title="Выбрать источник слоя · '+g.name+'">'+I(g.icon,16)+g.name+'</button>').join('');
 bar.onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const k=b.dataset.group;
  if(k===sourceGroup(active())){openCatalog(false,k);return}
  selectSource(lastPreset.get(k)||sourceIndex.find(s=>s.group===k).id)
 };
 $('#catalog b').textContent=sourceIndex.length;
 $('#catalog').onclick=()=>openCatalog(false);
 $('#scenes').onclick=scenePicker;
 $('#add').onclick=()=>openCatalog(true,sourceGroup(active()));
}
function drawEngineBar(){
 const l=active(),k=sourceGroup(l);
 lastPreset.set(k,sourceId(l));
 for(const b of $$('#engines button'))b.ariaPressed=b.dataset.group===k;
 const items=l.source?ForgeSources.group(l).items:names;
 $('#browse').innerHTML=I('grid')+'Все '+items.length;
 $('#browse').title=l.source?'Все пресеты · '+ForgeSources.group(l).name:'Выбрать любое существо';
 $('#browse').onclick=()=>l.source?openCatalog(false,k):showPicker(true);
 $('#reset').title='Сбросить тембр, сохранив движение';
 $('#openLab').innerHTML=I('sliders')+(l.source?'Настроить источник':'Настроить голос');
 $('#steer').onclick=l.source?sourceHelp:steer;
 $('#right').classList.toggle('hasSource',!!l.source);
 $('#actions').classList.toggle('sourceActions',!!l.source);
 $('#recordTab').title='Подмешать запись или загрузить свой файл'
}
function drawSourceQuick(l){
 const g=ForgeSources.group(l),items=g.items.slice(0,6),selected=ForgeSources.preset(l);
 if(!items.includes(selected))items[5]=selected;
 $('#quick').innerHTML=items.map(item=>'<button data-preset="'+item.id+'" aria-pressed="'+(l.source.id===item.id)+'" title="'+item.title+' · '+item.tag+'">'+presetBadge(item)+'<span><b>'+(item.short||item.title)+'</b><small>'+item.tag+'</small></span></button>').join('');
 for(const b of $$('#quick button'))b.onclick=()=>selectSource(b.dataset.preset)
}
function drawSourceHero(l){
 const item=ForgeSources.preset(l),g=ForgeSources.group(l);
 const icon=g.id==='material'?l.source.shape:item.icon||g.icon;
 $('#hero').innerHTML=badge(icon,g.color,29)+'<div><div class="eyebrow">Слой '+(doc.selected+1)+' · '+g.name+'</div><h1 title="'+item.title+'">'+(g.title?.(l)||item.title)+'</h1></div>'+heart(item.id)+
  '<button id="compare" title="Сравнить с исходным тембром · A">'+I('compare',17)+'<span>Сравнить</span></button>';
 $('#hero .heart').onclick=()=>star(item.id);$('#compare').onclick=compare;
 drawQuick();drawSourceActions(l)
}
function drawSourceActions(l){
 const g=ForgeSources.group(l),a=$('#actions');
 if(g.options?.mode&&page!=='motion'){
  a.innerHTML=Object.entries(g.options.mode).map(([k,name])=>'<button data-mode="'+k+'" title="'+name+'" class="'+(l.source.mode===k?'on':'')+'">'+I(g.modeIcons?.[k]||k,16)+name+'</button>').join('');
  for(const b of a.querySelectorAll('button'))b.onclick=()=>{
   if(l.source.mode===b.dataset.mode){syncSound(true);return}
   edit(o=>{setLayerField(o,'mode',b.dataset.mode);o.mute=false},true)
  }
 }else{
  const path=motionId(l);
  const keys=typeof g.paths==='function'?g.paths(l):g.paths;
  a.innerHTML=keys.map(k=>'<button data-pattern="'+k+'" class="'+(k===path&&!shapeLabel(l)?'on':'')+'" title="Применить движение · '+ForgeSources.paths[k][0]+'">'+ForgeSources.paths[k][0]+'</button>').join('');
  for(const b of a.querySelectorAll('button'))b.onclick=()=>edit(o=>{
   o.path=ForgeSources.path(b.dataset.pattern);o.cycleShape='gesture';o.drawn=false;o.mute=false
  },true)
 }
}
function sourceOptionMarkup(l,full=false){
 const g=ForgeSources.group(l);
 const opts=Object.entries(g.options||{}).filter(([k])=>k!=='mode'||full);
 if(!opts.length)return '';
 return '<div class="sourceOptions">'+opts.map(([k,a])=>'<label>'+g.optionLabels[k]+'<select aria-label="'+g.optionLabels[k]+'" title="'+g.optionLabels[k]+'" data-config="'+k+'">'+Object.entries(a).map(([v,n])=>'<option value="'+v+'" '+(l.source[k]===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>').join('')+'</div>'
}
function sourceHelp(){
 const g=ForgeSources.group(active()),axes=axisNames(active()),k=sourceMain(active());
 modal('Как управлять звуком','<div class="sourceIntro">'+badge(g.icon,g.color)+'<div><b>'+layerTitle(active())+'</b><p>'+(g.hint?.(active())||g.description)+'</p></div></div>'+
  '<p>По вертикали меняется «'+axes[0]+'», по горизонтали — «'+axes[1]+'». Во время движения слышен только синтез. Нажми пробел, чтобы услышать весь микс.</p>'+
  '<div class="sourceTips">'+[...new Set([...k,...Object.keys(ForgeSources.fields(active()))])].map(key=>{
   const a=sourceControl(active(),key);return '<div><b>'+a[0]+'</b><span>'+a[3]+'</span></div>'
  }).join('')+'</div><div class="row"><button id="tipsMotion" class="box">Кривые</button><span class="spacer"></span><button id="tipsLab" class="primary">Настроить источник</button></div>','soundDialog tipsDialog');
 $('#tipsLab').onclick=()=>{closeModal();openLab()};
 $('#tipsMotion').onclick=()=>{closeModal();tabPage('motion')}
}
function openCatalog(add=false,filter='all'){
 if(stroke||gesture||seamDrag||$('#modal').open)return;
 const old=active(),count=doc.layers.length,full=count>=8;
 let selection=null,starred=false;
 const groupList=[{id:'all',name:'Все звуки',icon:'grid'},...sourceGroups];
 const quick=old.source?'':Object.entries(actions).map(([k,v])=>'<button class="box" data-add-action="'+k+'">'+v+'</button>').join('');
 modal(add?'Добавить слой':'Каталог звуков',
  '<div class="row catalogTools"><label class="row">'+I('search')+'<input id="findSource" type="search" placeholder="Поиск по названию или типу звука" aria-label="Поиск звука"></label>'+
  '<button id="starFilter" class="box" aria-pressed="false">'+I('heart',16)+'Избранное</button></div>'+
  (add?'<div class="row catalogQuick"><button class="box" id="duplicateLayer">'+I('copy',16)+'Дублировать слой</button>'+quick+'</div>':'')+
  '<div class="catalogGrid"><nav>'+groupList.map(g=>'<button data-catalog="'+g.id+'">'+I(g.icon,16)+g.name+'<small></small></button>').join('')+'</nav><div id="sourceResults"></div></div>'+
  '<div class="row catalogFoot"><div><b id="catalogChoice"></b><small id="catalogHint"></small></div><span class="spacer"></span><button id="replaceSource" class="'+(add?'box':'primary')+'">Заменить слой '+(doc.selected+1)+'</button><button id="appendSource" class="'+(add?'primary':'box')+'">'+I('plus',15)+'Новым слоем</button></div>','catalogDialog');
 const box=$('#sourceResults'),input=$('#findSource'),star=$('#starFilter');
 const replace=$('#replaceSource'),append=$('#appendSource');
 if(add){
  $('#duplicateLayer').onclick=()=>{closeModal();addLayer('',true)};
  for(const b of $$('[data-add-action]'))b.onclick=()=>{closeModal();addLayer(b.dataset.addAction)}
 }
 function use(adding){
  if(!selection||adding&&full)return;
  closeModal();selectSource(selection.id,adding)
 }
 function update(){
  replace.disabled=!selection;append.disabled=!selection||full;
  $('#catalogChoice').textContent=selection?selection.title:'Выбери звук для прослушивания';
  $('#catalogHint').textContent=full?'В миксе уже восемь слоёв.':add?'Новый слой прозвучит вместе с остальными.':
    old.drawn?'При замене твой жест сохранится.':'Прослушивание не меняет проект.';
  for(const b of box.querySelectorAll('[data-listen]'))b.ariaPressed=String(b.dataset.listen===selection?.id)
 }
 function refreshList(){
  release();selection=null;
  const normalize=s=>s.toLowerCase().replaceAll('ё','е');
  const words=normalize(input.value.trim()).split(/\s+/);
  const entries=sourceIndex.filter(item=>{
   if(starred&&!sourceStarred(item))return false;
   const group=sourceGroups.find(g=>g.id===item.group);
   const options=Object.entries(group.options||{}).map(([k,v])=>v[item.params[k]]);
   const text=normalize([item.title,item.tag,item.search,group.name,...options].join(' '));
   return words.every(w=>text.includes(w))
  });
  for(const b of $$('[data-catalog]')){
   const k=b.dataset.catalog;
   b.ariaPressed=k===filter;
   b.querySelector('small').textContent=entries.filter(item=>k==='all'||item.group===k).length
  }
  const visible=entries.filter(item=>filter==='all'||filter===item.group);
  box.innerHTML=visible.map(item=>'<div class="catItem"><button data-listen="'+item.id+'" title="Слушать · '+item.title+'">'+presetBadge(item)+'<span><b>'+item.title+'</b><small>'+item.tag+'</small></span>'+I('play',15)+'</button>'+heart(catalogKey(item))+'</div>').join('')||
    '<p class="catEmpty">'+(starred?'Нажми сердце возле звука, чтобы добавить его сюда.':'Ничего не найдено. Попробуй другое название.')+'</p>';
  box.scrollTop=0;
  [...box.querySelectorAll('.catItem')].forEach((el,i)=>{
   const item=visible[i],b=el.querySelector('[data-listen]');
   b.onclick=()=>{
    selection=item;update();
    const l=sourceLayer(item.id);
    preview(render(l,loopPlan([l],false)),b)
   };
   b.ondblclick=()=>{selection=item;use(add)};
   el.querySelector('.heart').onclick=()=>{
    const pos=box.scrollTop;starSource(catalogKey(item));refreshList();box.scrollTop=pos
   }
  });
  update()
 }
 input.oninput=()=>{filter='all';refreshList()};
 star.onclick=()=>{starred=!starred;star.ariaPressed=starred;filter='all';refreshList()};
 for(const b of $$('[data-catalog]'))b.onclick=()=>{filter=b.dataset.catalog;refreshList()};
 replace.onclick=()=>use(false);append.onclick=()=>use(true);
 refreshList();input.focus()
}
function starSource(id){
 if(likes.has(id))likes.delete(id);else likes.add(id);
 try{localStorage.setItem('mf-stars',JSON.stringify([...likes]))}catch{}
 drawShelf();drawHero()
}
