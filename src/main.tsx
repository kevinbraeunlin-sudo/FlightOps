import RouteFinancePage from "./RouteFinancePage";
import {POE_LIVE_EDITS} from "./poeNetworkEdits.js";
import PoeOperationsPage from "./PoeOperationsPage";
import {canSelectPoe,poeOperationsView} from "./poeOperations.js";
import {displayMotionClock,replayPriority} from "./dispatchPresentation.js";
import {cachedRunwayGeometry} from "./runwayMapGeometry.js";
import {cachedTaxiwayGeoJSON} from "./osmMap.js";
import React,{useEffect,useState,useRef,useMemo} from "react";
import {createRoot} from "react-dom/client";
import "./style.css";
import OperationsToday from "./OperationsToday";
import MunichDayLab from "./MunichDayLab";
import {refreshFlightEnvironment,flightEnvironment,environmentRevision,dispatchDataRevision,loadDeliveryInfrastructure,ensureLocalFlightEnvironment,localFlightEnvironmentReady} from "./flightEnvironment.js";
import {groundOccupancy} from "./groundOccupancy.js";
import {dispatchView,needsDispatchSync,savedAssignments} from "./dispatcher.js";
import {requestSimulation,simulationDiagnostics} from "./simulationClient.js";
import {getAirline} from "./airlines.js";
import WorldMap,{type Camera} from "./WorldMap";
import type {MapPrefs,OSMView} from "./OnlineMap";
import {DEFAULT_OSM_VIEW,DEFAULT_MAP_PREFS} from "./osmMap.js";
import {DEFAULT_CAMERA} from "./mapCamera.js";
import {startupMapView,startupProfileKey} from "./startupMap.js";
import {MANAGEMENT,MorePage,ModulePage} from "./ManagementPages";
import {MainNavigation,WorkspaceNavigation} from "./WorkspaceNavigation";
import {permittedPage,pageTitle,workspaceTabs,airportReturnPage,mainWorkspace} from "./workspaceNavigation.js";
import {version as appVersion} from "../package.json";
import AirportDataStatus from "./AirportDataStatus";
import FleetPage from "./FleetPage";
import GroundOperationsPage from "./GroundOperationsPage";
import GroundMovementsPage from "./GroundMovementsPage";
import SchedulePage from "./SchedulePage";
import NetworkPage from "./NetworkPage";
import AircraftCatalog from "./AircraftCatalog";
import RouteGroundSetup,{type GroundSelection} from "./RouteGroundSetup";
import AirportDetailsPage,{HomebasePage} from "./AirportDetailsPage";
import AirportSearch,{type Airport} from "./AirportSearch";
import {syncNetworkInfrastructure,resumeNetworkInfrastructure} from "./networkInfrastructure.js";
import {preloadAirports,airportDetailsAsync} from "./airportClient.js";
import {homebaseSnapshot} from "./homebase.js";
import type {Homebase} from "./AirlineSetup";
import {airportView} from "./airportData.js";
import AirlineSetup,{type Draft,type Profile} from "./AirlineSetup";
import {currency,getDifficulty} from "./gameConfig.js";
import {gameTime} from "./clock.js";
import TimeRateControl from "./TimeRateControl";
import {FIXED_ZONES,formatZone,zoneOffset} from "./timezone.js";
import {loadState,commitPreparedAction,exportSave,restoreSave,recoverPrevious} from "./storage.js";
import {commitAutomaticCheckpoint,checkpointStorageMode} from "./checkpointStorageClient.js";
import {recordPerformance,performanceDiagnostics,automaticCheckpointDue} from "./performanceDiagnostics.js";
import {useTestRecorder,TestRecorderPanel} from "./TestRecorderPanel";
type State={poeMode?:boolean;poeOperations?:any;poeTrial?:any;airportLibrary?:Profile["airportPreferences"];airlineDraft?:Draft|null;airlineProfile?:Profile|null;version:string;revision:number;mode:"real"|"developer";timeRate?:number;paused:boolean;anchorGame:number;anchorReal:number;airportZone:string;airlineName:string;logs:{at:number;gameAt:number;type:string;detail:string}[]};
const fmt=formatZone;
const EMPTY_FORECAST:any[]=[];
const recoveryMode=new URLSearchParams(location.search).get('recovery')==='1';
const zones=["America/Mexico_City","America/Cancun","America/New_York","America/Los_Angeles","Europe/Berlin","Europe/London","Europe/Madrid","Asia/Tokyo","Asia/Dubai"];

