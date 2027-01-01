;(() => {
  "use strict";
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const copy = path => path.map(p => p.slice());
  const icons = {
    points: 'M6 15l4-6m4 0 4 5M6 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm8-10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm8 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    pencil: 'M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM15 5l4 4',
    smooth: 'M2 17C8 17 6 6 12 6s4 11 10 11',
    flat: 'M3 12h18 M3 9v6M21 9v6',
    trash: 'M3 6h18M9 6V3h6v3M5 6l1 14h12l1-14M10 10v6m4-6v6'
  };
  const icon = key => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[key]}"/></svg>`;
  let lastAxis = 1, lastTool = "points", serial = 0;

  globalThis.mountMotion = (root, layer, changed) => {
    const path = copy(layer.path?.length >= 2 ? layer.path : [[0,.5,.5],[1,.5,.5]]);
    const loop = !!layer.seam, duration = layer.duration || 1;
    if (loop) path[path.length-1] = [1,path[0][1],path[0][2]];
    const stamp = t => String(+(t*duration).toFixed(3)).replace(".", ",") + " с";
    const id = "motion-shade-" + ++serial;
    let axis = lastAxis, tool = lastTool, selected = -1, hover = -1, gesture = null;
    const actions = [
      ["smooth","Сгладить","Смягчить резкие изменения выбранной линии"],
      ["flat","Выровнять","Выровнять выбранную линию на 50 %"],
      ["trash","Удалить","Удалить общую точку обеих линий · Delete"]
    ];
    root.innerHTML = `<div class="mf-motion">
      <div class="mo-bar">
        <div class="mo-options" role="group" aria-label="Активная кривая">
          <button type="button" data-axis="1">Напор</button><button type="button" data-axis="2">Пасть</button>
        </div>
        <div class="mo-options" role="group" aria-label="Способ редактирования">
          <button type="button" data-tool="points" title="Щёлкните, чтобы добавить точку. Тяните за маркер.">${icon("points")}Точки</button>
          <button type="button" data-tool="pencil" title="Проведите курсором по сетке, удерживая кнопку мыши">${icon("pencil")}Рисовать</button>
        </div>
      </div>
      <div class="mo-frame">
        <div class="mo-grid" tabindex="0" role="group" aria-label="Кривая жеста"
          aria-description="Стрелки влево и вправо выбирают точку, вверх и вниз меняют значение. С Shift можно сдвинуть точку по времени. Delete удаляет точку.">
          ${[100,75,50,25,0].map(v=>`<div class="mo-row" style="top:${100-v}%"><span>${v}%</span></div>`).join("")}
          ${Array.from({length:9},(_,i)=>`<div class="mo-col" style="left:${12.5*i}%">${i%2?"":`<span>${stamp(i/8)}</span>`}</div>`).join("")}
          <svg class="mo-lines" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="100%"><stop stop-color="var(--mo-active)" stop-opacity=".21"/><stop offset="1" stop-color="var(--mo-active)" stop-opacity=".015"/></linearGradient></defs>
            <polygon fill="url(#${id})"/>
            <polyline stroke="var(--mo-other)" fill="none" stroke-width="1.7" opacity=".8" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
            <polyline stroke="var(--mo-active)" fill="none" stroke-width="2.3" vector-effect="non-scaling-stroke"/>
          </svg>
          <svg class="mo-dots" aria-hidden="true"></svg>
          <div class="mo-bridge left" hidden></div><div class="mo-bridge right" hidden></div>
          <div class="mo-aim" hidden></div>
          <div class="motion-playhead"></div>
        </div>
      </div>
      <div class="mo-foot">
        <output></output>
        ${actions.map(([key,text,title])=>`<button type="button" data-do="${key}" aria-label="${text}" title="${title}">${icon(key)}<span>${text}</span></button>`).join("")}
      </div>
    </div>`;
    if(layer.axes)root.querySelectorAll('[data-axis]').forEach((el,i)=>el.textContent=layer.axes[i]);
    const panel = root.firstElementChild, grid = panel.querySelector(".mo-grid");
    const dots = grid.querySelector(".mo-dots"), aim = grid.querySelector(".mo-aim");
    const area = grid.querySelector("polygon"), [other, front] = grid.querySelectorAll("polyline");
    const output = panel.querySelector("output");
    const buttons = Object.fromEntries([...panel.querySelectorAll("[data-do]")].map(b=>[b.dataset.do,b]));
    const movable = i => i>0 && i<path.length-1;
    const emit = phase => changed(copy(path), phase);
    const pos = (i,k) => path[i][k];
    function show(i) {
      aim.hidden = i < 0;
      if (i>=0) {
        aim.style.left = 100*pos(i,0)+"%";
        aim.style.top = 100*(1-pos(i,axis))+"%";
        output.textContent = stamp(pos(i,0))+"  ·  "+Math.round(pos(i,axis)*100)+"%"+(loop&&!movable(i)?"  ·  Цикл":"");
      } else {
        output.textContent = loop?"По краям — переход цикла":tool==="points" ? "Щелчок добавит точку" : "Рисуй по сетке";
      }
      buttons.trash.disabled = !movable(selected);
    }
    function paint() {
      const projected=layer.projection?.(path);
      if(projected){
       for(const region of grid.querySelectorAll('.mo-bridge')){
        region.hidden=false;region.style.width=50*projected.ratio+'%'
       }
      }
      const points = k => (projected?.curve||path).map(p=>`${p[0]*1000},${(1-p[k])*1000}`).join(" ");
      const line = points(axis);
      front.setAttribute("points",line);
      area.setAttribute("points","0,1000 "+line+" 1000,1000");
      other.setAttribute("points",points(3-axis));
      const crowded = path.length > 52;
      dots.classList.toggle("mo-crowded",crowded);
      const radius = crowded ? 1.75 : path.length>32 ? 3 : 4;
      dots.innerHTML = path.map((p,i)=>`<circle cx="${100*p[0]}%" cy="${(1-p[axis])*100}%" r="${movable(i)?radius:5}" />`).join("");
      buttons.smooth.disabled = path.length<=2;
      buttons.flat.disabled = path.every(p=>p[axis]===.5);
      show(hover>=0 ? hover : selected);
    }
    function tools() {
      panel.dataset.curve = axis;
      panel.dataset.mode = tool;
      for (const b of panel.querySelectorAll("[data-axis]")) b.setAttribute("aria-pressed",+b.dataset.axis===axis);
      for (const b of panel.querySelectorAll("[data-tool]")) b.setAttribute("aria-pressed",b.dataset.tool===tool);
      hover = -1;
      paint();
    }
    function sync(i) {
      if (loop && !movable(i)) {
        const opposite = i===0 ? path.length-1 : 0;
        path[opposite][axis] = path[i][axis];
      }
    }
    function remove(i) {
      if (!movable(i)) return;
      path.splice(i,1);
      selected = hover = -1;
      paint();
      emit("commit");
    }
    for (const b of panel.querySelectorAll("[data-axis]")) b.onclick = () => {
      if (!gesture) { axis = lastAxis = +b.dataset.axis; tools(); }
    };
    for (const b of panel.querySelectorAll("[data-tool]")) b.onclick = () => {
      if (!gesture) { tool = lastTool = b.dataset.tool; selected = -1; tools(); }
    };
    buttons.trash.onclick = () => { if (!gesture) remove(selected); };
    buttons.flat.onclick = () => {
      if (gesture) return;
      path.forEach(p=>p[axis]=.5);
      paint();
      emit("commit");
    };
    buttons.smooth.onclick = () => {
      if (gesture) return;
      const old = path.map(p=>p[axis]);
      for (let i=1;i<path.length-1;i++) {
        const t = (pos(i,0)-pos(i-1,0))/(pos(i+1,0)-pos(i-1,0));
        path[i][axis] = .5*(old[i]+old[i-1]*(1-t)+old[i+1]*t);
      }
      paint();
      emit("commit");
    };

    function locate(e) {
      const b = grid.getBoundingClientRect();
      const t = (e.clientX-b.left)/b.width, v = 1-(e.clientY-b.top)/b.height;
      let hit = -1, dist = e.pointerType==="touch"?17:10;
      path.forEach((p,i)=>{
        const d = Math.hypot((t-p[0])*b.width,(v-p[axis])*b.height);
        if (d<dist) { hit = i; dist = d; }
      });
      return {t,v,hit,w:b.width};
    }
    // Both lanes share timestamps. Insert exactly on the inactive polyline.
    function put(time, value, width, drawing) {
      const t = clamp(time), v = clamp(value);
      let i = path.findIndex(p=>p[0]>=t);
      const prev = path[Math.max(0,i-1)], next = path[i];
      const nearest = t-prev[0] < next[0]-t ? i-1 : i;
      const close = Math.abs(pos(nearest,0)-t)*width <= (drawing?3:.6);
      if (close || path.length===320) {
        if (!close && !drawing) return -1;
        i = nearest;
      } else {
        const mix = (t-prev[0])/(next[0]-prev[0]);
        const p = [t,0,0], k = 3-axis;
        p[k] = prev[k]+(next[k]-prev[k])*mix;
        path.splice(i,0,p);
      }
      path[i][axis] = v;
      sync(i);
      return i;
    }
    function move(i,t,v) {
      if (movable(i)) {
        const a = pos(i-1,0), b = pos(i+1,0);
        const pad = Math.min(.0001,(b-a)/3);
        path[i][0] = clamp(t,a+pad,b-pad);
      }
      path[i][axis] = clamp(v);
      sync(i);
    }
    function stroke(t,v,w) {
      const from = path[selected].slice(), target = put(t,v,w,true);
      const end = path[target], dt = end[0]-from[0];
      // Fill existing knots along the segment, including fast backwards strokes.
      if (dt) for (const p of path) {
        const ratio = (p[0]-from[0])/dt;
        if (ratio>0 && ratio<1) p[axis] = from[axis]+(end[axis]-from[axis])*ratio;
      }
      selected = target;
    }
    function input() {
      gesture.dirty = true;
      paint();
      emit("input");
    }
    function finish(cancel) {
      const g = gesture;
      gesture = null;
      if (grid.hasPointerCapture(g.id)) grid.releasePointerCapture(g.id);
      if (cancel) {
        path.splice(0,path.length,...g.before);
        selected = -1;
      }
      paint();
      if (g.dirty) emit("commit");
    }
    grid.onpointerdown = e => {
      if (gesture || e.button!==0) return;
      e.preventDefault();
      grid.focus({preventScroll:true});
      const {t,v,hit,w} = locate(e);
      hover = -1;
      const before = copy(path), picking = tool==="points" && hit>=0;
      selected = picking ? hit : put(t,v,w,tool==="pencil");
      if (selected<0) {
        show(-1);
        output.textContent = "320 точек · удалите лишние";
        return;
      }
      gesture = {id:e.pointerId,before,dx:pos(selected,0)-t,dy:pos(selected,axis)-v};
      if (e.isTrusted) grid.setPointerCapture(e.pointerId);
      if (picking) show(selected); else input();
    };
    grid.onpointermove = e => {
      const {t,v,hit,w} = locate(e);
      if (!gesture) {
        hover = hit;
        grid.style.cursor = tool==="points"&&hit>=0 ? "grab" : "crosshair";
        show(hit>=0 ? hit : selected);
      } else if (gesture.id===e.pointerId) {
        if (tool==="pencil") stroke(t,v,w);
        else move(selected,t+gesture.dx,v+gesture.dy);
        input();
      }
    };
    grid.onpointerleave = () => { if (!gesture) { hover = -1; show(selected); } };
    grid.onpointerup = e => { if (gesture?.id===e.pointerId) finish(false); };
    grid.onlostpointercapture = grid.onpointerup;
    grid.onpointercancel = e => { if (gesture?.id===e.pointerId) finish(true); };
    grid.oncontextmenu = e => { e.preventDefault(); if (!gesture) remove(locate(e).hit); };
    grid.onkeydown = e => {
      if (gesture) {
        if (e.key==="Escape") { e.preventDefault(); e.stopPropagation(); finish(true); }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Delete","Backspace","Home","End"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      hover = -1;
      if (e.key==="Delete" || e.key==="Backspace") { remove(selected); return; }
      const i = Math.max(0,selected);
      const d = e.key==="ArrowLeft"||e.key==="ArrowDown"?-1:1;
      if (e.key==="Home" || e.key==="End") selected = e.key==="Home" ? 0 : path.length-1;
      else if (e.key==="ArrowLeft" || e.key==="ArrowRight") {
        if (e.shiftKey && movable(i)) {
          move(i,pos(i,0)+d*.005,pos(i,axis));
          paint();
          emit("commit");
          return;
        }
        selected = clamp(selected+d,0,path.length-1);
      } else {
        selected = i;
        move(i,pos(i,0),pos(i,axis)+d*(e.shiftKey ? .05 : .01));
        paint();
        emit("commit");
        return;
      }
      show(selected);
    };
    tools();
  };
})();
