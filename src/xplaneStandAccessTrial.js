// Independent bounded forward stand access geometry; no reversed pushback and no operational links.
export function buildXpStandAccessCandidates(source,surface,minimumCode,direction="arrival",standIndices=null,options={}){
 const extended=options.extended===true,alternatives=(direction==="pushback"||direction==="arrival")&&options.alternatives===true;
 if(!/^[A-F]$/.test(minimumCode)||!["arrival","departure","pushback"].includes(direction))throw Error("Invalid stand access query");
 const v=(x,y)=>({x,y}),add=(a,b,t=1)=>v(a.x+b.x*t,a.y+b.y*t),sub=(a,b)=>v(a.x-b.x,a.y-b.y),norm=a=>Math.hypot(a.x,a.y),unit=a=>v(a.x/norm(a),a.y/norm(a)),dot=(a,b)=>a.x*b.x+a.y*b.y,cross=(a,b)=>a.x*b.y-a.y*b.x,heading=a=>(Math.atan2(a.x,a.y)*180/Math.PI+360)%360;
 const nodes=new Map(source.nodes.map(n=>[n.id,surface.xy(n.coordinates)])),runwayNodes=new Set(source.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from,e.to]));
 const edges=source.edges.map((e,index)=>({...e,index})).filter(e=>e.kind==="taxiway"&&e.maxCode>=minimumCode&&!e.zones?.length&&!runwayNodes.has(e.from)&&!runwayNodes.has(e.to)&&nodes.has(e.from)&&nodes.has(e.to));
 const parked=source.stands.map(s=>surface.xy(s.coordinates)),wanted=standIndices===null?null:new Set(standIndices),result=[];
 const radiusLimit={A:8,B:12,C:18,D:24,E:30,F:35}[minimumCode];
 const safe=p=>surface.paved(p)&&!surface.runway(p);
 for(const [index,s] of source.stands.entries()){
  if(wanted&&!wanted.has(index)||!s.maxCode||s.maxCode<minimumCode)continue;
  const p=parked[index];if(!safe(p))continue;
  const h=s.headingTrue*Math.PI/180,nose=v(Math.sin(h),Math.cos(h));
  const reverse=direction==="pushback",approach=direction==="arrival",motionNose=reverse?v(-nose.x,-nose.y):nose,lead=minimumCode==="A"?6:minimumCode==="B"?8:12;
  const standJoin=add(p,motionNose,approach?-lead:lead),localEdges=[];
  for(const e of edges){if(reverse&&e.oneway)continue;const a=nodes.get(e.from),b=nodes.get(e.to),d=sub(b,a),len=norm(d);if(len<12)continue;const t=Math.max(0,Math.min(1,dot(sub(standJoin,a),d)/(len*len))),dist=norm(sub(add(a,d,t),standJoin));if(dist<=(extended?260:140))localEdges.push({e,a,b,d,len,t,dist});}
  localEdges.sort((a,b)=>a.dist-b.dist||a.e.index-b.e.index);
  let best=null,attempts=0;const byJoin=new Map();
  // Bounded search. An unresolved result does not imply physical impossibility.
  const neighbors=parked.filter((q,i)=>i!==index&&norm(sub(q,p))>5&&norm(sub(q,p))<300);
  search:for(const {e,a,d,len,t} of localEdges.slice(0,reverse||alternatives?16:extended?10:6)){
   for(const sign of e.oneway?[1]:[1,-1]){
    const tangent=unit(d),u=v(tangent.x*sign,tangent.y*sign),networkNode=approach?(sign===1?e.from:e.to):(sign===1?e.to:e.from),network=nodes.get(networkNode);
    const fractions=[...new Set([Math.max(.05,Math.min(.95,t)),Math.max(.05,t-25/len),Math.min(.95,t+25/len),.25,.75,...(extended?[.1,.5,.9,Math.max(.05,t-55/len),Math.min(.95,t+55/len)]:[])])];
    for(const f of fractions){
     const join=add(a,d,f),straight=norm(sub(join,network)),gap=norm(sub(join,standJoin));
     if(straight<(reverse?5:8)||straight>(extended?320:200)||gap<8||gap>(extended?280:160))continue;
     const start=approach?join:standJoin,end=approach?standJoin:join,us=approach?u:motionNose,ue=approach?nose:reverse?v(-u.x,-u.y):u;
     if(dot(sub(end,start),us)<-gap*.35||dot(sub(end,start),ue)<-gap*.35)continue;
     for(const k of reverse?[.25,.35,.5,.6,.75,.9]:extended?[.25,.35,.6,.85]:[.35,.6]){
      if(++attempts>(alternatives?1800:reverse?600:extended?120:60))break search;
      const c1=add(start,us,gap*k),c2=add(end,ue,-gap*k),steps=Math.max(8,Math.ceil((norm(sub(c1,start))+norm(sub(c2,c1))+norm(sub(end,c2)))/2)),points=[];
      let valid=true,minRadius=Infinity;
      const append=(q,h)=>{if(!safe(q)||neighbors.some(other=>norm(sub(other,q))<5)){valid=false;return;}if(points.length&&norm(sub(q,points.at(-1).p))<1e-6)return;points.push({p:q,heading:h});};
      const line=(a,b,h)=>{const n=Math.max(1,Math.ceil(norm(sub(b,a))/2));for(let j=0;j<=n&&valid;j++)append(add(a,sub(b,a),j/n),h);};
      // Reject impossible curvature cheaply before pavement sampling.
      const curve=[];
      for(let j=0;j<=steps;j++){
       const t=j/steps,w=1-t,point=v(w*w*w*start.x+3*w*w*t*c1.x+3*w*t*t*c2.x+t*t*t*end.x,w*w*w*start.y+3*w*w*t*c1.y+3*w*t*t*c2.y+t*t*t*end.y);
       const dv=add(add(add(v(0,0),sub(c1,start),3*w*w),sub(c2,c1),6*w*t),sub(end,c2),3*t*t);
       const acc=add(add(v(0,0),add(sub(c2,c1),sub(start,c1)),6*w),add(sub(end,c2),sub(c1,c2)),6*t);
       const speed=norm(dv),radius=speed**3/Math.max(1e-9,Math.abs(cross(dv,acc)));
       if(speed<.1||radius<radiusLimit){valid=false;break;}minRadius=Math.min(minRadius,radius);curve.push({point,h:heading(dv)});
      }
      if(!valid)continue;
      if(approach)line(network,join,heading(u));else line(p,standJoin,heading(motionNose));
      for(const q of curve){if(!valid)break;append(q.point,q.h);}
      if(valid){if(approach)line(standJoin,p,s.headingTrue);else if(!reverse)line(join,network,heading(u));}
      if(!valid||points.length<2)continue;
      const taxiSamples=[];
      if(reverse){const n=Math.max(1,Math.ceil(straight/2));for(let j=0;j<=n;j++){const q=add(join,sub(network,join),j/n);if(!safe(q)||neighbors.some(other=>norm(sub(other,q))<5)){valid=false;break;}taxiSamples.push({coordinates:surface.ll(q),heading:heading(u),s:straight*j/n});}if(!valid)continue;}
      let distance=0;const samples=points.map((q,i)=>{if(i)distance+=norm(sub(q.p,points[i-1].p));return {coordinates:surface.ll(q.p),heading:reverse?(q.heading+180)%360:q.heading,s:distance};});
      const score=distance+radiusLimit*radiusLimit/Math.max(radiusLimit,minRadius);
      const candidate={standIndex:index,name:s.name,direction,networkSourceNode:networkNode,edgeIndex:e.index,sourceNodes:[e.from,e.to],directedSourceNodes:sign===1?[e.from,e.to]:[e.to,e.from],sourceCode:e.maxCode,joinFraction:f,minimumRadiusM:minRadius,lengthM:distance,samples,...(reverse?{taxiSamples}:{}),score,searchStage:extended?"extended":"standard",operational:false};
      if(!best||score<best.score)best=candidate;
      if(alternatives){const key=e.index+":"+sign,old=byJoin.get(key);if(!old||candidate.score<old.score)byJoin.set(key,candidate);break;}
      if(best)break search;
     }
    }
   }
  }
  if(alternatives)result.push(...[...byJoin.values()].sort((a,b)=>a.score-b.score||a.edgeIndex-b.edgeIndex).slice(0,24));else if(best)result.push(best);
 }
 return result;
}

// Second pass only for unresolved stands; preserve all successful standard candidates.
export function recoverXpStandAccessCandidates(source,surface,code,direction,indices){
 const first=buildXpStandAccessCandidates(source,surface,code,direction,indices),known=new Set(first.map(c=>c.standIndex)),missing=indices.filter(i=>!known.has(i));
 return [...first,...buildXpStandAccessCandidates(source,surface,code,direction,missing,{extended:true})];
}
