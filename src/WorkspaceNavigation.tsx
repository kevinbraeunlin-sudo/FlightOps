import React from "react";
import {PRIMARY_NAV,mainWorkspace,workspaceTabs,canonicalPage} from "./workspaceNavigation.js";
export function MainNavigation({page,go,founded=true,airportBack="Map",taxiBack="Network",floating=false}:{page:string;go:(id:string)=>void;founded?:boolean;airportBack?:string;taxiBack?:string;floating?:boolean}){
 if(!founded)return null;
 const items=PRIMARY_NAV,active=mainWorkspace(page,{airportBack,taxiBack});
 return <nav className={floating?"floating-dock":"compact-nav"} aria-label={floating?"Map navigation":"Main navigation"}>{items.map(n=><button type="button" key={n.id} aria-current={active===n.id?"page":undefined} onClick={()=>go(n.id)}><span aria-hidden="true">{n.icon}</span><small>{n.label}</small></button>)}</nav>;
}
export function WorkspaceNavigation({page,go}:{page:string;go:(id:string)=>void}){
 const tabs=workspaceTabs(page),active=canonicalPage(page);
 if(!tabs.length)return null;
 return <div className="workspace-subnav" role="navigation" aria-label={mainWorkspace(page)+" workspace"}>{tabs.map(t=><button type="button" key={t.id} className={active===t.id?"primary":""} aria-current={active===t.id?"page":undefined} onClick={()=>go(t.id)}>{t.label}</button>)}</div>;
}
