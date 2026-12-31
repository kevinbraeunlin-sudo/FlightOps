import {createFlightHistoryArchive} from "./flightHistoryArchive.js";
import {usesAdmittedNative,readNativePackage} from "./nativePackageStore.js";
import RouteFinancePage from "./RouteFinancePage";
import {POE_LIVE_EDITS} from "./poeNetworkEdits.js";
import PoeOperationsPage from "./PoeOperationsPage";
import {canSelectPoe,poeOperationsView,poeViewAt} from "./poeOperations.js";
import {displayMotionClock} from "./dispatchPresentation.js";
import {operationsAuthority,automaticSyncDue,interruptForecastForSync} from "./operationsAuthority.js";
import React,{useEffect,useState,useRef,useMemo} from "react";
import {createRoot} from "react-dom/client";
import "./style.css";
import {archivedLegacySave,playerAction} from "./playerOperations.js";
import {refreshFlightEnvironment,flightEnvironment,environmentRevision,dispatchDataRevision,loadDeliveryInfrastructure,ensureLocalFlightEnvironment,prepareRouteAirport} from "./flightEnvironment.js";
import {dispatchView} from "./dispatcher.js";
import {requestSimulation,simulationDiagnostics} from "./simulationClient.js";
import {chooseReplaySlices} from "./adaptiveCheckpoint.js";
import {beginCatchup,committedCatchup,catchupProgress} from "./catchupProgress.js";
import CatchupStatus from "./CatchupStatus";
import {getAirline} from "./airlines.js";
import WorldMap,{type Camera} from "./WorldMap";
import type {MapPrefs,OSMView} from "./OnlineMap";
import {DEFAULT_OSM_VIEW,DEFAULT_MAP_PREFS} from "./osmMap.js";
import {DEFAULT_CAMERA} from "./mapCamera.js";
import {startupMapView,startupProfileKey} from "./startupMap.js";
import {MorePage} from "./ManagementPages";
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
import {AircraftCartProvider} from "./AircraftCart";
import AirportDetailsPage,{HomebasePage} from "./AirportDetailsPage";
import AirportSearch,{type Airport} from "./AirportSearch";
import {syncNetworkInfrastructure,resumeNetworkInfrastructure,subscribeNetworkStatus,setupHubAirportId} from "./networkInfrastructure.js";
import {preloadAirports,airportDetailsAsync} from "./airportClient.js";
import {homebaseSnapshot} from "./homebase.js";
import type {Homebase} from "./AirlineSetup";
import {airportView} from "./airportData.js";
import AirlineSetup,{type Draft,type Profile} from "./AirlineSetup";
import {currency,getDifficulty} from "./gameConfig.js";
import {gameTime} from "./clock.js";
import TimeRateControl from "./TimeRateControl";
import {FIXED_ZONES,formatZone,zoneOffset} from "./timezone.js";
import {loadState,commitPreparedAction,exportSave,restoreSave,recoverPrevious,exportRecoverySave} from "./storage.js";
import {commitAutomaticCheckpoint,checkpointStorageMode} from "./checkpointStorageClient.js";
import {checkpointStorageDiagnostics} from "./checkpointStorageTiming.js";
import {recordPerformance,performanceDiagnostics,automaticCheckpointDue} from "./performanceDiagnostics.js";
import {useTestRecorder,TestRecorderPanel} from "./TestRecorderPanel";
import {blockedDepartureReport} from "./blockedDepartureReport.js";
type State={poeMode?:boolean;poeOperations?:any;poeTrial?:any;airportLibrary?:Profile["airportPreferences"];airlineDraft?:Draft|null;airlineProfile?:Profile|null;version:string;revision:number;mode:"real"|"developer";timeRate?:number;paused:boolean;anchorGame:number;anchorReal:number;airportZone:string;airlineName:string;logs:{at:number;gameAt:number;type:string;detail:string}[]};
const fmt=formatZone;
const EMPTY_FORECAST:any[]=[];
const zones=["America/Mexico_City","America/Cancun","America/New_York","America/Los_Angeles","Europe/Berlin","Europe/London","Europe/Madrid","Asia/Tokyo","Asia/Dubai"];

