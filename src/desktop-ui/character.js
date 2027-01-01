// One performance for a whole sound. Everything is baked into the existing
// Studio controls so an exported take remains fully editable.
(() => {
  "use strict";
  const {min, max, round, floor, sin, cos, PI, imul} = Math;
  const clamp = (x, lo=0, hi=1) => max(lo, min(hi, x));
  const num = (x, d) => Number.isFinite(x) ? x : d;
  const copy = x => typeof structuredClone === "function" ? structuredClone(x) : JSON.parse(JSON.stringify(x));
  const minDuration = l => l.source ? layerMinimum(l) : .2;
  const nine = f => Array.from({length:9}, (_,i) => f(i / 8));
  const smooth = x => x * x * (3 - 2*x);
  const lerp = (a,b,t) => a + (b-a)*t;

  // Pitch accents in semitones, effort in percentage points. These are
  // deviations from the player's performance, not replacement templates.
  const scores = [
    {
      id:"anger", name:"Агрессия", hint:"Низкий бросок вперёд и тяжёлый спад.",
      tone:{pitch:-2,formant:-1,power:25,roughness:19,tension:24,chest:18,split:12,
        inertia:-24,threshold:-20,air:-6,vibrato:-8},
      notes:[1,5,2,-1,3,1,-1,-4,-6], effort:[15,32,22,6,26,17,7,-4,-16], jaw:9
    },{
      id:"fear", name:"Страх", hint:"Высокий дрожащий голос с короткими вдохами.",
      tone:{pitch:4,formant:2,power:-6,roughness:-11,tension:14,chest:-21,air:12,
        vibrato:39,inertia:-17,split:8},
      notes:[-2,4,6,1,6,-1,5,7,2], effort:[-7,16,7,-21,12,-27,15,-9,-22], jaw:-7
    },{
      id:"pain", name:"Боль", hint:"Резкий вскрик, надлом и затихающий выдох.",
      tone:{pitch:2,power:16,roughness:12,tension:23,inertia:-26,threshold:-12,
        vibrato:18,split:17,air:6},
      notes:[2,9,7,-3,1,3,-2,-6,-9], effort:[17,35,19,-34,-7,11,-12,-29,-41], jaw:11
    },{
      id:"tired", name:"Усталость", hint:"Медленный вдох, тяжёлый голос и спадающая нота.",
      tone:{pitch:-3,formant:-1,power:-17,tension:-19,chest:8,roughness:-7,
        inertia:24,threshold:14,air:12,vibrato:-8},
      notes:[1,2,1,-1,-3,-1,-3,-5,-7], effort:[-8,-2,4,-8,-19,-10,-15,-24,-34], jaw:-6
    },{
      id:"curious", name:"Любопытство", hint:"Осторожное начало и вопросительный подъём.",
      tone:{pitch:1,formant:1,power:-9,tension:-6,roughness:-16,air:-7,
        threshold:10,split:-14,vibrato:-11},
      notes:[-3,-1,2,1,-2,0,3,6,8], effort:[-16,-9,4,-3,-18,-4,9,18,4], jaw:4
    },{
      id:"alarm", name:"Тревога", hint:"Три отрывистых сигнала с нарастающим напором.",
      tone:{pitch:2,formant:1,power:13,tension:18,inertia:-33,threshold:-17,
        roughness:-6,vibrato:9},
      notes:[-1,4,1,-2,5,0,-1,6,2], effort:[-10,23,-12,-34,29,-17,-30,37,-9], jaw:8
    },{
      id:"calm", name:"Спокойствие", hint:"Ровный тёплый тон без резких перепадов.",
      tone:{pitch:-1,formant:-2,power:-13,roughness:-29,air:-14,tension:-20,
        split:-24,inertia:18,vibrato:-23,chest:8,threshold:18},
      notes:[0,0,.5,1,1,.5,0,-1,-2], effort:[-5,-3,-4,-7,-5,-4,-8,-10,-12], jaw:-7,
      soften:.47
    },{
      id:"joy", name:"Радость", hint:"Два лёгких подскока с ясной верхней нотой.",
      tone:{pitch:3,formant:2,power:4,roughness:-22,air:-12,chest:-10,
        split:-18,inertia:-17,vibrato:7,threshold:9},
      notes:[0,4,7,0,-2,5,8,4,1], effort:[0,17,13,-13,-22,19,21,3,-7], jaw:8
    }
  ];
  const emotions = scores.map(({id,name,hint}) => ({id,name,hint}));

  function generator(seed,index) {
    let a = (seed ^ imul(index+1, 0x9e3779b9)) | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let z = imul(a ^ (a >>> 15), a | 1);
      z ^= z + imul(z ^ (z >>> 7), z | 61);
      return ((z ^ (z >>> 14)) >>> 0) / 2147483648 - 1;
    };
  }

  // Draw all factors in one go, regardless of the enabled controls or how
  // many layers are present. Toggling timing cannot re-roll the timbre.
  function performance(seed,index) {
    const r = generator(seed,index);
    const accent = .35 + .65*r(), weight = r(), lift = r(), breath = r();
    const phase = PI*r(), arc = PI*r(), shading = r();
    const pace = r(), contour = r(), focus = r();
    const tone = {
      pitch:2.05*lift-.58*weight, formant:1.55*shading-.5*weight,
      size:3.3*weight, power:11*accent+4*weight, tension:10*accent+5*lift,
      roughness:7*weight+4*accent+4*r(), chest:10*weight-3*lift,
      air:8*breath+3*r(), grain:10*r(), vibrato:10*r(), inertia:7*pace,
      threshold:6*focus, cavity:7*shading, f1:1.2*shading, f2:1.1*r(), f3:1.3*r()
    };
    const notes = nine(t => 1.65*sin(2*PI*t+phase) + .84*cos(4*PI*t+arc) +
      1.35*contour*(2*t-1) + .52*r());
    const effort = nine(t => 8*sin(2*PI*t+arc) + 6*focus*cos(4*PI*t+phase) +
      4*accent + 3.8*r());
    return {tone,notes,effort,jaw:7*shading,pace,phase};
  }
  function sample(row,t) {
    const u = clamp(t)*8, k = min(7,floor(u));
    return lerp(row[k],row[k+1],smooth(u-k));
  }
  function phrase(score,layer,span,cycle,delay) {
    // Shared accents follow absolute project time, with a smaller local
    // contribution for delayed breaths and short, staggered layers.
    const scale = layer.duration/span, start = layer.offset/span;
    function at(row,t) {
      const local = clamp(t+delay*sin(PI*t));
      const common = sample(row,start+local*scale);
      let v = lerp(common,sample(row,local),.34);
      if (cycle) {
        const edge = smooth(clamp(1-min(t,1-t)*5));
        v = lerp(v,(row[0]+row[8])*.5,edge);
      }
      return v;
    }
    return {note:t=>at(score.notes,t), effort:t=>at(score.effort,t)};
  }

  // Studio stores only edited cycle paths. Standalone callers without
  // cycle-model.js can also supply sounds using the three built-in shapes.
  const defaults = {
    hum:[[0,.69,.43],[.14,.72,.44],[.28,.73,.47],[.46,.69,.5],[.63,.67,.47],[.79,.65,.42],[.91,.67,.41],[1,.69,.43]],
    breath:[[0,.36,.25],[.1,.4,.29],[.22,.58,.44],[.38,.79,.64],[.48,.81,.72],[.58,.74,.69],[.76,.49,.43],[.9,.38,.28],[1,.36,.25]],
    pulse:[[0,.51,.28],[.1,.58,.36],[.18,.87,.66],[.25,.84,.72],[.39,.55,.37],[.49,.62,.44],[.58,.98,.89],[.67,.88,.84],[.81,.61,.42],[.93,.52,.29],[1,.51,.28]]
  };
  function changeGesture(layer,score,depth,shape,curves) {
    const {effort,note} = curves;
    const soften = (score.soften || 0)*depth;
    if (layer.live) {
      const source = shape ? layer.cycleEdits[shape] ||
        (typeof shapePoints === "function" ? shapePoints(shape) : defaults[shape]) : layer.path;
      const changed = source.map(([t,p,m]) => {
        // The user owns the timing and rests. Even a very forceful emotion
        // cannot open a silent segment or move a hand-drawn point.
        const amount = depth*min(1,p*4);
        const drive = effort(t)*.01;
        const pressure = lerp(p,.55,soften*min(1,p*4)) + amount*drive;
        const jaw = lerp(m,.45,soften) + amount*(score.jaw*.01 + .53*drive + .013*note(t));
        return [t,clamp(pressure),clamp(jaw)];
      });
      if (shape) layer.cycleEdits = {...layer.cycleEdits,[shape]:changed};
      else { layer.path = changed; layer.drawn = true; }
    }
    // These controls also work with classic synthesis or a 100% sample.
    layer.bend = layer.bend.map((v,i)=>clamp(round(100*(v*(1-soften)+depth*note(i/8)))/100,-12,12));
    layer.amp = layer.amp.map((v,i)=>clamp(round(10*v*(1+depth*effort(i/8)*.008))/10,0,150));
  }
  function changeTone(layer,score,depth,individual) {
    for (const [k,d] of Object.entries(score.tone)) {
      const range = k==="pitch" ? 24 : k==="formant" || /^f[123]$/.test(k) ? 12 : 0;
      const resolution = range ? 100 : 10;
      const n = layer[k]+depth*d*individual;
      layer[k] = clamp(round(n*resolution)/resolution,-range,range||100);
    }
  }
  function stretch(layers,pace,depth) {
    // One tempo change preserves simultaneous starts and relative offsets.
    // Respect both duration limits even on mixed 0.2 s / 6 s projects.
    const quantize = t => round(24000*t)/24000;
    let change = (.052 + .124*Math.abs(pace)) * (pace<0 ? -1 : 1);
    if (layers.every(l=>l.duration<=minDuration(l))) change=Math.abs(change);
    if (layers.every(l=>l.duration>=6)) change=-Math.abs(change);
    const rate = 1+depth*change;
    for (const l of layers) {
      const duration = clamp(quantize(l.duration*rate),minDuration(l),6);
      const ratio = duration/l.duration;
      l.offset = clamp(quantize(l.offset*rate),0,12);
      l.fi = min(duration,quantize(l.fi*ratio));
      l.fo = min(duration-l.fi,quantize(l.fo*ratio));
      l.duration = duration;
    }
  }
  function apply(sound,score,depth,tone,gesture,timing,local) {
    const out = copy(sound);
    if (!score || !depth) return out;
    const heard = out.layers.filter(l=>!l.mute && l.level>0);
    const span = max(...(heard.length?heard:out.layers).map(l=>l.offset+l.duration));
    for (const l of out.layers) {
      const individual = local ? 1+.17*local() : 1;
      const delay = local ? .021*local() : 0;
      if (tone) changeTone(l,score,depth,individual);
      if (gesture) {
        const shape = out.seam && l.cycleShape!=="gesture" ? l.cycleShape : null;
        const cycle = out.seam && l.offset===0 && Math.abs(l.duration-span)<1/24000;
        changeGesture(l,score,depth,shape,phrase(score,l,span,cycle,delay));
      }
      if (tone || gesture) {
        l.basis = copy(Object.fromEntries(Object.keys(l.basis).map(k=>[k,l[k]])));
        l.batch = 0;
      }
    }
    if (timing && !out.seam) stretch(out.layers,score.pace,depth);
    return out;
  }
  function emote(sound,id,strength=100) {
    return apply(sound,scores.find(s=>s.id===id),clamp(num(strength,100)/100),true,true,false,null);
  }
  function vary(sound,{seed=1,index=0,depth=50,tone=true,gesture=true,timing=true}={}) {
    seed = clamp(round(num(seed,1)),1,999999);
    index = clamp(round(num(index,0)),0,19);
    const score = performance(seed,index);
    return apply(sound,score,clamp(num(depth,50)/100),tone,gesture,timing,generator(seed+71573,index));
  }
  globalThis.Character = {emotions,emote,vary};
})();
