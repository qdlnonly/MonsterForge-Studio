// Studio master bus. Offline, mono Float32 at 24 kHz. No AudioContext required.
(() => {
  "use strict";
  const {PI, sin, cos, sqrt, abs, max, min, round, floor} = Math;
  const SR = 24000, TAU = 2*PI;
  const value = (x,lo,hi,fallback=0) => Number.isFinite(x) ? min(hi,max(lo,x)) : fallback;
  const bands = [63,125,250,500,1000,2000,4000,8000];
  const fresh = () => ({
    preset:"clean",amount:60,eq:Array(8).fill(0),gain:0,
    automation:{amount:[],gain:[],tone:[]},
    normal:{mode:"off",target:-18,peak:-1}
  });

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
  const curve = (s,k) => {
    const points=s?.automation?.[k];
    return Array.isArray(points) && points.length>=2 ? points : null;
  };
  const moving = points => points && points.some(p=>p[1]!==points[0][1]);
  const wetOn = s => !!sceneFor(s)[4] &&
    (curve(s,"amount")?.some(p=>p[1]>0) ?? value(s?.amount,0,100,60)>0);
  const toneOn = s => curve(s,"tone")?.some(p=>p[1]!==0);
  const processing = s => !!(wetOn(s) || toneOn(s) ||
    (curve(s,"gain")?.some(p=>p[1]!==0) ?? value(s?.gain,-18,6)) ||
    bands.some((_,i)=>value(s?.eq?.[i],-12,12)));
  const normalMode = s => s?.normal?.mode==="peak" || s?.normal?.mode==="lufs" ? s.normal.mode : "off";
  // Closing a loop must not change the last point when returning to one-shot.
  function periodic(s) {
    let copy;
    for(const key of ["amount","gain","tone"]) {
      const points=curve(s,key);
      if(points && points[0][1]!==points.at(-1)[1]) {
        copy ??= {...s.automation};
        copy[key]=points.slice();
        copy[key][points.length-1]=[1,points[0][1]];
      }
    }
    return copy?{...s,automation:copy}:s;
  }
  const active = (s,loop=false) => processing(loop?periodic(s):s) || normalMode(s)!=="off";
  function tailFrames(s,loop=false) {
    if(loop) return 0;
    const end=curve(s,"amount")?.at(-1)[1] ?? s?.amount;
    return value(end,0,100,60)>0 ? sceneFor(s)[3]*24 : 0;
  }

  // The graph and renderer share the same exact, non-overshooting smoothstep.
  function between(a,b,t) {
    const u=(t-a[0])/(b[0]-a[0]);
    return a[1]+(b[1]-a[1])*u*u*(3-2*u);
  }
  function at(points,t,defaultValue=0) {
    if(!points || points.length<2) return defaultValue;
    let a=0,b=points.length-1;
    if(t<=points[a][0]) return points[a][1];
    if(t>=points[b][0]) return points[b][1];
    while(b-a>1) {
      const m=(a+b)>>1;
      if(t<points[m][0]) b=m; else a=m;
    }
    return between(points[a],points[b],t);
  }
  // Traverse each segment once. Negative indices warm the previous period.
  // Positive indices past the dry clip hold the last value for the entire tail.
  function reader(points,n) {
    let k=1;
    const end=points.length-1, span=max(1,n-1);
    return i=>{
      if(i<0) i=(i%n+n)%n;
      if(i>=span) return points[end][1];
      const t=i/span;
      if(t<points[k-1][0]) k=1;
      while(k<end && t>=points[k][0]) k++;
      return between(points[k-1],points[k],t);
    };
  }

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
  // Avoid a power function per sample for moving curves. Interpolate between
  // 1/256 dB steps (-18..+12 dB), keeping relative error below 3e-8.
  const gains=Float64Array.from({length:30*256+2},(_,i)=>10**((i/256-18)/20));
  function amplitude(db) {
    const index=(db+18)*256, i=floor(index);
    return gains[i]+(gains[i+1]-gains[i])*(index-i);
  }
  // Time-varying first-order shelf. The high and low gains are reciprocal,
  // the response pivots at 1 kHz, and the integrator keeps its state as the
  // corner moves, avoiding discontinuities from switching whole filters.
  function tilt(x,points,n,pre) {
    const read=moving(points)?reader(points,n):null, k=Math.tan(PI*1000/SR);
    const fixed=10**(points[0][1]/20);
    let z=0;
    for(let i=0;i<x.length;i++) {
      const a=read?amplitude(read(i-pre)):fixed, g=k*a;
      const step=(x[i]-z)*g/(1+g), low=z+step;
      z=low+step;
      x[i]=low/a+(x[i]-low)*a;
    }
  }
  function render(pcm,settings,loop) {
    const [kind,,,tail,depth]=sceneFor(settings);
    const mixOn=wetOn(settings), tone=toneOn(settings), n=pcm.length;
    const eq=eqFilters(settings?.eq);
    const extra=tailFrames(settings,loop);
    // Warm up on the preceding portion of the very same loop. Time follows
    // the real output origin even when the pre-roll spans multiple periods.
    const pre=loop?round((mixOn?max(140,tail*1.72):0)+(eq.length?210:tone?24:0))*24:0;
    const x=new Float32Array(pre+n+extra);
    x.set(pcm,pre);
    if(pre) for(let i=pre-1;i>=0;i--) x[i]=x[i+n];
    if(mixOn) {
      // Include the whole response in calibration even when the last amount
      // drops to zero. This way muting a tail does not re-level earlier sound.
      const input=new Float32Array(loop?x.length:n+tail*24);
      input.set(x);
      const wet=effect(input,kind,loop?n:0,pre);
      let dryEnergy=0,wetEnergy=0,dot=0;
      for(let i=pre;i<x.length;i++) {
        dryEnergy+=x[i]*x[i]; wetEnergy+=wet[i]*wet[i]; dot+=x[i]*wet[i];
      }
      for(let i=x.length;i<wet.length;i++) wetEnergy+=wet[i]*wet[i];
      // One calibration per clip, before EQ and gain. This preserves pauses
      // and the level envelope without applying a compressor to every voice.
      const points=curve(settings,"amount");
      const read=moving(points)?reader(points,n):null;
      const fixed=value(points?.[0][1] ?? settings.amount,0,100,60);
      const wetScale=min(kind==="whisper"?18:6,sqrt(dryEnergy/(wetEnergy+1e-30)));
      let a,b,trim,last=-1;
      for(let i=0;i<x.length;i++) {
        const amount=read?read(i-pre):fixed;
        if(amount!==last) {
          last=amount;
          const mix=depth*(amount*.01);
          a=cos(mix*PI*.5);
          b=sin(mix*PI*.5)*(balance[kind]||1)*wetScale;
          const power=a*a*dryEnergy+b*b*wetEnergy;
          trim=sqrt((power+1e-30)/(max(.52*power,power+2*a*b*dot)+1e-30));
        }
        x[i]=(a*x[i]+b*wet[i])*trim;
      }
    }
    for(const node of eq) run(x,node);
    if(tone) tilt(x,curve(settings,"tone"),n,pre);
    const points=curve(settings,"gain");
    const read=moving(points)?reader(points,n):null;
    const gain=10**(value(points?.[0][1] ?? settings.gain,-18,6)/20);
    for(let i=pre;i<x.length;i++) {
      const v=x[i]*(read?amplitude(read(i-pre)):gain), a=abs(v);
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

  // ITU-R BS.1770 K-weighting at the actual sample rate, mono. Keep the
  // high-pass numerator unscaled as defined for the RLB weighting stage.
  function weighting(f,q,shelf) {
    const k=Math.tan(PI*f/SR), k2=k*k, d=1+k/q+k2;
    const hi=10**(3.999843853973347/20), mid=hi**.4996667741545416;
    const taps=shelf ? [(hi+mid*k/q+k2)/d,2*(k2-hi)/d,(hi-mid*k/q+k2)/d] : [1,-2,1];
    return [...taps,2*(k2-1)/d,(1-k/q+k2)/d];
  }
  const [b0,b1,b2,a1,a2]=weighting(1681.974450955533,.7071752369554196,true);
  const [,,,r1,r2]=weighting(38.13547087602444,.5003270373238773,false);
  function loudnessBlocks(x) {
    // 400 ms windows, 100 ms hop. A shorter sound gets one estimate using
    // its actual duration, with no silent padding and no fabricated repeats.
    const hop=SR/10, short=x.length<4*hop;
    const count=short?1:floor(x.length/hop), part=short?x.length:hop;
    const energies=new Float64Array(count);
    let p=0,q=0,r=0,s=0;
    for(let j=0;j<count;j++) {
      let sum=0;
      for(let i=j*part,end=i+part;i<end;i++) {
        const sample=x[i], k=sample*b0+p;
        p=sample*b1-a1*k+q; q=sample*b2-a2*k;
        const weighted=k+r;
        r=-2*k-r1*weighted+s; s=k-r2*weighted;
        sum+=weighted*weighted;
      }
      energies[j]=sum/max(1,part);
    }
    if(short) return energies;
    for(let i=0;i<count-3;i++) energies[i]=(energies[i]+energies[i+1]+energies[i+2]+energies[i+3])*.25;
    return energies.subarray(0,count-3);
  }
  function integrated(blocks,offsetDb=0) {
    const gate=10**((-70+.691-offsetDb)/10);
    let sum=0,count=0;
    for(const e of blocks) if(e>gate) {sum+=e;count++;}
    if(!count) return -Infinity;
    const threshold=max(gate,.1*sum/count);
    sum=0;count=0;
    for(const e of blocks) if(e>threshold) {sum+=e;count++;}
    return count?-.691+10*Math.log10(sum/count)+offsetDb:-Infinity;
  }
  function process(pcm,settings,loop=false,stats) {
    if(loop) settings=periodic(settings);
    const x=pcm.length && processing(settings)?render(pcm,settings,loop):pcm;
    const mode=normalMode(settings);
    if(mode==="off" && !stats) return x;
    let peak=0;
    for(let i=0;i<x.length;i++) peak=max(peak,abs(x[i]));
    const beforePeak=20*Math.log10(peak);
    const blocks=peak && (stats || mode==="lufs") ? loudnessBlocks(x) : [];
    const beforeLUFS=integrated(blocks);
    let appliedDb=0, limited=false, y=x, afterPeak=beforePeak;
    if(peak && mode!=="off") {
      const ceiling=value(settings.normal.peak,-12,-.5,-1);
      const headroom=ceiling-beforePeak;
      appliedDb=headroom;
      if(mode==="lufs") {
        const target=value(settings.normal.target,-30,-10,-18);
        // Gain can move blocks across the absolute gate. Recheck that gate
        // on the stored energies, then apply one constant gain to the PCM.
        let wanted=Number.isFinite(beforeLUFS)?target-beforeLUFS:headroom;
        for(let i=0;i<4;i++) {
          const level=integrated(blocks,wanted);
          if(!Number.isFinite(level) || abs(target-level)<.00001) break;
          wanted+=target-level;
        }
        limited=wanted>headroom+1e-6 || (!Number.isFinite(beforeLUFS) && !Number.isFinite(integrated(blocks,headroom)));
        appliedDb=min(wanted,headroom);
      }
      let factor=10**(appliedDb/20);
      if(Math.fround(peak*factor)>10**(ceiling/20)) factor*=1-2**-24;
      if(factor!==1) {
        appliedDb=20*Math.log10(factor);
        afterPeak=20*Math.log10(Math.fround(peak*factor));
        y=x===pcm?new Float32Array(x.length):x;
        for(let i=0;i<x.length;i++) y[i]=x[i]*factor;
      }
    }
    if(stats) Object.assign(stats,{
      beforeLUFS, afterLUFS:integrated(blocks,appliedDb),
      beforePeak, afterPeak, appliedDb, limited
    });
    return y;
  }
  globalThis.MasterFX={fresh,presets,bands,active,response,tailFrames,at,process};
})();