function App(){
 const [s,setS]=useState<State|null>(null),[tab,setTab]=useState("Airline"),[error,setError]=useState(""),[busy,setBusy]=useState(false),[wall,setWall]=useState(Date.now()),[health,setHealth]=useState("Opening storage"),[name,setName]=useState(""),[zone,setZone]=useState("UTC"),[utc,setUtc]=useState(""),[notice,setNotice]=useState("");
 const [airportInfo,setAirportInfo]=useState<any>(null),[airportError,setAirportError]=useState(""),[bootAttempt,setBootAttempt]=useState(0),[mapReady,setMapReady]=useState(false);
 useEffect(()=>{let live=true;setAirportError("");preloadAirports().then(info=>{if(live)setAirportInfo(info);}).catch(e=>{if(live)setAirportError(String(e));});return()=>{live=false;};},[bootAttempt]);
 const [camera,setCamera]=useState<Camera>({...DEFAULT_CAMERA});
 const onlineView=useRef({...DEFAULT_OSM_VIEW});
 const [hubCandidateId,setHubCandidateId]=useState<number|null>(null);
 const [detailId,setDetailId]=useState<number|null>(null),[routeSeed,setRouteSeed]=useState<Homebase|null>(null),[routeOriginSeed,setRouteOriginSeed]=useState<Homebase|null>(null),[routeRequest,setRouteRequest]=useState(0),[startRoute,setStartRoute]=useState(false);
 const routeToken=useRef(0);
 const [airportBack,setAirportBack]=useState("Map");
 const [marketModel,setMarketModel]=useState<string|null>(null);
 const [jumpRequest,setJumpRequest]=useState<OSMView|null>(null);
 const [searchAirport,setSearchAirport]=useState<Airport|null>(null);
 const [prefs,setPrefs]=useState<MapPrefs>({...DEFAULT_MAP_PREFS,mode:navigator.onLine===false?"offline":"vector"} as MapPrefs);
 const initialized=useRef(false),pending=useRef(false),file=useRef<HTMLInputElement>(null),airportFile=useRef<HTMLInputElement>(null);
 const latestState=useRef<State|null>(null),syncInFlight=useRef<Promise<void>|null>(null);
 const autoWorking=useRef(false),retryAt=useRef(0),lastAutoStart=useRef(0);
 const replayObservation=useRef<{revision:number;slices:number;computeMs:number}|null>(null);
 const catchupTracker=useRef<ReturnType<typeof beginCatchup>>(null);
 const [simulationInfo,setSimulationInfo]=useState(simulationDiagnostics);
 const startupProfile=useRef<string|null>(null);
 function adopt(n:State,automatic=false){if(!automatic)catchupTracker.current=null;const p=n.airlineProfile,key=startupProfileKey(p);
 if(key!==startupProfile.current){startupProfile.current=key;if(p){const v=startupMapView([p.homebase],window.innerWidth,window.innerHeight);onlineView.current=v.online;setCamera(v.offline);setJumpRequest({...v.online});setSearchAirport(null);}}
 if(!n.airlineProfile&&n.airlineDraft?.step!=="homebase")setMapReady(false);if(!initialized.current){initialized.current=true;if(n.airlineProfile||n.airlineDraft?.step==="homebase")setTab("Map");}if(!n.airlineProfile)setTab(old=>permittedPage(old,{choosingHub:n.airlineDraft?.step==="homebase"}));setWall(Date.now());latestState.current=n;setS(n);setHealth("Local storage ready");}
 async function refresh(initial=false){try{const n=await loadState();if(pending.current||latestState.current&&n.revision<latestState.current.revision)return;if(latestState.current&&n.revision===latestState.current.revision){setWall(Date.now());return;}adopt(n);if(initial){setName(n.airlineName);setZone(n.airportZone);}setError("");}catch(e){setError(String(e));setHealth("Storage unavailable");}}
 
 useEffect(()=>{refresh(true);const tick=setInterval(()=>setWall(Date.now()),250);const onVisible=()=>{catchupTracker.current=null;if(document.visibilityState==="visible"){setWall(Date.now());if(!pending.current)refresh(true);}};document.addEventListener("visibilitychange",onVisible);return()=>{clearInterval(tick);document.removeEventListener("visibilitychange",onVisible);};},[]);
 async function act(a:{type:string;[key:string]:unknown},options?:{throwOnError?:boolean}){
  const silent=a.type==="syncDispatcher",fail=(e:unknown)=>{if(!silent)setError(String(e));if(options?.throwOnError)throw e;return false;};
  // A tap during an automatic checkpoint should not be discarded. Wait only
  // for that checkpoint, then use its latest committed revision.
  if(!silent&&pending.current&&syncInFlight.current)await syncInFlight.current;
  const current=latestState.current;
  if(!current)return fail(Error("Local save is not ready. Try again."));
  try{a=playerAction(current,a);}catch(e){return fail(e);}
  if(pending.current)return silent?false:fail(Error("Another save is in progress. Try again."));
  pending.current=true;let releaseSync:(()=>void)|undefined;
  if(silent)syncInFlight.current=new Promise<void>(resolve=>{releaseSync=resolve;});
  setBusy(true);if(!silent){setError("");setNotice("");}
  try{
   if(a.type==="selectDraftHomebase"||a.type==="foundPoeAirline"||a.type==="foundAirline"){const hub=a.type==="selectDraftHomebase"?a.homebase:current.airlineDraft?.homebase;if(!hub)throw Error("Choose your hub first");await readNativePackage(hub);}
   if((a.type==="purchaseAircraft"||a.type==="purchaseAircraftBatch"||a.type==="purchaseAircraftCart")&&a.deliveryStandIds!==undefined&&current.airlineProfile?.homebase){await loadDeliveryInfrastructure(current.airlineProfile.homebase,usesAdmittedNative(current.airlineProfile,current.poeOperations));setWeatherRevision(environmentRevision());}
   if(a.type==="startAirlineTrial"||a.type==="syncAirlineTrial"||a.type==="startPoeOperations"){const p=a.type==="syncAirlineTrial"?current.poeTrial?.scenario?.profile:current.airlineProfile;if(!p)throw Error("No airline trial profile");await ensureLocalFlightEnvironment(p,setWeatherRevision,current.poeTrial??current.poeOperations);}
   if(a.type==="saveGuidedWeek"||a.type==="saveSchedule"){
    const routeAction=a as any;
    const endpoints=a.type==="saveGuidedWeek"?[a.hub,a.spoke]:[routeAction.route?.origin,routeAction.route?.destination,routeAction.returnRoute?.origin,routeAction.returnRoute?.destination];
    const mapped=new Set((current.poeOperations?.scenario.mappedAirports||[]).map((x:any)=>x.id));
    for(const airport of new Map(endpoints.filter(Boolean).map((x:any)=>[x.id,x])).values())if(!mapped.has((airport as any).id))await prepareRouteAirport(airport,()=>{},usesAdmittedNative(current.airlineProfile,current.poeOperations));
    setWeatherRevision(environmentRevision());
   }
   if(current.poeOperations&&(POE_LIVE_EDITS.includes(a.type)||a.type==="requestGroundTow")){const p=current.airlineProfile!;await ensureLocalFlightEnvironment({...p,runtimeAirports:[...current.poeOperations.scenario.mappedAirports,...[a.route,a.returnRoute,...(a.type==="saveGuidedWeek"?[{origin:a.hub,destination:a.spoke}]:[])].filter(Boolean).flatMap(r=>[r.origin,r.destination])]},setWeatherRevision,current.poeOperations);}
   const at=Date.now(),next=await requestSimulation({type:"action",state:current,action:a,wall:at,player:true},flightEnvironment(at,a.type==="syncAirlineTrial"?current.poeTrial?.scenario?.profile:current.airlineProfile,current.poeTrial??current.poeOperations),{key:"manual-action",priority:100});
   const n=await commitPreparedAction(next,current.revision,a.type);adopt(n);setSimulationInfo(simulationDiagnostics());
   if(a.type==="configureGame"||a.type==="setupBack"&&n.airlineDraft?.step==="homebase"){setMapReady(false);setTab("Map");}
   if(a.type==="selectDraftHomebase"||a.type==="setupBack"&&n.airlineDraft?.step!=="homebase")setTab("Airline");
   if(a.type==="foundAirline"||a.type==="foundPoeAirline"){setMapReady(false);setAirportBack("Map");setDetailId(n.airlineProfile?.homebase?.id??null);setTab(n.airlineProfile?.homebase?"Airport":"Map");}
   if(a.type==="newGame"){setHubCandidateId(null);routeToken.current++;setMarketModel(null);setAirportBack("Map");setMapReady(false);setCamera({...DEFAULT_CAMERA});onlineView.current={...DEFAULT_OSM_VIEW};setJumpRequest(null);setSearchAirport(null);setDetailId(null);setTab("Airline");}
   if(!silent){setName(n.airlineName);setZone(n.airportZone);setNotice("Saved on this device");}return true;
  }catch(e){setSimulationInfo(simulationDiagnostics());setError(String(e));if(options?.throwOnError)throw e;return false;}
  finally{pending.current=false;setBusy(false);if(silent){syncInFlight.current=null;releaseSync?.();}}
 }
 async function restoreLocal(b:unknown){if(!s||pending.current)return;pending.current=true;setBusy(true);try{const n=await restoreSave(b,s.revision);adopt(n);setName(n.airlineName);setZone(n.airportZone);setNotice("Backup restored");setError("");}catch(e){setError(String(e));}finally{pending.current=false;setBusy(false);}}
 async function undoSave(){if(!s||pending.current||!confirm("Restore the previous local snapshot?"))return;pending.current=true;setBusy(true);try{const n=await recoverPrevious(s.revision);adopt(n);setName(n.airlineName);setZone(n.airportZone);setNotice("Previous snapshot restored");setError("");}catch(e){setError(String(e));}finally{pending.current=false;setBusy(false);}}
 async function saveBackup(){try{const b=await exportSave();const blob=new Blob([JSON.stringify(b,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="flightops-save-v0.0.6c.39.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);setNotice("Backup requested");}catch(e){setError(String(e));}}
 useEffect(()=>{window.scrollTo(0,0);},[tab]);
 const now=s?gameTime(s,wall):wall;
 // POE owns all live flight assignments.
 const [weatherRevision,setWeatherRevision]=useState(0),[nativeRevision,setNativeRevision]=useState(0);
 useEffect(()=>subscribeNetworkStatus(()=>setNativeRevision(n=>n+1)),[]);
 const weatherBusy=useRef(false);
 const airportsForWeather=useMemo(()=>{const p=s?.airlineProfile;return p?[p.homebase,...(p.fleet||[]).map(a=>a.location),...(p.routes||[]).filter(r=>r.enabled).flatMap(r=>[r.origin,r.destination])]:[];},[s?.airlineProfile?.homebase,s?.airlineProfile?.routes,s?.airlineProfile?.fleet]);
 useEffect(()=>{if(archivedLegacySave(s)||!airportInfo||weatherBusy.current||!airportsForWeather.length)return;weatherBusy.current=true;void refreshFlightEnvironment(airportsForWeather,setWeatherRevision).finally(()=>{weatherBusy.current=false;setWeatherRevision(environmentRevision());});},[airportInfo,airportsForWeather,Math.floor(wall/60000)]);
 // The saved checkpoint is the only authoritative view. Never run the dispatcher from render.
 const authority=useMemo(()=>operationsAuthority(s),[s]);
 const {legacyCheckpoint:checkpoint,poeSelected:poeMode,poeRuntime}=authority;
 const second=Math.floor(now/1000)*1000;
 const boardForecast=EMPTY_FORECAST;
 const archived=archivedLegacySave(s);
 // Only committed POE checkpoints alter physical markers, records and stands.
 const poeSnapshot=useMemo(()=>poeRuntime?poeOperationsView(poeRuntime,poeRuntime.lifecycle.cursor):null,[poeRuntime]);
 const dispatch=useMemo(()=>{if(!s?.airlineProfile||archived)return null;if(poeSnapshot)return poeViewAt(poeSnapshot,second);if(!checkpoint)return poeOperationsView(null,second);const view=dispatchView(s.airlineProfile,checkpoint.cursor,checkpoint,[],getAirline(s.airlineProfile.airlineIcao)?.iata||s.airlineProfile.airlineIcao);return {...view,groundTraffic:null};},[s?.airlineProfile,checkpoint,archived,poeSnapshot,second]);
 const testRecorder=useTestRecorder(s,dispatch,now,wall,error,appVersion);
 const standCodeKey=JSON.stringify((s?.airlineProfile?.airportPreferences||[]).map(p=>[p.airportId,p.standCodes||[]]));
 const standCatalogs=useMemo(()=>flightEnvironment(wall,s?.airlineProfile,poeRuntime).stands,[weatherRevision,nativeRevision,standCodeKey,poeRuntime?.scenario.nativeSourceMode,s?.airlineProfile?.createdAt]);
 // Automatic calculations do not lock the UI. A manual edit can supersede an
 // in-flight result; the revision lease is checked again inside IndexedDB.
 useEffect(()=>{
  const current=latestState.current,p=current?.airlineProfile,at=Date.now();
  if(!current||!p||!airportInfo||pending.current||autoWorking.current||at<retryAt.current)return;
  const active=operationsAuthority(current),target=gameTime(current,at),poe=active.poeRuntime;
  if(active.kind!=="poe"||!automaticSyncDue(active,target,current.paused))return;
  if(!automaticCheckpointDue(lastAutoStart.current,at))return;
  lastAutoStart.current=at;autoWorking.current=true;const started=performance.now();
  const observation=beginCatchup(catchupTracker.current,{revision:current.revision,cursor:active.cursor,target,wall:started});catchupTracker.current=observation;
  (async()=>{
   const environmentStarted=performance.now();
   await ensureLocalFlightEnvironment(poe?{...p,runtimeAirports:poe.scenario.mappedAirports}:p,setWeatherRevision,poe);
   recordPerformance("sync-environment-ready",performance.now()-environmentStarted);
   if(pending.current||latestState.current!==current)return;
   const replayWall=Date.now(),environment=flightEnvironment(replayWall,p,poe),dataRevision=dispatchDataRevision();
   const workerStarted=performance.now(),replayTarget=gameTime(current,replayWall);
   const adaptiveReplay=chooseReplaySlices({lagMs:replayTarget-active.cursor,mode:simulationDiagnostics().mode,revision:current.revision,previous:replayObservation.current});
   const next=await requestSimulation({type:"action",state:current,action:{type:"syncDispatcher"},wall:replayWall,player:true,adaptiveReplay},environment,{key:"automatic-sync",priority:80,interruptForecast:interruptForecastForSync(active,gameTime(current,replayWall))});
   recordPerformance("simulation-roundtrip",performance.now()-workerStarted);
   const diagnostics=simulationDiagnostics();
   recordPerformance("simulation-compute",diagnostics.lastMs);
   if(pending.current||latestState.current!==current||dispatchDataRevision()!==dataRevision)return;
   pending.current=true;let release:()=>void=()=>{};
   syncInFlight.current=new Promise<void>(resolve=>{release=resolve;});
   try{const saved=await commitAutomaticCheckpoint(next,current.revision);if(catchupTracker.current===observation)catchupTracker.current=committedCatchup(observation,{revision:saved.revision,cursor:operationsAuthority(saved).cursor,target:gameTime(saved,Date.now()),wall:performance.now()});adopt(saved,true);retryAt.current=0;setError(old=>old.startsWith("Dispatcher: ")?"" : old);const cursor=operationsAuthority(saved).cursor;if(Number.isFinite(cursor)){recordPerformance("game-lag",Math.max(0,gameTime(saved,Date.now())-cursor));recordPerformance("checkpoint-simulated-ms",cursor-active.cursor);const slices=diagnostics.lastCheckpointCounts["poe-replay-slices"];replayObservation.current=Number.isSafeInteger(slices)&&Number.isFinite(diagnostics.lastMs)?{revision:saved.revision,slices,computeMs:diagnostics.lastMs}:null;}}
   finally{pending.current=false;syncInFlight.current=null;release();}
  })().catch(async e=>{replayObservation.current=null;catchupTracker.current=null;retryAt.current=Date.now()+5000;if(latestState.current===current){await refresh();if(latestState.current===current)setError("Dispatcher: "+String(e));}}).finally(()=>{recordPerformance("sync-total",performance.now()-started);autoWorking.current=false;setSimulationInfo(simulationDiagnostics());});
 },[wall,s?.revision,weatherRevision,airportInfo]);
 const syncProgress=authority.kind==="poe"?catchupProgress({tracker:catchupTracker.current,revision:s?.revision,cursor:authority.cursor,target:now,wall:performance.now(),working:autoWorking.current,retryMs:Math.max(0,retryAt.current-wall),failed:error.startsWith("Dispatcher: ")}):null;
 const founded=!!s?.airlineProfile,choosingHub=!founded&&s?.airlineDraft?.step==="homebase",mapOpen=!archived&&(founded||choosingHub)&&tab==="Map";
 useEffect(()=>{if(!mapOpen)return;let frame=0,previous:number|null=null;const tick=(t:number)=>{if(document.visibilityState==="visible"){if(previous!=null)recordPerformance("frame-gap",t-previous);previous=t;}else previous=null;frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);},[mapOpen]);
 const draftMapProfile=useMemo(()=>{const d=s?.airlineDraft;if(d?.step!=="homebase")return null;const capital=getDifficulty(d.difficulty)?.capital??null;return {...d,homebase:null,createdAt:0,startingCapital:capital,balance:capital,fleet:[],routes:[],airportPreferences:s?.airportLibrary||[]} as Profile;},[s?.airlineDraft,s?.airportLibrary]);
 const mapProfile=s?.airlineProfile||draftMapProfile;
 const setupHubId=founded?null:setupHubAirportId(s?.airlineDraft,hubCandidateId);
 useEffect(()=>{if(founded||!(s?.airlineDraft?.step==="homebase"||s?.airlineDraft?.step==="review"))setHubCandidateId(null);},[founded,s?.airlineDraft?.step]);
 const networkBase=s?.airlineProfile?.homebase||null;
 useEffect(()=>{if(!s||archivedLegacySave(s)){syncNetworkInfrastructure(null);return;}if(!airportInfo)return;syncNetworkInfrastructure(networkBase,s.airlineProfile?.routes||[],s.airlineProfile?.openedRoutes||[],setupHubId);},[airportInfo,setupHubId,s?.poeMode,s?.airlineProfile?.homebase?.id,networkBase?.lat,networkBase?.lng,s?.airlineProfile?.createdAt,s?.airlineProfile?.routes,s?.airlineProfile?.openedRoutes]);
 useEffect(()=>{const resume=()=>resumeNetworkInfrastructure();window.addEventListener("online",resume);document.addEventListener("visibilitychange",resume);return()=>{window.removeEventListener("online",resume);document.removeEventListener("visibilitychange",resume);};},[]);
 const starting=!s||!airportInfo||(mapOpen&&!mapReady);
 const steps=[{label:"Local save",done:!!s},{label:"Airport database",done:!!airportInfo},{label:"Map",done:!!s&&(!founded||mapReady)}];
 const bootError=airportError||(!s?error:"");
 const startupLabel=!s?"Opening local save…":!airportInfo?"Preparing airport database…":"Preparing world map…";
 const go=(id:string)=>{const target=permittedPage(id,{founded,choosingHub});
  // Even reselecting Market exits its child detail/order. Navigation is never an order action.
  setMarketModel(null);if(target===tab){if(target==="Market")window.scrollTo(0,0);return;}routeToken.current++;setNotice("");setRouteSeed(null);setRouteOriginSeed(null);setStartRoute(false);setTab(target);};
 useEffect(()=>{window.scrollTo(0,0);},[tab]);
 const createRoute=async(airport?:Airport,origin?:Airport)=>{if(!s?.airlineProfile?.homebase){go("Homebase");return;}const token=++routeToken.current;setError("");try{const snapshot=async(a:Airport)=>{const d=await airportDetailsAsync(a.id);if(!d?.zone)throw Error("Airport time zone is unavailable");return homebaseSnapshot(d.airport,d.zone);};const from=origin?await snapshot(origin):s.airlineProfile.homebase;const seed=airport&&airport.id!==from.id?await snapshot(airport):null;if(token!==routeToken.current)return;setRouteOriginSeed(from);setRouteSeed(seed);setStartRoute(true);setRouteRequest(x=>x+1);setTab("Routes");}catch(e){if(token===routeToken.current)setError(String(e));}};
 const [airportDirection,setAirportDirection]=useState<"arrival"|"departure"|undefined>(undefined);
 const openAirport=(id:number,direction?:"arrival"|"departure")=>{if(choosingHub)setHubCandidateId(id);if(tab!=="Airport")setAirportBack(airportReturnPage(tab,{founded,choosingHub}));setAirportDirection(direction);setDetailId(id);go("Airport");};
 const jump=(airport:Airport)=>{if(choosingHub)setHubCandidateId(airport.id);const v=airportView(airport);if(!v)return;onlineView.current=v;setSearchAirport({...airport});setJumpRequest({...v});if(navigator.onLine!==false&&prefs.mode==="offline")setPrefs(old=>({...old,mode:"vector"}));setCamera({x:(v.lng+180)/360*1000,y:(90-v.lat)/180*500,zoom:16});go("Map");};
 if(s&&archived)return <div className="management-shell"><main><section><h2>Archived airline</h2><p>FlightOps now runs exclusively on POE. This older airline is preserved without advancing its flights or changing aircraft positions.</p><div className="split"><div><small>Airline</small><strong>{s.airlineName}</strong></div><div><small>Aircraft</small><strong>{s.airlineProfile?.fleet?.length||0}</strong></div></div>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}<button onClick={saveBackup}>Download backup</button>{s.poeTrial&&<button disabled={busy} onClick={()=>{if(confirm("Discard isolated trial? The airline remains unchanged."))act({type:"discardAirlineTrial",confirmed:true});}}>Discard isolated trial</button>}{canSelectPoe(s.airlineProfile)&&!s.poeTrial?<button className="primary" disabled={busy} onClick={()=>{if(confirm("Switch this eligible airline to POE? Fleet, routes and parking remain saved."))act({type:"selectPoeEngine",enabled:true,confirmed:true});}}>Switch to POE</button>:<p>{s.poeTrial?"Discard the isolated trial before switching an eligible airline.":"This airline has legacy operational history and needs a verified migration. Keep the backup."}</p>}<input ref={file} type="file" accept=".json,application/json" hidden onChange={async e=>{try{const f=e.target.files?.[0];if(!f)return;if(f.size>50000000)throw Error("Backup exceeds 50 MB");const b=JSON.parse(await f.text());if(confirm("Replace current local save?"))await restoreLocal(b);}catch(err){setError(String(err));}finally{e.target.value="";}}}/><button disabled={busy} onClick={()=>file.current?.click()}>Restore another backup</button><button disabled={busy} onClick={undoSave}>Recover previous snapshot</button><button disabled={busy} onClick={()=>{if(confirm("Start a new airline? Export the archived airline first. This replaces the active local save."))act({type:"newGame",confirmed:true});}}>Start a new airline</button></section></main></div>;
 return <div className={mapOpen?"full-map-shell":founded?"management-shell":"setup-shell"}>{mapProfile&&s&&<div className={"persistent-map "+(!mapOpen?"map-covered":"")} aria-hidden={!mapOpen||starting} inert={!mapOpen||starting}><WorldMap catchup={syncProgress} choosingHub={choosingHub} setupHubId={setupHubId} onHubCandidate={setHubCandidateId} standCatalogs={standCatalogs} nativeGround={usesAdmittedNative(s.airlineProfile,poeRuntime)} gateState={dispatch?.gateState} tails={dispatch?.tails||[]} towMode={authority.canTow} assignStand={async (airportId,aircraftId,standId)=>act({type:"requestGroundTow",airportId,aircraftId,standId,confirmed:true})} onCreateRoute={createRoute} onAirportDetails={a=>openAirport(a.id)} searchAirport={searchAirport} onStartupReady={()=>setMapReady(true)} visible={mapOpen} jumpRequest={jumpRequest} prefs={prefs} setPrefs={setPrefs} go={go} onlineView={onlineView} camera={camera} setCamera={setCamera} profile={mapProfile} aircraft={dispatch?.markers||[]} motionClock={{...(poeRuntime?{at:poeRuntime.lifecycle.cursor,wall,rate:s.timeRate??1,running:false,catchingUp:now-poeRuntime.lifecycle.cursor>=60000}:displayMotionClock(checkpoint?.cursor,now,wall,s.timeRate??1,s.paused)),airRunning:!!poeRuntime&&!s.paused&&!dispatch?.rewound&&!dispatch?.catchingUp,towRunning:!s.paused&&!dispatch?.rewound&&!dispatch?.catchingUp&&!!dispatch?.markers?.some(a=>a.towMotion),epoch:[s.airlineProfile?.createdAt,s.airlineProfile?.dispatch?.startedAt,s.mode,s.anchorGame,s.anchorReal,s.paused,s.timeRate??1].join(':')}} name={choosingHub?getAirline(mapProfile.airlineIcao)?.name||s.airlineName:s.airlineName} now={now} paused={s.paused} timeRate={s.timeRate??1} timeBusy={busy} changeRate={r=>act({type:"setTimeRate",rate:r})} togglePause={()=>act({type:s.mode==="real"?"developer":s.paused?"resume":"pause"})}/></div>}{!mapOpen&&<div inert={starting} aria-hidden={starting}><header className="compact-header"><div className="brand"><img className="brand-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"} alt="FlightOps" width="72" height="72"/></div>{founded&&s?.airlineProfile&&<button className="header-balance" onClick={()=>go("Finance")}>{currency(s.airlineProfile.unlimitedTestFunds?null:s.airlineProfile.balance)}</button>}<span className="version">v{appVersion}</span></header>
 <main>{!mapOpen&&<div className={"top"+(founded&&workspaceTabs(tab).length?" workspace-title-compact":"")}><h1 className={founded&&workspaceTabs(tab).length?"visually-hidden":undefined}>{pageTitle(tab)}</h1>{health!=="Local storage ready"&&<span className="status">{health}</span>}</div>}
 {!starting&&<CatchupStatus progress={syncProgress}/>}
 {error&&<div role="alert" className="error">{error} <button onClick={()=>{refresh(true);}}>Retry</button></div>}
 {founded&&<WorkspaceNavigation page={tab} go={go}/>}
 {founded&&tab!=="More"&&mainWorkspace(tab,{airportBack})==="More"&&tab!=="Airport"&&tab!=="Taxi planner"&&<button className="workspace-back" onClick={()=>go("More")}>← More</button>}
 {!founded&&["Settings","Developer","Overview"].includes(tab)&&<button className="workspace-back" onClick={()=>go("Airline")}>← Airline setup</button>}
 {tab==="Search"&&<button className="workspace-back" onClick={()=>go("Map")}>← Map</button>}
 {notice&&!mapOpen&&<div role="status" className="workspace-save-notice"><small>{notice}</small><button aria-label="Dismiss save notice" onClick={()=>setNotice("")}>×</button></div>}
 {!s?<section>Opening local database…</section>:<>
 {tab==="More"&&founded?<MorePage go={go}/>:tab==="Ground Movements"&&founded&&s.airlineProfile?<GroundMovementsPage runtime={poeRuntime} profile={s.airlineProfile} stands={standCatalogs} busy={busy} now={now} act={act} go={go} jump={jump}/>:tab==="Airport data"&&founded?<AirportDataStatus total={airportInfo?.count||0} admitted={airportInfo?.admittedCount||0} onInspect={id=>openAirport(id)}/>:tab==="Market"&&founded&&s.airlineProfile?<AircraftCatalog selected={marketModel} onSelect={id=>{setMarketModel(id);window.scrollTo(0,0);}} profile={poeRuntime?{...s.airlineProfile,dispatch:{gateState:dispatch?.gateState}} as Profile:s.airlineProfile} busy={busy} act={act} go={go}/>:tab==="Fleet"&&founded&&s.airlineProfile?<FleetPage locked={!!poeRuntime} poe={poeMode} now={now} forecast={boardForecast} dispatch={poeMode&&!poeRuntime?poeOperationsView(null,now):dispatch} profile={s.airlineProfile} busy={busy} act={act} go={go} openAirport={openAirport}/>:tab==="Search"&&(founded||choosingHub)?<AirportSearch jump={jump} info={airportInfo}/>:tab==="Airport"&&(founded||choosingHub)&&detailId!==null?<AirportDetailsPage nativeMode={usesAdmittedNative(s.airlineProfile,poeRuntime)} initialDirection={airportDirection} locked={!!poeRuntime} choosingHub={choosingHub} onContinue={()=>go("Market")} key={detailId+":"+(airportDirection??"overview")} id={detailId} profile={s.airlineProfile||null} homebase={s.airlineProfile?.homebase||null} now={now} busy={busy} act={act} jump={jump} onBack={()=>go(airportReturnPage(airportBack,{founded,choosingHub}))}/>:tab==="Aircraft types"&&founded&&s.airlineProfile?<GroundOperationsPage locked={!!poeRuntime} profile={s.airlineProfile} busy={busy} act={act} go={go}/>:tab==="Routes"&&founded&&s.airlineProfile?<SchedulePage view={dispatch} forecast={boardForecast} runtime={poeRuntime} key={tab+":"+routeRequest} startCreate={startRoute} initialDestination={routeSeed} initialOrigin={routeOriginSeed} profile={s.airlineProfile} now={now} busy={busy} act={act} go={go}/>:tab==="Network"&&founded&&s.airlineProfile?<NetworkPage profile={s.airlineProfile} go={go} openAirport={openAirport}/>:tab==="Homebase"&&founded?<HomebasePage homebase={s.airlineProfile?.homebase||null} onSearch={()=>go("Search")} onDetails={openAirport}/>:["Flights","Operations"].includes(tab)&&founded&&poeMode?<PoeOperationsPage profile={s.airlineProfile!} view={poeRuntime?dispatch:poeOperationsView(null,now)} now={now} busy={busy} act={act} go={go} paused={s.paused} rate={s.timeRate??1} togglePause={()=>act({type:s.mode==="real"?"developer":s.paused?"resume":"pause"})}/>:tab==="Finance"&&founded&&s.airlineProfile?<RouteFinancePage profile={s.airlineProfile} runtime={poeRuntime} poeSelected={poeMode} go={go}/>:tab==="Airline"?<AirlineSetup draft={s.airlineDraft||null} profile={s.airlineProfile||null} busy={busy} act={act} onOverview={()=>setTab("Map")} onChooseHub={()=>go("Map")} onInspectHub={openAirport} onSaveRestore={()=>go("Settings")} onHomebase={()=>go("Homebase")}/>:<>{tab!=="Settings"&&<section className="clock"><p className="eyebrow">SIMULATION CLOCK · {s.mode.toUpperCase()}</p><h2>{fmt(now,"UTC","time")} <span>UTC</span></h2><p>{fmt(now,"UTC","date")}</p><div className="split"><div><small>Airport local time</small><strong>{fmt(now,s.airportZone)}</strong><small>{zoneOffset(now,s.airportZone)}</small></div><div><small>Simulation</small><strong>{s.paused?"Paused":"Running"}</strong></div></div></section>}
 {tab==="Overview"&&<section><h3>Local save</h3><div className="split"><div><small>Save revision</small><strong>{s.revision}</strong></div><div><small>Storage</small><strong>{health}</strong></div></div><button onClick={()=>go("Settings")}>Save &amp; restore →</button></section>}
 {tab==="Developer"&&<><details open><summary>Simulation &amp; diagnostics</summary><section><h3>Departure diagnostic</h3><button onClick={()=>{const current=latestState.current;if(!current)return;const at=Date.now(),report=blockedDepartureReport(current,flightEnvironment(at,current.airlineProfile,current.poeOperations),at);if(!report){setError("No blocked pre-departure aircraft in the current checkpoint");return;}const url=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="flightops-blocked-departure-"+current.revision+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}}>Download blocked departure diagnostic</button><small>Read-only diagnostic of the actual committed departure and local airport data.</small></section><section><h3>Performance</h3><details><summary>Performance diagnostics</summary><small>Simulation: {simulationInfo.mode} · checkpoint storage: {checkpointStorageMode()}</small><div><small>Map frame interval: 16–33 ms typical at 30–60 FPS. Game lag is simulated milliseconds.</small></div><div><small>Movement breakdown v1 · last completed automatic worker job</small></div>{Object.entries(simulationInfo.lastCheckpointCounts??{}).map(([name,n])=><div key={name}><small>{name}: {String(n)}</small></div>)}{Object.entries(performanceDiagnostics()).map(([name,t]:[string,any])=><div key={name}><small>{name}: last {t.last} ms · p95 {t.p95} ms · max {t.max} ms ({t.samples} samples)</small></div>)}<div><small>Local rolling measurements. Phase and detail timers are nested, not additive. Movement includes lifecycle copy; roundtrip includes compute and transport. Storage startup includes module load and scheduling, not just initialization code. Request transit includes synchronous post, worker delivery and decoding; reply transit includes encoding and delivery. The export pairs timings for the last and slowest storage attempts.</small></div><button onClick={()=>{const current=latestState.current;if(!current)return;const at=Date.now(),runtime=current.poeOperations,report={format:"flightops-performance",schema:1,movementBreakdown:1,version:appVersion,exportedAt:new Date(at).toISOString(),userAgent:navigator.userAgent,revision:current.revision,lagMs:runtime?Math.max(0,gameTime(current,at)-runtime.lifecycle.cursor):null,aircraft:current.airlineProfile?.fleet.length??0,records:Object.keys(runtime?.lifecycle.records??{}).length,archiveEligibleRecords:runtime?createFlightHistoryArchive(runtime.lifecycle).archivedCount:0,airports:runtime?.scenario.mappedAirports.length??0,simulation:simulationDiagnostics(),storage:checkpointStorageMode(),storageCheckpoints:checkpointStorageDiagnostics(),timings:performanceDiagnostics()};const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="flightops-performance-"+current.revision+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}}>Export performance diagnostics</button></details></section>{s.airlineProfile?.unlimitedTestFunds&& !poeRuntime&&<section><h3>Existing budget setting</h3><small>Your previous save used unlimited test funding. Existing purchases and balance are retained.</small><button disabled={busy} onClick={()=>act({type:"setUnlimitedTestFunds",enabled:false})}>Return to normal budget</button></section>}<section><h3>Simulation controls</h3><TimeRateControl rate={s.timeRate??1} paused={s.paused} busy={busy} change={r=>act({type:"setTimeRate",rate:r})} onPause={()=>act({type:s.mode==="real"?"developer":s.paused?"resume":"pause"})}/><p>1× preserves the current simulation time. Returning to real time discards the simulation clock offset and may rewind operations; use 1× instead to continue playing.</p>{s.mode==="real"?<button className="primary" disabled={busy} onClick={()=>act({type:"developer"})}>Enable developer mode</button>:<><div className="buttons"><button disabled={busy} onClick={()=>act({type:"advance",minutes:60})}>+1 hour</button><button disabled={busy} onClick={()=>act({type:"advance",minutes:1440})}>+1 day</button><button disabled={busy} onClick={()=>act({type:"advance",minutes:-60})}>−1 hour</button></div><label>Set UTC date and time<input type="datetime-local" value={utc} onChange={e=>setUtc(e.target.value)}/></label><button disabled={busy||!utc} onClick={()=>act({type:"setTime",time:Date.parse(utc+"Z")})}>Set UTC time</button><button disabled={busy} onClick={()=>act({type:"real"})}>Return to real time</button></>}</section><section><h3>Event log</h3>{s.logs.length===0?<p>No events yet.</p>:s.logs.map((l,i)=><div className="event" key={i}><strong>{l.type} {l.detail}</strong><small>{fmt(l.at,"UTC")} UTC · Sim: {fmt(l.gameAt,"UTC")}</small></div>)}</section></details></>}
 {tab==="Settings"&&<><section><h3>General</h3>{!founded&&<label>Airline name<input maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>}<label>Display time zone<select value={zone} onChange={e=>setZone(e.target.value)}><optgroup label="Fixed UTC offsets">{FIXED_ZONES.map(z=><option key={z} value={z}>{z==="UTC"?"UTC+00:00 (UTC)":z}</option>)}</optgroup><optgroup label="Automatic airport time zones">{Array.from(new Set([...zones,...(!FIXED_ZONES.includes(s.airportZone)?[s.airportZone]:[])])).map(z=><option key={z} value={z}>{zoneOffset(now,z)} · {z.replaceAll("_"," ")}</option>)}</optgroup></select><small>Fixed offsets or local daylight saving time.</small></label><button className="primary" disabled={busy||!name.trim()} onClick={()=>act({type:"settings",airlineName:name,airportZone:zone})}>Save settings</button></section><section><h3>Save & restore</h3><details><summary>Shared airport library</summary><small>{s.airportLibrary?.length||0} configured airports · independent of airline</small><button onClick={()=>{const blob=new Blob([JSON.stringify({format:"flightops-airports",schema:1,airports:s.airportLibrary||[]},null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="flightops-airports.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}}>Export airport profiles</button><input ref={airportFile} type="file" accept=".json,application/json" hidden onChange={async e=>{try{const f=e.target.files?.[0];if(!f)return;if(f.size>2000000)throw Error("Airport backup too large");const backup=JSON.parse(await f.text());if(confirm("Import new airports? Existing airport profiles will be kept."))await act({type:"importAirportLibrary",backup});}catch(err){setError(String(err));}finally{e.target.value="";}}}/><button disabled={busy} onClick={()=>airportFile.current?.click()}>Import airport profiles</button></details><p>Your save stays in this browser on this device. Export it before clearing website data, changing browsers or installing to the Home Screen. No cloud sync.</p><button onClick={saveBackup}>Download backup</button><input ref={file} type="file" accept=".json,application/json" hidden onChange={async e=>{try{const f=e.target.files?.[0];if(!f)return;if(f.size>50000000)throw Error("Backup exceeds 50 MB");const b=JSON.parse(await f.text());if(confirm("Replace current local save?"))await restoreLocal(b);}catch(err){setError(String(err));}finally{e.target.value="";}}}/><button disabled={busy} onClick={()=>file.current?.click()}>Restore backup</button><details><summary>Storage &amp; recovery</summary><small>Save revision {s.revision} · {health}</small><button onClick={()=>refresh(true)}>Reload local save</button><button disabled={busy} onClick={undoSave}>Recover previous snapshot</button><button onClick={async()=>{try{const ok=await navigator.storage?.persist?.();setNotice(ok?"Persistent storage granted":"Persistent storage not granted; keep external backups.");}catch(e){setError(String(e));}}}>Request persistent storage</button></details></section>{founded&&<TestRecorderPanel recorder={testRecorder}/>}<section><button onClick={()=>go("Developer")}>Simulation &amp; diagnostics →</button></section></>}
 </>}</>}
 </main>
 <MainNavigation founded={founded} page={tab} go={go} airportBack={airportBack}/></div>}{mapOpen&&error&&<div className="map-app-error" role="alert">{error}<button onClick={()=>refresh(true)}>Retry</button></div>}{starting&&<div className="startup-screen branding-splash" role="status" aria-live="polite"><img className="startup-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"} alt="FlightOps" width="256" height="256"/><div className="startup-content"><p className="startup-version">v{appVersion}</p><div className="startup-track"><div style={{width:(steps.filter(x=>x.done).length/steps.length*100)+"%"}}/></div><p>{bootError?"Startup could not finish":startupLabel}</p><div className="startup-steps">{steps.map(x=><span key={x.label}>{x.done?"✓":"○"} {x.label}</span>)}</div>{bootError&&<><p role="alert">{bootError}</p><button onClick={()=>{if(!s)refresh(true);if(!airportInfo)setBootAttempt(x=>x+1);}}>Retry</button><button onClick={()=>location.reload()}>Reload</button><button onClick={async()=>{try{const backup=await exportRecoverySave(),url=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="flightops-recovery.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}catch(e){setError(String(e));}}}>Download recovery backup</button></>}</div></div>}</div>;
}
class ErrorBoundary extends React.Component<React.PropsWithChildren,{message:string}> {
 state={message:""};
 static getDerivedStateFromError(e:unknown){return {message:e instanceof Error?e.message:String(e)};}
 render(){if(this.state.message)return <main><section><img className="brand-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"} alt="FlightOps" width="72" height="72"/><h2>Application could not load</h2><p>Your local save has not been deleted.</p><p role="alert">{this.state.message}</p><button onClick={()=>location.reload()}>Reload app</button></section></main>;return this.props.children;}
}
createRoot(document.getElementById("root")!).render(<ErrorBoundary><AircraftCartProvider><App/></AircraftCartProvider></ErrorBoundary>);
if(import.meta.env.PROD && "serviceWorker" in navigator){
 const hadController=!!navigator.serviceWorker.controller;let reloading=false;
 navigator.serviceWorker.addEventListener("controllerchange",()=>{if(hadController&&!reloading){reloading=true;location.reload();}});
 const register=()=>navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(r=>r.update()).catch(e=>console.warn("Offline setup failed",e));
 if(document.readyState==="complete")register();else window.addEventListener("load",register,{once:true});
}
