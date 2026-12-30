"use strict";
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const out=path.resolve(__dirname,'../desktop-preview/Examples/Loops');
const files=['../desktop-dsp/dsp.js','../desktop-dsp/color.js','../desktop-dsp/live.js','../desktop-dsp/seam.js','../desktop-dsp/master.js','state.js','cycle-model.js','editor.js','files.js'];
const c=vm.createContext({window:{addEventListener(){}},structuredClone,TextEncoder,atob,btoa});
for(const f of files)vm.runInContext(fs.readFileSync(path.resolve(__dirname,f),'utf8'),c,{filename:f});
const get=source=>vm.runInContext(source,c);
fs.mkdirSync(out,{recursive:true});
const base=[[0,.29,.12],[.08,.42,.18],[.20,.63,.36],[.35,.76,.58],[.54,.56,.45],[.72,.72,.56],[.86,.86,.75],[1,.97,.94]];
function emit(name,title,id,shape,duration,patch={}){
 const layer=Object.assign(c.fresh(id),{cycleShape:shape,path:structuredClone(base),drawn:true,duration},patch);
 const data={format:'MonsterForge Studio',version:4,project:{title,seam:true,seamAuto:true,seamMs:320,selected:0,layers:[layer]},recordings:{}};
 c.project=data.project;
 const x=get('doc=project;mix(doc.layers)'),plan=get('loopPlan()');
 c.project=c.checkProject(JSON.parse(JSON.stringify(data)))[0];
 const y=get('doc=project;dspCache.clear();mix(doc.layers)');
 assert.deepEqual(x,y);assert.equal(x.length,Math.round(duration*24000));assert.ok(x.every(Number.isFinite));
 fs.writeFileSync(path.join(out,name+'.forge'),JSON.stringify(data));
 fs.writeFileSync(path.join(out,name+'.wav'),c.Seam.wav(c.wav(x)));
 console.log(name,x.length,plan.ms,Math.abs(x[0]-x.at(-1)).toFixed(5));
 return x
}
const x=emit('01-Hum','Титан · Ровный гул',0,'hum',2.45,{seed:7,roughness:18,tension:35,power:74,size:58});
emit('02-Breath','Волк · Дыхание',5,'breath',3.3,{power:65,vibrato:19,air:18});
emit('03-Pulse','Дракон · Двойной рык',10,'pulse',2.65,{seed:4,roughness:25,tension:53,chest:65});
emit('04-Gesture','Зов · Плавный возврат',17,'gesture',1.8,{power:76,vibrato:17,air:12});
let repeats=new Float32Array(x.length*3);
for(let i=0;i<3;i++)repeats.set(x,i*x.length);
for(let i=0;i<480;i++){
 const gain=Math.sin(i/480*Math.PI*.5);repeats[i]*=gain;repeats[repeats.length-1-i]*=gain
}
fs.writeFileSync(path.join(out,'Hum-3x.wav'),c.wav(repeats));
