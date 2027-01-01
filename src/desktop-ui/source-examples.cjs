"use strict";
// Rebuild the editable projects and short audition reels shipped in Examples/Sources.
const fs=require("node:fs"),path=require("node:path");
const {ctx,scenes,project,load}=require("./source-harness.cjs");
const bundles=[
  ["Materials","Материалы",["material"]],
  ["Machines","Механизмы",["machine"]],
  ["Elements","Стихии",["element"]],
  ["Magic","Магия",["magic"]],
  ["SciFi","Фантастика",["scifi"]],
  ["Impacts","Удары",["impact"]],
  ["Movement","Движение",["movement"]],
  ["Interface","Интерфейс",["interface"]],
  ["Ambience","Атмосферы",["ambience"]]
];
const dir=path.join(__dirname,"../../Examples/Sources");
fs.mkdirSync(dir,{recursive:true});
for(const [name,title,groups] of bundles){
  const sounds=scenes.filter(s=>groups.includes(s.group)).map(ctx.sceneSound);
  const data=project(title,sounds);
  const parts=[];
  for(const s of load(data)){
    if(parts.length)parts.push(new Float32Array(7200));
    const a=ctx.soundMix(s);
    // Soften the exposed edges of loops for the demo only.
    if(s.seam)for(let i=0;i<a.length;i++)a[i]*=Math.min(1,i/360,(a.length-1-i)/1920);
    parts.push(a)
  }
  const reel=new Float32Array(parts.reduce((n,x)=>n+x.length,0));
  let i=0;
  for(const a of parts){reel.set(a,i);i+=a.length}
  fs.writeFileSync(path.join(dir,name+".forge"),JSON.stringify(data)+"\n");
  fs.writeFileSync(path.join(dir,name+".wav"),ctx.StudioWav.encode(reel,24000,16,false,1));
  console.log("Sources/"+name,sounds.length,"sounds,",reel.length/24000,"s")
}
