// MonsterForge Studio · procedural sources. Same algorithms in the editor,
// the low latency worklet and the command-line render tests. No DOM or I/O.
(() => {
  "use strict";
  const {min,max,round,abs,sqrt,exp,cos,sin,PI,imul} = Math;
  const TAU=2*PI, rate=24000;
  const clamp=(n,lo=0,hi=1)=>max(lo,min(hi,n));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>t*t*(3-2*t);
  const ratio=st=>2**(st/12);
  function random(n) {
    // All randomness belongs to this layer. Independent streams for timing
    // and timbre mean that a change in texture need not move the next strike.
    let state=n|0;
    return ()=>{
      state=(state+0x6d2b79f5)|0;
      let z=imul(state^(state>>>15),1|state);
      z^=z+imul(z^(z>>>7),z|61);
      return ((z^(z>>>14))>>>0)/4294967296;
    };
  }
  // t, vertical drive, horizontal position. Stored as normal editable knots.
  const paths={
    held:['Ровно',[[0,.77,.48],[.5,.77,.48],[1,.77,.48]]],
    push:['Разгон',[[0,.25,.18],[.16,.33,.23],[.48,.78,.61],[.67,.67,.67],[.91,.96,.85],[1,.98,.85]]],
    drop:['Спад',[[0,.94,.85],[.2,.9,.71],[.63,.43,.45],[.8,.26,.24],[1,.18,.18]]],
    strike:['Импульс',[[0,.93,.35],[.08,.88,.45],[.24,.66,.63],[.56,.54,.73],[1,.36,.78]]],
    pair:['Дважды',[[0,.76,.35],[.09,.73,.47],[.31,.16,.49],[.36,.98,.69],[.43,.93,.71],[.72,.59,.56],[1,.45,.5]]],
    swing:['Взмах',[[0,.18,.05],[.23,.3,.18],[.48,.92,.46],[.55,.97,.56],[.74,.44,.82],[1,.13,.98]]],
    waves:['Волны',[[0,.49,.32],[.19,.87,.61],[.35,.67,.74],[.52,.46,.54],[.7,.76,.4],[.88,.59,.19],[1,.49,.32]]],
    drag:['Протяжка',[[0,.52,.11],[.16,.85,.25],[.38,.69,.43],[.57,.82,.59],[.83,.56,.81],[1,.4,.92]]],
    pulse:['Ритм',[[0,.81,.41],[.15,.42,.26],[.22,.19,.3],[.26,.91,.58],[.45,.31,.52],[.49,.18,.53],[.53,.81,.65],[.72,.16,.52],[.78,.74,.38],[.94,.37,.31],[1,.81,.41]]]
  };
  const path=k=>paths[k][1].map(p=>p.slice());
  const bank=new Map(),groups=new Map();
  function register(group){
    if(groups.has(group.id))throw Error("Duplicate source family "+group.id);
    groups.set(group.id,group);
    for(const entry of group.items){
      if(bank.has(entry.id)||!paths[entry.motion])throw Error("Bad preset "+entry.id);
      entry.group=group.id;
      bank.set(entry.id,entry);
      validate({id:entry.id,...entry.params});
    }
  }
  function preset(l){return bank.get(l.source.id)}
  function group(l){return groups.get(preset(l).group)}
  function fields(l){
    const g=group(l);
    return typeof g.fields==="function"?g.fields(l,preset(l)):g.fields
  }
  function options(l){
    const g=group(l);
    return typeof g.options==="function"?g.options(l,preset(l)):g.options||{}
  }
  function axes(l){
    const a=group(l).axes;
    return typeof a==="function"?a(l,preset(l)):a
  }
  function validate(s){
    if(!s||typeof s!=="object"||Array.isArray(s)||!bank.has(s.id))throw Error("Unknown sound source");
    const result={id:s.id},l={source:s};
    for(const [k,choices] of Object.entries(options(l))){
      if(typeof s[k]!=="string"||!Object.hasOwn(choices,s[k]))throw Error("Invalid source option "+k);
      result[k]=s[k]
    }
    for(const [k,spec] of Object.entries(fields(l))){
      if(!Number.isFinite(s[k])||s[k]<(spec[4]??0)||s[k]>(spec[5]??100)||(spec[6]===1&&!Number.isInteger(s[k])))throw Error("Invalid source dial "+k);
      result[k]=s[k];
    }
    if(Object.keys(result).length!==Object.keys(s).length)throw Error("Unexpected source properties");
    return result;
  }
  function defaults(id){
    const item=bank.get(id);
    return {source:validate({id,...item.params}),size:item.size,power:item.power,roughness:item.roughness,
      seed:item.seed,pitch:0};
  }
  // Complex pole pair. Moving its pole angle changes the pitch without
  // resetting the vibrating body or accumulating unstable filter histories.
  class Mode {
    constructor(hz,seconds,sr){
      this.real=0;this.imag=0;this.sr=sr;
      this.decay=exp(-6.907755/(sr*max(.001,seconds)));
      this.tune(hz)
    }
    tune(hz){
      const theta=TAU*clamp(hz,16,this.sr*.455)/this.sr;
      this.c=this.decay*cos(theta);this.s=this.decay*sin(theta)
    }
    tick(input){
      const x=this.real+input,y=this.imag;
      this.real=x*this.c-y*this.s;
      return this.imag=y*this.c+x*this.s
    }
  }
  class Filter {
    constructor(hz,sr){this.sr=sr;this.y=0;this.tune(hz)}
    tune(hz){this.k=1-exp(-TAU*clamp(hz,1,this.sr*.48)/this.sr)}
    tick(x){return this.y+=this.k*(x-this.y)}
  }
  // At most a few constant-size state objects per layer. The sample loop
  // does not allocate or depend on the block size of the audio device.
  class Stream {
    constructor(l,sr,cycle=false){
      this.layer=l;this.s=l.source;this.item=preset(l);this.sr=sr;
      this.length=max(1,round(sr*l.duration));
      this.cycle=cycle;
      this.step=0;this.index=0;this.t=0;this.u=0;this.control=true;
      this.dt=1/sr;this.block=max(1,round(sr/1000));
      this.response=1-exp(-1/(.0028*sr));
      this.gateStep=1-exp(-1/(.00135*sr));
      this.dcStep=1-exp(-TAU*16/sr);
      this.dc=0;this.level=0;
      this.p=this.x=this.yTarget=this.xTarget=0;
      this.power=l.power*.01;this.size=l.size*.01;this.grit=l.roughness*.01;
      this.gesture=(l.gesture??100)*.01;
      this.bend=l.bend||Array(9).fill(0);
      this.pitch=ratio(l.pitch||0);
      this.gain=(.31+.93*this.power)*(this.item.trim??1);
      const n=imul(1+l.seed,0x6f61ab4b)^imul(this.item.seed,0x85157af5);
      this.random=random(n);this.events=random(n+953);this.color=random(n+67811);
      this.noise=()=>this.random()*2-1;
      this.next=group(l).build(this);
    }
    set(p,x){
      this.yTarget=clamp(p);this.xTarget=clamp(x);
      if(!this.index){
        this.p=mix(.72,this.yTarget,this.gesture);
        this.x=mix(.5,this.xTarget,this.gesture);
        this.level=this.gate()
      }
    }
    gate(){
      return this.layer.steady?clamp((this.yTarget-.006)*28):min(1.18,this.yTarget*1.28)
    }
    tick(){
      const i=this.index++;
      this.t=i*this.dt;
      this.u=this.step/(this.length-1||1);
      this.control=(i%this.block)===0;
      if(this.control){
        const f=this.u*8,k=min(7,f|0),b=this.bend;
        this.pitch=ratio((this.layer.pitch||0)+mix(b[k],b[k+1],smooth(f-k)));
      }
      this.p+=(mix(.72,this.yTarget,this.gesture)-this.p)*this.response;
      this.x+=(mix(.5,this.xTarget,this.gesture)-this.x)*this.response;
      this.level+=(this.gate()-this.level)*this.gateStep;
      const raw=this.next()*this.gain*this.level;
      if(++this.step>=this.length)this.step=this.cycle?0:this.length-1;
      this.dc+=this.dcStep*(raw-this.dc);
      const v=raw-this.dc;
      return v/sqrt(1+1.23*v*v);
    }
    render(out){
      for(let i=0;i<out.length;i++)out[i]=this.tick()
    }
  }
  // For a loop, keep every oscillator, filter and particle alive past the
  // end. Overlap the continuation with the start, preserving one-shot attacks.
  function render(l,ms=0){
    const stream=new Stream(l,rate,ms>0),n=stream.length;
    const out=new Float32Array(n),rows=l.path;
    const extra=ms>0?min(round(ms*rate*.001),Math.floor(.45*n)):0;
    const transient=group(l).transient?.(l,preset(l));
    for(let i=0,k=1;i<n+extra;i++){
      const j=i>=n?i-n:i;
      if(i===n)k=1;
      const t=j/(ms?n:max(1,n-1));
      while(k<rows.length-1&&rows[k][0]<t)k++;
      const a=rows[k-1],b=rows[k],r=(t-a[0])/(b[0]-a[0]);
      stream.set(mix(a[1],b[1],r),mix(a[2],b[2],r));
      const v=stream.tick();
      if(i<n)out[i]=v;
      else{
        const f=smooth(j/extra);
        if(transient)out[j]=v*(1-f)+out[j]*smooth(min(1,j/12));
        else out[j]=v*cos(f*PI*.5)+out[j]*sin(f*PI*.5);
      }
    }
    if(ms){
      // A correlated continuation can exceed unity even with an equal-power
      // blend. Attenuate the whole loop once so the seam stays continuous.
      let peak=.96;
      for(let i=0;i<extra;i++)peak=max(peak,abs(out[i]));
      if(peak>.96)for(let i=0;i<n;i++)out[i]*=.96/peak;
    }else{
      const head=min(n,transient?10:48),tail=min(n,72);
      for(let i=0;i<head;i++)out[i]*=smooth(i/head);
      for(let i=0;i<tail;i++)out[n-1-i]*=smooth(i/tail);
    }
    return out;
  }
  globalThis.ForgeSources={
    bank,groups,register,preset,group,fields,axes,options,validate,defaults,paths,path,
    create:(l,sr=rate)=>new Stream(l,sr),render,
    util:{TAU,clamp,mix,smooth,ratio,random,Mode,Filter}
  };
})();
