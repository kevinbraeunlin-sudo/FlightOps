import React from "react";
import {aircraftWingspan} from "./airbusProfiles.js";
const kg=(n:number|null|undefined)=>n==null?"Not verified":n.toLocaleString("en-US")+" kg";
export default function AircraftWeightProfile({model,seatLimit,options}:{model:any;seatLimit?:number;options?:Record<string,string>}){
 if(model.emptyWeightKg==null)return null;
 const fields=[["Empty weight",kg(model.emptyWeightKg)],["MTOW",kg(model.mtowKg)],["MLW",kg(model.mlwKg)],["Structural MZFW",kg(model.structuralMzfwKg)],["Observed max ZFW (sliders)",kg(model.observedZeroFuelKg)],["Fuel capacity",kg(model.fuelKg)],["Cargo capacity",kg(model.cargoKg)],["IF measured passenger cap",String(model.maxPassengers)],["IF website passenger cap",String(model.publishedMaxPassengers??"—")],["Length",model.lengthM+" m"],["Wingspan",aircraftWingspan(model,options)+" m"],["Passenger mass",model.passengerWeightKg+" kg"+(model.passengerWeightVerified?" (measured)":" (assumed)")]];
 return <section><details><summary>Aircraft profile · Infinite Flight</summary><div className="split">{fields.map(([name,value])=><div key={name}><small>{name}</small><strong>{value}</strong></div>)}</div><p className="hint">Weight sheet: in-simulator measurements, rounded. Geometry: real aircraft reference. {model.geometryNote||""} Observed slider ZFW is not a structural limit.</p></details><small>Weight &amp; Balance is available in Flights → Route Planner.</small></section>;
}
