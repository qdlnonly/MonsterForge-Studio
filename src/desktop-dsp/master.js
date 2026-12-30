// Studio master bus. Offline, mono Float32 at 24 kHz. No AudioContext required.
(() => {
  "use strict";
  const {PI, sin, cos, sqrt, abs, max, min, round, floor} = Math;
  const SR = 24000, TAU = 2*PI;
  const value = (x,lo,hi,fallback=0) => Number.isFinite(x) ? min(hi,max(lo,x)) : fallback;
  const bands = [63,125,250,500,1000,2000,4000,8000];
  const fresh = () => ({preset:"clean",amount:60,eq:Array(8).fill(0),gain:0});

  // Tail in milliseconds and maximum wet angle as a fraction of a quarter turn.
  // Echoes retain a direct voice, even at full strength.
  const scenes = [
    ["clean","Без эффекта","Слышны только эквалайзер и выходной уровень.",0,0],
    ["cave","Пещера","Глубокие отражения от каменных стен с тёмным хвостом.",1460,.82],
    ["hall","Собор","Светлый рассеянный гул под высоким сводом.",1500,.86],
    ["tunnel","Тоннель","Быстрые отражения между узкими стенами.",1160,.72],
    ["deep","Под водой","Приглушённый верх и медленно плывущий низ.",280,1],
    ["radio","Радио","Узкая полоса и насыщенный голос полевой рации.",0,1],
    ["robot","Робот","Два металлических призвука следуют за артикуляцией.",0,1],
    ["drive","Перегруз","Плотный хрип с тёплой серединой и мягким ограничением.",0,1],
    ["chorus","Хор","Три расходящихся голоса с плавной расстройкой.",60,.76],
    ["echo","Эхо","Отдельные повторы постепенно темнеют и затихают.",1490,.56],
    ["shimmer","Сияние","Воздушный отзвук на октаву выше голоса.",1360,.74],
    ["spectral","Фазер","Движущиеся провалы в спектре придают голосу полое звучание.",0,.53],
    ["beast","Исполин","Второй голос октавой ниже с грудным резонансом.",76,.89],
    ["phone","Сбой связи","Ступенчатый цифровой голос с редкими отсчётами.",0,1],
    ["spring","Пружина","Короткий звенящий хвост натянутой стальной пружины.",970,.74],
    ["whisper","Шёпот","Ритм дыхания и шорох вместо высоты голоса.",95,.95]
  ];
  const presets = scenes.map(([id,name,hint]) => ({id,name,hint}));
  const lookup = new Map(scenes.map(s=>[s[0],s]));
  const sceneFor = s => lookup.get(s?.preset) || scenes[0];
  const amount = s => value(s?.amount,0,100,60)*.01;
  const active = s => !!(sceneFor(s)[4]*amount(s) || value(s?.gain,-18,6) ||
    bands.some((_,i)=>value(s?.eq?.[i],-12,12)));
  const tailFrames = (s,loop=false) => loop||!amount(s)?0:sceneFor(s)[3]*24;

  // Normalized biquad coefficients, shared by rendering and the graph.
  function filter(type,f,q=1/Math.SQRT2,db=0) {
    const w=TAU*f/SR, c=cos(w), s=sin(w), a=s/(2*q), A=10**(db/40);
    if(type==="low" || type==="high") {
      const sign=type==="low"?1:-1, k=(1-sign*c)*.5/(1+a);
      return [k,2*sign*k,k,-2*c/(1+a),(1-a)/(1+a)];
    }
    if(type==="peak") {
      const d=1+a/A;
      return [(1+a*A)/d,-2*c/d,(1-a*A)/d,-2*c/d,(1-a/A)/d];
    }
    const sign=type==="bass"?1:-1, P=A+1, M=A-1, r=s*sqrt(2*A);
    const d=P+sign*M*c+r;
    return [A*(P-sign*M*c+r)/d,2*A*(sign*M-P*c)/d,A*(P-sign*M*c-r)/d,
            -2*(sign*M+P*c)/d,(P+sign*M*c-r)/d];
  }
  function run(x,coeff) {
    const [b0,b1,b2,a1,a2]=coeff;
    let z1=0,z2=0;
    for(let i=0;i<x.length;i++) {
      const input=x[i], out=b0*input+z1;
      z1=b1*input-a1*out+z2; z2=b2*input-a2*out; x[i]=out;
    }
    return x;
  }
  function magnitude([b0,b1,b2,a1,a2],frequency) {
    // Divide numerator and denominator by z^-1 before taking the magnitude.
    const w=TAU*frequency/SR, c=cos(w), s=sin(w);
    const num=((b0+b2)*c+b1)**2+((b0-b2)*s)**2;
    const den=((1+a2)*c+a1)**2+((1-a2)*s)**2;
    return 10*Math.log10(num/den);
  }
  function band(i,d) {
    return filter("peak",bands[i],i===7?1.15:i===6?1.43:1.65,d);
  }
  let saved=null, bank=[];
  function eqFilters(eq) {
    if(saved && saved.every((v,i)=>v===value(eq?.[i],-12,12))) return bank;
    saved=bands.map((_,i)=>value(eq?.[i],-12,12));
    if(!saved.some(Boolean)) return bank=[];
    // Keep a flat setting flat. Anchor the two ends of the graph with shelves,
    // so the compensated peaks never over-boost the sub-bass or Nyquist.
    const base=max(0,min(...saved))+min(0,max(...saved));
    const fixed=[];
    if(base) fixed.push([10**(base/20),0,0,0,0]);
    if(saved[0]!==base) fixed.push(filter("bass",78,1,saved[0]-base));
    if(saved[7]!==base) fixed.push(filter("treble",6700,1,saved[7]-base));
    const targets=saved.map((v,i)=>fixed.reduce((r,node)=>r-magnitude(node,bands[i]),v));
    const gains=targets.slice(), nodes=gains.map((g,i)=>band(i,g));
    // Compensate for overlapping bands. Each slider targets the total dB
    // response of the cascade at its own frequency. Reuse it for every pixel.
    for(let pass=0;pass<15;pass++) {
      let largest=0;
      for(let i=0;i<8;i++) {
        let error=targets[i];
        for(const node of nodes) error-=magnitude(node,bands[i]);
        largest=max(largest,abs(error));
        gains[i]=value(gains[i]+error,-30,30);
        nodes[i]=band(i,gains[i]);
      }
      if(largest<.0005) break;
    }
    return bank=fixed.concat(nodes.filter((_,i)=>abs(gains[i])>.0001));
  }
  function response(eq,frequency) {
    const f=value(frequency,0,SR/2);
    let db=0;
    for(const node of eqFilters(eq)) db+=magnitude(node,f);
    return db;
  }

  // Diffusion and a normalized four-line Hadamard feedback matrix. Each
  // delay's feedback is set individually from the desired 60 dB decay time.
  function diffuse(x,delay,gain) {
    const buf=new Float32Array(delay);
    let j=0;
    for(let i=0;i<x.length;i++) {
      const y=buf[j]-gain*x[i];
      buf[j]=x[i]+gain*y;
      x[i]=y;
      if(++j===delay) j=0;
    }
  }
  function space(x,kind) {
    const dark=kind==="cave", light=kind==="shimmer";
    const lengths=dark?[1277,1657,2027,2441]:[683,821,1013,1297];
    const [a,b,c,d]=lengths.map(n=>new Float32Array(n));
    const decay=dark?1.27:light?1.08:1.36;
    const [ga,gb,gc,gd]=lengths.map(n=>.5*10**(-3*n/(SR*decay)));
    const damping=dark ? .39 : .76, pre=dark?547:light?311:427;
    run(x,filter("high",light?245:dark?48:95));
    if(dark) run(x,filter("low",2600));
    diffuse(x,131,.59); diffuse(x,247,-.53); diffuse(x,373,.49);
    const y=new Float32Array(x.length);
    let ia=0,ib=0,ic=0,id=0,A=0,B=0,C=0,D=0;
    for(let i=pre;i<x.length;i++) {
      const v=x[i-pre];
      A+=damping*(a[ia]-A); B+=damping*(b[ib]-B);
      C+=damping*(c[ic]-C); D+=damping*(d[id]-D);
      a[ia]= v+ga*(A+B+C+D);
      b[ib]=-v+gb*(A-B+C-D);
      c[ic]= v+gc*(A+B-C-D);
      d[id]= v+gd*(A-B-C+D);
      y[i]=.5*(A+B-C+D);
      if(++ia===a.length) ia=0;
      if(++ib===b.length) ib=0;
      if(++ic===c.length) ic=0;
      if(++id===d.length) id=0;
    }
    diffuse(y,193,.47);
    return y;
  }
  function repeat(src,delay,gain,damping) {
    const y=new Float32Array(src.length);
    let lp=0;
    for(let i=delay;i<src.length;i++) {
      const k=i-delay;
      lp+=damping*(src[k]+gain*y[k]-lp);
      y[i]=lp;
    }
    return y;
  }
  // Round modulation to full cycles over the loop length. Keep the angular
  // speed of a very short loop from increasing the depth of pitch wobble.
  const step = (hz,n) => TAU*(n?max(1,round(hz*n/SR))/n:hz/SR);
  function tap(src,t) {
    if(t<0) return 0;
    const k=floor(t);
    return src[k]+(src[k+1]-src[k])*(t-k);
  }
  function double(x,n,pre,deep=false) {
    const y=new Float32Array(x.length);
    const taps=deep?[[.76,251,93],[1.2,916,28]]:[[.83,308,104],[1.31,569,83],[1.73,984,117]];
    for(let j=0;j<taps.length;j++) {
      const [rate,delay,width]=taps[j], w=step(rate,n);
      const depth=width*min(1,TAU*rate/SR/w);
      const start=j*2.15-w*pre, s=sin(w), c=cos(w);
      let a=sin(start), b=cos(start);
      for(let i=0;i<x.length;i++) {
        const t=i-delay-depth*a;
        y[i]+=tap(x,t)*(j===0 ? 1 : deep ? .34 : .76);
        const next=a*c+b*s;
        b=b*c-a*s; a=next;
      }
    }
    return y;
  }
  function octave(x,n,pre,up) {
    // Complementary raised-cosine heads. Their delay slope determines the
    // pitch ratio. Their reset occurs at exactly zero window gain.
    const nominal=up?1152:2808;
    const period=n?n/max(1,round(n/nominal)):nominal;
    const width=period*(up?1:.5), y=new Float32Array(x.length);
    if(up) run(x,filter("low",4480));
    for(let i=0;i<x.length;i++) {
      const t=(i-pre)/period, u=t-floor(t), v=u<.5?u+.5:u-.5;
      const a=i-1-width*(up?1-u:u), b=i-1-width*(up?1-v:v);
      const weight=.5-.5*cos(TAU*u);
      y[i]=weight*tap(x,a)+(1-weight)*tap(x,b);
    }
    return y;
  }
  function grit(x,drive,bias) {
    // Average the saturator between adjacent samples to reduce aliasing.
    let prev=0,last=1;
    for(let i=0;i<x.length;i++) {
      const v=x[i]*drive, d=sqrt(1+v*v);
      const s=(v+prev)/(d+last);
      x[i]=s*(1+bias*s);
      prev=v;last=d;
    }
  }
  function whisper(x,n,pre) {
    // Impose the voice's moving spectral envelope on a breath-like carrier.
    // Noise is a function of sample position so a loop repeats exactly.
    const hiss=new Float32Array(x.length),y=new Float32Array(x.length);
    for(let i=0;i<x.length;i++) {
      let h=n?((i-pre)%n+n)%n:i;
      h=Math.imul(h^0x9e3779b9,0x21f0aaad);
      h=Math.imul(h^(h>>>16),0x735a2d97);
      hiss[i]=(h^(h>>>15))/2147483648;
    }
    for(const [f,q,weight] of [[292,1.3,1.55],[720,1.55,1.3],[1630,1.65,1.18],[3290,1.33,.79]]) {
      const w=TAU*f/SR, k=sin(w)/(2*q), a=k/(1+k), b=2*cos(w)/(1+k), c=1-2*a;
      let s1=0,s2=0,n1=0,n2=0,env=0;
      for(let i=0;i<x.length;i++) {
        const voice=a*(x[i]-(i>1?x[i-2]:0))+b*s1-c*s2;
        const air=a*(hiss[i]-(i>1?hiss[i-2]:0))+b*n1-c*n2;
        s2=s1; s1=voice; n2=n1; n1=air;
        const v=abs(voice);
        env+=(v>env ? .029 : .0031)*(v-env);
        y[i]+=weight*env*air;
      }
    }
    return y;
  }
  function effect(x,kind,n,pre) {
    switch(kind) {
      case "cave": case "hall": return space(x,kind);
      case "shimmer": return space(octave(x,n,pre,true),kind);
      case "echo": return repeat(x,6529,.365,.55);
      case "tunnel": {
        run(x,filter("high",113)); run(x,filter("peak",588,1.9,5));
        const a=repeat(x,1627,.64,.49),b=repeat(x,2581,.48,.41);
        for(let i=0;i<x.length;i++) x[i]=a[i]+.67*b[i];
        return x;
      }
      case "deep":
        run(x,filter("low",469,1.12)); run(x,filter("peak",185,1.9,5));
        return repeat(double(x,n,pre,true),637,.43,.20);
      case "radio":
        grit(x,12,.18);
        run(x,filter("high",517,.85)); run(x,filter("peak",1680,1.5,6));
        return run(x,filter("low",2790,.85));
      case "robot": {
        const p=step(73,n),q=step(187,n);
        for(let i=0;i<x.length;i++) x[i]*=.85*cos(p*(i-pre))+.55*sin(q*(i-pre));
        run(x,filter("high",85)); return run(x,filter("peak",940,2.4,6));
      }
      case "drive":
        run(x,filter("peak",803,.8,6)); grit(x,13,.29);
        run(x,filter("high",55)); return run(x,filter("low",3610));
      case "chorus": return double(x,n,pre);
      case "spectral": {
        const w=step(.49,n), z=new Float64Array(8);
        for(let i=0;i<x.length;i++) {
          const k=.195+.173*sin(w*(i-pre)), a=(k-1)/(k+1);
          let s=x[i];
          for(let j=0;j<z.length;j++) {
            const v=a*s+z[j]; z[j]=s-a*v; s=v;
          }
          x[i]=s;
        }
        return x;
      }
      case "beast":
        x=octave(x,n,pre,false); grit(x,4,.23);
        run(x,filter("high",21)); return run(x,filter("peak",267,1.3,6));
      case "phone": {
        // Quantize time as well as amplitude, with an integer number of
        // sample-and-hold cells per period even for odd loop lengths.
        const speed=n?round(n/7)/n:1/7;
        let last=-Infinity, held=0;
        run(x,filter("high",178)); grit(x,4,0);
        for(let i=0;i<x.length;i++) {
          const cell=floor((i-pre)*speed+1e-8);
          if(cell!==last) { held=round(x[i]*12)/12; last=cell; }
          x[i]=held;
        }
        return run(x,filter("low",4840));
      }
      case "spring": {
        run(x,filter("high",368));run(x,filter("peak",1640,2.1,5));
        diffuse(x,67,.77); diffuse(x,47,-.72); diffuse(x,23,.71);
        const a=repeat(x,563,.79,.78), b=repeat(x,859,-.73,.71);
        for(let i=0;i<x.length;i++) x[i]=a[i]+.64*b[i];
        return x;
      }
      case "whisper": return whisper(x,n,pre);
    }
    return x;
  }

  const balance={whisper:.72,radio:.74,robot:.88,phone:.84,spring:.81,shimmer:.90};
  function process(pcm,settings,loop=false) {
    if(!pcm.length || !active(settings)) return pcm;
    const [kind,,,tail,depth]=sceneFor(settings);
    const mix=depth*amount(settings), n=pcm.length;
    const eq=eqFilters(settings?.eq);
    const extra=tailFrames(settings,loop);
    // Warm up on the preceding portion of the very same loop. Time follows
    // the real output origin even when the pre-roll spans multiple periods.
    const pre=loop?round((mix?max(140,tail*1.72):0)+(eq.length?210:0))*24:0;
    const x=new Float32Array(pre+n+extra);
    x.set(pcm,pre);
    if(pre) for(let i=pre-1;i>=0;i--) x[i]=x[i+n];
    if(mix) {
      const wet=effect(x.slice(),kind,loop?n:0,pre);
      let dryEnergy=0,wetEnergy=0,dot=0;
      for(let i=pre;i<x.length;i++) {
        dryEnergy+=x[i]*x[i]; wetEnergy+=wet[i]*wet[i]; dot+=x[i]*wet[i];
      }
      // One calibration per clip, before EQ and gain. This preserves pauses
      // and the level envelope without applying a compressor to every voice.
      const a=cos(mix*PI*.5);
      const b=sin(mix*PI*.5)*(balance[kind]||1)*min(kind==="whisper"?18:6,sqrt(dryEnergy/(wetEnergy+1e-30)));
      const power=a*a*dryEnergy+b*b*wetEnergy;
      const trim=sqrt((power+1e-30)/(max(.52*power,power+2*a*b*dot)+1e-30));
      for(let i=0;i<x.length;i++) x[i]=(a*x[i]+b*wet[i])*trim;
    }
    for(const node of eq) run(x,node);
    const gain=10**(value(settings?.gain,-18,6)/20);
    for(let i=pre;i<x.length;i++) {
      const v=x[i]*gain, a=abs(v);
      if(a<=.825) x[i]=v;
      else {
        const z=(a-.825)/.1509999;
        x[i]=Math.sign(v)*(.825+.1509999*z/sqrt(1+z*z));
      }
    }
    if(!loop) {
      const fade=extra?min(extra,960):abs(pcm[n-1])<1e-5 && abs(x[n-1])>1e-5?min(n,48):0;
      for(let i=0;i<fade;i++) x[x.length-1-i]*=.5-.5*cos(PI*i/fade);
    }
    return pre?x.slice(pre):x;
  }
  globalThis.MasterFX={fresh,presets,bands,active,response,tailFrames,process};
})();
