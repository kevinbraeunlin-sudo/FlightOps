// Decode the user-approved graphics locally at build time, never from an external image host.
export const ASSETS=["flightops-logo.webp","flightops-splash.jpg","flightops-icon-180.png","flightops-icon-192.png","flightops-icon-512.png","flightops-favicon.png"];
const sig=(b,n)=>b.subarray(0,n).toString("hex");
export function prepareBranding(pack,originalManifest){
 const files={},branded=pack!==null;
 if(branded){
  if(pack.schema!==1||!pack.files||Object.keys(pack.files).length!==ASSETS.length)throw Error("Invalid FlightOps branding package");
  for(const name of ASSETS){
   const s=pack.files[name];if(typeof s!=="string"||!s.length||s.length>3000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(s)||s.length%4!==0)throw Error("Missing or invalid asset "+name);
   const b=Buffer.from(s,"base64");if(b.toString("base64")!==s)throw Error("Invalid encoding "+name);
   if(name.endsWith(".png")){if(sig(b,8)!=="89504e470d0a1a0a")throw Error("Invalid PNG "+name);const expected=name.includes("favicon")?64:Number(name.match(/-(\d+)\.png$/)?.[1]);if(b.length<24||b.readUInt32BE(16)!==expected||b.readUInt32BE(20)!==expected)throw Error("Invalid PNG dimensions "+name);}
   if(name.endsWith(".jpg")&&(sig(b,2)!=="ffd8"||b.subarray(-2).toString("hex")!=="ffd9"))throw Error("Invalid JPEG "+name);
   if(name.endsWith(".webp")&&(b.toString("ascii",0,4)!=="RIFF"||b.toString("ascii",8,12)!=="WEBP"))throw Error("Invalid WebP "+name);
   files[name]=b;
  }
 }
 const manifest={...originalManifest,name:"FlightOps",short_name:"FlightOps",start_url:"../",scope:"../",id:"../",background_color:branded?"#040f2a":"#101b2c",theme_color:branded?"#040f2a":"#101b2c",icons:branded?[192,512].map(size=>({src:"./flightops-icon-"+size+".png",sizes:size+"x"+size,type:"image/png",purpose:"any"})):[{src:"../icon.svg",sizes:"any",type:"image/svg+xml",purpose:"any"}]};
 files["manifest.webmanifest"]=JSON.stringify(manifest,null,2);
 const common=`
.branding-splash{position:fixed;inset:0;z-index:1000;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;padding-top:max(24px,env(safe-area-inset-top));padding-bottom:max(24px,env(safe-area-inset-bottom));background:#101b2c;color:#e8eff8;font:16px system-ui;text-align:center;overflow:auto}
.branding-splash .startup-art{flex:none;width:min(90px,30vw);aspect-ratio:1;background:url("../icon.svg") center/contain no-repeat}
.branding-splash .startup-heading{letter-spacing:.18em;margin:0;font-size:clamp(24px,6vw,36px)}
.branding-splash .startup-content{display:flex;flex-direction:column;align-items:center;gap:10px;width:min(100%,440px);padding:10px;box-sizing:border-box}
.branding-splash p{margin:0;max-width:100%;overflow-wrap:anywhere}
.branding-splash .startup-track{height:5px;width:min(280px,80vw);border-radius:20px;overflow:hidden;background:#30445b;margin:4px 0}
.branding-splash .startup-track>div{height:100%;background:#20d6fc;transition:width .25s ease}
.branding-splash .startup-steps{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;color:#b8d3e8;font-size:11px}
.branding-splash .startup-version{font-size:12px;letter-spacing:.08em;color:#a8c7de}
.branding-splash button{padding:9px 14px;border:1px solid #526778;border-radius:8px;background:#20334b;color:#e8eff8;font:inherit;cursor:pointer;margin:0}
.brand-icon{display:inline-block;width:42px;height:42px;flex:none;border-radius:10px;background:url("../icon.svg") center/contain no-repeat}
.boot-indeterminate{width:35%;animation:boot-loading 1.4s ease-in-out infinite alternate}
@keyframes boot-loading{from{transform:translateX(0)}to{transform:translateX(185%)}}
@media(prefers-reduced-motion:reduce){.boot-indeterminate{animation:none}.branding-splash .startup-track>div{transition:none}}
`;
 const official=`
.branding-splash{background:radial-gradient(ellipse at 50% 40%,#0a3761 0%,#041433 50%,#040c24 100%)}
.branding-splash .startup-art{width:min(360px,75vw,57vh);background-image:url("./flightops-logo.webp")}
.branding-splash .startup-heading{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.brand-icon{background-image:url("./flightops-favicon.png")}
@media(orientation:portrait){.branding-splash{background-color:#040c24;background-image:url("./flightops-splash.jpg");background-repeat:no-repeat;background-position:center top;background-size:contain;justify-content:flex-end;padding-bottom:max(30px,calc(env(safe-area-inset-bottom) + 20px),5vh)}.branding-splash .startup-art{display:none}.branding-splash .startup-content{background:#040f2ad9;border-radius:14px;max-width:420px;padding:12px}}
@media(orientation:landscape) and (max-height:500px){.branding-splash{flex-direction:row;gap:24px}.branding-splash .startup-art{width:min(42vw,70vh)}}
`;
 files["branding.css"]=common+(branded?official:"");
 return {branded,files};
}
