import {gameTugForAircraft} from "./groundVehicles.js";
// Representative diagnostic dimensions for catalog entries without a full operational profile.
// Do not merge into the live aircraft catalog or use these as dispatch/steering certification.
// E175 uses extended winglets (E75L); DC10 uses -30/-30F; C130 uses unfolded wings.
const supplements=Object.freeze(Object.fromEntries([["fa-18e",18.31,13.68,"https://www.navair.navy.mil/product/FA-18EF-Super-Hornet"],["challenger-350",20.9,21,"https://www.challengerjets.com/specs/challenger350factsheet.pdf"],["cessna-172",8.3,11,"https://cessna.txtav.com/en/piston/cessna-skyhawk"],["cessna-208",11.5,15.9,"https://cessna.txtav.com/turboprop/caravan"],["xcub",7.26,10.46,"https://cubcrafters.com/xcub"],["tbm-930",10.736,12.833,"https://www.tbm.aero/news/card/daher-delivers-its-first-tbm-930-model-year-2017-aircraft-with-a-host-of-new-features/92"],["e175",31.68,28.7,"https://planesizes.com/families/embraer-e-jet/"],["e190",36.24,28.72,"https://planesizes.com/families/embraer-e-jet/"],["a-10",16.16,17.42,"https://www.af.mil/About-Us/Fact-Sheets/Display/Article/104490/a-10c-thunderbolt-ii/"],["c-130h",29.79,40.41,"https://www.123aw.ang.af.mil/About-Us/Fact-Sheets/Display/Article/1075815/c-130-hercules-factsheet/"],["c-130j",29.79,40.41,"https://www.130aw.ang.af.mil/About-Us/Fact-Sheets/Display/Article/4525571/fact-sheet-the-c-130j-30-super-hercules/"],["c-130j-30",34.37,40.41,"https://www.130aw.ang.af.mil/About-Us/Fact-Sheets/Display/Article/4525571/fact-sheet-the-c-130j-30-super-hercules/"],["dc-10",55.35,50.4,"https://aerospaceweb.org/aircraft/jetliner/dc10/"],["dc-10f",55.35,50.4,"https://aerospaceweb.org/aircraft/jetliner/dc10/"],["md-11",61.21,51.8,"https://www.boeing.com/content/dam/boeing/v2/company/history/pdf/Boeing_Products.pdf"],["md-11f",61.21,51.8,"https://www.boeing.com/content/dam/boeing/v2/company/history/pdf/Boeing_Products.pdf"],["pa-28",7.32,10.8,"https://piperindia.com/index.php?event=Archer+LX+-+Equipment"]].map(([id,lengthM,wingspanM,source])=>[id,{lengthM,wingspanM,source}])));
export function diagnosticContourModel(model){
 if(!model?.id)throw Error("Aircraft model required");
 if(Number.isFinite(model.lengthM)&&model.lengthM>0&&Number.isFinite(model.wingspanM)&&model.wingspanM>0)return {...model,dimensionStatus:model.dimensionStatus||"catalog-profile"};
 const supplement=supplements[model.id];if(!supplement)return null;
 return {...model,...supplement,dimensionStatus:"diagnostic-reference"};
}
function family(model){
 const id=model.id;
 if(id==="a380-800")return [0.105,0.19,-0.16,0.37,0.19,4];
 if(id.startsWith("a340"))return [0.095,0.15,-0.16,0.34,0.16,4];
 if(id.startsWith("707"))return [0.095,0.15,-0.18,0.34,0.16,4];
 if(id.startsWith("727"))return [0.11,0.09,-0.22,0.34,0.16,3];
 if(id==="717-200")return [0.105,0.02,-0.20,0.34,0.16,2];
 if(id.startsWith("747"))return [0.085,0.16,-0.18,0.36,0.18,4];
 if(id.startsWith("dash-8")||id.startsWith("c-130"))return [0.085,0.13,0.02,0.32,0.16,id.startsWith("c-130")?4:2];
 if(id.startsWith("crj")||id==="challenger-350")return [0.085,0.03,-0.19,0.36,0.16,2];
 if(["dc-10","dc-10f","md-11","md-11f"].includes(id))return [0.1,0.16,-0.17,0.35,0.17,3];
 if(["cessna-172","cessna-208","xcub","tbm-930","pa-28"].includes(id))return [0.09,0.12,0.06,0.3,0.15,1];
 if(id==="fa-18e"||id==="a-10")return [0.13,0.2,-0.08,0.4,0.2,2];
 return [model.role==="wide"||model.role==="cargo"?0.095:0.11,0.15,-0.16,0.34,0.16,2];
}
// Normalized planform components: engineering approximations, not measured silhouettes.
// x = lateral fraction of HALF span, y = longitudinal fraction of FULL length; nose +0.5.
export function aircraftContour(model,pose,towAttached=false){
 const m=diagnosticContourModel(model);if(!m)throw Error("Aircraft dimensions unavailable");
 if(![pose.x,pose.y,pose.heading].every(Number.isFinite))throw Error("Invalid contour pose");
 const [body,rootFront,tipFront,tail,tailChord,engines]=family(m),L=m.lengthM,W=m.wingspanM/2;
 const h=pose.heading*Math.PI/180,u={x:Math.sin(h),y:Math.cos(h)},v={x:Math.cos(h),y:-Math.sin(h)};
 const world=(x,y)=>({x:pose.x+x*v.x+y*u.x,y:pose.y+x*v.y+y*u.y});
 const shapes=[],part=(name,pts)=>shapes.push({name,points:pts.map(([x,y])=>world(x*W,y*L))});
 part("fuselage",[[0,.5],[body*.8,.43],[body,.29],[body,-.29],[body*.55,-.44],[0,-.5],[-body*.55,-.44],[-body,-.29],[-body,.29],[-body*.8,.43]]);
 for(const sign of [-1,1]){
  const side=sign<0?"left":"right",mirror=pts=>pts.map(([x,y])=>[x*sign,y]);
  part(side+"-wing",mirror([[body*.7,rootFront],[1,tipFront],[1,tipFront-.035],[body*.7,-.19]]));
  part(side+"-tail",mirror([[0,-.33],[tail,-.42],[tail,-.46],[0,-.5+tailChord*.15]]));
  if(engines!==1){
   const locations=engines===4?[.32,.63]:[.34];
   for(const [i,x] of locations.entries()){
    const rear=m.id.startsWith("727")||m.id==="717-200"||m.id.startsWith("crj")||m.id==="challenger-350"||m.id==="a-10";
    const cx=rear?body*1.35:x,cy=rear?-.31:.025-(x-.34)*.3,w=rear?body*.5:.055,len=rear?.13:.12;
    part(side+"-engine-"+i,mirror([[cx-w,cy+len/2],[cx+w,cy+len/2],[cx+w,cy-len/2],[cx-w,cy-len/2]]));
   }
  }
 }
 if(engines===3)part("tail-engine",[[-body*.6,-.29],[body*.6,-.29],[body*.6,-.46],[-body*.6,-.46]]);
 if(engines===1)part("propeller-sweep",[[-.17,.43],[.17,.43],[.17,.49],[-.17,.49]]);
 if(m.id.startsWith("dash-8")||m.id.startsWith("c-130"))for(const sign of [-1,1])for(const x of engines===4?[.32,.63]:[.34])part("propeller-sweep",[[sign*(x-.12),.10],[sign*(x+.12),.10],[sign*(x+.12),.15],[sign*(x-.12),.15]]);
 const tug=towAttached?gameTugForAircraft(m):null;
 if(tug){
  const a=L/2,b=a+4+tug.lengthM,w=tug.widthM/2;
  shapes.push({name:"tug",points:[world(-w,a),world(w,a),world(w,b),world(-w,b)]});
 }
 return {modelId:m.id,dimensionStatus:m.dimensionStatus,tugId:tug?.id??null,approximate:true,shapes};
}
export function contourProbePoints(contour,spacingM=3){
 if(!Number.isFinite(spacingM)||spacingM<=0)throw Error("Invalid probe spacing");
 const result=[];
 for(const shape of contour.shapes){
  const ring=shape.points,center={x:ring.reduce((s,p)=>s+p.x,0)/ring.length,y:ring.reduce((s,p)=>s+p.y,0)/ring.length};
  result.push({...center,part:shape.name});
  for(let i=0;i<ring.length;i++){
   const a=ring[i],b=ring[(i+1)%ring.length],n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/spacingM));
   for(let j=0;j<n;j++){
    const p={x:a.x+(b.x-a.x)*j/n,y:a.y+(b.y-a.y)*j/n},k=Math.max(1,Math.ceil(Math.hypot(p.x-center.x,p.y-center.y)/spacingM));
    for(let z=1;z<=k;z++)result.push({x:center.x+(p.x-center.x)*z/k,y:center.y+(p.y-center.y)*z/k,part:shape.name});
   }
  }
 }
 return result;
}

