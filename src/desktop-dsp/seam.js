// Close a 24 kHz mono mix in place on the timeline, leaving its period intact.
(() => {
  "use strict";
  const {min, max, abs, round, sqrt, cos, sin, PI} = Math;
  const limit = .9899999;

  // Choose ONE continuous piece of the recording to straddle the join.
  // Match both crossfades, not just the splice point. Opposite phases can
  // meet through a third phase without summing to zero at the boundary.
  function bridge(x, h) {
    const n=x.length, count=min(h,88);
    const taps=new Int32Array(count);
    let left=0, right=0;
    for(let i=0;i<count;i++) {
      const t=Math.floor(h*(i+.5+.39*sin(i*7.31))/count);
      taps[i]=t;
      left+=x[n-1-t]**2;
      right+=x[t]**2;
    }
    const ref=left+right, slope=sqrt(ref/count)*.05+1e-15;
    const search=min(n-2*h,1080);
    let best=-Infinity, center=h, sign=1;
    function test(c) {
      let a=0,b=0,p=0,q=0,middle=0;
      for(let j=0;j<count;j++) {
        const t=taps[j], u=x[c-1-t], v=x[c+t];
        a+=x[n-1-t]*u; b+=x[t]*v;
        p+=u*u; q+=v*v;
        if(j<count/4) middle+=u*u+v*v;
      }
      const l=a/sqrt(left*p+1e-40), r=b/sqrt(right*q+1e-40);
      const balance=2*sqrt(ref*(p+q))/(ref+p+q+1e-30);
      const dip=max(0,1-7*middle/(ref+1e-30));
      const step=abs(x[c]-x[c-1]);
      const score=.5*abs(l+r)-.33*abs(l-r)+.63*balance-.74*dip
        -.16*step/(slope+step)-.52*max(0,step/(20*slope)-.35);
      if(score>best) { best=score; center=c; sign=l+r<0?-1:1; }
    }
    for(let i=0;i<=search;i+=3) { test(h+i); test(n-h-i); }
    const near=center;
    for(let i=max(h,near-4);i<=min(n-h,near+4);i++) test(i);
    return {center,sign};
  }

  function close(pcm, ms=60) {
    const y=new Float32Array(pcm), n=y.length;
    let peak=0;
    for(let i=0;i<n;i++) peak=max(peak,abs(y[i]));
    if(peak>limit) {
      for(let i=0;i<n;i++) y[i]*=limit/peak;
    }
    const h=min(Math.floor(n/5),4320,max(120,round((Number.isFinite(ms)?ms:60)*12)));
    if(h<4 || !peak) return y;
    let head=0,tail=0;
    for(let i=0;i<min(120,h);i++) {
      head=max(head,abs(y[i])); tail=max(tail,abs(y[n-1-i]));
    }
    // Keep scheduled silence silent. For a one-sided gap, taper only the
    // audible side to the rest rather than filling it with a ghost attack.
    const quiet=min(peak,1)*1e-6;
    if(head<=quiet || tail<=quiet) {
      if(max(head,tail)>quiet) {
        for(let i=0;i<h;i++) y[head>tail?i:n-1-i]*=sin(.5*PI*i/(h-1));
      }
      return y;
    }
    const {center,sign}=bridge(y,h);
    const donor=y.slice(center-h,center+h);
    const fade=new Float64Array(h);
    let wanted=0, actual=0, cross=0, basis=0;
    // A donor containing a loud percussion pulse must not turn a quiet
    // boundary into a new attack. Match its weighted level before mixing.
    let ref=0, borrowed=0;
    for(let i=0;i<h;i++) {
      const w=fade[i]=cos(.5*PI*i/(h-1));
      ref+=w*w*(y[n-1-i]**2+y[i]**2);
      borrowed+=w*w*(donor[h-1-i]**2+donor[h+i]**2);
    }
    const scale=sign*max(.12,min(3,sqrt(ref/(borrowed+1e-30))));
    for(let side=0;side<2;side++) {
      const dst=side?0:n-1, src=side?h:h-1, step=side?1:-1;
      let dot=0, from=0, to=0;
      for(let j=0;j<h;j++) {
        const a=y[dst+j*step], b=scale*donor[src+j*step];
        const weight=fade[j]*fade[h-1-j];
        dot+=weight*a*b; from+=weight*a*a; to+=weight*b*b;
      }
      // Equal power for unrelated sounds, equal amplitude for phase matches.
      const rho=max(-.55,min(1,dot/sqrt(from*to+1e-40)));
      for(let j=0;j<h;j++) {
        const k=dst+j*step, dry=fade[h-1-j], wet=fade[j];
        const a=y[k], b=scale*donor[src+j*step];
        const v=(dry*a+wet*b)/sqrt(1+2*rho*dry*wet);
        wanted+=a*a; actual+=v*v;
        cross+=v*v*wet; basis+=v*v*wet*wet;
        y[k]=v;
      }
    }
    // Match energy with one smooth gain curve, not a time-varying limiter.
    const k=max(-.4,min(.8,(sqrt(max(0,cross*cross+basis*(wanted-actual)))-cross)/(basis+1e-30)));
    for(let j=0;j<h;j++) {
      const gain=1+k*fade[j];
      for(let side=0;side<2;side++) {
        const i=side?j:n-1-j;
        y[i]=max(-limit,min(limit,gain*y[i]));
      }
    }
    return y;
  }

  // Canonical PCM16 WAV. RIFF smpl stores the last sample inclusively.
  function wav(canonical) {
    const size=canonical.byteLength, frames=(size-44)/2;
    if(!(canonical instanceof Uint8Array) || frames<1 || !Number.isInteger(frames))
      throw new TypeError("Ожидается WAV PCM16 моно");
    const out=new Uint8Array(size+68);
    out.set(canonical);
    const view=new DataView(out.buffer);
    const u32=(p,v)=>view.setUint32(p,v,true);
    if(view.getUint32(40,true)!==size-44 || view.getUint16(22,true)!==1 ||
        view.getUint16(34,true)!==16 || view.getUint16(20,true)!==1)
      throw new TypeError("Ожидается WAV PCM16 моно");
    u32(4,out.length-8);
    out.set([115,109,112,108],size); // smpl
    u32(size+4,60);
    u32(size+16,round(1e9/view.getUint32(24,true)));
    u32(size+20,60);
    u32(size+36,1);
    u32(size+56,frames-1);
    return out;
  }
  // Inspect the start or end inwards. Don't reach across a rest into another
  // layer. Keep a few milliseconds for distinguishing a real gap from a fade.
  function edge(x,tail,h) {
    const n=x.length, end=min(n>>1,max(h+72,3240));
    const at=i=>x[tail?n-1-i:i];
    let span=end, zeros=0, energy=0, attack=0, border=0, slope=0, curve=0;
    for(let i=0;i<end;i++) {
      const v=at(i);
      zeros=abs(v)<1e-10?zeros+1:0;
      if(zeros===72) {span=i+1-zeros;break;}
      if(i<960) {
        energy+=v*v;
        if(i<120) attack+=v*v;
        if(i<min(120,h>>2)) border+=v*v;
        if(i>0) slope+=(v-at(i-1))**2;
        if(i>1) curve+=(v-2*at(i-1)+at(i-2))**2;
      }
    }
    return {at,span,energy,attack,border,slope,curve};
  }
  const ease=t=>t*t*(3-2*t);

  // Continue a local voice in its direction of travel. Short, phase-matched
  // windows keep the pitch and texture without repeating a whole word or
  // reflecting an old transient back into the mix. No samples are inserted.
  function extend(e,h,pad) {
    const size=min(3200,e.span);
    const src=new Float32Array(size), out=new Float32Array(2*h+pad+2);
    for(let i=0;i<size;i++) src[i]=e.at(size-1-i);
    for(let i=0;i<h;i++) out[i]=e.at(h-1-i);
    const cut=e.attack*180<e.energy ? min(288,h>>2,size>>2) : 0;
    const hop=min(552,h>>1,Math.floor((size-cut)/3));
    const last=size-cut-2*hop, first=max(0,last-1344);
    const taps=new Int32Array(36);
    let target=0;
    for(let i=0;i<36;i++) {
      taps[i]=Math.floor((i+.5+.39*sin(13.71*i))*hop/36);
      target+=src[last+hop+taps[i]]**2;
    }
    for(let pos=h-hop-cut;pos<out.length-hop;pos+=hop) {
      let level=0,best=-Infinity,start=last,rho=0,power=0;
      for(let j=0;j<36;j++) level+=out[pos+taps[j]]**2;
      const aim=last-(last-first)*(.5+.5*sin(pos*1.713));
      for(let pass=0;pass<2;pass++) {
        const lo=pass?max(first,start-8):first, hi=pass?min(last,start+8):last;
        for(let i=lo;i<=hi;i+=pass?1:8) {
          let dot=0,a=0,b=0;
          for(let j=0;j<36;j++) {
            const t=taps[j], v=src[i+t];
            dot+=v*out[pos+t]; a+=v*v; b+=src[i+hop+t]**2;
          }
          const corr=dot/sqrt(level*a+1e-40);
          const score=corr-.3*abs(b-target)/(b+target+1e-24)
            -.23*abs(b-a)/(a+b+1e-24)-.000045*abs(i-aim);
          if(score>best) { best=score;start=i;rho=corr;power=b; }
        }
      }
      const gain=max(.35,min(2,sqrt(target/(power+1e-24))));
      const count=min(2*hop,out.length-pos);
      for(let i=0;i<count;i++) {
        const u=src[start+i]*gain;
        if(i>=hop) out[pos+i]=u;
        else {
          const b=ease(i/(hop-1)),a=1-b;
          out[pos+i]=(a*out[pos+i]+b*u)/sqrt(1-2*a*b*(1-max(0,rho)));
        }
      }
    }
    return out;
  }

  // Align only when both sides carry a common tone. Distribute the small
  // phase correction over the whole join, with zero speed change at its ends.
  function align(l,r,h,range) {
    const width=min(960,Math.floor(h*.8));
    const taps=new Int32Array(104);
    for(let i=0;i<taps.length;i++)
      taps[i]=Math.floor(width*((i+.5+.39*sin(3.71*i))/taps.length-.5));
    let best=-Infinity, shift=0, initial;
    for(let k=-range;k<=range;k++) {
      let dot=0,p=0,q=0;
      for(let j=0;j<taps.length;j++) {
        const i=taps[j],a=l[h+i+k],b=r[h-1-i+k];
        dot+=a*b;p+=a*a;q+=b*b;
      }
      const c=dot/sqrt(p*q+1e-40);
      if(!k) initial=c;
      const score=c-.38*abs(k)/range;
      if(score>best) { best=score;shift=k; }
    }
    if(best<-.3) return null;
    return best>max(.55,initial+.16) || initial<-.42 ? 2*shift : 0;
  }
  function interp(x,t) {
    const i=Math.floor(t);
    return x[i]+(x[i+1]-x[i])*(t-i);
  }
  function blend(pcm,ms=160) {
    const n=pcm.length, y=new Float32Array(pcm);
    let h=min(Math.floor(.225*n),round(12*max(10,min(2000,Number.isFinite(ms)?ms:160))));
    if(h<32) return y;
    const a=edge(y,true,h), b=edge(y,false,h);
    const quiet=e=>e.span<48||e.energy<1e-18;
    if(quiet(a)||quiet(b)) {
      if(quiet(a)&&quiet(b)) return y;
      const start=quiet(a), voice=start?b:a;
      if(abs(voice.at(0))<1e-8 && abs(voice.at(1))<1e-5) return y;
      // Avoid fading out an entire short event adjacent to an authored gap.
      const count=min(h,2160,voice.span>>1);
      for(let i=0;i<count;i++) y[start?i:n-1-i]*=sin(.5*PI*ease(i/(count-1)));
      return y;
    }
    h=min(h,a.span,b.span);
    const jump=y[0]-y[n-1], length=min(960,h);
    const err=max(abs(jump-y[n-1]+y[n-2]),abs(jump-y[1]+y[0]));
    const similar=(u,v)=>max(u,v)<2.7*min(u,v)+1e-18;
    // Both a stationary tone and an already smooth level change may cross
    // this boundary. In the latter case the nearest few ms match better.
    const sameTone=similar(a.energy,b.energy) && similar(a.slope*b.energy,b.slope*a.energy);
    const levelRamp=similar(a.border,b.border) && err*err*length<=4*(a.curve+b.curve)+1e-18;
    if(jump*jump*length<=4.5*(a.slope+b.slope)+1e-18 &&
       err*err*length<=6*(a.curve+b.curve)+1e-18 &&
       (sameTone || levelRamp) &&
       a.attack*180>a.energy && b.attack*180>b.energy) return y;
    const range=min(288,Math.floor(.34*h));
    const left=extend(a,h,2*range), right=extend(b,h,2*range);
    const lag=align(left,right,h,range);
    if(lag===null && h>=120) return close(y,h/12);
    let p=0,q=0,dot=0;
    const size=2*h, wet=new Float32Array(size);
    if(lag) for(let k=0;k<size;k++) {
      const i=lag>0?k:size-1-k, t=i+lag*ease(i/(size-1));
      left[i]=interp(left,t);
      right[i]=interp(right,t);
    }
    for(let i=0;i<size;i++) {
      const s=ease(i/(size-1)),j=size-1-i;
      const l=left[i],r=right[j];
      const weight=s*(1-s);
      p+=weight*l*l; q+=weight*r*r; dot+=weight*l*r;
      wet[i]=sin(.5*PI*s);
    }
    for(let i=0;i<size;i++) {
      const j=size-1-i,u=wet[j],v=wet[i],target=u*u*p+v*v*q;
      const norm=sqrt((target+1e-24)/(max(.52*target,target+2*u*v*dot)+1e-24));
      const value=norm*(u*left[i]+v*right[j]);
      y[i<h?n-h+i:i-h]=max(-limit,min(limit,value));
    }
    return y;
  }
  globalThis.Seam={close,wav,blend};
})();
