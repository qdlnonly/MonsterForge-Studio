let pending=null;
function download(file,bytes,ext){
 let url=URL.createObjectURL(new Blob([bytes],{type:ext==='.wav'?'audio/wav':'application/octet-stream'}));
 let a=document.createElement('a');a.href=url;a.download=file.replace(/[<>:"\/\\|?*\x00-\x1f]/g,'-').slice(0,90)+ext;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),120000);
 if(!window.forgePortable){notify('Файл передан браузеру · '+a.download);if(ext==='.forge'){pending=null;updateHistory()}}
}
window.addEventListener('forge-download',e=>{
 let {extension,status,name}=e.detail;
 if(extension==='.forge'){
  if(status==='saved'&&pending!==null)clean=pending;
  pending=null;updateHistory()
 }
 if(status!=='cancelled')notify(status==='saved'?'Сохранено · '+name:'Не удалось сохранить файл')
});
const assetLimit=256;
function usedTakes(){
 const ids=new Set();
 for(const sound of projectSounds())for(const l of sound.layers)for(const v of [l,l.origin,l.basis]){
  if(takes.has(v.recording))ids.add(v.recording)
 }
 return ids
}
function save(){
 if(pending!==null)return;
 const recordings=Object.fromEntries([...usedTakes()].map(id=>[id,takes.get(id)]));
 const project=projectData();
 const version=project.sounds.some(sound=>sound.layers.some(l=>l.source))?8:7;
 let file=JSON.stringify({format:'MonsterForge Studio',version,project,recordings});
 pending=stamp();download(doc.title,file,'.forge')
}
function audible(a){return a.some(n=>Math.abs(n)>.0001)}
function exportAudio(){
 const bytes=soundBytes(soundData(doc));
 if(!bytes)return notify('В миксе тишина. Проверь жест, громкость и включённые слои.');
 download(wavStems(projectSounds())[doc.soundIndex],bytes,'.wav')
}
function checkProject(data){
 const assert=c=>{if(!c)throw Error('Неверные данные проекта')};
 const num=(n,a,b)=>typeof n==='number'&&Number.isFinite(n)&&n>=a-.0000001&&n<=b+.0000001;
 assert(data?.format==='MonsterForge Studio'&&[1,2,3,4,5,6,7,8].includes(data?.version));
 let p=data.project,assets=data.recordings;
 assert(p&&typeof p.title==='string'&&p.title.length<=65);
 let result=new Map();assert(assets&&typeof assets==='object'&&!Array.isArray(assets)&&Object.keys(assets).length<=assetLimit);
 for(let [id,t] of Object.entries(assets)){
  assert(/^user_[0-9_]{1,36}$/.test(id)&&typeof t?.name==='string'&&t.name.length<=100&&typeof t.data==='string'&&num(t.data.length,64,780000));
  let a=unpack(t.data);assert(a.length<=sr*12&&audible(a));result.set(id,{name:t.name,data:t.data})
 }
 function validateTone(v){
  assert(Number.isInteger(v.preset)&&num(v.preset,0,names.length-1)&&Number.isInteger(v.seed)&&num(v.seed,1,1e6));
  assert(fieldIds.includes(v.recording)||result.has(v.recording));
  for(let k of originalKeys.slice(2,-1))assert(num(v[k],props[k][5]??0,props[k][6]??100));
  const extra=anatomyDefaults(v.preset);
  if(data.version>=3){
    assert(['auto','fold','jet','shell'].includes(v.mechanism));
    extra.mechanism=v.mechanism;
    for(const k of ['inertia','threshold','cavity']){assert(num(v[k],0,100));extra[k]=v[k]}
  }
  if(data.version>=2){
    assert(Number.isInteger(v.donor)&&num(v.donor,0,names.length-1)&&v.donor!==v.preset);
    extra.donor=v.donor;
    for(const k of ['morph','chest','split','gesture','sub','pack','shell','fang','f1','f2','f3']){
      assert(k.startsWith('f')&&k!=='fang'?num(v[k],-12,12):num(v[k],0,100));
      extra[k]=v[k];
    }
    for(const k of ['amp','bend']){
      assert(Array.isArray(v[k])&&v[k].length===9&&v[k].every(x=>k==='amp'?num(x,0,150):num(x,-12,12)));
      extra[k]=v[k].slice()
    }
  }
  if(Object.hasOwn(v,'source')){
    assert(data.version===8);
    extra.source=ForgeSources.validate(v.source)
  }
  return tone({...v,...extra})
 }
 function readSound(p){
 assert(p&&Array.isArray(p.layers)&&num(p.layers.length,1,8)&&Number.isInteger(p.selected)&&num(p.selected,0,p.layers.length-1));
 let layers=p.layers.map(l=>{
  let result={...validateTone(l),origin:validateTone(l.origin),basis:validateTone(l.basis)};
  if(Object.hasOwn(l,'steady')){
    assert(typeof l.steady==='boolean');result.steady=l.steady
  }
  assert(typeof l.action==='string'&&Object.hasOwn(actions,l.action)&&typeof l.mute==='boolean'&&Number.isInteger(l.batch)&&num(l.batch,0,1e6));
  for(let k of ['duration','offset','fi','fo','bi','bo','level']){assert(num(l[k],k==='duration'?layerMinimum(result):props[k][5]??0,props[k][6]??100));result[k]=l[k]}
  if(data.version>=3){
    assert(typeof l.live==='boolean'&&typeof l.drawn==='boolean'&&Array.isArray(l.path)&&num(l.path.length,2,320));
    let last=-1;
    for(const row of l.path){assert(Array.isArray(row)&&row.length===3&&row.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&row[0]>last);last=row[0]}
    assert(l.path[0][0]===0&&last===1);
    Object.assign(result,{live:l.live,path:copy(l.path),drawn:l.drawn})
  }else Object.assign(result,{live:false,path:templatePath(l.action),drawn:false});
  result.cycleShape='gesture';result.cycleEdits={};
  if(data.version>=4){
   assert(typeof l.cycleShape==='string'&&Object.hasOwn(cycleShapes,l.cycleShape));
   assert(l.cycleEdits&&typeof l.cycleEdits==='object'&&!Array.isArray(l.cycleEdits));
   result.cycleShape=l.cycleShape;
   for(const [k,a] of Object.entries(l.cycleEdits)){
    assert(k!=='gesture'&&Object.hasOwn(cycleShapes,k)&&Array.isArray(a)&&num(a.length,2,320));
    let t=-1;
    for(const row of a){assert(Array.isArray(row)&&row.length===3&&row.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&row[0]>t);t=row[0]}
    assert(a[0][0]===0&&t===1);
    result.cycleEdits[k]=copy(a)
   }
  }
  assert(result.source?.id===result.basis.source?.id&&result.source?.id===result.origin.source?.id);
  if(result.source)assert(result.live);
  assert(l.fi+l.fo<=l.duration+.000001);return {...result,mute:l.mute,action:l.action,batch:l.batch}
 });
 if(data.version===3)assert(typeof p.seam==='boolean'&&num(p.seamMs,10,160));
 if(data.version>=4)assert(typeof p.seam==='boolean'&&typeof p.seamAuto==='boolean'&&num(p.seamMs,10,2000));
 return {selected:p.selected,layers,seam:data.version>=3&&p.seam,seamAuto:data.version<4||p.seamAuto,seamMs:data.version>=3?p.seamMs:320}
 }
 if(data.version<5)return [{title:p.title,...readSound(p)},result];
 assert(Array.isArray(p.sounds)&&num(p.sounds.length,1,soundLimit)&&Number.isInteger(p.selectedSound)&&num(p.selectedSound,0,p.sounds.length-1));
 const seen=new Set(),sounds=p.sounds.map(s=>{
  assert(validSoundName(s?.name)&&!seen.has(nameKey(s.name)));seen.add(nameKey(s.name));
  const fx=MasterFX.fresh();
  if(data.version>=6){
   const f=s.fx;
   assert(f&&MasterFX.presets.some(item=>item.id===f.preset)&&num(f.amount,0,100)&&num(f.gain,-18,6));
   assert(Array.isArray(f.eq)&&f.eq.length===MasterFX.bands.length&&f.eq.every(db=>num(db,-12,12)));
   Object.assign(fx,{preset:f.preset,amount:f.amount,gain:f.gain,eq:f.eq.slice()});
   if(data.version>=7){
    const n=f.normal;
    assert(n&&['off','lufs','peak'].includes(n.mode)&&num(n.target,-30,-10)&&num(n.peak,-12,-.5));
    Object.assign(fx.normal,{mode:n.mode,target:n.target,peak:n.peak});
    for(const [key,min,max] of [['amount',0,100],['gain',-18,6],['tone',-12,12]]){
     const points=f.automation?.[key];
     assert(Array.isArray(points)&&points.length<=64);
     if(!points.length)continue;
     assert(points.length>=2&&points[0]?.[0]===0&&points.at(-1)?.[0]===1);
     let last=-1;
     for(const pt of points){
      assert(Array.isArray(pt)&&pt.length===2&&num(pt[0],0,1)&&pt[0]>last&&Number.isFinite(pt[1])&&pt[1]>=min&&pt[1]<=max);
      last=pt[0];fx.automation[key].push(pt.slice())
     }
    }
   }
  }
  return {name:s.name,fx,...readSound(s)}
 });
 return [workOn(p.title,sounds,p.selectedSound),result]
}
function replaceDocument(p,bundle=new Map()){
 function go(){
  pause(true);release();takes.clear();sampleCache.clear();dspCache.clear();for(let [id,v] of bundle)takes.set(id,v);
  if(!Array.isArray(p.others)){
   const {title,...sound}=p;
   p=workOn(title,[{...sound,name:actions[sound.layers[sound.selected].action]}],0)
  }
  pending=null;doc=p;page=p.seam?'cycle':'pad';takeView=false;clean=stamp();undoStack=[];redoStack=[];comparing=advanced=favorites=false;family=-1;transaction=null;$('#q').value='';refresh();$('#shelf').scrollTop=0;$('.voice.selected')?.scrollIntoView({block:'nearest'});$('#workbench').scrollTop=0;$('#tools').scrollTop=0;
 }
 if(!dirty())return go();
 modal('Закрыть текущий проект?','<p>В проекте «'+esc(doc.title)+'» есть несохранённые изменения. Чтобы их сохранить, вернись к проекту и нажми Ctrl + S.</p><div class="row"><button id="discard" class="box">Продолжить без сохранения</button><span class="spacer"></span><button id="back" class="primary">Вернуться</button></div>');
 $('#back').onclick=closeModal;$('#discard').onclick=()=>{closeModal();go()}
}
async function loadFile(f){
 if(!f)return;
 try{if(f.size>256*1024*1024)throw Error();let [p,bundle]=checkProject(JSON.parse(await f.text()));replaceDocument(p,bundle)}
 catch{notify('Не удалось открыть проект. Выбери файл .forge нового редактора.')}
}
async function takeFile(f){
 if(!f)return;
 try{
  if(usedTakes().size>=assetLimit)throw Error('В проекте уже '+assetLimit+' записей. Удали неиспользуемые слои.');
  if(f.size>32*1024*1024)throw Error('Файл больше 32 МБ');
  let session=doc,index=doc.selected;
  let reader=new OfflineAudioContext(1,sr,sr),b=await reader.decodeAudioData(await f.arrayBuffer());
  let n=Math.min(sr*12,b.length);if(n<1200)throw Error('Нужны хотя бы 0,05 с звука');
  let x=new Float32Array(n);for(let c=0;c<b.numberOfChannels;c++){let a=b.getChannelData(c);for(let i=0;i<n;i++)x[i]+=a[i]/b.numberOfChannels}
  if(!audible(x))throw Error('В начале записи тишина. Выбери другой фрагмент.');
  if(doc!==session||doc.selected!==index)throw Error('Слой изменился. Выбери файл заново.');
  let key='user_'+Date.now()+'_'+uid();takes.set(key,{name:f.name.slice(0,90),data:b64(pack16(x))});
  edit(l=>{l.recording=key;if(!l.mix)l.mix=45;l.mute=false},true);
  notify((b.length>n?'Взяты первые 12 секунд · ':'Запись добавлена · ')+f.name)
 }catch(e){notify(e.name==='Error'?e.message:'Не удалось прочитать запись. Попробуй WAV или MP3.')}
}
function renameProject(){
 modal('Название проекта','<form id="rename" class="row"><input id="title" class="field" maxlength="64" required><button class="primary">Готово</button></form>');
 let e=$('#title');e.value=doc.title;e.focus();e.select();$('#rename').onsubmit=v=>{v.preventDefault();if(!e.value.trim())return;e.blur();closeModal();edit(()=>doc.title=e.value.trim())}
}
function guide(){
 modal('Как собрать звук',
 '<p><b>1. Найди основу.</b> Открой «Каталог». Нажми на карточку, чтобы послушать звук без правок проекта. Замени выбранный слой или добавь новый. «Сцены» добавляют готовый звук, где каждый слой уже можно менять. Ctrl + Z отменяет правку.</p>'+
 '<p><b>Попробуй материалы.</b> Выбери стальную трубу и замени сталь на дерево. Сравни «Удар» и «Трение». В «Настроить источник» меняются масса, твёрдость, упругость и другие свойства. Нажми «Что крутить?» для подсказок к выбранному звуку.</p>'+
 '<p><b>Попробуй механизмы.</b> Подними мышь для разгона, веди вправо, чтобы добавить нагрузку. Инерция сгладит резкое движение. Для постоянных оборотов нажми «Ровно».</p>'+
 '<p><b>Серия.</b> Выбери «Движение» → «Шаг по камню» → «Серия». Готовы 30 вариантов. Сними галочку у параметра, чтобы сохранить его исходное значение.</p>'+
 '<p><b>2. Зажми мышь в поле.</b> Подписи осей меняются вместе с источником. Для удара начни повыше. Опусти мышь вниз, затем быстро верни вверх, чтобы ударить ещё раз. Отпусти через 1–2 секунды. Во время записи слышен синтез. Пробел проиграет весь результат с эффектами, животными и другими слоями.</p>'+
 '<p><b>3. Поправь жест.</b> На вкладке «Кривые» выбери одну из осей. Тяни узлы или рисуй по графику. Смени источник, чтобы услышать тот же нарисованный жест с новым тембром. «Мои жесты» сохраняет движения для других проектов.</p>'+
 '<p><b>4. Измени тембр.</b> Для крупного зверя увеличь размер. Для мягкого голоса снизь хрип и воздух. Нажми «Настроить голос», чтобы изменить источник, форманты и интонацию или скрестить двух существ. Записи и загрузка своих файлов находятся во вкладке «Животные».</p>'+
 '<p><b>5. Замкни звук.</b> Открой «Цикл». Выбери «Ровный гул» для фона или «Мой жест» для своей фразы. Сравни «До» и «Слушать стык». Слева виден конец, справа начало. Раздвинь ручки для мягкого возврата. «Авто» подбирает ширину. На вкладке «Кривые» можно изменить каждую форму отдельно. Клавиша L меняет только повтор прослушивания.</p>'+
 '<p><b>6. Собери проект.</b> Дай звуку имя клавишей F2. «Новый звук» сохранит тембр и запись, а «Дублировать» скопирует все слои. Для переноса отдельных частей открой нужную вкладку и нажми «Взять из звука». «Все WAV» сохранит каждый выбранный звук отдельным файлом.</p>'+
 '<p><b>7. Добавь обработку.</b> Нажми F. «Эффекты и EQ» меняют весь звук. Выбери эффект, настрой его силу, подними или опусти точки на графике и сравни с вариантом «Без обработки». При записи мышью слышен чистый синтез. Готовая обработка звучит при воспроизведении.</p>'+
 '<p><b>8. Нарисуй обработку.</b> В окне эффектов выбери «Автоматизация и нормализация». Меняй силу эффекта, громкость и яркость по времени. «По LUFS» выровняет громкость, «По пику» задаст максимум.</p>'+
 '<p><b>9. Получи несколько исполнений.</b> Над шкалой выбери «Эмоции и дубли». Прослушай эмоции, отметь понравившиеся дубли и добавь их в проект или сразу запиши в WAV. Формат меняется по стрелке у «Экспорт WAV».</p>'+
 '<p><b>Ровная громкость.</b> Переключатель над шкалой действует на выбранный слой. Выключи его, чтобы громкость следовала за напором. В обоих режимах можно тянуть верхние углы слоя для плавного входа и выхода или рисовать кривую громкости.</p>'+
 '<p><b>Оформление.</b> Нажми солнце или луну вверху, рядом с кнопкой отмены. Тема сохраняется на этом компьютере и не входит в проект.</p>'+
 '<details><summary>Как синтезировать звук по записи</summary><p>Нажми «Референс», выбери WAV и выдели одно событие на волне. Укажи источник или оставь автоподбор. Нажми «Синтезировать» и сравни A и B. «Добавить в проект» создаёт отдельный звук без исходной записи. После правок открой «Референс» и нажми «Сравнить с текущим».</p></details>'+
 '<details><summary>О приложении и лицензии</summary><p>MonsterForge Studio 2.6.0 · Автономная версия для Windows. Разработано с помощью ИИ. Программа распространяется по лицензии PolyForm Noncommercial License 1.0.0. Полный текст находится в файле LICENSE и на сайте polyformproject.org/licenses/noncommercial/1.0.0. Для сторонних компонентов и полевых записей действуют отдельные условия, см. THIRD_PARTY.md.</p></details>'+
 '<details><summary>Слои, клавиши и файлы</summary><p>Потяни слой за середину, чтобы сдвинуть его. Края меняют длину. Верхние углы и точки изгиба задают плавный вход и выход. «Развернуть» откроет масштаб и точные значения.</p><p>W — записать нарастание напора. A — сравнить с исходным тембром. 1–4 — выбрать вариант, R — обновить предложения. Ctrl + S сохраняет .forge вместе с жестами и записями. Ctrl + E экспортирует WAV.</p></details>'+
 '<details><summary>Полевые записи и авторы</summary><p>Yellowstone National Park · National Park Service, Public Domain. Коллекция Sound Library. Источники и фрагменты указаны в файле SOURCES.md.</p><p>Shan Burson — бизон, вапити, лисица, журавль, казарка. Dan Bergum — фырканье гризли. David Restivo — ворон. Neal Herbert — лягушки. Jennifer Jerrett, NPS и MSU Acoustic Atlas — рык гризли, волки, койот, гагара.</p></details>')
}
