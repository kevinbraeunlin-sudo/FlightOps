import {VERSION,createState,gameTime,transition,backup} from "./clock.js";
const cookieName="flightops_session";
const json=(data,status=200,extra={})=>Response.json(data,{status,headers:{"Cache-Control":"no-store",...extra}});
const publicState=(s,now)=>({...s,gameTime:gameTime(s,now),serverTime:now});
async function load(db,id,now){
  await db.prepare("CREATE TABLE IF NOT EXISTS game_sessions (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, state TEXT NOT NULL)").run();
  const initial=createState(now);
  await db.prepare("INSERT OR IGNORE INTO game_sessions (id,revision,state) VALUES (?,0,?)").bind(id,JSON.stringify(initial)).run();
  const row=await db.prepare("SELECT state FROM game_sessions WHERE id=?").bind(id).first();
  return JSON.parse(row.state);
}
export default {async fetch(request,env){
  const u=new URL(request.url);
  if(!u.pathname.startsWith("/api/"))return env.ASSETS.fetch(request);
  if(!["/api/state","/api/action","/api/backup","/api/health"].includes(u.pathname))return json({error:"Not found"},404);
  try{
    if(u.pathname==="/api/health"&&request.method==="GET"){
      await env.DB.prepare("SELECT 1 AS ok").first();return json({version:VERSION,backend:"online",database:"online"});
    }
    const match=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)flightops_session=([a-f0-9]{64})(?:;|$)/);
    if(request.method==="POST"&&(request.headers.get("Origin")!==u.origin||!match))return json({error:"Invalid session or origin. Refresh the page."},403);
    if(!((request.method==="GET"&&["/api/state","/api/backup"].includes(u.pathname))||(request.method==="POST"&&u.pathname==="/api/action")))return json({error:"Method not allowed"},405);
    const id=match?.[1]||crypto.randomUUID().replaceAll("-","")+crypto.randomUUID().replaceAll("-","");
    const headers=match?{}:{"Set-Cookie":cookieName+"="+id+"; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000"+(u.protocol==="https:"?"; Secure":"")};
    const now=Date.now(),s=await load(env.DB,id,now);
    if(u.pathname==="/api/backup")return json(backup(s,now),200,headers);
    if(request.method==="GET")return json(publicState(s,now),200,headers);
    if(!request.headers.get("Content-Type")?.startsWith("application/json"))return json({error:"JSON required"},415);
    const body=await request.text();if(body.length>20000)return json({error:"Request too large"},413);
    let next;
    try{const action=JSON.parse(body);if(action.revision!==s.revision)return json({error:"State changed. Refresh and retry."},409);next=transition(s,action,now);}catch(e){return json({error:String(e.message||"Invalid action")},400);}
    const result=await env.DB.prepare("UPDATE game_sessions SET revision=?,state=? WHERE id=? AND revision=?").bind(next.revision,JSON.stringify(next),id,s.revision).run();
    if(result.meta.changes!==1)return json({error:"Concurrent update. Refresh and retry."},409);
    return json(publicState(next,now),200,headers);
  }catch(e){console.error("FlightOps API error",String(e));return json({error:"Backend or database unavailable"},503);}
}};
