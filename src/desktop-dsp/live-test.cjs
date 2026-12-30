"use strict";
// node live-test.cjs                  basic API, sound and continuity checks
// node live-test.cjs --listen 0 17 14   base64 WAV on stdout, no files written
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInThisContext } = require("node:vm");
runInThisContext(readFileSync(join(__dirname,"live.js"),"utf8"));
const { mechanism, render, create } = globalThis.LiveDSP;
const rate = 24000;
const path = [[0,.21,.21],[.13,.53,.33],[.29,.94,.85],[.48,.88,.68],
  [.58,.42,.3],[.71,.89,.97],[.83,.43,.63],[.94,0,.33],[1,0,.33]];
const flat = [[0,.91,.65],[1,.91,.65]];
const make = (preset, add = {}) => ({
  preset, path, seed:preset+1, duration:1.75, size:[60,52,54,46,49,60,46,53,48,53,50,50][preset>>2], power:72,
  roughness:[36,30,27,19,10,16,13,34,25,32,14,15][preset>>2], air:[15,13,39,20,34,11,11,18,11,15,12,16][preset>>2],
  tension:45, vibrato:22, pitch:preset===0?2:0, formant:0, gesture:100,
  mechanism:"auto", inertia:50,cavity:50,threshold:50,chest:50,split:0,
  f1:0,f2:0,f3:0,bend:Array(9).fill(0), donor:(preset+7)%LiveDSP.count, morph:0,
  ...add
});
const rms = x => Math.sqrt(x.reduce((acc,s)=>acc+s*s,0)/x.length);
const delta = (x,y) => Math.sqrt(x.reduce((acc,s,i)=>acc+(s-y[i])**2,0)/x.length);
const peak = x => x.reduce((acc,s)=>Math.max(acc,Math.abs(s)),0);
const eq = (x,y,msg) => assert.ok(Buffer.from(x.buffer,x.byteOffset,x.byteLength)
  .equals(Buffer.from(y.buffer,y.byteOffset,y.byteLength)),msg);
