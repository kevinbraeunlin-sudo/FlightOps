// Synthetic airport market priors, not observed route O&D traffic.
// OurAirports size/service categories are available offline. A small
// qualitative overlay separates major gateways and leisure destinations.
// ACI 2025 global traffic: https://aci.aero/resources/busiest-airports-in-the-world/
// Aena describes PMI's summer tourism peak:
// https://www.aena.es/en/airlines/airports-and-destinations/our-airports/palma-de-mallorca.html
const gateways=new Set("ATL DXB HND LHR ICN ORD DFW DEN IST PVG CAN CDG AMS FRA MUC MAD LAX JFK SFO SIN HKG DEL BOM PEK PKX BKK MEX GRU SYD".split(" "));
const leisure=new Set("PMI AGP ALC IBZ MAH HER RHO CFU ZTH JTR JMK FAO FNC TFS LPA ACE FUE CUN PUJ HKT DPS MLE OGG HNL".split(" "));
const business=new Set("FRA MUC LHR LCY JFK EWR ZRH GVA BRU DUS STR CGN HAM BER VIE LIN LUX SIN HND ICN ORD SFO".split(" "));
const tropical=new Set("CUN PUJ HKT DPS MLE OGG HNL".split(" "));
export function airportMarket(a){
 const code=(a.iata||"").toUpperCase(),type=a.type??null;
 const classified=type==="large_airport"||type==="medium_airport"||type==="small_airport";
 const hub=gateways.has(code),holiday=leisure.has(code),work=business.has(code);
 let mass=hub?3.2:holiday?1.65:type==="large_airport"?1.65:type==="medium_airport"?.65:type==="small_airport"?.18:work?1.15:.75;
 if(a.scheduled===false)mass*=.25;
 return {mass,tourism:holiday?.92:work?.24:.48,business:work?.90:holiday?.22:.50,peakMonth:tropical.has(code)?0:a.lat<0?0:6,source:hub||holiday||work?"qualitative-overlay":classified?"airport-category":"unknown-category-fallback",tier:hub?"major gateway":holiday?"leisure gateway":type==="large_airport"?"large":type==="medium_airport"?"medium":type==="small_airport"?"small":"unclassified"};
}
export function marketPotential(origin,destination,nm){
 const a=airportMarket(origin),b=airportMarket(destination);
 const distance=nm<120?.48+nm/120*.37:nm<500?1:nm<2000?.85:nm<4000?.60:.37;
 const leisure=Math.max(a.tourism,b.tourism),business=(a.business+b.business)/2;
 const base=165*Math.pow(a.mass*b.mass,.75)*distance*(.85+.30*leisure+.15*business);
 return {base,leisure,business,peakMonth:b.tourism>=a.tourism?b.peakMonth:a.peakMonth,origin:a,destination:b};
}
