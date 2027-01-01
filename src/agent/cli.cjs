"use strict";
const fs=require("node:fs"),path=require("node:path");
const {configuration}=require("./configuration.cjs");
const {workspace}=require("./workspace.cjs");
const {run,tools,version}=require("./runtime.cjs");
const limit=2*1024*1024;
function write(value){
 process.stdout.write((typeof value==="string"?value:JSON.stringify(value,null,2))+"\n")
}
async function request(file){
 if(!file)return {};
 let input="";
 if(file==="-"){
  process.stdin.setEncoding("utf8");
  for await(const part of process.stdin){
   input+=part;
   if(input.length>limit)throw Error("JSON request too large.")
  }
 }else{
  if(!/\.json$/i.test(file)||!fs.statSync(file).isFile()||fs.statSync(file).size>limit)throw Error("Choose a JSON request up to 2 MiB.");
  input=fs.readFileSync(file,"utf8")
 }
 try{return JSON.parse(input.replace(/^\uFEFF/,""))}catch{throw Error("Invalid JSON request. Use a UTF-8 file or --stdin.")}
}
async function main(argv){
 const [command="--help",...args]=argv;
 let root,file,format;
 for(let i=0;i<args.length;i++){
  const k=args[i];
  if(k==="--stdin"){file="-";continue}
  if(!args[i+1])throw Error("Expected a value for "+k);
  if(k==="--workspace")root=path.resolve(args[++i]);
  else if(k==="--request")file=args[++i];
  else if(k==="--format")format=args[++i];
  else throw Error("Unknown option "+k)
 }
 const ws=workspace(root);
 if(command==="mcp"){
  if(file||format)throw Error("mcp accepts only --workspace");
  await require("./mcp.cjs").serve(ws.root);return
 }
 if(command==="config"){
  const cfg=configuration(ws.root);
  if(!format)write(cfg);
  else if(format==="codex"||format==="claude")write(cfg[format]);
  else throw Error("Expected --format codex or --format claude.");
  return
 }
 if(command==="version"){write({name:"MonsterForge Studio",version});return}
 if(command==="tools"){write(tools);return}
 if(command==="--help"||command==="-h"){
  write({name:"MonsterForge Studio",version,
   usage:"MonsterForge-Agent.cmd <command> [--workspace folder] [--request request.json | --stdin]",
   commands:["help","catalog","describe","projects","inspect","preview","compare","reference","match","export","series","tools","config","mcp","version"],
   setup:"config --format codex or config --format claude",workspace:ws.root,
   inputs:"JSON matching the corresponding mf_ tool. Run tools to list the schemas. Use help to start."});return
 }
 const tool=command.startsWith("mf_")?command:"mf_"+command;
 const {result,audio}=await run(tool,await request(file),{workspace:ws.root});
 write(audio.length?{...result,audio}:result)
}
process.stdout.on("error",error=>{if(error.code==="EPIPE")process.exit(0);else throw error});
main(process.argv.slice(2)).catch(err=>{
 process.stderr.write(JSON.stringify({error:err.message})+"\n");
 process.exitCode=1
});