const number = n => n.toFixed(4);
let count = 0, highest = 0;
function checked(layer, seam = false, silence = false) {
  const y = render(layer,seam);
  assert.ok(y instanceof Float32Array);
  assert.equal(y.length,Math.round(layer.duration*rate));
  if(!seam) assert.equal(Math.abs(y[0])+Math.abs(y.at(-1)),0);
  const pk = peak(y), level = rms(y);
  assert.ok(Number.isFinite(pk) && pk <= .891);
  if(silence) assert.equal(pk,0);
  else assert.ok(level>.00005,"Quiet "+JSON.stringify(layer));
  highest = Math.max(highest,pk); count++;
  return y;
}
function listen(ids) {
  const clips = ids.map(token=>{
    const [id,type,morph,donor] = token.split("/");
    const params = make(+id,{mechanism:type||"auto",morph:+morph||0,donor:+donor||0});
    return render(params);
  });
  const gap = 2640, size = clips.reduce((n,x)=>n+x.length+gap,-gap);
  const b = Buffer.alloc(44+2*size);
  b.write("RIFF"); b.writeUInt32LE(b.length-8,4); b.write("WAVEfmt ",8); b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20); b.writeUInt16LE(1,22); b.writeUInt32LE(rate,24);
  b.writeUInt32LE(rate*2,28); b.writeUInt16LE(2,32); b.writeUInt16LE(16,34);
  b.write("data",36); b.writeUInt32LE(2*size,40);
  let k = 44;
  for(const x of clips) {
    x.forEach(s=>{b.writeInt16LE(Math.round(s*32767),k); k+=2;});
    k+=gap*2;
  }
  process.stdout.write(b.toString("base64"));
}
if(process.argv[2]==="--listen") {
  listen(process.argv.slice(3));
} else {
  const families = ["fold","jet","shell"];
  const originals = [];
  for(let id=0;id<LiveDSP.count;id++) {
    assert.ok(families.includes(mechanism(id)));
    const layer = make(id), snapshot = JSON.stringify(layer);
    const x = checked(layer);
    assert.equal(JSON.stringify(layer),snapshot);
    originals.push(x);
    console.log(id,mechanism(id),"rms",number(rms(x)),"peak",number(peak(x)));
    eq(x,checked(layer),"seed repeat");
    eq(x,checked({...layer,mechanism:mechanism(id)}),"auto mode");
    eq(x,checked({...layer,preset:(id+1)%LiveDSP.count,donor:id,morph:100}),"donor at 100%");
    eq(x,checked({...layer,donor:id,morph:41}),"self morph");
    for(const mode of families) {
      for(const sign of [-1,1]) {
        const q = sign>0?100:0;
        checked({...layer,mechanism:mode,duration:.34813,path:flat,
          size:100-q,power:q,split:100,air:q,tension:q,vibrato:q,cavity:q,
          chest:q,roughness:q,threshold:q,inertia:q,gesture:q,pitch:24*sign,
          f1:12*sign,f2:-12*sign,f3:12*sign,formant:12*sign,
          bend:[-12,12,-12,12,-12,12,-12,12,-12]},true);
      }
    }
  }
  const bend = [-8,0,9,10,2,-7,7,-4,-1];
  for(const id of [0,17,14]) {
    const layer = make(id);
    checked({...layer,path:[[0,0,.5],[1,0,.9]]},false,true);
    const diffs={};
    for(const [knob,v] of Object.entries({seed:12221,size:89,power:21,pitch:7,
      formant:7,f1:-9,f2:-8,f3:-10,chest:100,split:96,roughness:89,tension:95,
      air:85,vibrato:94,gesture:0,bend,morph:45,threshold:99,inertia:90,cavity:2})) {
      const y = checked({...layer,[knob]:v});
      const d = delta(originals[id],y);
      assert.ok(d>.00012,id+" no effect from "+knob+" "+d);
      diffs[knob]=number(d);
    }
    console.log(id,diffs);
    const loop = {...layer,path:flat,duration:.87};
    const looped = checked(loop,true);
    const voice = create(loop,rate);
    voice.set(.91,.65);
    const block = new Float32Array(looped.length);
    voice.render(block); voice.render(block);
    eq(block,looped,"warmup is exactly one preceding gesture");
    // A non-flat pressure path must be interpolated at audio rate rather
    // than held at each knot. Replay two passes by hand and compare.
    const triangle=[[0,.22,.85],[.5,.91,.17],[1,.22,.85]];
    const moving={...layer,path:triangle,duration:.75003,morph:37};
    const expected=checked(moving,true);
    const state=create(moving,rate);
    const pcm=new Float32Array(expected.length);
    for(let i=0;i<2*pcm.length;i++) {
      const j=i%pcm.length;
      const t=1-Math.abs(2*j/(pcm.length-1)-1);
      state.set(.22+.69*t,.85-.68*t);
      pcm[j]=state.tick();
    }
    assert.ok(delta(pcm,expected)<.00001,"interpolated path");
    for(const hz of [24000,44100,48000,96000]) {
      const v1=create({...layer,morph:55,bend},hz);
      const v2=create({...layer,morph:55,bend},hz);
      const a = new Float32Array(128), b = new Float32Array(128);
      for(let i=0;i<190;i++) {
        if(i%11===0) {
          v1.set(.8,i/190); v2.set(.8,i/190);
        }
        v1.render(a);
        for(let j=0;j<b.length;j++) b[j]=v2.tick();
        eq(a,b,"block partition");
        assert.ok(peak(a)<.89);
      }
      v1.set(0,.3);
      const released = new Float32Array(Math.round(hz*1.6));
      v1.render(released);
      assert.ok(peak(released.subarray(-128))<1e-5,"release");
    }
  }
  for(let id=0;id<LiveDSP.count;id++){
    const layer=make(id,{duration:.20167,morph:37,donor:(id+12)%LiveDSP.count,mechanism:"auto",
      cavity:100,chest:100,inertia:100,air:100,power:100,roughness:100,split:100,threshold:0,
      bend:[-12,9,10,-7,7,-4,12,11,-12]});
    checked(layer);
    const voice=create(layer,48000);
    voice.set(1,1);
    const high=new Float32Array(24000);
    voice.render(high);
    assert.ok(peak(high)<.89&&rms(high)>.001);
    voice.set(0,.35);
    const release=new Float32Array(72000);
    voice.render(release);
    assert.ok(peak(release.subarray(-128))<.00005,"late release "+id);
  }
  const times=[];
  for(let i=0;i<16;i++){
    const start=performance.now();
    render(make(0));
    times.push(performance.now()-start);
  }
  times.sort((a,b)=>a-b);
  console.log({count,highest,median1750ms:times[8]});
  console.log("PASS");
}
