// Offline creature treatments for mono PCM at 24 kHz. All state belongs to this render.
(() => {
  "use strict";
  const {min, max, abs, sqrt, cos, sin, round, floor} = Math;
  const hz = Math.PI / 12000;
  const amount = x => Number.isFinite(x) ? min(1,max(0,x*.01)) : 0;
  const soft = x => x / sqrt(1 + x*x);
  const smooth = x => x*x*(3-2*x);

  // Two overlapping heads, advancing in source time at the requested pitch.
  // Match their phase at grain boundaries to avoid beating on sustained calls.
  function voice(src, rate, delay, size) {
    const n = src.length, out = new Float32Array(n);
    const hop = min(size, floor(n*.30)), radius = min(390, floor(hop*.64));
    const taps = new Int32Array(24), shifted = new Int32Array(24);
    for(let i=0;i<24;i++) {
      taps[i]=floor(hop*(i+.5+.31*sin(i*3.71))/24);
      shifted[i]=round(taps[i]*rate);
    }
    for(let pos=delay; pos<n; pos+=hop) {
      const count = min(n-pos,2*hop);
      const last = max(0,n-2-Math.ceil(rate*(count-1)));
      const at = min(last,max(0,round(pos-delay+hop*(1-rate))));
      let start = pos===delay ? 0 : at, best=-2, power=0;
      if(pos!==delay) {
        if(count<=hop) break; // The preceding window already reaches the end.
        for(let i=0;i<24;i++) power += out[pos+taps[i]]**2;
        if(power>1e-14) for(let step=10; step>=1; step-=9) {
          const r = step===1 ? 10 : radius;
          const lo = max(0,start-r), hi = min(last,start+r);
          for(let t=lo;t<=hi;t+=step) {
            let dot=0, energy=0;
            for(let i=0;i<24;i++) {
              const v=src[t+shifted[i]];
              dot+=out[pos+taps[i]]*v; energy+=v*v;
            }
            const score=dot/sqrt(power*energy+1e-30)-.00045*abs(t-at);
            if(score>best) { best=score; start=t; }
          }
        }
      }
      const boost=1.4*max(0,1-max(0,best));
      for(let j=0;j<count;j++) {
        const x=start+j*rate, k=floor(x), value=src[k]+(src[k+1]-src[k])*(x-k);
        if(j<hop && pos!==delay) {
          const w=smooth(j/(hop-1)), old=out[pos+j];
          out[pos+j]=(old+(value-old)*w)/sqrt(1-boost*w*(1-w));
        } else out[pos+j]=value;
      }
    }
    return out;
  }

  // Damped two-pole bandpass. Bandwidth controls how long a mode rings.
  function mode(dst, src, pitch, bandwidth, level) {
    const a=1/(1+hz*.5*bandwidth);
    const c=2*cos(hz*pitch)*a, d=2*a-1, drive=(1-a)*level;
    let p=0,q=0,x=0,y=0;
    for(let i=0;i<src.length;i++) {
      const v=drive*(src[i]-y)+c*p-d*q;
      q=p; p=v; y=x; x=src[i]; dst[i]+=v;
    }
  }

  function deep(src) {
    const out=voice(src,.5,0,1248);
    let dc=0, body=0, top=0, drift=0;
    for(let i=0;i<src.length;i++) {
      // Remove only infrasonic drift. Smooth the resampling image and add
      // low harmonics so a very deep fundamental survives smaller speakers.
      dc+=.0033*(out[i]-dc);
      top+=.53*(out[i]-dc-top);
      body+=.066*(top-body);
      const v=top+.55*body;
      const tone=soft(3*v)*(.40+.12*v);
      drift+=.0018*(tone-drift);
      out[i]=tone-drift;
    }
    return out;
  }

  function chorus(src, random) {
    const out=new Float32Array(src.length);
    // Roll off the top octave before the upward-shifted voices.
    const filtered=new Float32Array(src.length);
    for(let i=1;i<src.length-1;i++) filtered[i]=.25*(src[i-1]+2*src[i]+src[i+1]);
    const speeds=[.81,1.117,.934,1.267], delays=[.014,.042,.083,.119];
    for(let v=0;v<4;v++) {
      const delay=round(delays[v]*(1+.14*random())*min(24000,src.length*1.6));
      const copy=voice(speeds[v]>1 ? filtered : src,speeds[v]+.022*random(),delay,803+v*153);
      const weight=1-.11*v;
      for(let i=delay;i<src.length;i++) out[i]+=weight*copy[i];
    }
    return out;
  }

  function armor(src, seed) {
    const out=new Float32Array(src.length), excitation=new Float32Array(src.length);
    const base=365+46*seed;
    // Two moving sidebands excite inharmonic modes even for a low pure vowel.
    let a=0,b=1,c=1,d=0;
    const m=cos(1.649*hz*base), n=sin(1.649*hz*base);
    let u=0,v=0;
    for(let i=0;i<src.length;i++) {
      if(!(i&63)) {
        const w=hz*base*(1+.006*cos(hz*base*.014*i));
        u=cos(w); v=sin(w);
      }
      const ring=a+.58*c;
      const next=a*u+b*v; b=b*u-a*v; a=next;
      const alt=c*m-d*n; d=d*m+c*n; c=alt;
      const x=soft(src[i]*3);
      excitation[i]=x*(.58+ring);
      out[i]=.21*excitation[i];
    }
    mode(out,excitation,base*1.14,18,2.4);
    mode(out,excitation,base*1.83,15,2.1);
    mode(out,excitation,base*2.75,22,2.6);
    mode(out,excitation,base*4.22,29,2.4);
    mode(out,excitation,base*6.37,36,2.1);
    mode(out,excitation,base*9.24,49,1.4);
    return out;
  }

  function snarl(src, seed) {
    const out=new Float32Array(src.length);
    // A second, lower fold beats against the primary one in a saturated throat.
    const lower=voice(src,.695+.018*seed,0,689);
    mode(out,src,304+31*seed,215,1.45);
    mode(out,src,896+87*seed,470,1.05);
    let low=0, dry=0, edge=0, dc=0, phase=0, throat=0, delta=0;
    for(let i=0;i<src.length;i++) {
      dry+=.55*(src[i]-dry);
      low+=.082*(dry-low);
      if(!(i&15)) {
        phase+=16*hz*(36+5*seed+9*sin(hz*6.71*i)+5*sin(hz*11.37*i));
        delta=(sin(phase)+.47*sin(2.61*phase)-throat)/16;
      }
      throat+=delta;
      const x=1.14*dry-.70*low+out[i]+1.32*lower[i];
      const grit=soft((6.3+1.65*throat)*x);
      const z=grit*(.82+.27*throat+.23*grit)+.37*dry;
      edge+=.49*(z-edge);
      dc+=.009*(edge-dc);
      out[i]=edge-dc;
    }
    return out;
  }

  function energy(buf) {
    let sum=0;
    for(let i=0;i<buf.length;i++) sum+=buf[i]*buf[i];
    return sum;
  }

  globalThis.colorVoice=(pcm,l={},sustain=false)=>{
    const sub=amount(l.sub), pack=amount(l.pack), shell=amount(l.shell), fang=amount(l.fang);
    const n=pcm.length;
    if(!(sub||pack||shell||fang) || n<12) return pcm;
    const power=energy(pcm);
    if(!(power>1e-20)) return pcm;
    let state=Math.imul(l.seed|0,0x9e3779b9)^0x2965d941;
    function random() {
      state=(Math.imul(state,1664525)+1013904223)|0;
      return state/2147483648;
    }
    const pitch=random(), grain=random();
    let src=pcm;
    function blend(wet,mix,depth) {
      const a=1-depth*mix, b=mix*sqrt(power/max(1e-20,energy(wet)));
      let sum=0;
      for(let i=0;i<n;i++) {
        const x=a*src[i]+b*wet[i];
        wet[i]=x; sum+=x*x;
      }
      const gain=min(2,sqrt(power/max(1e-20,sum)));
      for(let i=0;i<n;i++) wet[i]*=gain;
      src=wet;
    }
    if(sub) blend(deep(src),sub,.91);
    if(pack) blend(chorus(src,random),pack,.44);
    if(fang) blend(snarl(src,grain),fang,.96);
    if(shell) blend(armor(src,pitch),shell,.92);

    // Keep rests and exact clip boundaries clear even with resonators or delays.
    // Ignore isolated zero-crossings. Short ramps protect the adjacent waveform.
    const edge=min(60,floor(n*.18));
    function ramp(i,step,retain) {
      for(let k=0;k<edge && i>=0 && i<n;k++,i+=step) {
        const onset=retain?pcm[i]:0;
        src[i]=onset+(src[i]-onset)*smooth(k/edge);
      }
    }
    for(let i=0;i<n;) {
      if(pcm[i]!==0) { i++; continue; }
      const a=i;
      while(i<n && pcm[i]===0)i++;
      if(i-a>=4 || a===0 || i===n) {
        src.fill(0,a,i); ramp(a-1,-1,true); ramp(i,1,true);
      }
    }
    if(!sustain && pcm[0]!==0) ramp(0,1,false);
    if(!sustain && pcm[n-1]!==0) ramp(n-1,-1,false);
    const gain=min(1.4,sqrt(power/max(1e-20,energy(src))));
    const knee=.75-.16*max(sub,pack,shell,fang), room=.86-knee;
    for(let i=0;i<n;i++) {
      const v=src[i]*gain, a=abs(v);
      if(a<=knee) src[i]=v;
      else src[i]=Math.sign(v)*(knee+room*soft((a-knee)/room));
    }
    return src;
  };
})();
