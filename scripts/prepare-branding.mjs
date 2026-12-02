import {mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {prepareBranding} from "./branding.mjs";
const dir="public/branding";
let pack=null;
try{pack=JSON.parse(await readFile("flightops-branding.json","utf8"));}catch(e){if(e.code!=="ENOENT")throw e;}
const manifest=JSON.parse(await readFile("public/manifest.webmanifest","utf8"));
const result=prepareBranding(pack,manifest);
await rm(dir,{recursive:true,force:true});await mkdir(dir,{recursive:true});
for(const [name,bytes] of Object.entries(result.files))await writeFile(dir+"/"+name,bytes);
console.log(result.branded?"Official FlightOps branding prepared":"Branding pack not uploaded yet; using the original icon.");