function App(){
 const [s,setS]=useState<State|null>(null),[tab,setTab]=useState("Airline"),[error,setError]=useState(""),[busy,setBusy]=useState(false),[wall,setWall]=useState(Date.now()),[health,setHealth]=useState("Opening storage"),[name,setName]=useState(""),[zone,setZone]=useState("UTC"),[utc,setUtc]=useState(""),[notice,setNotice]=useState("");
 const [airportInfo,setAirportInfo]=useState<any>(null),[airportError,setAirportError]=useState(""),[bootAttempt,setBootAttempt]=useState(0),[mapReady,setMapReady]=useState(false);
 useEffect(()=>{if(recoveryMode)return;let live=true;setAirportError("");preloadAirports().then(info=>{if(live)setAirportInfo(info);}).catch(e=>{if(live)setAirportError(String(e));});return()=>{live=false;};},[bootAttempt]);
 const [camera,setCamera]=useState<Camera>({...DEFAULT_CAMERA});
 const onlineView=useRef({...DEFAULT_OSM_VIEW});
 const [detailId,setDetailId]=useState<number|null>(null),[routeSeed,setRouteSeed]=useState<Homebase|null>(null),[routeRequest,setRouteRequest]=useState(0),[startRoute,setStartRoute]=useState(false);
 const routeToken=useRef(0);
 const [airportBack,setAirportBack]=useState("Map");
 const [marketModel,setMarketModel]=useState<string|null>(null);
 const [jumpRequest,setJumpRequest]=useState<OSMView|null>(null);
 const [searchAirport,setSearchAirport]=useState<Airport|null>(null);
 const [prefs,setPrefs]=useState<MapPrefs>({...DEFAULT_MAP_PREFS,mode:navigator.onLine===false?"offline":"vector"} as MapPrefs);
 const initialized=useRef(false),pending=useRef(false),file=useRef<HTMLInputElement>(null),airportFile=useRef<HTMLInputElement>(null);
 const latestState=useRef<State|null>(null),syncInFlight=useRef<Promise<void>|null>(null);
 const autoWorking=useRef(false),retryAt=useRef(0),lastAutoStart=useRef(0);
 const [simulationInfo,setSimulationInfo]=useState(simulationDiagnostics);
 const startupProfile=useRef<string|null>(null);
 function adopt(n:State){const p=n.airlineProfile,key=startupProfileKey(p);
 if(key!==startupProfile.current){startupProfile.current=key;if(p){const v=startupMapView([p.homebase],window.innerWidth,window.innerHeight);onlineView.current=v.online;setCamera(v.offline);setJumpRequest({...v.online});setSearchAirport(null);}}
 if(!n.airlineProfile&&n.airlineDraft?.step!=="homebase")setMapReady(false);if(!initialized.current){initialized.current=true;if(n.airlineProfile||n.airlineDraft?.step==="homebase")setTab("Map");}if(!n.airlineProfile)setTab(old=>permittedPage(old,{choosingHub:n.airlineDraft?.step==="homebase"}));setWall(Date.now());latestState.current=n;setS(n);setHealth("Local storage ready");}
 async function refresh(initial=false){try{const n=await loadState();if(pending.current||latestState.current&&n.revision<latestState.current.revision)return;if(latestState.current&&n.revision===latestState.current.revision){setWall(Date.now());return;}adopt(n);if(initial){setName(n.airlineName);setZone(n.airportZone);}setError("");}catch(e){setError(String(e));setHealth("Storage unavailable");}}
 
 useEffect(()=>{refresh(true);const tick=setInterval(()=>setWall(Date.now()),250);const onVisible=()=>{if(document.visibilityState==="visible"){setWall(Date.now());if(!pending.current)refresh(true);}};document.addEventListener("visibilitychange",onVisible);return()=>{clearInterval(tick);document.removeEventListener("visibilitychange",onVisible);};},[]);
 async function act(a:{type:string;[key:string]:unknown},options?:{throwOnError?:boolean}){
  const silent=a.type==="syncDispatcher",fail=(e:unknown)=>{if(!silent)setError(String(e));if(options?.throwOnError)throw e;return false;};
  // A tap during an automatic checkpoint should not be discarded. Wait only
  // for that checkpoint, then use its latest committed revision.
  if(!silent&&pending.current&&syncInFlight.current)await syncInFlight.current;
  const current=latestState.current;
  if(!current)return fail(Error("Local save is not ready. Try again."));
  if(pending.current)return silent?false:fail(Error("Another save is in progress. Try again."));
  pending.current=true;let releaseSync:(()=>void)|undefined;
  if(silent)syncInFlight.current=new Promise<void>(resolve=>{releaseSync=resolve;});
  setBusy(true);if(!silent){setError("");setNotice("");}
  try{
   if((a.type==="purchaseAircraft"||a.type==="purchaseAircraftBatch")&&a.deliveryStandIds!==undefined&&current.airlineProfile?.homebase){await loadDeliveryInfrastructure(current.airlineProfile.homebase);setWeatherRevision(environmentRevision());}
   if(a.type==="startAirlineTrial"||a.type==="syncAirlineTrial"||a.type==="startPoeOperations"){const p=a.type==="syncAirlineTrial"?current.poeTrial?.scenario?.profile:current.airlineProfile;if(!p)throw Error("No airline trial profile");await ensureLocalFlightEnvironment(p,setWeatherRevision);}
   if(!current.poeMode&&current.airlineProfile&&!["startAirlineTrial","syncAirlineTrial","discardAirlineTrial"].includes(a.type)&&(current.airlineProfile.dispatch||a.type==="syncDispatcher")&&!["newGame","resetDispatcher","pause","resume","developer","real","setTimeRate","setTime","advance"].includes(a.type))await ensureLocalFlightEnvironment(current.airlineProfile,setWeatherRevision);
   if(current.poeOperations&&(POE_LIVE_EDITS.includes(a.type)||a.type==="requestGroundTow")){const p=current.airlineProfile!;await ensureLocalFlightEnvironment({...p,runtimeAirports:[...current.poeOperations.scenario.mappedAirports,...[a.route,a.returnRoute].filter(Boolean).flatMap(r=>[r.origin,r.destination])]},setWeatherRevision);}
   const at=Date.now(),next=await requestSimulation({type:"action",state:current,action:a,wall:at},flightEnvironment(at,a.type==="syncAirlineTrial"?current.poeTrial?.scenario?.profile:current.airlineProfile),{key:"manual-action",priority:100});
   const n=await commitPreparedAction(next,current.revision,a.type);adopt(n);setSimulationInfo(simulationDiagnostics());
   if(a.type==="configureGame"||a.type==="setupBack"&&n.airlineDraft?.step==="homebase"){setMapReady(false);setTab("Map");}
   if(a.type==="selectDraftHomebase"||a.type==="setupBack"&&n.airlineDraft?.step!=="homebase")setTab("Airline");
   if(a.type==="foundAirline"){setMapReady(false);setAirportBack("Map");setDetailId(n.airlineProfile?.homebase?.id??null);setTab(n.airlineProfile?.homebase?"Airport":"Map");}
   if(a.type==="newGame"){routeToken.current++;setMarketModel(null);setAirportBack("Map");setMapReady(false);setCamera({...DEFAULT_CAMERA});onlineView.current={...DEFAULT_OSM_VIEW};setJumpRequest(null);setSearchAirport(null);setDetailId(null);setTab("Airline");}
   if(!silent){setName(n.airlineName);setZone(n.airportZone);setNotice("Saved on this device");}return true;
  }catch(e){setSimulationInfo(simulationDiagnostics());setError(String(e));if(options?.throwOnError)throw e;return false;}
  finally{pending.current=false;setBusy(false);if(silent){syncInFlight.current=null;releaseSync?.();}}
 }
 async function restoreLocal(b:unknown){if(!s||pending.current)return;pending.current=true;setBusy(true);try{const n=await restoreSave(b,s.revision);adopt(n);setName(n.airlineName);setZone(n.airportZone);setNotice("Backup restored");setError("");}catch(e){setError(String(e));}finally{pending.current=false;setBusy(false);}}
 async function undoSave(){if(!s||pending.current||!confirm("Restore the previous local snapshot?"))return;pending.current=true;setBusy(true);try{const n=await recoverPrevious(s.revision);adopt(n);setName(n.airlineName);setZone(n.airportZone);setNotice("Previous snapshot restored");setError("");}catch(e){setError(String(e));}finally{pending.current=false;setBusy(false);}}
 async function saveBackup(){try{const b=await exportSave();const blob=new Blob([JSON.stringify(b,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="flightops-save-v0.0.6c.39.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);setNotice("Backup requested");}catch(e){setError(String(e));}}
 useEffect(()=>{window.scrollTo(0,0);},[tab]);
 const now=s?gameTime(s,wall):wall;
 const minute=Math.floor(now/60000)*60000;
 // All scheduled departures are minute-aligned. Allocation runs once per minute; position updates each second.
 const [weatherRevision,setWeatherRevision]=useState(0);
 const weatherBusy=useRef(false);
 const airportsForWeather=useMemo(()=>{const p=s?.airlineProfile;return p?[p.homebase,...(p.fleet||[]).map(a=>a.location),...(p.routes||[]).filter(r=>r.enabled).flatMap(r=>[r.origin,r.destination])]:[];},[s?.airlineProfile?.homebase,s?.airlineProfile?.routes,s?.airlineProfile?.fleet]);
 useEffect(()=>{if(recoveryMode||!airportInfo||weatherBusy.current||!airportsForWeather.length)return;weatherBusy.current=true;void refreshFlightEnvironment(airportsForWeather,setWeatherRevision).finally(()=>{weatherBusy.current=false;setWeatherRevision(environmentRevision());});},[airportInfo,airportsForWeather,Math.floor(wall/60000)]);
 // The saved checkpoint is the only authoritative view. Never run the dispatcher from render.
 const checkpoint=s?.airlineProfile?.dispatch||null;
 const poeMode=!!s?.poeMode,poeRuntime=s?.poeOperations;
 const second=Math.floor(now/1000)*1000;
 const displayTime=checkpoint?Math.max(second,Math.min(now,checkpoint.cursor)):second;
 const fullForecast=["Flights","Operations","Fleet"].includes(tab);
 type Projection={profile:Profile;environment:number;minute:number;rows:any[]};
 const [nearProjection,setNearProjection]=useState<Projection|null>(null),[longProjection,setLongProjection]=useState<Projection|null>(null);
 const rewound=!!checkpoint&&now<checkpoint.cursor;
 // Preparation has its own high-priority job; a long forecast never holds
 // its result hostage. Both are invalidated on state/environment changes.
 useEffect(()=>{
  const p=s?.airlineProfile,d=p?.dispatch;
  if(recoveryMode||poeMode||!p||!d||Object.keys(d.groundTows??{}).length||!p.routes?.some(r=>r.enabled)||rewound||d.cursor<minute||!localFlightEnvironmentReady(p))return;
  let live=true;
  requestSimulation({type:"forecast",profile:p,now,full:false},flightEnvironment(wall,p),{key:"forecast-near",priority:30}).then(result=>{
   if(live&&latestState.current?.airlineProfile===p){setNearProjection({profile:p,environment:weatherRevision,minute,rows:result.preparation});setSimulationInfo(simulationDiagnostics());}
  }).catch(e=>{if(live&&!String(e).includes("superseded"))setSimulationInfo(simulationDiagnostics());});
  return()=>{live=false;};
 },[s?.airlineProfile,minute,weatherRevision,rewound]);
 useEffect(()=>{
  const p=s?.airlineProfile,d=p?.dispatch;
  if(recoveryMode||poeMode||!fullForecast||!p||!d||Object.keys(d.groundTows??{}).length||!p.routes?.some(r=>r.enabled)||rewound||d.cursor<minute||!localFlightEnvironmentReady(p))return;
  let live=true;
  requestSimulation({type:"forecast",profile:p,now,full:true,includePreparation:false},flightEnvironment(wall,p),{key:"forecast-full",priority:10}).then(result=>{
   if(live&&latestState.current?.airlineProfile===p){setLongProjection({profile:p,environment:weatherRevision,minute,rows:result.forecast});setSimulationInfo(simulationDiagnostics());}
  }).catch(e=>{if(live&&!String(e).includes("superseded"))setSimulationInfo(simulationDiagnostics());});
  return()=>{live=false;};
 },[s?.airlineProfile,minute,weatherRevision,fullForecast,rewound]);
 const currentRows=(p:Projection|null)=>!rewound&&p?.profile===s?.airlineProfile&&p?.environment===weatherRevision&&p?.minute===minute?p.rows:EMPTY_FORECAST;
 const cachedAssignments=useMemo(()=>recoveryMode||rewound?EMPTY_FORECAST:savedAssignments(s?.airlineProfile,now),[s?.airlineProfile,minute,rewound]);
 const nearCurrent=nearProjection?.profile===s?.airlineProfile&&nearProjection?.environment===weatherRevision&&nearProjection?.minute===minute;
 const fullCurrent=longProjection?.profile===s?.airlineProfile&&longProjection?.environment===weatherRevision&&longProjection?.minute===minute;
 const preparation=nearCurrent?currentRows(nearProjection):cachedAssignments.filter(f=>f.departure<=now+30*60000);
 const forecast=fullForecast?(fullCurrent?currentRows(longProjection):cachedAssignments):EMPTY_FORECAST;
 const boardForecast=useMemo(()=>{if(!fullForecast)return EMPTY_FORECAST;const keys=new Set(forecast.map(f=>f.routeId+":"+f.scheduled));return [...forecast,...preparation.filter(f=>!keys.has(f.routeId+":"+f.scheduled))];},[fullForecast,forecast,preparation]);
 const dispatch=useMemo(()=>{if(recoveryMode||!s?.airlineProfile)return null;if(poeMode&&poeRuntime)return poeOperationsView(poeRuntime,second);if(poeMode&&!checkpoint)return poeOperationsView(null,now);const view=dispatchView(s.airlineProfile,poeMode?checkpoint.cursor:displayTime,checkpoint,poeMode?[]:preparation,getAirline(s.airlineProfile.airlineIcao)?.iata||s.airlineProfile.airlineIcao);return {...view,groundTraffic:view.active&&!view.rewound&&!view.catchingUp?groundOccupancy(view.markers,flightEnvironment().ground,view.at):null};},[s?.airlineProfile,displayTime,checkpoint,preparation,weatherRevision,poeMode,poeRuntime,second]);
 const testRecorder=useTestRecorder(s,dispatch,now,wall,error,appVersion);
 const cachedTaxiways=useMemo(()=>cachedTaxiwayGeoJSON(flightEnvironment().ground),[weatherRevision]);
 const cachedRunways=useMemo(()=>{const e=flightEnvironment();return cachedRunwayGeometry(e.ground,e.runways);},[weatherRevision]);
 const standCodeKey=JSON.stringify((s?.airlineProfile?.airportPreferences||[]).map(p=>[p.airportId,p.standCodes||[]]));
 const standCatalogs=useMemo(()=>flightEnvironment(wall,s?.airlineProfile).stands,[weatherRevision,standCodeKey]);
 // Automatic calculations do not lock the UI. A manual edit can supersede an
 // in-flight result; the revision lease is checked again inside IndexedDB.
 useEffect(()=>{
  const current=latestState.current,p=current?.airlineProfile,at=Date.now();
  if(recoveryMode||!current||!p||!airportInfo||pending.current||autoWorking.current||at<retryAt.current)return;
  const target=gameTime(current,at),d=p.dispatch,poe=current.poeOperations;
  if(current.poeMode){if(!poe||target<poe.lifecycle.cursor||target-poe.lifecycle.cursor<(current.paused?1000:5000))return;}
  else if(d&&target<d.cursor||!needsDispatchSync(p,target)&&!(d&&Math.floor(target/60000)*60000>d.cursor))return;
  if(!automaticCheckpointDue(lastAutoStart.current,at))return;
  lastAutoStart.current=at;autoWorking.current=true;const started=performance.now();
  (async()=>{
   await ensureLocalFlightEnvironment(poe?{...p,runtimeAirports:poe.scenario.mappedAirports}:p,setWeatherRevision);
   if(pending.current||latestState.current!==current)return;
   const replayWall=Date.now(),environment=flightEnvironment(replayWall,p),dataRevision=dispatchDataRevision();
   const workerStarted=performance.now();
   const next=await requestSimulation({type:"action",state:current,action:{type:"syncDispatcher"},wall:replayWall},environment,{key:"automatic-sync",priority:80,interruptForecast:!!Object.keys(d?.groundTows??{}).length||!!Object.keys(poe?.lifecycle.groundTows??{}).length||replayPriority(poe?.lifecycle.cursor??d?.cursor,gameTime(current,replayWall))});
   recordPerformance("simulation-roundtrip",performance.now()-workerStarted);
   recordPerformance("simulation-compute",simulationDiagnostics().lastMs);
   if(pending.current||latestState.current!==current||dispatchDataRevision()!==dataRevision)return;
   pending.current=true;let release:()=>void=()=>{};
   syncInFlight.current=new Promise<void>(resolve=>{release=resolve;});
   try{const saved=await commitAutomaticCheckpoint(next,current.revision);adopt(saved);retryAt.current=0;setError(old=>old.startsWith("Dispatcher: ")?"" : old);const cursor=saved.poeOperations?.lifecycle.cursor??saved.airlineProfile?.dispatch?.cursor;if(Number.isFinite(cursor))recordPerformance("game-lag",Math.max(0,gameTime(saved,Date.now())-cursor));}
   finally{pending.current=false;syncInFlight.current=null;release();}
  })().catch(async e=>{retryAt.current=Date.now()+5000;if(latestState.current===current){await refresh();if(latestState.current===current)setError("Dispatcher: "+String(e));}}).finally(()=>{recordPerformance("sync-total",performance.now()-started);autoWorking.current=false;setSimulationInfo(simulationDiagnostics());});
 },[wall,s?.revision,weatherRevision,airportInfo]);
 const founded=!!s?.airlineProfile,choosingHub=!founded&&s?.airlineDraft?.step==="homebase",mapOpen=!recoveryMode&&(founded||choosingHub)&&tab==="Map";
 useEffect(()=>{if(!mapOpen)return;let frame=0,previous:number|null=null;const tick=(t:number)=>{if(document.visibilityState==="visible"){if(previous!=null)recordPerformance("frame-gap",t-previous);previous=t;}else previous=null;frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);},[mapOpen]);
 const draftMapProfile=useMemo(()=>{const d=s?.airlineDraft;if(d?.step!=="homebase")return null;const capital=getDifficulty(d.difficulty)?.capital??null;return {...d,homebase:null,createdAt:0,startingCapital:capital,balance:capital,fleet:[],routes:[],airportPreferences:s?.airportLibrary||[]} as Profile;},[s?.airlineDraft,s?.airportLibrary]);
 const mapProfile=s?.airlineProfile||draftMapProfile;
 const networkBase=s?.airlineProfile?.homebase||null;
 useEffect(()=>{if(recoveryMode||!airportInfo||!s)return;syncNetworkInfrastructure(networkBase,s.airlineProfile?.routes||[]);},[airportInfo,s?.airlineProfile?.homebase?.id,networkBase?.lat,networkBase?.lng,s?.airlineProfile?.createdAt,s?.airlineProfile?.routes]);
 useEffect(()=>{if(recoveryMode)return;const resume=()=>resumeNetworkInfrastructure();window.addEventListener("online",resume);document.addEventListener("visibilitychange",resume);return()=>{window.removeEventListener("online",resume);document.removeEventListener("visibilitychange",resume);};},[]);
 const starting=!s||!airportInfo||(mapOpen&&!mapReady);
 const [startupTimedOut,setStartupTimedOut]=useState(false);
 useEffect(()=>{if(recoveryMode||!starting){setStartupTimedOut(false);return;}const timer=setTimeout(()=>setStartupTimedOut(true),25000);return()=>clearTimeout(timer);},[starting,bootAttempt]);
 useEffect(()=>{if(recoveryMode||!mapOpen||mapReady||prefs.mode==="offline")return;const timer=setTimeout(()=>setPrefs(old=>({...old,mode:"offline"})),12000);return()=>clearTimeout(timer);},[mapOpen,mapReady,prefs.mode]);
 const steps=[{label:"Local save",done:!!s},{label:"Airport database",done:!!airportInfo},{label:"Map",done:!!s&&(!founded||mapReady)}];
 const bootError=airportError||(!s?error:"")||(startupTimedOut?"Startup timed out. Use recovery mode to protect your save.":"");
 const startupLabel=!s?"Opening local save…":!airportInfo?"Preparing airport database…":"Preparing world map…";
 const go=(id:string)=>{const target=permittedPage(id,{founded,choosingHub});
  // Even reselecting Market exits its child detail/order. Navigation is never an order action.
  setMarketModel(null);if(target===tab){if(target==="Market")window.scrollTo(0,0);return;}routeToken.current++;setNotice("");setRouteSeed(null);setStartRoute(false);setTab(target);};
 useEffect(()=>{window.scrollTo(0,0);},[tab]);
 const createRoute=async(airport?:Airport)=>{if(!s?.airlineProfile?.homebase||!(s.airlineProfile.fleet||[]).length){go(s?.airlineProfile?.homebase?"Market":"Homebase");return;}const token=++routeToken.current;setError("");try{let seed=null;if(airport&&airport.id!==s.airlineProfile.homebase.id){const d=await airportDetailsAsync(airport.id);if(!d?.zone)throw Error("Airport time zone is unavailable");seed=homebaseSnapshot(d.airport,d.zone);}if(token!==routeToken.current)return;setRouteSeed(seed);setStartRoute(true);setRouteRequest(x=>x+1);setTab("Schedule");}catch(e){if(token===routeToken.current)setError(String(e));}};
 const [taxiShortcut,setTaxiShortcut]=useState<{id:number;direction:"arrival"|"departure";back:string}|null>(null);
 const openTaxi=(id:number,direction:"arrival"|"departure")=>{setTaxiShortcut({id,direction,back:tab});go("Taxi planner");};
 const taxiAirport=airportsForWeather.find(a=>a?.id===taxiShortcut?.id);
 const openAirport=(id:number)=>{if(tab!=="Airport")setAirportBack(airportReturnPage(tab,{founded,choosingHub}));setDetailId(id);go("Airport");};
 const jump=(airport:Airport)=>{const v=airportView(airport);if(!v)return;onlineView.current=v;setSearchAirport({...airport});setJumpRequest({...v});if(navigator.onLine!==false&&prefs.mode==="offline")setPrefs(old=>({...old,mode:"vector"}));setCamera({x:(v.lng+180)/360*1000,y:(90-v.lat)/180*500,zoom:16});go("Map");};
 if(recoveryMode)return <main><section><h2>FlightOps recovery mode</h2><p>v{appVersion} · Map and automatic simulation disabled in this session. No operation reset or data deletion.</p><p>{s?"Local save loaded: revision "+s.revision:"Opening local save…"}</p>{error&&<p role="alert">{error}</p>}{notice&&<p>{notice}</p>}<button disabled={!s} onClick={saveBackup}>Download backup</button><button onClick={()=>refresh(true)}>Retry local save</button><a href="./">Start FlightOps normally</a></section></main>;
 return <div className={mapOpen?"full-map-shell":founded?"management-shell":""}>{mapProfile&&s&&<div className={"persistent-map "+(!mapOpen?"map-covered":"")} aria-hidden={!mapOpen||starting} inert={!mapOpen||starting}><WorldMap choosingHub={choosingHub} standCatalogs={standCatalogs} cachedTaxiways={cachedTaxiways} cachedRunways={cachedRunways} gateState={dispatch?.gateState} tails={dispatch?.tails||[]} towMode={!!poeRuntime||!!checkpoint&&!poeMode} assignStand={async (airportId,aircraftId,standId)=>act({type:"requestGroundTow",airportId,aircraftId,standId,confirmed:true})} onCreateRoute={createRoute} onAirportDetails={a=>openAirport(a.id)} searchAirport={searchAirport} onStartupReady={()=>setMapReady(true)} visible={mapOpen} jumpRequest={jumpRequest} prefs={prefs} setPrefs={setPrefs} go={go} onlineView={onlineView} camera={camera} setCamera={setCamera} profile={mapProfile} aircraft={dispatch?.markers||[]} motionClock={{...(poeRuntime?{at:poeRuntime.lifecycle.cursor,wall,rate:s.timeRate??1,running:false,catchingUp:now-poeRuntime.lifecycle.cursor>=60000}:displayMotionClock(checkpoint?.cursor,now,wall,s.timeRate??1,s.paused)),towRunning:!s.paused&&!dispatch?.rewound&&!dispatch?.catchingUp&&!!dispatch?.markers?.some(a=>a.towMotion),epoch:[s.airlineProfile?.createdAt,s.airlineProfile?.dispatch?.startedAt,s.mode,s.anchorGame,s.anchorReal,s.paused,s.timeRate??1].join(':')}} name={choosingHub?getAirline(mapProfile.airlineIcao)?.name||s.airlineName:s.airlineName} now={now} paused={s.paused} timeRate={s.timeRate??1} timeBusy={busy} changeRate={r=>act({type:"setTimeRate",rate:r})} togglePause={()=>act({type:s.mode==="real"?"developer":s.paused?"resume":"pause"})}/></div>}{!mapOpen&&<div inert={starting} aria-hidden={starting}><header className="compact-header"><div className="brand"><img className="brand-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"} alt="FlightOps" width="72" height="72"/></div>{founded&&s?.airlineProfile&&<button className="header-balance" onClick={()=>go("Overview")}>{currency(s.airlineProfile.unlimitedTestFunds?null:s.airlineProfile.balance)}</button>}<span className="version">v{appVersion}</span></header>
 <main>{!mapOpen&&<div className={"top"+(founded&&workspaceTabs(tab).length?" workspace-title-compact":"")}><h1 className={founded&&workspaceTabs(tab).length?"visually-hidden":undefined}>{pageTitle(tab)}</h1>{health!=="Local storage ready"&&<span className="status">{health}</span>}</div>}
 {error&&<div role="alert" className="error">{error} <button onClick={()=>{refresh(true);}}>Retry</button></div>}
 {founded&&<WorkspaceNavigation page={tab} go={go}/>}
 {founded&&tab!=="More"&&mainWorkspace(tab,{airportBack,taxiBack:taxiShortcut?.back})==="More"&&tab!=="Airport"&&tab!=="Taxi planner"&&<button className="workspace-back" onClick={()=>go("More")}>← More</button>}
 {tab==="Search"&&<button className="workspace-back" onClick={()=>go("Map")}>← Map</button>}
 {notice&&!mapOpen&&<div role="status" className="workspace-save-notice"><small>{notice}</small><button aria-label="Dismiss save notice" onClick={()=>setNotice("")}>×</button></div>}
 {!s?<section>Opening local database…</section>:<>
 {tab==="Taxi planner"&&founded&&s.airlineProfile&&taxiShortcut&&taxiAirport&&!poeRuntime?<RouteGroundSetup key={taxiShortcut.id+"-"+taxiShortcut.direction} selection={{airport:taxiAirport,direction:taxiShortcut.direction}} profile={s.airlineProfile} busy={busy} act={act} onBack={()=>go(taxiShortcut.back)}/>:tab==="More"&&founded?<MorePage go={go}/>:tab==="Ground Movements"&&founded&&s.airlineProfile?<GroundMovementsPage runtime={poeRuntime} profile={s.airlineProfile} stands={standCatalogs} busy={busy} now={now} act={act} go={go} jump={jump}/>:tab==="Airport data"&&founded?<AirportDataStatus total={airportInfo?.count||0}/>:poeRuntime&&["Ground operations","Taxi planner"].includes(tab)?<section><h2>POE · Network locked</h2><p>Ground and taxi profile changes remain locked while POE operates. Fleet purchases and future schedule planning are available.</p><button className="primary" onClick={()=>go("Flights")}>Open flight board →</button><button onClick={()=>go("Settings")}>Save &amp; export →</button></section>:tab==="Market"&&founded&&s.airlineProfile?<AircraftCatalog selected={marketModel} onSelect={id=>{setMarketModel(id);window.scrollTo(0,0);}} profile={poeRuntime?{...s.airlineProfile,dispatch:{gateState:dispatch?.gateState}} as Profile:s.airlineProfile} busy={busy} act={act} go={go}/>:tab==="Fleet"&&founded&&s.airlineProfile?<FleetPage poe={poeMode} now={now} forecast={boardForecast} dispatch={poeMode&&!poeRuntime?poeOperationsView(null,now):dispatch} profile={s.airlineProfile} busy={busy} act={act} go={go} openAirport={openAirport}/>:tab==="Search"&&(founded||choosingHub)?<AirportSearch jump={jump} info={airportInfo}/>:tab==="Airport"&&(founded||choosingHub)&&detailId!==null?<AirportDetailsPage choosingHub={choosingHub} onContinue={()=>go("Market")} key={detailId} id={detailId} profile={s.airlineProfile||null} homebase={s.airlineProfile?.homebase||null} now={now} busy={busy} act={act} jump={jump} onBack={()=>go(airportReturnPage(airportBack,{founded,choosingHub}))}/>:tab==="Ground operations"&&founded&&s.airlineProfile?<GroundOperationsPage profile={s.airlineProfile} busy={busy} act={act} go={go}/>:["Schedule","Routes"].includes(tab)&&founded&&s.airlineProfile?<SchedulePage runtime={poeRuntime} initialMode={tab==="Routes"?"routes":"flights"} workspace key={tab+":"+routeRequest} startCreate={startRoute} initialDestination={routeSeed} profile={s.airlineProfile} now={now} busy={busy} act={act} go={go}/>:tab==="Network"&&founded&&s.airlineProfile?<NetworkPage profile={s.airlineProfile} go={go} openAirport={openAirport} openTaxi={openTaxi}/>:tab==="Homebase"&&founded?<HomebasePage homebase={s.airlineProfile?.homebase||null} onSearch={()=>go("Search")} onDetails={openAirport}/>:["Flights","Operations"].includes(tab)&&founded&&poeMode?<PoeOperationsPage profile={s.airlineProfile!} view={poeRuntime?dispatch:poeOperationsView(null,now)} now={now} busy={busy} act={act} go={go} paused={s.paused} rate={s.timeRate??1} togglePause={()=>act({type:s.mode==="real"?"developer":s.paused?"resume":"pause"})}/>:["Flights","Operations"].includes(tab)&&founded?<OperationsToday timeRate={s.timeRate??1} timeBusy={busy} changeRate={r=>act({type:"setTimeRate",rate:r})} togglePause={()=>act({type:s.mode==="real"?"developer":s.paused?"resume":"pause"})} openTaxi={openTaxi} profile={s.airlineProfile!} now={now} paused={s.paused} view={dispatch} forecast={boardForecast} go={go} create={()=>createRoute()}/>:tab==="Finance"&&founded&&s.airlineProfile?<RouteFinancePage profile={s.airlineProfile} runtime={poeRuntime} go={go}/>:founded&&MANAGEMENT.some(p=>p.id===tab)?<ModulePage id={tab} go={go} balance={s.airlineProfile?.unlimitedTestFunds?null:s.airlineProfile?.balance}/>:tab==="Airline"?<AirlineSetup draft={s.airlineDraft||null} profile={s.airlineProfile||null} busy={busy} act={act} onOverview={()=>setTab("Map")} onChooseHub={()=>go("Map")} onHomebase={()=>go("Homebase")} onGroundOperations={()=>go("Ground operations")}/>:<><section className="clock"><p className="eyebrow">SIMULATION CLOCK · {s.mode.toUpperCase()}</p><h2>{fmt(now,"UTC","time")} <span>UTC</span></h2><p>{fmt(now,"UTC","date")}</p><div className="split"><div><small>Airport local time</small><strong>{fmt(now,s.airportZone)}</strong><small>{zoneOffset(now,s.airportZone)}</small></div><div><small>Simulation</small><strong>{s.paused?"Paused":"Running"}</strong></div></div></section>
 {tab==="Overview"&&<><section><p className="eyebrow">AIRLINE PROFILE</p><h2>{s.airlineName}</h2>{s.airlineProfile&&<div className="split"><div><small>Balance</small><strong>{currency(s.airlineProfile.unlimitedTestFunds?null:s.airlineProfile.balance)}</strong></div><div><small>Difficulty</small><strong>{getDifficulty(s.airlineProfile.difficulty)?.label}</strong></div><div><small>Reputation</small><strong>{s.airlineProfile.reputation}%</strong></div><div><small>Fleet</small><strong>{s.airlineProfile.fleet?.length||0} aircraft</strong></div></div>}<div className="split"><div><small>Save revision</small><strong>{s.revision}</strong></div><div><small>IndexedDB storage</small><strong>{health}</strong></div></div></section>{poeRuntime?.economyVersion!=null&&<section><h3>Operating results</h3><div className="split"><div><small>Flight revenue</small><strong>{currency(Object.values(poeRuntime.lifecycle.records).reduce((n:number,r:any)=>n+(r.settlement?.revenue??0),0))}</strong></div><div><small>Operating costs</small><strong>{currency(Object.values(poeRuntime.lifecycle.records).reduce((n:number,r:any)=>n+(r.settlement?Object.values(r.settlement.costs).reduce((a:number,b:any)=>a+Number(b),0):0),0))}</strong></div><div><small>Net operating result</small><strong>{currency(s.airlineProfile?.operatingNetUsd??0)}</strong></div></div><small>Flight operating results exclude aircraft acquisition. Costs are game estimates; cash recognized at actual IN.</small><button onClick={()=>go("Finance")}>Route profitability →</button></section>}<section><h3>Foundation checks</h3><p>Device clock · UTC and local time · saved settings · developer controls · backup and event log.</p><button onClick={()=>{refresh(true);}}>Reload local save</button></section></>}
 {tab==="Developer"&&<><MunichDayLab/><details><summary>Other developer controls</summary>{s.airlineProfile&&!poeMode&&<section><h3>Saved airline trial</h3><small>Isolated POE integration test using a frozen copy of your airline's original aircraft and timetable, not current aircraft positions. No changes to actual flights or finances. Requires downloaded airport packs.</small>{s.poeTrial?<><p>Checkpoint: {new Date(s.poeTrial.lifecycle.cursor).toISOString().slice(0,19)} UTC</p><small>{Object.values(s.poeTrial.lifecycle.records).filter((r:any)=>r.actual?.IN!=null).length} / {Object.keys(s.poeTrial.lifecycle.records).length} completed flights · rolling timetable</small><button disabled={busy||now<s.poeTrial.lifecycle.cursor} onClick={()=>act({type:"syncAirlineTrial"})}>Sync trial to game clock (up to 1h)</button><small>Planned until {new Date(s.poeTrial.scenario.to).toISOString().slice(0,16).replace("T"," ")} UTC · automatically extended · 10,000 flight record limit</small><button disabled={busy} onClick={()=>{if(confirm("Discard the isolated trial? Actual airline operations stay unchanged."))act({type:"discardAirlineTrial",confirmed:true});}}>Discard trial</button></>:<button disabled={busy||!s.airlineProfile.fleet?.length} onClick={()=>{if(confirm("Start an isolated test copy from the original purchased aircraft locations? Your actual airline is unchanged."))act({type:"startAirlineTrial",confirmed:true});}}>Start saved airline trial</button>}</section>}{s.airlineProfile&&<section><h3>Development budget</h3><label><input type="checkbox" checked={!!s.airlineProfile.unlimitedTestFunds} disabled={busy||!!poeRuntime} onChange={e=>act({type:"setUnlimitedTestFunds",enabled:e.target.checked})}/> Unlimited test funds</label><p>New test purchases do not deduct money. Original balance: {currency(s.airlineProfile.balance)}. Test-funded aircraft remain in your fleet when disabled. Unknown stand capacity is permitted for these test aircraft; known limits and mapped parking geometry still apply.</p></section>}<section><h3>Simulation controls</h3><TimeRateControl rate={s.timeRate??1} paused={s.paused} busy={busy} change={r=>act({type:"setTimeRate",rate:r})} onPause={()=>act({type:s.mode==="real"?"developer":s.paused?"resume":"pause"})}/><p>1× preserves the current simulation time. Returning to real time discards the test clock offset and may rewind operations; use 1× instead to continue testing.</p>{s.mode==="real"?<button className="primary" disabled={busy} onClick={()=>act({type:"developer"})}>Enable developer mode</button>:<><div className="buttons"><button disabled={busy} onClick={()=>act({type:s.paused?"resume":"pause"})}>{s.paused?"Resume":"Pause"}</button><button disabled={busy} onClick={()=>act({type:"advance",minutes:60})}>+1 hour</button><button disabled={busy} onClick={()=>act({type:"advance",minutes:1440})}>+1 day</button><button disabled={busy} onClick={()=>act({type:"advance",minutes:-60})}>−1 hour</button></div><label>Set UTC date and time<input type="datetime-local" value={utc} onChange={e=>setUtc(e.target.value)}/></label><button disabled={busy||!utc} onClick={()=>act({type:"setTime",time:Date.parse(utc+"Z")})}>Set UTC time</button><button disabled={busy} onClick={()=>act({type:"real"})}>Return to real time</button></>}</section><section><h3>Event log</h3>{s.logs.length===0?<p>No events yet.</p>:s.logs.map((l,i)=><div className="event" key={i}><strong>{l.type} {l.detail}</strong><small>{fmt(l.at,"UTC")} UTC · Sim: {fmt(l.gameAt,"UTC")}</small></div>)}</section></details></>}
 {tab==="Settings"&&<><section><h3>Workspace settings</h3><label>Airline name<input readOnly={!!s.airlineProfile} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label>Airport time zone<select value={zone} onChange={e=>setZone(e.target.value)}><optgroup label="Fixed UTC offsets">{FIXED_ZONES.map(z=><option key={z} value={z}>{z==="UTC"?"UTC+00:00 (UTC)":z}</option>)}</optgroup><optgroup label="Automatic airport time zones">{Array.from(new Set([...zones,...(!FIXED_ZONES.includes(s.airportZone)?[s.airportZone]:[])])).map(z=><option key={z} value={z}>{zoneOffset(now,z)} · {z.replaceAll("_"," ")}</option>)}</optgroup></select><small>Fixed offsets never change. Automatic airport zones follow local daylight saving rules.</small></label><button className="primary" disabled={busy||!name.trim()} onClick={()=>act({type:"settings",airlineName:name,airportZone:zone})}>Save settings</button></section>{founded&&<section><h3>Automatic operations</h3>{poeMode?<><p>{poeRuntime?"POE active · authoritative aircraft and flight state":"POE selected · prepare fleet and timetable"}</p><small>Live fleet purchases and future schedule changes supported; committed duties and airport/ground profiles protected. Frozen simulation weather; legacy dispatch disabled.</small><button onClick={()=>go("Flights")}>Open operations →</button>{!poeRuntime&&<button disabled={busy} onClick={()=>act({type:"selectPoeEngine",enabled:false,confirmed:true})}>Use legacy engine instead</button>}</>:<><small>{s.airlineProfile?.dispatch?"Active · flight assignments are saved locally":"Starts when an aircraft is acquired."}</small><details><summary>Dispatcher diagnostics</summary><small>Calculation engine: {simulationInfo.mode==="worker"?"Web Worker":simulationInfo.mode==="local"?"Compatibility mode (main thread)": "Initializing"}</small><small>Completed calculations: {simulationInfo.completed} · last: {simulationInfo.lastMs==null?"—":Math.round(simulationInfo.lastMs)+" ms"}</small>{simulationInfo.lastError&&<small role="alert">{simulationInfo.lastError}</small>}<p>Reset clears flight history and simulated positions, returns aircraft to delivery airports and starts again at the current simulation time when eligible. Purchases, schedules and images remain.</p><button disabled={busy||!s.airlineProfile?.dispatch} onClick={()=>{if(confirm("Reset operations history and aircraft positions?"))act({type:"resetDispatcher",confirmed:true});}}>Reset operations</button></details>{canSelectPoe(s.airlineProfile)&&!s.poeTrial?<button disabled={busy} onClick={()=>{if(confirm("Select the new POE engine before any flights operate? Set up your fleet and timetable, then start from Flights."))act({type:"selectPoeEngine",enabled:true,confirmed:true});}}>Use new POE engine</button>:<small>Existing operations require a future migration. POE can be selected before the first flight on a fresh airline.</small>}</>}</section>}<TestRecorderPanel recorder={testRecorder}/><section><h3>Performance</h3><details><summary>Performance diagnostics</summary><small>Simulation: {simulationInfo.mode} · checkpoint storage: {checkpointStorageMode()}</small><small>Map frame interval: 16–33 ms typical at 30–60 FPS. Game lag is simulated milliseconds.</small>{Object.entries(performanceDiagnostics()).map(([name,t]:[string,any])=><small key={name}>{name}: last {t.last} ms · p95 {t.p95} ms · max {t.max} ms ({t.samples} samples)</small>)}<small>Local rolling measurements. Open after reproducing a lag spike.</small></details></section><section><h3>Save & restore</h3><details><summary>Shared airport library</summary><small>{s.airportLibrary?.length||0} configured airports · independent of airline</small><button onClick={()=>{const blob=new Blob([JSON.stringify({format:"flightops-airports",schema:1,airports:s.airportLibrary||[]},null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="flightops-airports.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}}>Export airport profiles</button><input ref={airportFile} type="file" accept=".json,application/json" hidden onChange={async e=>{try{const f=e.target.files?.[0];if(!f)return;if(f.size>2000000)throw Error("Airport backup too large");const backup=JSON.parse(await f.text());if(confirm("Import new airports? Existing airport profiles will be kept."))await act({type:"importAirportLibrary",backup});}catch(err){setError(String(err));}finally{e.target.value="";}}}/><button disabled={busy} onClick={()=>airportFile.current?.click()}>Import airport profiles</button></details><p>Your save stays in this browser on this device. Export it before clearing website data, changing browsers or installing to the Home Screen. No cloud sync.</p><button onClick={saveBackup}>Download backup</button><input ref={file} type="file" accept=".json,application/json" hidden onChange={async e=>{try{const f=e.target.files?.[0];if(!f)return;if(f.size>50000000)throw Error("Backup exceeds 50 MB");const b=JSON.parse(await f.text());if(confirm("Replace current local save?"))await restoreLocal(b);}catch(err){setError(String(err));}finally{e.target.value="";}}}/><button disabled={busy} onClick={()=>file.current?.click()}>Restore backup</button><button disabled={busy} onClick={undoSave}>Recover previous snapshot</button><button onClick={async()=>{try{const ok=await navigator.storage?.persist?.();setNotice(ok?"Persistent storage granted":"Persistent storage not granted; keep external backups.");}catch(e){setError(String(e));}}}>Request persistent storage</button></section></>}
 </>}</>}
 </main>
 <MainNavigation founded={founded} page={tab} go={go} airportBack={airportBack} taxiBack={taxiShortcut?.back}/></div>}{mapOpen&&error&&<div className="map-app-error" role="alert">{error}<button onClick={()=>refresh(true)}>Retry</button></div>}{starting&&<div className="startup-screen branding-splash" role="status" aria-live="polite"><img className="startup-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"} alt="FlightOps" width="256" height="256"/><div className="startup-content"><p className="startup-version">v{appVersion}</p><div className="startup-track"><div style={{width:(steps.filter(x=>x.done).length/steps.length*100)+"%"}}/></div><p>{bootError?"Startup could not finish":startupLabel}</p><div className="startup-steps">{steps.map(x=><span key={x.label}>{x.done?"✓":"○"} {x.label}</span>)}</div>{bootError&&<><p role="alert">{bootError}</p><button onClick={()=>{if(!s)refresh(true);if(!airportInfo)setBootAttempt(x=>x+1);}}>Retry</button><button onClick={()=>location.reload()}>Reload</button><a href="./repair.html">Open independent recovery</a></>}</div></div>}</div>;
}
class ErrorBoundary extends React.Component<React.PropsWithChildren,{message:string}> {
 state={message:""};
 static getDerivedStateFromError(e:unknown){return {message:e instanceof Error?e.message:String(e)};}
 render(){if(this.state.message)return <main><section><img className="brand-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"} alt="FlightOps" width="72" height="72"/><h2>Application could not load</h2><p>Your local save has not been deleted.</p><p role="alert">{this.state.message}</p><button onClick={()=>location.reload()}>Reload app</button><a href="./repair.html">Open independent recovery</a></section></main>;return this.props.children;}
}
createRoot(document.getElementById("root")!).render(<ErrorBoundary><App/></ErrorBoundary>);
if(import.meta.env.PROD && !recoveryMode && "serviceWorker" in navigator){
 // Never reload the UI automatically while a save or startup is in progress.
 // The next explicit navigation receives the new release. Old hashed assets
 // remain available from the offline caches during the current session.
 const register=()=>navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(r=>r.update()).catch(e=>console.warn("Offline setup failed",e));
 if(document.readyState==="complete")register();else window.addEventListener("load",register,{once:true});
}
