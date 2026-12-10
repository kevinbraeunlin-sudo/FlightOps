// Game price elasticity, relative to the distance-based standard fare.
// No artificial minimum demand at arbitrarily high prices.
import {FARE_CLASSES,validateFares} from "./ticketFares.js";
export const PRICE_MODEL=1;
export const ELASTICITY={economy:1.35,premium:1.10,business:.80,first:.65};
export function priceDemandFactor(price,reference,k){
 if(!Number.isFinite(price)||price<=0||!Number.isFinite(reference)||reference<=0||!Object.hasOwn(ELASTICITY,k))throw Error("Invalid price response inputs");
 const ratio=price/reference;
 return Math.min(1.65,Math.pow(ratio,-ELASTICITY[k])*Math.exp(-.32*Math.max(0,ratio-1)));
}
export function priceAdjustedRequests(requests,fares,reference){
 return Object.fromEntries(FARE_CLASSES.map(k=>[k,Math.max(0,Math.round(requests[k]*priceDemandFactor(fares[k],reference[k],k)))]));
}
export function validatePricing(pricing){
 if(!pricing||pricing.version!==PRICE_MODEL||!validateFares(pricing.reference))throw Error("Invalid pricing snapshot");
 return pricing;
}
