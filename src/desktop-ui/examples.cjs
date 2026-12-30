const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const abs=p=>path.join(__dirname,p),read=p=>fs.readFileSync(abs(p),'utf8')
const ctx=vm.createContext({ TextEncoder,atob,btoa,structuredClone,LIB:JSON.parse(read('../desktop-preview/index.html').split('const LIB=')[1].split('</script>')[0]) })
for(let file of ['../desktop-dsp/live.js','../desktop-dsp/seam.js','../desktop-dsp/dsp.js','../desktop-dsp/color.js','../desktop-dsp/master.js','state.js','cycle-model.js','editor.js','mutations.js','files.js']) {
 ctx.window={addEventListener(){}}
 vm.runInContext(read(file),ctx)
}
let folder=abs('../desktop-preview/Examples')
fs.mkdirSync(folder,{recursive:true})
function emit(name,code){
 const p=vm.runInContext(code,ctx);
 Object.assign(p,{seam:false,seamAuto:true,seamMs:320});const file={format:'MonsterForge Studio',version:4,project:p,recordings:{}}
 const [q]=ctx.checkProject(file)
 let a=ctx.wav(ctx.mix(p.layers)),b=ctx.wav(ctx.mix(q.layers));
 if(Buffer.compare(a,b)!==0) throw Error('drift');
 fs.writeFileSync(path.join(folder,name+'.forge'),JSON.stringify(file))
 fs.writeFileSync(path.join(folder,name+'.wav'),a);
}
emit('01-Breath-Roar',`(()=>{
 let b=fresh(0,'breath'),g=fresh(0,'growl');
 Object.assign(b,{recording:'breath',roughness:10,air:48,mix:63,level:78,duration:1.55,fo:.67,bo:1.3});b.origin=tone(b);b.basis=tone(b);
 Object.assign(g,{offset:.50,fi:.42,bi:.65,fo:.26});
 return {title:'Дыхание и рык',selected:1,layers:[b,g]}
})()`)
emit('02-Leviathan',`(()=>{
 let a=fresh(20,'growl'),b=fresh(23,'cry');
 Object.assign(a,{size:80,duration:2.9,mix:40,roughness:19,vibrato:30,fo:.77,bo:1.3});
 Object.assign(b,{recording:'wolves',offset:.27,level:50,duration:3.26,size:84,pitch:-8,mix:34,fi:1.05,fo:.95,bi:1.5});
 return {title:'Зов из глубины',selected:0,layers:[a,b]}
})()`)
emit('03-Dragon',`(()=>{
 let a=fresh(10,'attack'),b=fresh(9,'breath');
 Object.assign(a,{duration:1.05,power:90,roughness:41,mix:42,air:17,recording:'grizzly'});
 Object.assign(b,{fi:.13,duration:1.17,fo:.72,level:58,size:67,mix:19,air:61,offset:.10});
 return {title:'Выпад дракона',selected:0,layers:[a,b]}
})()`)

// All of these files use the exact same base layer and the actual recipe buttons.
const reel=[];
const projects=['Bone','Abyss','Swarm','Phantom','Pack','Dragon'];

for(let i=-1;i<6;i++){
 const l=ctx.fresh(0);
 if(i>=0){
  Object.assign(l,ctx.mutant(ctx.tone(l),i));l.basis=ctx.tone(l);
  const title=vm.runInContext('mutations['+i+'].name',ctx);
  const file='0'+(4+i)+'-'+projects[i];
  const project={title,seam:false,seamAuto:true,seamMs:320,selected:0,layers:[l]};
  const data={format:'MonsterForge Studio',version:4,project,recordings:{}};
  const [check]=ctx.checkProject(JSON.parse(JSON.stringify(data)));
  if(Buffer.compare(ctx.wav(ctx.mix([l])),ctx.wav(ctx.mix(check.layers))))throw Error('hybrid save mismatch');
  fs.writeFileSync(path.join(folder,file+'.forge'),JSON.stringify(data));
  fs.writeFileSync(path.join(folder,file+'.wav'),ctx.wav(ctx.mix([l])));
 }
 let a=ctx.mix([l]);
 if(i>=0)reel.push(new Float32Array(6720));reel.push(a);
 console.log(i,a.length,Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length).toFixed(4));
}
let all=new Float32Array(reel.reduce((n,x)=>n+x.length,0)),j=0;for(let a of reel){all.set(a,j);j+=a.length}
fs.writeFileSync(abs('Changes.wav'),ctx.wav(all));
