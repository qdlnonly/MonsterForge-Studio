let gesture=null;
function modal(title,body,kind='normal'){
 $('#dialog').innerHTML='<div class="row modalhead"><h2>'+title+'</h2><span class="spacer"></span><button class="icon" id="dismiss" title="Закрыть">'+I('close')+'</button></div>'+body;
 $('#modal').className=kind;$('#modal').showModal();$('#dismiss').onclick=closeModal
}
function closeModal(){release();wide=false;$('#modal').close();$('#dialog').innerHTML='';drawTracks()}
function addLayer(action,duplicate=false){
 if(doc.layers.length>=8)return;
 edit(l=>{
  let next=duplicate?copy(l):fresh(l.preset,action);
  if(!duplicate){Object.assign(next,tone(l),{origin:l.origin,basis:l.basis,batch:l.batch,level:75});if(action==='breath'){next.recording='breath';next.mix=42;next.roughness=12;next.origin=tone(next);next.basis=tone(next)}}
  doc.selected=doc.layers.push(next)-1;
 },true);
 $('#tracks').scrollIntoView({block:'nearest'});if(wide)$('#bigtracks').scrollIntoView({block:'nearest'})
}
function openTracks(){
 wide=true;zoom=1;
 modal('Редактор слоёв','<div class="row subbar"><button id="wideplay" title="Слушать">'+I('play')+'</button><button id="wloop" class="icon '+(looping?'on':'')+'" title="Повторять весь звук">'+I('loop')+'</button><div class="spacer"></div><button id="zoomout" class="icon box" title="Отдалить">'+I('minus')+'</button><b id="factor">100 %</b><button id="zoomin" class="icon box" title="Приблизить">'+I('plus')+'</button></div><div id="bigtracks"></div><div id="detail"></div><p class="note">Перетащи слой, чтобы сдвинуть его. Потяни за боковые края для изменения длины, за верхние углы для плавного входа и выхода. Перетаскивай точку на кривой по вертикали, чтобы менять изгиб.</p>','expanded');
 $('#wideplay').onclick=toggle;playIcon();
 $('#wloop').onclick=()=>{$('#loop').click();$('#wloop').classList.toggle('on',looping)};
 let change=d=>{zoom=clamp(zoom+d,1,6);$('#factor').textContent=100*zoom+' %';$('#zoomout').disabled=zoom===1;$('#zoomin').disabled=zoom===6;drawTracks()};
 $('#zoomin').onclick=()=>change(1);$('#zoomout').onclick=()=>change(-1);change(0);details()
}
function bindSteady(button,l){
 const on=!!l.steady;
 button.setAttribute('aria-checked',String(on));
 button.classList.toggle('on',on);
 button.title='Слой '+(doc.selected+1)+' · '+(on?
  'Выключи, чтобы громкость снова следовала за напором.':
  'Убрать нарастание и затухание от жеста. Переходы и кривая громкости сохранятся.');
 button.onclick=()=>{
  if(gesture||stroke)return;
  edit(layer=>{layer.steady=!layer.steady},!voice);
  if(wide)$('#wideSteady').focus({preventScroll:true})
 }
}
function details(){
 if(!wide)return;
 let l=active();
 $('#detail').innerHTML='<div class="row"><h3>Слой '+(doc.selected+1)+' · '+layerTitle(l)+' · '+(shapeLabel(l)||(performanceName(l)))+'</h3><span class="spacer"></span><button id="wideSteady" class="steady" role="switch"><i></i>Ровная громкость</button><button id="clone" class="box" '+(doc.layers.length===8?'disabled':'')+'>'+I('copy',16)+'Дублировать</button></div><div class="grid-detail">'+knobs(['offset','duration','level','fi','fo','bi','bo'])+'</div>';
 bindSteady($('#wideSteady'),l);
 $('#clone').onclick=()=>addLayer(l.action,true);
 attachKnobs()
}
function selectTrack(i){doc.selected=i;comparing=false}
function snap(n,a,b){return clamp(Math.round(n*100)/100,a,b)}
function drag(e,i,scale){
 if(e.button!==0||gesture)return;
 let t=e.target,zone=t.closest('.lane'),how=t.dataset.how||'time',box=zone.getBoundingClientRect();
 let l=doc.layers[i],base=copy(l),x=e.clientX,y=e.clientY;
 selectTrack(i);begin();gesture={scale};
 e.preventDefault();
 function move(ev){
  let dt=(ev.clientX-x)/box.width*scale;
  if(how==='begin'||how==='end'){l.fi=base.fi;l.fo=base.fo}
  if(how==='time')l.offset=snap(base.offset+dt,0,12);
  if(how==='end')duration(l,snap(base.duration+dt,layerMinimum(l),6));
  if(how==='begin'){
   let end=base.offset+base.duration;l.offset=snap(base.offset+dt,Math.max(0,end-6),Math.min(12,end-layerMinimum(l)));
   duration(l,+(end-l.offset).toFixed(2))
  }
  if(how==='fi')l.fi=snap(base.fi+dt,0,l.duration-l.fo);
  if(how==='fo')l.fo=snap(base.fo-dt,0,l.duration-l.fi);
  if(how==='bi'||how==='bo')l[how]=clamp(Math.round(base[how]*20*Math.pow(2,(ev.clientY-y)/36))/20,.2,4);
  for(let n of $$('.knob')){let k=n.dataset.key,r=n.querySelector('input[type=range]');if(!r)continue;r.max=bound(k,l);r.value=layerField(l,k);rangeStyle(r);if(n.querySelector('button'))n.querySelector('button').textContent=unit(k,layerField(l,k))}
  schedule()
 }
 function end(){
  document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',end);document.removeEventListener('pointercancel',end);window.removeEventListener('blur',end);
  gesture=null;commit();refresh()
 }
 document.addEventListener('pointermove',move);document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);window.addEventListener('blur',end);
 drawTools();drawTracks();drawHero();drawPerformance();drawShelf();drawCards();if(wide)details();syncSound()
}
function makeFade(l,mode){
 let isIn=mode==='fi',v=l[mode],bend=isIn?l.bi:l.bo,s=isIn?'left':'right',per=v/l.duration*100;
 let path='',cx=50,cy=(1-fade(.5,bend))*100;
 for(let j=0;j<=32;j++)path+=(j?'L':'M')+(100*j/32)+' '+100*(1-fade(isIn?j/32:1-j/32,bend));
 return (v?'<svg class="envelope" preserveAspectRatio="none" style="'+s+':0;width:'+per+'%" viewBox="0 0 100 100"><path d="'+path+' L100 0 L0 0Z" fill="#121217a8"/><path d="'+path+'" stroke="#fff4dd" stroke-width="1.5" vector-effect="non-scaling-stroke" fill="none"/></svg><i data-how="'+(isIn?'bi':'bo')+'" class="bend" title="Изгиб кривой" style="'+s+':calc('+per/2+'% - 5px);top:calc('+cy+'% - 5px)"></i>':'')+'<i title="'+(isIn?'Нарастание':'Затухание')+'" data-how="'+mode+'" style="'+s+':max(-1px,calc('+per+'% - 5px))" class="corner"></i>'
}
function drawTracks(){
 bindSteady($('#steady'),active());
 $('#add').disabled=doc.layers.length>=8;$('#lc').textContent=doc.layers.length;
 const extent=Math.max(...doc.layers.map(l=>l.duration+l.offset));
 const compact=doc.layers.every(l=>layerMinimum(l)<.2)&&extent<2;
 let scale=gesture?.scale||Math.max(compact?.5:2.5,Math.ceil(extent*2.2)/2);
 for(let root of [$('#tracks'),$('#bigtracks')].filter(Boolean)){
  let big=root.id==='bigtracks',z=big?zoom:1,step=scale/z>10?3:scale/z>5?1:scale/z>2?.5:scale/z>.6?.2:scale/z>.3?.1:.05;
  const palette=getComputedStyle(root);
  const selectedColor=palette.getPropertyValue('--wave-selected').trim(),baseColor=palette.getPropertyValue('--wave-idle').trim();
  let ruler='';for(let j=0;j<scale-.06*scale/z;j+=step)ruler+='<span style="left:'+100*j/scale+'%">'+fmt(j,step<.1?2:1)+'</span>';
  let w='calc((100% - var(--cap) - 7px) * '+z+' + var(--cap))';
  let row=doc.layers.map((l,i)=>{
   let current=i===doc.selected;
   return '<div class="track '+(current?'selected ':'')+(l.mute?'off':'')+'" data-i="'+i+'"><div class="trackinfo"><button class="icon unmute" title="'+(l.mute?'Включить':'Выключить')+' слой">'+I(l.mute?'mute':'sound',16)+'</button><button class="clipname" title="Выбрать слой · '+layerTitle(l)+'"><b>'+(shapeLabel(l)||(performanceName(l)))+'</b><small>'+layerTitle(l)+'</small></button><button class="icon delete" title="Удалить слой" '+(doc.layers.length<2?'disabled':'')+'>'+I('trash',15)+'</button></div><div class="lane"><div class="clip" style="left:'+100*l.offset/scale+'%;width:'+100*l.duration/scale+'%" title="Двигай слой или тяни его края · '+fmt(l.offset)+' с + '+fmt(l.duration)+' с"><canvas></canvas><i class="edge" data-how="begin" title="Растянуть слева"></i><i class="edge last" data-how="end" title="Растянуть справа"></i>'+makeFade(l,'fi')+makeFade(l,'fo')+'</div><i class="trackline" data-scale="'+scale+'"></i></div></div>'
  }).join('');
  root.innerHTML='<div class="board" style="width:'+w+'"><div class="ruler">'+ruler+'</div>'+row+'</div>';
  for(let el of root.querySelectorAll('.track')){
   let i=+el.dataset.i,l=doc.layers[i],c=el.querySelector('.clip');
   wave(c.querySelector('canvas'),render(l),i===doc.selected?selectedColor:baseColor);
   el.querySelector('.clipname').onclick=()=>{selectTrack(i);refresh()};
   el.querySelector('.unmute').onclick=()=>edit(()=>l.mute=!l.mute);
   el.querySelector('.delete').onclick=()=>edit(()=>{doc.layers.splice(i,1);if(doc.selected>i||doc.selected===doc.layers.length)doc.selected--});
   c.onpointerdown=e=>drag(e,i,scale);c.ondblclick=()=>{if(!wide)openTracks()};
   let lane=el.querySelector('.lane');lane.onpointerdown=e=>{if(e.target===lane)seek(Math.min(pcm.length/sr,scale*e.offsetX/lane.clientWidth))}
  }
 }
 updateTime()
}
