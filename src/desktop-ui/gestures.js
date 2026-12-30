// Local gesture library. Only normalized controls and timing are stored.
// Project files also contain the entire current gesture, independent of this library.
const shelfKey='monsterforge.performance.v1';
function validPath(a){
 return Array.isArray(a)&&a.length>=2&&a.length<=320&&a.every((p,i)=>
   Array.isArray(p)&&p.length===3&&p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&(!i||a[i-1][0]<p[0])
 )&&a[0][0]===0&&a.at(-1)[0]===1
}
function currentMotions(){
 try{
  let list=JSON.parse(localStorage.getItem(shelfKey)||'[]');
  return list.filter(x=>typeof x.name==='string'&&Number.isFinite(x.duration)&&x.duration>=.2&&x.duration<=6&&validPath(x.path))
 }catch{return []}
}
function gestureLibrary(){
 const l=active(),list=currentMotions();
 modal('Мои жесты','<p>Сохрани движение, чтобы использовать его в других проектах. Здесь хранятся напор, открытие пасти и длительность.</p>'+
 (l.live?'<form id="storePath" class="row"><input id="pathName" class="field" placeholder="Название жеста" required maxlength="48" autocomplete="off"><button class="primary">'+I('plus',15)+'Сохранить жест</button></form>':'')+
 '<div id="gestureList"></div><small>Коллекция хранится на этом компьютере. Текущий жест также сохраняется в файле проекта.</small>');
 function saveList(){
  try{localStorage.setItem(shelfKey,JSON.stringify(list));rebuild();return true}
  catch{$('#gestureList').textContent='Хранилище недоступно. Сохрани жест в проекте .forge.';return false}
 }
 function rebuild(){
  const root=$('#gestureList');
  root.innerHTML=list.map((g,i)=>'<div class="row"><button class="useGesture" title="Применить к текущему голосу и послушать"><svg viewBox="0 0 90 32">'+[1,2].map(n=>'<polyline points="'+g.path.map(p=>[p[0]*90,30-28*p[n]].join(',')).join(' ')+'" fill="none" stroke="'+(n===1?'#87e5c1':'#ffae72')+'" stroke-width="1.6"/>').join('')+'</svg><b>'+esc(g.name)+'</b><span>'+fmt(g.duration)+' с</span>'+I('play',15)+'</button><button class="icon deleteGesture" title="Удалить из коллекции">'+I('trash',15)+'</button></div>').join('')||'<p>Пока нет сохранённых жестов.</p>';
  $$('.useGesture').forEach((b,i)=>b.onclick=()=>{
    const g=list[i];closeModal();page='motion';
    edit(a=>{a.cycleShape='gesture';a.path=copy(g.path);a.live=a.drawn=true;a.mute=false;duration(a,g.duration)},true)
  });
  $$('.deleteGesture').forEach((b,i)=>b.onclick=()=>{
    if(!b.classList.contains('confirm')){b.classList.add('confirm');b.textContent='Удалить?';b.onblur=()=>{b.classList.remove('confirm');b.innerHTML=I('trash',15)};return}
    list.splice(i,1);saveList()
  })
 }
 rebuild();
 if(l.live){
  const n=$('#pathName');n.value=names[l.preset]+' · '+fmt(l.duration)+' с';n.focus();n.select();
  $('#storePath').onsubmit=e=>{
   e.preventDefault();if(!n.value.trim())return;
   list.unshift({name:n.value.trim(),duration:l.duration,path:copy(sourceGesture(l))});
   if(saveList()){closeModal();notify('Жест сохранён в «Мои жесты»')}
  }
 }
}
