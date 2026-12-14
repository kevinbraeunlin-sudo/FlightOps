import React from "react";
import {MORE_GROUPS} from "./workspaceNavigation.js";
const icons:Record<string,string>={Finance:"$",Airline:"✈",Homebase:"★","Ground Movements":"⇄",Settings:"⚙","Airport data":"◎"};
export function MorePage({go}:{go:(id:string)=>void}){
 const render=(id:string)=><button className="management-link more-menu-link" key={id} onClick={()=>go(id)}><span className="management-icon" aria-hidden="true">{icons[id]||"›"}</span><span className="more-menu-text"><strong>{id}</strong></span><span aria-hidden="true">›</span></button>;
 return <div className="more-menu">{MORE_GROUPS.map(group=><section key={group.title}>{group.collapsed?<details><summary>{group.title}</summary><div className="management-grid">{group.ids.map(render)}</div></details>:<><h2>{group.title}</h2><div className="management-grid">{group.ids.map(render)}</div></>}</section>)}</div>;
}
