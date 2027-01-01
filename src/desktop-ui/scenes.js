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
 modal('Готовые сцены','<p>Послушай пример и добавь его в проект. Каждый слой можно изменить. Текущие звуки сохранятся.</p>'+
 '<div class="sceneList">'+studioScenes.map((scene,i)=>{
  const sound=sceneSound(scene),g=ForgeSources.groups.get(scene.group);
  return '<div class="row"><button class="sceneListen" data-scene="'+i+'">'+badge(g.icon,g.color)+
   '<span><b>'+scene.name+'</b><small>'+scene.hint+'</small></span><small>'+soundDetail(sound)+'</small>'+I('play',16)+'</button>'+
   '<button class="box sceneAdd" '+(full?'disabled':'')+'>'+I('plus',15)+'В проект</button></div>'
 }).join('')+'</div>'+(full?'<p class="warning">В проекте уже 64 звука.</p>':''),'soundDialog sceneDialog');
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
