// CRJ900 operational integration. Dimensions use Lufthansa's aircraft
// reference; range/Mach/ceiling/seat limit use the existing IF catalogue.
// Taxi/flight dynamics are provisional simulator calibration, not measured
// limits. Do not invent a weight sheet or a substitute aircraft icon.
import {EMBRAER_PROFILES} from "./embraerIntegrationProfiles.js";
export const REGIONAL_PROFILES=Object.freeze({
 ...EMBRAER_PROFILES,
 // Existing E-Jets keep their catalogue seat/range values and gain missing geometry and motion inputs.
 "e175":Object.freeze({lengthM:31.68,wingspanM:28.7,mtowKg:38790,mlwKg:34000,emptyWeightKg:21886,structuralMzfwKg:31700,fuelKg:9335,cargoKg:1000,passengerWeightKg:100,passengerWeightVerified:false,rangeNm:2150,maxPassengers:86,cruiseMach:.78,ceilingFt:41000,turn90Kt:13,acceleration:.52,deceleration:.76,straightKt:25,climbIAS:270,descentIAS:265,climbFpm:2200,approachIAS:132,weightSource:"https://www.embraer.com/media/o3sjzbwl/e175_spec.pdf",geometrySource:"Existing diagnostic E75L extended winglet reference",performanceSource:"Provisional game calibration"}),
 "e190":Object.freeze({lengthM:36.24,wingspanM:28.72,mtowKg:50300,mlwKg:43000,emptyWeightKg:27753,structuralMzfwKg:40000,fuelKg:13000,cargoKg:700,passengerWeightKg:100,passengerWeightVerified:false,rangeNm:2450,maxPassengers:115,cruiseMach:.78,ceilingFt:41000,turn90Kt:12,acceleration:.50,deceleration:.74,straightKt:24,climbIAS:275,descentIAS:265,climbFpm:2100,approachIAS:135,weightSource:"https://embraer.com/media/jwsj1u1u/e190apm_apm_190-1.pdf",geometrySource:"Existing E190 diagnostic geometry",performanceSource:"Provisional game calibration; weight set requires exact variant recheck",fuelReadingUncertain:true,emptyWeightInferred:true}),
 // Manufacturer geometry and maximum takeoff weights (MHI CRJ family).
 // IF seat limits and published simulation ranges; all motion values are game calibration.
 ...Object.fromEntries([
  ["crj-200",26.77,21.21,24041,51,1700,.74,12,260,250,1800,130],
  ["crj-700",32.3,23.2,34019,67,1379,.78,13,275,265,2300,132],
  ["crj-1000",39.1,26.2,41640,104,1622,.78,12,280,270,2050,140]
 ].map(([id,lengthM,wingspanM,mtowKg,maxPassengers,rangeNm,cruiseMach,turn90Kt,climbIAS,descentIAS,climbFpm,approachIAS])=>[id,Object.freeze({lengthM,wingspanM,mtowKg,maxPassengers,rangeNm,cruiseMach,ceilingFt:41000,turn90Kt,acceleration:.52,deceleration:.76,straightKt:25,climbIAS,descentIAS,climbFpm,approachIAS,geometrySource:"https://www.mhi.com/business/products-services/aviation/aircraft-aftermarket-service/crj",performanceSource:"Infinite Flight fleet reference; provisional game dynamics"})])),
 "crj-900":Object.freeze({
  lengthM:36.37,wingspanM:24.85,rangeNm:1553,cruiseMach:.78,ceilingFt:41000,maxPassengers:90,mtowKg:38330,
  geometrySource:"Lufthansa CRJ900 aircraft reference: https://www.lufthansa.com/am/en/cr9",
  performanceSource:"Existing Infinite Flight catalogue; provisional regional-jet game dynamics",
  turn90Kt:13,acceleration:.52,deceleration:.76,straightKt:25,
  climbIAS:280,descentIAS:270,climbFpm:2200,approachIAS:135
 }),
 // Standalone FlightOps aircraft; published dimensions and representative
 // seat counts from BAE Systems heritage. Dynamics are game estimates.
 ...Object.fromEntries([
  ["dash-8-100",22.25,25.89,37,1020,.43,25000,15649,170,180,1200,100,10],
  ["dash-8-200",22.25,25.89,37,925,.46,25000,16465,185,190,1500,105,10],
  ["dash-8-300",25.68,27.43,50,841,.45,25000,19504,185,190,1300,110,11],
  ["dash-8-q400",32.83,28.42,89,1100,.57,25000,30481,210,220,1800,120,12]
 ].map(([id,lengthM,wingspanM,maxPassengers,rangeNm,cruiseMach,ceilingFt,mtowKg,climbIAS,descentIAS,climbFpm,approachIAS,turn90Kt])=>[id,Object.freeze({
  lengthM,wingspanM,maxPassengers,rangeNm,cruiseMach,ceilingFt,mtowKg,
  ...(id==="dash-8-q400"?{}:{passengerSource:"Historical reference / game cabin baseline"}),
  geometrySource:"BAE Systems heritage: https://www.baesystems.com/heritage/page/de-havilland-canada-dhc-8-dash-8",
  performanceSource:"Representative game calibration; not approved aircraft performance",
  turn90Kt,acceleration:.45,deceleration:.7,straightKt:20,climbIAS,descentIAS,climbFpm,approachIAS,
  turboprop:true,rotationKt:({"dash-8-100":105,"dash-8-200":110,"dash-8-300":115,"dash-8-q400":125})[id],takeoffSeconds:({"dash-8-100":24,"dash-8-200":23,"dash-8-300":27,"dash-8-q400":30})[id],cruiseTasKt:({"dash-8-100":250,"dash-8-200":270,"dash-8-300":275,"dash-8-q400":350})[id],downwindIAS:({"dash-8-100":170,"dash-8-200":180,"dash-8-300":180,"dash-8-q400":200})[id],baseIAS:({"dash-8-100":145,"dash-8-200":150,"dash-8-300":155,"dash-8-q400":175})[id],interceptIAS:({"dash-8-100":125,"dash-8-200":130,"dash-8-300":135,"dash-8-q400":155})[id]
 })]))
});
