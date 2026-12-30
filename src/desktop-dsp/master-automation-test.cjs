"use strict";
// node master-automation-test.cjs
// Optional external reference: ffmpeg on PATH, via stdin/stdout only.
const assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
require("./master.js");
const M=globalThis.MasterFX, SR=24000;
const make=(length,fn)=>Float32Array.from({length},(_,i)=>fn(i));
const sine=(hz,amp=.1,n=SR)=>make(n,i=>amp*Math.sin(i*Math.PI*hz/12000));
const db=v=>20*Math.log10(v);
const peak=x=>x.reduce((p,v)=>Math.max(p,Math.abs(v)),0);
const energy=x=>x.reduce((p,v)=>p+v*v,0);
const constant=v=>[[0,v],[1,v]];
const near=(a,b,tol=1e-5)=>assert(Math.abs(a-b)<tol,`${a} vs ${b} (tol. ${tol})`);
const x=sine(337,.12,24001), backup=x.slice();
const motion={
  amount:[[0,0],[.28,85],[.63,31],[1,100]],
  gain:[[0,-4],[.4,6],[1,-18]],
  tone:[[0,12],[.3,-12],[.78,1.3],[1,-7]]
};
function measure(pcm,settings,loop=false) {
  const stats={};
  const y=M.process(pcm,settings,loop,stats);
  assert.equal(y.length,pcm.length+M.tailFrames(settings,loop));
  assert.equal(stats.afterPeak,db(peak(y)));
  return {y,...stats};
}

function regression() {
  const s=M.fresh();
  assert.deepEqual(s.automation,{amount:[],gain:[],tone:[]});
  assert.deepEqual(s.normal,{mode:"off",target:-18,peak:-1});
  s.automation.gain.push([0,5]);
  assert.equal(M.fresh().automation.gain.length,0);
  assert.equal(M.at([],0,77),77);
  assert.equal(M.at(undefined,.4,-4),-4);
  assert.equal(M.at(motion.amount,-5),0);
  assert.equal(M.at(motion.amount,2),100);
  near(M.at(motion.amount,.28),85);
  near(M.at(motion.amount,.07),85*.15625);
  assert(!M.active({preset:"hall",gain:6,amount:99,automation:{amount:constant(0),gain:constant(0)}}));
  assert(M.active({normal:{mode:"peak"}}));
  assert(!M.active({automation:{tone:constant(0)}}));
  assert(M.active({automation:{tone:constant(.2)}}));
  assert.equal(measure(x).y,x);
  assert.equal(measure(x,M.fresh()).y,x);

  for(const {id:preset} of M.presets) for(const loop of [false,true]) {
    const legacy={preset,eq:[2,-3,4,0,-12,7,5,0],amount:74.5,gain:-3.5};
    const expected=M.process(x,legacy,loop);
    assert.deepEqual(measure(x,{...M.fresh(),...legacy},loop).y,expected);
    const staticCurves={...legacy,amount:0,gain:6,
      automation:{amount:constant(74.5),gain:constant(-3.5),tone:constant(0)}};
    assert.deepEqual(measure(x,staticCurves,loop).y,expected);
  }
  console.log("Legacy, bypass and constant automation OK");
}

function automation() {
  // 64 points, including very short segments. Audio must follow the graph.
  const gain=Array.from({length:64},(_,i)=>[(i/63)**4,12*Math.sin(i)-6]);
  const dry=new Float32Array(SR+1).fill(.1);
  const controlled=measure(dry,{gain:3,automation:{gain}}).y;
  for(let i=0;i<dry.length;i++) near(db(controlled[i]/dry[i]),M.at(gain,i/SR),.00001);
  for(const sign of [-1,1]) for(const f of [30,1000,11000]) {
    const tone=sine(f), y=M.process(tone,{automation:{tone:constant(sign*12)}},true);
    near(10*Math.log10(energy(y)/energy(tone)),sign*(f===1000?0:f<1000?-12:12),.07);
  }
  const short=sine(313,.04,4801);
  const echo={preset:"echo",amount:0,automation:{amount:[[0,0],[.5,50],[1,84]]}};
  const wet=measure(short,echo).y;
  assert(peak(wet.subarray(short.length))>.001);
  const fading={...echo,automation:{...echo.automation,gain:[[0,2],[1,-12]]}};
  const trimmed=measure(short,fading).y;
  for(let i=short.length;i<wet.length;i++) near(trimmed[i],wet[i]*10**(-12/20),1e-7);
  const noTail={...echo,automation:{amount:[[0,0],[.5,50],[1,0]]}};
  assert.equal(M.tailFrames(noTail),0);
  assert.deepEqual(measure(short,noTail).y.subarray(0,2401),wet.subarray(0,2401));
  assert.deepEqual(measure(short,echo).y,wet);
  const opened={preset:"cave",automation:{amount:[[0,0],[1,52]]}};
  assert(M.active(opened));
  assert(!M.active(opened,true));
  assert.equal(measure(x,opened,true).y,x);

  const closed=structuredClone(motion);
  for(const points of Object.values(closed)) points.at(-1)[1]=points[0][1];
  const initial=JSON.stringify(motion);
  for(const {id:preset} of M.presets) {
    const one=measure(x,{preset,automation:motion});
    const loop=measure(x,{preset,automation:motion},true);
    assert(Number.isFinite(one.afterLUFS)&&Number.isFinite(loop.afterLUFS));
    assert.deepEqual(loop.y,M.process(x,{preset,automation:closed},true));
    assert.equal(JSON.stringify(motion),initial);
  }
  console.log("Automation curve, tone pivot, tail hold and non-destructive loop closure OK");
}

