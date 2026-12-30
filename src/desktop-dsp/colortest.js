const fs=require("fs"),assert=require("assert");
require("./color.js");require("./dsp.js");
const sr=24000;
const wav=(f)=>{
  const b=fs.readFileSync(f),p=b.indexOf("data")+8;
  assert(b.readUInt32LE(24)===sr && b.readUInt16LE(22)===1);
  return Float32Array.from({length:b.readUInt32LE(p-4)/2},(_,i)=>b.readInt16LE(p+i*2)/32768);
};
const types=["sub","pack","shell","fang"], all={sub:64,pack:79,shell:55,fang:64};
const options=[{},...types.map(k=>({[k]:100})),all];
function rms(x){let e=0;for(let v of x)e+=v*v;return Math.sqrt(e/x.length)}
function peak(x){let m=0;for(let v of x)m=Math.max(m,Math.abs(v));return m}
function corr(x,y){let s=0;for(let i=0;i<x.length;i++)s+=x[i]*y[i];return s/(x.length*rms(x)*rms(y))}
function check(x,opt) {
   const y=colorVoice(x,opt);
   assert(y instanceof Float32Array && x.length===y.length);
   assert(peak(y)<.87);
   assert.deepStrictEqual(y,colorVoice(x,opt));
   return y;
}
for(let n=0;n<128;n++) {
  const x=Float32Array.from({length:n},(_,i)=>.3*Math.sin(i/5));
  for(let opt of options)check(x,opt);
}
let silent=new Float32Array(15000);
assert(colorVoice(silent,all)===silent);
const impulse=silent.slice(); impulse[7400]=.6;
for(const opt of options)assert(check(impulse,opt)[7400]>.1);
for(let frames of [1200,4800,16000]) {
 const dark=Float32Array.from({length:frames},(_,i)=>.0005*Math.sin(i*.012)*Math.sin(i*Math.PI/frames));
 for(let opt of options){
   const y=check(dark,opt),ratio=rms(y)/rms(dark);
   assert(ratio>.8&&ratio<1.2);
 }
}
for(let f of [40,55,110,220,440,650,1200,3500,8200]) {
  let x=Float32Array.from({length:sr},(_,i)=>i<1700||i>22048||(i>13000&&i<17000)?0:.15*Math.sin(i*2*Math.PI*f/sr));
  for(let opt of options) {
    let y=check(x,opt);
    assert(!peak(y.subarray(0,1700))&&!peak(y.subarray(22049))&&!peak(y.subarray(13001,17000)));
  }
  x=Float32Array.from(x,(_,i)=>.15*Math.sin(i*2*Math.PI*f/sr));
  let y=check(x,{sub:100});
  const e=fx=>{let a=0,b=0;for(let i=0;i<sr;i++){a+=y[i]*Math.sin(i*2*Math.PI*fx/sr);b+=y[i]*Math.cos(i*2*Math.PI*fx/sr)}return Math.hypot(a,b)/sr*2};
  console.log("octave",f,e(f*.5).toFixed(4),e(f).toFixed(4));
}
for(let name of ["growl","cry","bison","wolves","raven","frog"]) {
  const x=(name==="growl"||name==="cry")?ForgeDSP.render({preset:0,seed:1,action:name,duration:1.75,mix:0},null):wav("../wildlife/"+name+".wav");
  const before=x.slice(), arrays=[];
  assert(x===colorVoice(x,{sub:0,pack:0,shell:0,fang:0}));
  for(const opt of options){
    const y=opt===options[0]?x:check(x,opt);
    console.log(name,Object.keys(opt).join(".")||'raw',rms(y).toFixed(4),peak(y).toFixed(3),corr(x,y).toFixed(3));
    arrays.push(y.subarray(0,2*sr),new Float32Array(3600));
  }
  assert.deepStrictEqual(x,before);
  let joined=Buffer.concat(arrays.map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)));
  fs.writeFileSync("colortest-"+name+".f32",joined);
}
for(let n of [1.75*sr,6*sr]) {
 const x=Float32Array.from({length:n},(_,i)=>.22*Math.sin(.033*i)+.1*Math.sin(.042*i));
 for(let opt of options.slice(1)) {
   for(let i=0;i<5;i++)colorVoice(x,opt);
   let timings=[];
   for(let i=0;i<15;i++) {let t=performance.now();colorVoice(x,opt);timings.push(performance.now()-t);}
   console.log(n,Object.keys(opt).join("."),timings.sort((a,b)=>a-b)[7].toFixed(2)+"ms")
 }
}
