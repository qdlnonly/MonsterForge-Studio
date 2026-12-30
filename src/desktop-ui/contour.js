;(() => {
  "use strict";
  let selected = "bend", serial = 0;
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const nine = fn => Array.from({ length: 9 }, (_, i) => fn(i));
  const fmt = n => String(n).replace(".", ",");
  const modes = {
    bend: { name: "Высота", min: -12, max: 12, flat: 0, step: 0.5, marks: [12, 6, 0, -6, -12],
      rise: [-7, -6, -4, -1, 3, 6, 8, 9, 9] },
    amp: { name: "Громкость", min: 0, max: 150, flat: 100, step: 1, marks: [150, 100, 50, 0],
      rise: [0, 7, 24, 50, 78, 100, 115, 123, 125] }
  };
  const ramp = reversed => `<svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true">
    <path d="M1 13 C9 13 9 3 17 3" transform="${reversed ? 'translate(18 0) scale(-1 1)' : ''}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>`;

  globalThis.mountContour = (root, layer, changed) => {
    const data = {};
    for (const [k, m] of Object.entries(modes)) {
      data[k] = nine(i => Number.isFinite(layer[k]?.[i]) ? clamp(layer[k][i], m.min, m.max) : m.flat);
    }
    let key = selected, m = modes[key], focus = 0, drag = null;
    const id = "mf-contour-fill-" + ++serial;
    const duration = Number.isFinite(layer.duration) ? layer.duration : 1;
    const time = i => fmt(+(duration * i / 8).toFixed(2)) + " с";
    const percent = v => (m.max - v) * 100 / (m.max - m.min);
    const value = v => key === "amp" ? fmt(v) + "%" : (v > 0 ? "+" : "") + fmt(v);
    const units = v => value(v) + (key === "bend" ? " полут." : "");
    const snap = v => clamp(Math.round(v / m.step) * m.step, m.min, m.max);
    root.innerHTML = `<div class="mf-contour">
      <div class="mc-bar">
        <div class="mc-tabs" role="group" aria-label="Кривая">
          <button type="button" data-key="bend">Высота</button>
          <button type="button" data-key="amp">Громкость</button>
        </div>
        <button type="button" data-cmd="up">${ramp(false)}<span></span></button>
        <button type="button" data-cmd="down">${ramp(true)}<span></span></button>
        <button type="button" data-cmd="random" title="Случайная кривая" aria-label="Случайная кривая">${I("dice",17)}</button>
        <button type="button" data-cmd="flat" title="Вернуть исходную кривую">${I("reset",15)}Выпрямить</button>
      </div>
      <div class="mc-box"><div class="mc-grid">
        ${nine(i => `<i style="left:${i * 12.5}%">${i % 2 ? "" : `<small>${time(i)}</small>`}</i>`).join("")}
        <div class="mc-marks"></div>
        <svg aria-hidden="true" viewBox="0 0 800 100" preserveAspectRatio="none">
          <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="100%">
            <stop stop-color="#ff8854" stop-opacity=".24"/><stop offset="1" stop-color="#ff8854" stop-opacity=".02"/>
          </linearGradient></defs>
          <path fill="url(#${id})"/><path fill="none" stroke="var(--accent)" stroke-width="2.25" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
        </svg>
        ${nine(i => `<span role="slider" aria-orientation="vertical" data-pt="${i}" style="left:${i * 12.5}%"></span>`).join("")}
      </div></div>
      <div class="mc-info"><small>Тяни точки или рисуй по сетке</small><output></output></div>
    </div>`;
    const el = root.firstElementChild, grid = el.querySelector(".mc-grid");
    const dots = [...grid.querySelectorAll("[data-pt]")], paths = grid.querySelectorAll("path");
    const readout = el.querySelector("output");
    const buttons = Object.fromEntries([...el.querySelectorAll("[data-cmd]")].map(b => [b.dataset.cmd, b]));

    function highlight(i) {
      dots.forEach((dot, j) => dot.classList.toggle("mc-hot", j === i));
      readout.textContent = i < 0 ? (key === "amp" ? "Уровень, %" : "Полутоны") : time(i) + "  ·  " + units(data[key][i]);
    }
    function paint(i = -1) {
      const points = data[key], y = points.map(percent);
      let d = "M0 " + y[0];
      dots.forEach((dot, j) => {
        if (j) d += ` C${j*100-200/3} ${y[j-1]} ${j*100-100/3} ${y[j]} ${j*100} ${y[j]}`;
        dot.style.top = y[j] + "%";
        dot.tabIndex = focus === j ? 0 : -1;
        dot.setAttribute("aria-label", m.name + ", " + time(j));
        dot.setAttribute("aria-valuemin", m.min);
        dot.setAttribute("aria-valuemax", m.max);
        dot.setAttribute("aria-valuenow", points[j]);
        dot.setAttribute("aria-valuetext", units(points[j]));
      });
      paths[0].setAttribute("d", d + " L800 100 H0 Z");
      paths[1].setAttribute("d", d);
      buttons.flat.disabled = points.every(v => v === m.flat);
      highlight(i);
    }
    function switchMode(k) {
      key = selected = k;
      m = modes[key];
      for (const tab of el.querySelectorAll("[data-key]")) tab.setAttribute("aria-pressed", tab.dataset.key === key);
      for (const cmd of ["up", "down"]) {
        const label = cmd === "up" ? "Подъём" : "Спад";
        buttons[cmd].querySelector("span").textContent = label;
        buttons[cmd].title = label;
        buttons[cmd].setAttribute("aria-label", label);
      }
      grid.querySelector(".mc-marks").innerHTML = m.marks.map(v =>
        `<i class="${v === m.flat ? 'mc-zero' : ''}" style="top:${percent(v)}%"><small>${value(v)}</small></i>`).join("");
      paint();
    }
    function command(points, i = -1) {
      if (points.every((v, j) => data[key][j] === v)) return;
      data[key] = points;
      paint(i);
      changed(key, points.slice(), "commit");
    }
    for (const tab of el.querySelectorAll("[data-key]")) tab.onclick = () => { if (!drag) switchMode(tab.dataset.key); };
    for (const [cmd, button] of Object.entries(buttons)) button.onclick = () => {
      if (drag) return;
      if (cmd === "flat") command(nine(() => m.flat));
      else if (cmd === "random") {
        const anchors = nine(() => key === "bend" ? Math.random()*20-10 : 24+Math.random()*124);
        command(nine(i => snap(i%2 ? (anchors[i-1]+anchors[i+1]+anchors[i])/3 : anchors[i])));
      } else command(cmd === "up" ? m.rise.slice() : m.rise.slice().reverse());
    };

    function where(e) {
      const box = grid.getBoundingClientRect();
      const i = clamp(Math.round(8*(e.clientX-box.left)/box.width), 0, 8);
      const v = m.max - (e.clientY-box.top)/box.height*(m.max-m.min);
      const hit = Math.abs(e.clientX-box.left-i*box.width/8) <= 11 &&
        Math.abs(v-data[key][i])*box.height/(m.max-m.min) <= 11;
      return {i, v, hit};
    }
    function draw(e) {
      const {i, v} = where(e);
      const next = snap(v + drag.shift), prev = drag.i;
      const from = data[key][prev], distance = Math.abs(i-prev);
      let modified = false;
      // Fill skipped columns too, even when a fast stroke produces few events.
      for (let j = 1; j <= (distance || 1); j++) {
        const ix = prev + Math.sign(i-prev)*j;
        const nv = j < distance ? snap(from + (next-from)*j/distance) : next;
        if (data[key][ix] !== nv) { data[key][ix] = nv; modified = true; }
      }
      drag.i = focus = i;
      if (!modified) return highlight(i);
      drag.moved = true;
      paint(i);
      changed(key, data[key].slice(), "input");
    }
    function finish(cancel) {
      const gesture = drag;
      drag = null;
      if (grid.hasPointerCapture(gesture.id)) grid.releasePointerCapture(gesture.id);
      if (cancel) data[key] = gesture.original;
      paint();
      if (gesture.moved) changed(key, data[key].slice(), "commit");
    }
    grid.onpointerdown = e => {
      if (drag || e.button !== 0) return;
      e.preventDefault();
      const {i, v, hit} = where(e);
      drag = { id:e.pointerId, i, original:data[key].slice(), shift:hit ? data[key][i] - v : 0 };
      grid.setPointerCapture(e.pointerId);
      dots[i].focus({preventScroll:true});
      if (!hit) draw(e);
    };
    grid.onpointermove = e => {
      if (!drag) {
        const {i, hit} = where(e);
        grid.style.cursor = hit ? "ns-resize" : "crosshair";
        highlight(i);
      } else if (e.pointerId === drag.id) draw(e);
    };
    grid.onpointerup = e => { if (drag?.id === e.pointerId) finish(false); };
    grid.onlostpointercapture = grid.onpointerup;
    grid.onpointercancel = e => { if (drag?.id === e.pointerId) finish(true); };
    grid.onpointerleave = () => { if (!drag) highlight(-1); };
    dots.forEach((dot,i) => {
      dot.onfocus = () => { focus = i; highlight(i); };
      dot.onblur = () => { if (!drag) highlight(-1); };
      dot.onkeydown = e => {
        if (drag && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(true); return; }
        if (drag || e.ctrlKey || e.metaKey || e.altKey) return;
        const next = data[key].slice();
        const delta = m.step * (e.shiftKey ? 5 : 1);
        switch (e.key) {
          case "ArrowRight": case "ArrowLeft":
            focus = clamp(i + (e.key === "ArrowRight" ? 1 : -1), 0, 8);
            paint(focus);
            dots[focus].focus({preventScroll:true});
            break;
          case "ArrowUp": next[i] = snap(next[i]+delta); break;
          case "ArrowDown": next[i] = snap(next[i]-delta); break;
          case "Home": next[i] = m.min; break;
          case "End": next[i] = m.max; break;
          case "Delete": case "Backspace": next[i] = m.flat; break;
          default: return;
        }
        e.preventDefault();
        e.stopPropagation();
        command(next, i);
      };
    });
    switchMode(key);
  };
})();