function normalization() {
  const lufs={mode:"lufs",target:-18,peak:-1};
  for(const mode of ["peak","lufs","off"]) for(const n of [0,2400,33333]) {
    const silent=measure(new Float32Array(n),{normal:{mode}});
    assert.equal(silent.beforeLUFS,-Infinity); assert.equal(silent.afterLUFS,-Infinity);
    assert.equal(silent.beforePeak,-Infinity); assert.equal(silent.afterPeak,-Infinity);
    assert.equal(silent.appliedDb,0); assert(!silent.limited);
  }
  const examples=[sine(55,.01,9600),sine(1000,.4),sine(808,.015,14327),sine(7250,.03,66023)];
  const mixed=make(5*SR,i=>{
    const a=i<SR?.3:i<SR*2?.012:i<SR*4?.0001:.09;
    return a*Math.sin(i*.27)*Math.cos(i*.2);
  });
  examples.push(mixed);
  const norm=measure(sine(1000,.02,2500),{normal:lufs});
  near(norm.afterLUFS,-18);
  assert(!norm.limited);
  const faint=measure(sine(1000,1e-7),{normal:lufs});
  assert.equal(faint.beforeLUFS,-Infinity);
  near(faint.afterLUFS,-18);
  const impulse=new Float32Array(SR);
  impulse[4760]=.8;
  const limited=measure(impulse,{normal:lufs});
  assert(limited.limited&&limited.afterLUFS<-18);
  near(limited.afterPeak,lufs.peak);
  const fx={preset:"hall",automation:motion,eq:[2,-3,-5,1,1,2,-3,2]};
  const dry=measure(x,fx);
  examples.push(dry.y);
  assert.equal(dry.beforeLUFS,dry.afterLUFS);
  assert.equal(dry.beforePeak,dry.afterPeak);
  assert.equal(dry.appliedDb,0);
  for(const mode of ["lufs","peak"]) for(const ceiling of [-12,-6.5,-1,-.5]) {
    const options={...fx,normal:{mode,peak:ceiling,target:-23}};
    const result=measure(x,options);
    assert.deepEqual(M.process(x,options),result.y);
    assert.equal(result.beforeLUFS,dry.afterLUFS);
    assert.equal(result.beforePeak,dry.afterPeak);
    assert(result.afterPeak<=ceiling);
    if(mode==="peak"||result.limited) near(result.afterPeak,ceiling);
    else near(result.afterLUFS,-23);
    near(measure(result.y).beforeLUFS,result.afterLUFS);
    const factor=10**(result.appliedDb/20);
    for(let i=0;i<result.y.length;i++) near(result.y[i],factor*dry.y[i],1e-7);
    examples.push(result.y);
  }
  const periodic=measure(x,{normal:lufs},true);
  near(periodic.afterLUFS,-18);
  assert.deepEqual(backup,x);
  console.log("Normalization, silence, short clips, sample ceilings, gate and integrated tail OK");
  compare(examples);
}

function compare(examples) {
  let worst=0;
  for(const pcm of examples) {
    const cmd=spawnSync("ffmpeg",["-hide_banner","-nostats","-v","error","-f","f32le","-ar","24000",
      "-ac","1","-i","pipe:0","-af","ebur128=metadata=1,ametadata=mode=print:key=lavfi.r128.I:file=-",
      "-f","null","-"],{input:Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength),encoding:"utf8",windowsHide:true});
    if(cmd.error?.code==="ENOENT") return console.log("ffmpeg not on PATH, external comparison skipped");
    assert.equal(cmd.status,0,cmd.stderr);
    const matches=[...cmd.stdout.matchAll(/lavfi\.r128\.I=(-?[\d.]+)/g)];
    assert(matches.length>0,cmd.stdout);
    const reference=Number(matches.at(-1)[1]), actual=measure(pcm).beforeLUFS;
    worst=Math.max(worst,Math.abs(actual-reference));
    near(reference,actual,.08);
  }
  console.log("ffmpeg ebur128:",examples.length,"clips, maximum error",worst.toFixed(4),"LU");
}
regression();
automation();
normalization();
