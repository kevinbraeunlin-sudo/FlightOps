// Explicit coverage inventory; no test exclusions on failure.
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
const groups={
  "source-and-admission": [
    "test/airportAdmission.test.js",
    "test/airportCatalogService.test.js",
    "test/airportData.test.js",
    "test/airportInfrastructure.test.js",
    "test/airportMarkers.test.js",
    "test/airportOperatingProfiles.test.js",
    "test/airportReview.test.js",
    "test/airportRunwayDisplay.test.js",
    "test/airportWorkspace.test.js",
    "test/routeAirportPreflight.test.js",
    "test/xpAirportTestPreview.test.js",
    "test/xpAirportValidation.test.js",
    "test/xpArrivalHandoff.test.js",
    "test/xpAuditBatchPlan.test.js",
    "test/xpAutomaticPushback.test.js",
    "test/xpContourMovementPolicy.test.js",
    "test/xpCurvedPushback.test.js",
    "test/xpDepartureProcedure.test.js",
    "test/xpDepartureCrossingPreflight.test.js",
    "test/xpEnduranceScope.test.js",
    "test/xpHeavyReleaseSearch.test.js",
    "test/xpManualNativeHandoff.test.js",
    "test/xpNativePushbackCheck.test.js",
    "test/xpSourceAcquisition.test.js",
    "test/xpStandPushbackAudit.test.js",
    "test/xplaneGroundTrial.test.js",
    "test/xplaneInfrastructureAdapter.test.js",
    "test/xplanePreview.test.js"
  ],
  "parking-and-service": [
    "test/driveThroughStands.test.js",
    "test/gatePickerFilters.test.js",
    "test/gatePlanning.test.js",
    "test/groundProfiles.test.js",
    "test/groundReadiness.test.js",
    "test/groundTiming.test.js",
    "test/groundTow.test.js",
    "test/groundVehicleMap.test.js",
    "test/legacyTowTraffic.test.js",
    "test/sharedTowLifecycle.test.js",
    "test/standAssignment.test.js",
    "test/standCodes.test.js",
    "test/standConflicts.test.js",
    "test/standConnectionRepairs.test.js",
    "test/standDeparture.test.js",
    "test/standGeometry.test.js",
    "test/standMapGesture.test.js",
    "test/standardAircraftPlanning.test.js",
    "test/towMapMotion.test.js",
    "test/towTugPose.test.js",
    "test/towerIntersectionNative.test.js",
    "test/towerIntersectionProtection.test.js"
  ],
  "tower-and-crossings": [
    "test/eddsRunwayEntry.test.js",
    "test/mmmxRunwayProtection.test.js",
    "test/poeArrivalWindow.test.js",
    "test/predictiveGroundCrossing.test.js",
    "test/progressiveLanding.test.js",
    "test/progressiveLandingBrake.test.js",
    "test/progressiveRunwayCrossing.test.js",
    "test/progressiveRunwayExit.test.js",
    "test/progressiveTower.test.js",
    "test/runwayFlowPlan.test.js",
    "test/runwayHolding.test.js",
    "test/runwayMapGeometry.test.js",
    "test/runwayMotionWindows.test.js",
    "test/runwayPlanning.test.js",
    "test/runwayReservations.test.js",
    "test/groundMultiAircraftAcceptance.test.js"
  ],
  "lifecycle-and-ui": [
    "test/groundAtcBoard.test.js",
    "test/groundMovementBoard.test.js",
    "test/mainMapGhostStress.test.js",
    "test/mainMapMunichDay.test.js",
    "test/mapCamera.test.js",
    "test/mapLocalInfrastructure.test.js",
    "test/mapReliability.test.js",
    "test/mapTransition.test.js",
    "test/osmMap.test.js",
    "test/poeAirportLab.test.js",
    "test/poeDefaultFounding.test.js",
    "test/poeGhostTraffic.test.js",
    "test/progressiveApproach.test.js",
    "test/progressiveApproachControl.test.js",
    "test/progressiveCenter.test.js",
    "test/progressiveCenterControl.test.js",
    "test/progressiveDeparture.test.js",
    "test/progressiveDepartureControl.test.js",
    "test/progressiveFlightStrip.test.js",
    "test/progressiveGround.test.js",
    "test/progressiveGroundClearance.test.js",
    "test/progressiveLifecycle.test.js",
    "test/progressiveRotation.test.js",
    "test/progressiveTaxiIn.test.js",
    "test/startupMap.test.js",
    "test/storage.test.js",
    "test/storageReconnectAndBlockTime.test.js"
  ],
  "ground-motion-and-routing": [
    "test/automaticTaxiPlanner.test.js",
    "test/dynamicGroundHold.test.js",
    "test/dynamicTaxiRouting.test.js",
    "test/eddfGroundRecovery.test.js",
    "test/groundArrival.test.js",
    "test/groundCurveCoordination.test.js",
    "test/groundDeadlock.test.js",
    "test/groundHoldDiagnostics.test.js",
    "test/groundMovement.test.js",
    "test/groundOccupancy.test.js",
    "test/groundRecoveryRouting.test.js",
    "test/groundSpeedProfiles.test.js",
    "test/groundTraffic.test.js",
    "test/groundTrafficLab.test.js",
    "test/liveAircraftGround.test.js",
    "test/manualPushback.test.js",
    "test/multipleGroundHolds.test.js",
    "test/programmedTaxi.test.js",
    "test/smartTaxiPlanner.test.js",
    "test/smoothGroundMotion.test.js",
    "test/taxiDynamics.test.js",
    "test/taxiIssue.test.js",
    "test/taxiOutTiming.test.js",
    "test/taxiRouting.test.js"
  ]
};
const group=process.argv[2];
if(!Object.hasOwn(groups,group))throw Error('Unknown Ground regression group '+group);
const files=groups[group],dir='ground-regression-results/'+group;
fs.mkdirSync(dir,{recursive:true});
console.log('GROUND GROUP',group,files.length,files.join(' '));
const result=spawnSync(process.execPath,['--test','--test-concurrency=2',...files],{stdio:['ignore','pipe','pipe'],encoding:'utf8',maxBuffer:64*1024*1024});
const out=(result.stdout??'')+'\n'+(result.stderr??'');
process.stdout.write(out);
fs.writeFileSync(dir+'/test.log',out);
const counts=Object.fromEntries([...out.matchAll(/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/gm)].map(m=>[m[1],Number(m[2])]));
const failures=out.split('\n').filter(l=>/^not ok /.test(l));
const summary={group,revision:process.env.GITHUB_SHA??null,files,counts,failures,status:result.status===0?'passed':'failed',exitCode:result.status,signal:result.signal,error:result.error?.message??null};
fs.writeFileSync(dir+'/summary.json',JSON.stringify(summary,null,2));
console.log('GROUND REGRESSION RESULT',JSON.stringify(summary));process.exitCode=result.status===0?0:1;
