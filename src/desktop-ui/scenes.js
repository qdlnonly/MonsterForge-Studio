// Ready-to-edit examples are regular layers. No pre-rendered audio is used.
const studioScenes=[];
function scenePart(id,offset,seconds,level,patch={}){
 const l=sourceLayer(id);
 Object.assign(l,{offset,duration:seconds,level});
 for(const [k,v] of Object.entries(patch)){
  if(k==='motion'){l.path=ForgeSources.path(v);continue}
  setLayerField(l,k,v)
 }
 l.origin=tone(l);l.basis=copy(l.origin);return l
}
function sceneSound(scene){
 const fx=MasterFX.fresh();
 fx.preset=scene.fx||'clean';fx.amount=scene.wet??40;
 return {name:scene.name,fx,selected:0,layers:scene.make(),seam:!!scene.loop,seamAuto:true,seamMs:320}
}
function scenePicker(){
 const full=projectSounds().length>=soundLimit;
 const categories=Array.from(ForgeSources.groups.values()).filter(g=>studioScenes.some(s=>s.group===g.id));
 const search='<div class="row catalogTools sceneSearch"><label class="row">'+I('search')+
  '<input id="findScene" type="search" placeholder="Поиск по названию, описанию или слоям" aria-label="Поиск сцены"></label>'+
  '<select id="sceneFilter" aria-label="Категория сцен"><option value="">Все категории</option>'+
  categories.map(g=>'<option value="'+g.id+'">'+g.name+'</option>').join('')+'</select></div>';
 modal('Готовые сцены','<p>Послушай пример и добавь его в проект. Каждый слой можно изменить. Текущие звуки сохранятся.</p>'+
 search+'<div class="sceneList">'+studioScenes.map((scene,i)=>{
  const sound=sceneSound(scene),g=ForgeSources.groups.get(scene.group);
  return '<div class="row"><button class="sceneListen" data-scene="'+i+'">'+badge(g.icon,g.color)+
   '<span><b>'+scene.name+'</b><small>'+scene.hint+'</small></span><small>'+soundDetail(sound)+'</small>'+I('play',16)+'</button>'+
   '<button class="box sceneAdd" '+(full?'disabled':'')+'>'+I('plus',15)+'В проект</button></div>'
 }).join('')+'<p id="noScenes" hidden>Ничего не найдено. Попробуй другое слово или выбери все категории.</p></div>'+(full?'<p class="warning">В проекте уже 64 звука.</p>':''),'soundDialog sceneDialog');
 const find=$('#findScene'),filter=$('#sceneFilter'),rows=$$('.sceneList .row');
 const clean=s=>s.toLowerCase().replaceAll('ё','е');
 const index=studioScenes.map(s=>clean([s.name,s.hint,ForgeSources.groups.get(s.group).name,...s.make().map(layerTitle)].join(' ')));
 function show(){
  release();
  const parts=clean(find.value.trim()).split(/\s+/);
  rows.forEach((row,i)=>row.hidden=!!(filter.value&&filter.value!==studioScenes[i].group)||!parts.every(part=>index[i].includes(part)));
  $('#noScenes').hidden=rows.some(el=>!el.hidden);
  $('.sceneList').scrollTop=0
 }
 find.oninput=filter.onchange=show;find.focus();
 $$('.sceneListen').forEach((el,i)=>el.onclick=()=>preview(soundMix(sceneSound(studioScenes[i])),el));
 $$('.sceneAdd').forEach((el,i)=>el.onclick=()=>{
  const sound=sceneSound(studioScenes[i]),list=projectSounds();
  if(list.some(x=>nameKey(x.name)===nameKey(sound.name)))sound.name=otherName(sound.name,1);
  closeModal();changeSound(list.concat(sound),list.length,true);
  if(!voice)start();
 })
}
studioScenes.push(
 {group:'material',name:'За тяжёлой дверью',hint:'Два стука, скрип дерева и удар засова',fx:'tunnel',wet:21,make:()=>[
  scenePart('mat-knock',0,.86,84,{pitch:-1}),
  scenePart('mat-creak',.77,1.08,58,{fi:.05,fo:.11,motion:'drag',pitch:3}),
  scenePart('mat-grate',1.62,.21,61,{motion:'swing',pitch:6,size:43,fi:.024,fo:.03}),
  scenePart('mat-cutlery',1.79,.32,48,{shape:'block',pitch:-3,size:46,ring:7,roughness:77,hardness:72}),
  scenePart('mat-knock',1.815,.44,78,{weight:84,motion:'strike',pitch:-7,sub:17})
 ]},
 {group:'material',name:'На тонком льду',hint:'Низкий удар, разлом и звон осколков',fx:'cave',wet:36,make:()=>[
  scenePart('mat-ice',.05,1.62,74,{speed:42}),
  scenePart('mat-brick',0,1.53,64,{pitch:-9,hollow:63,speed:30}),
  scenePart('mat-glass',.33,1.38,29,{size:29,fo:.14})
 ]},
 {group:'material',name:'Зверь в клетке',hint:'Голос, вибрация прутьев и стальная труба',fx:'tunnel',wet:28,make:()=>[
  scenePart('voice-10',.04,1.83,91,{roughness:51,seed:7791,steady:false}),
  scenePart('mat-chatter',.35,1.37,43,{fi:.18,fo:.39,roughness:72}),
  scenePart('mat-pipe',.3,1.42,49,{size:42,weight:38,ring:39}),
  scenePart('mat-cutlery',1.52,.72,42,{pitch:-5})
 ]},
 {group:'material',name:'Гул конструкции',hint:'Две вибрации и трение стали',loop:true,fx:'hall',wet:20,make:()=>[
  scenePart('mat-hum',0,3.8,53,{motion:'waves',size:64}),
  scenePart('mat-chatter',0,3.8,18,{motion:'held',speed:22}),
  scenePart('mat-grate',0,3.8,21,{motion:'waves',roughness:31,pitch:-6})
 ]}
);

