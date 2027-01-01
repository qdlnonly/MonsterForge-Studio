"use strict";
// Compile the same pure Studio functions as the editor into a static CommonJS
// module. No runtime source evaluation, headless browser, plugins or downloads.
const fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."),ui=path.join(root,"desktop-ui"),dsp=path.join(root,"desktop-dsp");
const dst=path.join(root,"desktop-preview","agent","engine.cjs");
const runtime=["analysis.cjs","catalog.cjs","cli.cjs","configuration.cjs","contracts.cjs","guidance.cjs","mcp.cjs","recipe.cjs","runtime.cjs","workspace.cjs"];
const read=file=>fs.readFileSync(file,"utf8").replace(/^\uFEFF/,"");
const lib={};
for(const name of fs.readdirSync(path.join(root,"wildlife")).sort().filter(f=>f.endsWith(".wav"))){
 const raw=fs.readFileSync(path.join(root,"wildlife",name)),at=raw.indexOf("data");
 if(at<0||raw.readUInt32LE(24)!==24000||raw.readUInt16LE(34)!==16||raw.readUInt16LE(22)!==1)throw Error(name);
 lib[name.slice(0,-4)]=raw.subarray(at+8,at+8+raw.readUInt32LE(at+4)).toString("base64")
}
const native=["dsp","live","color","seam","master","wave","reference","reference-fit","sources/core",
 ...fs.readdirSync(path.join(dsp,"sources")).filter(f=>f.endsWith(".js")&&f!=="core.js").sort().map(f=>"sources/"+f.slice(0,-3))];
const editor=["icons","state","source-model","cycle-model","editor","lab","series-model","files","sounds","wav-export","creature","character","scenes"];
const files=[
 '"use strict";',
 'const window={addEventListener(){}},localStorage={getItem(){return null}},LIB='+JSON.stringify(lib)+";",
 ...native.map(file=>read(path.join(dsp,file+".js"))),
 ...editor.map(file=>read(path.join(ui,file+".js"))),
 read(path.join(__dirname,"engine-api.js"))
];
fs.mkdirSync(path.dirname(dst),{recursive:true});
fs.writeFileSync(dst,files.join("\n;\n"));
for(const file of runtime)fs.copyFileSync(path.join(__dirname,file),path.join(path.dirname(dst),file));
fs.copyFileSync(path.join(root,"portable","package.json"),path.join(root,"desktop-preview","package.json"));
fs.writeFileSync(path.join(root,"desktop-preview","agent-files.json"),JSON.stringify([...runtime,"engine.cjs"]));
require(dst);
