"use strict";
// A server owns one user-chosen workspace, never follows an input link, and
// only writes into a newly reserved directory. No shell, network or deletion.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const defaultWorkspace=()=>path.join(os.homedir(),"Documents","MonsterForge","Agent");
const invalid=/[<>:"/\\|?*\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u;
const reserved=/^(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³]) *(?:\.|$)/i;
function ordinary(part){
 return !!part&&!invalid.test(part)&&!reserved.test(part)&&!/[. ]$/.test(part)&&part.trim()===part
}
function nonLink(p){
 const stat=fs.lstatSync(p);
 if(stat.isSymbolicLink())throw Error("Workspace links and junctions are not allowed.");
 return stat
}
function workspace(directory=defaultWorkspace()){
 if(!path.isAbsolute(directory)||process.platform==="win32"&&!/^[a-z]:[\\/]/i.test(directory))throw Error("Set --workspace to an absolute, local directory.");
 const root=path.normalize(directory);
 if(path.parse(root).root===root)throw Error("Choose a dedicated folder, not a drive root.");
 function resolveRoot(create=false){
  if(!fs.existsSync(root)){
   if(!create)return null;
   fs.mkdirSync(root,{recursive:true})
  }
  if(!nonLink(root).isDirectory())throw Error("Workspace must be a directory.");
  return fs.realpathSync.native(root)
 }
 function read(rel,wav){
  const suffix=wav?".wav":".forge";
  const parts=rel.split(/[\\/]/u);
  if(parts.length>2||!parts.every(ordinary)||!rel.toLowerCase().endsWith(suffix))throw Error("Use a "+suffix+" filename or folder/file"+suffix+" from mf_projects inside the workspace.");
  const base=resolveRoot();
  if(!base)throw Error(wav?"Place a WAV inside the configured workspace.":"No workspace projects yet. Export one first.");
  let target=base;
  for(let i=0;i<parts.length;i++){
   target=path.join(target,parts[i]);
   const stat=nonLink(target);
   if(i+1<parts.length?!stat.isDirectory():!stat.isFile()||stat.nlink!==1)throw Error("Expected an ordinary "+suffix+" file inside the workspace.");
  }
  const real=fs.realpathSync.native(target);
  if(!real.startsWith(base+path.sep))throw Error("File is outside the workspace.");
  const file=fs.openSync(real,"r");
  try{
   const stat=fs.fstatSync(file),size=stat.size;
   if(!stat.isFile()||stat.nlink!==1)throw Error("Workspace file changed.");
   if(wav){
    if(size>32*1024*1024)throw Error("WAV exceeds 32 MiB. Select a smaller file.");
    const data=Buffer.alloc(size);
    for(let i=0;i<size;){
     const n=fs.readSync(file,data,i,size-i,null);
     if(!n)throw Error("Unexpected end of WAV file.");
     i+=n
    }
    return data
   }
   if(size>240*1024*1024)throw Error("Project exceeds 240 MiB.");
   const data=fs.readFileSync(file,"utf8").replace(/^\uFEFF/,"");
   try{return JSON.parse(data)}catch{throw Error("Invalid .forge JSON. Open the original in MonsterForge Studio to verify it.")}
  }finally{fs.closeSync(file)}
 }
 function list({kind="projects",offset=0,limit=24}={}){
  const wav=kind==="wav";
  const found=[],base=resolveRoot();
  function walk(dir,sub=""){
   for(const de of fs.readdirSync(dir,{withFileTypes:true})){
    if(!ordinary(de.name)||de.isSymbolicLink())continue;
    const target=path.join(dir,de.name);
    if(de.isFile()&&de.name.toLowerCase().endsWith(wav?".wav":".forge")){
     if(nonLink(target).nlink===1)found.push(sub+de.name)
    }else if(!sub&&de.isDirectory()){
     try{if(nonLink(target).isDirectory())walk(target,de.name+"/")}catch{/* unreadable directories are not projects */}
    }
   }
  }
  if(base)walk(base);
  found.sort();
  return {workspace:root,[wav?"files":"projects"]:found.slice(offset,offset+limit),offset,total:found.length,next:offset+limit<found.length?offset+limit:null}
 }
 function reserve(label){
  if(!ordinary(label))throw Error("Invalid folder name.");
  const base=resolveRoot(true);
  for(let i=1;i<=10000;i++){
   const name=label+(i===1?"":" ("+i+")");
   const dir=path.join(base,name);
   try{fs.mkdirSync(dir)}catch(err){if(err.code==="EEXIST")continue;throw err}
   function write(file,data){
    if(!ordinary(file)||!(/\.forge$/i.test(file)||/\.wav$/i.test(file)||file==="manifest.json"))throw Error("Unsupported output file.");
    if(!nonLink(dir).isDirectory()||fs.realpathSync.native(dir)!==dir)throw Error("Output directory changed.");
    fs.writeFileSync(path.join(dir,file),data,{flag:"wx"});
    return name+"/"+file
   }
   return {name,directory:dir,write}
  }
  throw Error("Choose another output title.")
 }
 return {root,input:rel=>read(rel,false),wav:rel=>read(rel,true),list,reserve,check:()=>resolveRoot(false)}
}
module.exports={workspace,defaultWorkspace};