studioScenes.push(
 {group:'machine',name:'Дверь шлюза',hint:'Замок, ход электропривода, тормоз и фиксатор',fx:'tunnel',wet:23,make:()=>[
  scenePart('mech-airlock',0,.52,70,{fo:.1,size:53}),
  scenePart('mech-servo',.22,1.31,55,{pitch:-4,fi:.07,fo:.11,flywheel:34,parts:12}),
  scenePart('mech-winch',.26,1.24,27,{motion:'swing',fi:.09,fo:.14,size:49}),
  scenePart('mat-grate',.37,1.04,42,{fi:.12,fo:.13,size:59,hardness:31}),
  scenePart('mat-plate',1.45,.76,75,{ring:20,size:79,roughness:51,pitch:-2}),
  scenePart('mech-ratchet',1.52,.23,37,{fo:.05})
 ]},
 {group:'machine',name:'С нуля до отсечки',hint:'Мотор V8, зацепление шестерён и поток воздуха',make:()=>[
  scenePart('mech-v8',0,3.8,87,{fo:.14}),
  scenePart('mech-winch',.18,3.62,13,{motion:'push',fi:.16,fo:.22,parts:19,drive:19}),
  scenePart('mech-jet',.26,3.54,17,{motion:'push',size:44,drive:27,fi:.22,fo:.17,speed:45}),
  scenePart('mech-airlock',2.22,.42,26,{fo:.19})
 ]},
 {group:'machine',name:'Пост охраны',hint:'Поворот головы, две остановки и защёлка робота',fx:'robot',wet:12,make:()=>[
  scenePart('mech-stepper',0,1.37,57,{motion:'pulse',speed:43,parts:9,fi:.026,fo:.06}),
  scenePart('mech-servo',.06,1.01,49,{pitch:-5,fo:.11,fi:.05}),
  scenePart('mech-ratchet',.55,.24,32,{speed:21,fo:.05}),
  scenePart('mech-airlock',1.21,.41,47,{fo:.09}),
  scenePart('mat-box',1.34,.31,51,{size:35,ring:23})
 ]},
 {group:'machine',name:'Машинное отделение',hint:'Зацикленный дизель, насос и вытяжка',loop:true,fx:'hall',wet:16,make:()=>[
  scenePart('mech-diesel',0,4.2,45,{motion:'held',speed:33,load:23}),
  scenePart('mech-pump',0,4.2,19,{motion:'held',speed:26,pitch:-5}),
  scenePart('mech-blower',0,4.2,32,{motion:'waves',speed:33}),
  scenePart('mat-chatter',0,4.2,21,{speed:38,roughness:37})
 ]}
);

studioScenes.push(
 {group:'element',name:'У костра',hint:'Искры, ровное пламя и деревья на ветру',loop:true,make:()=>[
  scenePart('env-fire',0,5.4,78,{motion:'held',detail:65,depth:54}),
  scenePart('env-leaves',0,5.4,19,{motion:'waves',brightness:48,density:37,detail:54}),
  scenePart('env-torch',0,5.4,24,{motion:'waves',detail:21,pitch:-4,stream:54})
 ]},
 {group:'element',name:'Гроза на чердаке',hint:'Дождь по крыше, близкая молния и уходящий раскат',fx:'hall',wet:16,make:()=>[
  scenePart('env-roof',0,5.7,51,{fo:.43,fi:.17,detail:61,depth:24}),
  scenePart('env-lightning',.79,3.8,91,{roughness:67}),
  scenePart('env-distant',1.14,4.52,76,{fo:.59,size:73}),
  scenePart('env-gale',0,5.7,29,{motion:'swing',fi:.29,fo:.58})
 ]},
 {group:'element',name:'Капля в пещере',hint:'Ручей и три капли с разной высотой',fx:'cave',wet:67,make:()=>[
  scenePart('env-brook',0,3.1,21,{size:52,fi:.2,fo:.3,depth:58}),
  scenePart('env-drop',.24,.63,89,{size:61}),
  scenePart('env-drop',.87,.47,66,{pitch:4,size:43,seed:555}),
  scenePart('env-drop',2.05,.82,80,{size:31,seed:176})
 ]},
 {group:'element',name:'Авария в щитке',hint:'Гул, пробой, срабатывание защиты и искры',fx:'tunnel',wet:16,make:()=>[
  scenePart('env-hum',0,1.3,61,{motion:'push',fo:.08}),
  scenePart('env-plasma',.32,1,39,{motion:'push',fi:.15,fo:.02}),
  scenePart('env-short',1.21,.56,99,{power:87,detail:96}),
  scenePart('mat-cutlery',1.23,.56,51,{shape:'block',size:54,ring:13,pitch:-6}),
  scenePart('env-spark',1.28,.97,37,{motion:'drop',fo:.48})
 ]}
);
