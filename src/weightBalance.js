// Simulation preview, not certified flight planning.
export function weightBalance(model,{passengers=0,cargoKg=0,fuelKg=0,taxiFuelKg=0,tripFuelKg=0,seatLimit=model?.maxPassengers}={}){
 if(!model||![model.emptyWeightKg,model.passengerWeightKg,model.maxPassengers,model.cargoKg,model.fuelKg,model.mtowKg,model.mlwKg].every(Number.isFinite))return null;
 for(const [key,value] of Object.entries({passengers,cargoKg,fuelKg,taxiFuelKg,tripFuelKg,seatLimit}))if(!Number.isSafeInteger(value)||value<0)throw Error("Invalid "+key);
 const passengerKg=passengers*model.passengerWeightKg,zeroFuelKg=model.emptyWeightKg+passengerKg+cargoKg,rampKg=zeroFuelKg+fuelKg,takeoffKg=rampKg-taxiFuelKg,landingKg=takeoffKg-tripFuelKg;
 const errors=[],warnings=[];
 if(passengers>Math.min(seatLimit,model.maxPassengers))errors.push("Passenger limit exceeded");
 if(cargoKg>model.cargoKg)errors.push("Cargo limit exceeded");
 if(fuelKg>model.fuelKg)errors.push("Fuel tank capacity exceeded");
 if(taxiFuelKg+tripFuelKg>fuelKg)errors.push("Planned fuel burn exceeds loaded fuel");
 if(takeoffKg>model.mtowKg)errors.push("MTOW exceeded");
 if(landingKg>model.mlwKg)errors.push("MLW exceeded at planned landing");
 if(Number.isFinite(model.structuralMzfwKg)){if(zeroFuelKg>model.structuralMzfwKg)errors.push("Structural MZFW exceeded");}
 else warnings.push("Structural MZFW not verified; no structural clearance");
 if(Number.isFinite(model.observedZeroFuelKg)&&zeroFuelKg>model.observedZeroFuelKg+100)warnings.push("Above measured zero-fuel slider reference");
 if(!model.passengerWeightVerified)warnings.push(model.passengerWeightKg+" kg per passenger is a provisional assumption for this type");
 if(model.emptyWeightInferred)warnings.push(model.profileStatus==="provisional-game-calibration"?"Empty weight is a provisional reference or estimate":"Empty weight inferred assuming zero cargo in screenshot");
 if(model.fuelReadingUncertain)warnings.push(model.profileStatus==="provisional-game-calibration"?"Estimated tank capacity needs reconfirmation":"Handwritten fuel capacity needs reconfirmation");
 return {passengerKg,zeroFuelKg,rampKg,takeoffKg,landingKg,remainingFuelKg:fuelKg-taxiFuelKg-tripFuelKg,errors,warnings,withinKnownLimits:errors.length===0,structuralVerified:Number.isFinite(model.structuralMzfwKg)};
}