export function diagnosticGroundContacts(model,towAttached=false){
 const m=diagnosticContourModel(model);if(!m)return null;
 const L=m.lengthM,W=m.wingspanM,id=m.id;
 // Provisional game contact-group proxies, not manufacturer wheelbase/track measurements.
 // Longitudinal offsets use the same mid-length reference as the contour.
 let nose=.34,main=-.12,track=.15;
 if(id.startsWith("747")||id==="a380-800"){nose=.36;main=-.13;track=.16;}
 else if(id.startsWith("crj")||id==="challenger-350"){nose=.35;main=-.06;track=.13;}
 else if(id.startsWith("dash-8")||id.startsWith("c-130")){nose=.32;main=-.04;track=.18;}
 else if(["cessna-172","cessna-208","tbm-930","pa-28","xcub"].includes(id)){nose=.30;main=-.04;track=.10;}
 const contacts=[];
 if(id==="xcub"){contacts.push({name:"tail-contact",x:0,y:-.39*L});main=.08;}
 else contacts.push({name:"nose-contact",x:0,y:nose*L});
 for(const sign of [-1,1]){
  const side=sign<0?"left":"right";
  contacts.push({name:side+"-main-contact",x:sign*W*track,y:main*L});
  if(id.startsWith("747")||id==="a380-800")contacts.push({name:side+"-body-contact",x:sign*W*.065,y:(main-.045)*L});
 }
 const tug=towAttached?gameTugForAircraft(m):null;
 if(tug)for(const sign of [-1,1])for(const offset of [.22,.78])contacts.push({name:"tug-contact",x:sign*tug.widthM*.33,y:L/2+4+offset*tug.lengthM});
 return {status:"estimated-contact-groups",approximate:true,contacts,verified:false};
}
