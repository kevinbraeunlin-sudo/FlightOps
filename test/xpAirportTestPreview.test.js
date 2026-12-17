import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {xpAirportTestPreview,xpStandTestRows} from '../src/xpAirportTestPreview.js';
const airport={id:43,icao:'MMMY',lat:25.778,lng:-100.107};
const source={icao:'MMMY',raw:fs.readFileSync('public/xplane-preview/MMMY/MMMY.dat','utf8'),format:1200,gitBlobSha:'a'.repeat(40),eligibleForProduction:false};
test('read-only source geometry retains exact stand identities and all actual runways',()=>{const p=xpAirportTestPreview(source,airport);assert.equal(p.stands.length,72);assert.equal(p.runways.length,2);assert.equal(p.stands.find(s=>s.id==='xp-stand/69').name,'207-208');assert.ok(p.edges.length>0&&p.viewBox.every(Number.isFinite));assert.equal(p.operational,false);assert.throws(()=>xpAirportTestPreview(source,{...airport,icao:'MMGL'}),/identity/);});
test('stand test preview cannot display results from a different source version and separates failures',()=>{const p=xpAirportTestPreview(source,airport);const record={icao:'MMMY',sourceSha:source.gitBlobSha,report:{rows:[{standId:'xp-stand/69',modelId:'777-300er',status:'passed'},{standId:'xp-stand/69',modelId:'a320neo',status:'blocked',reason:'No candidate'}],remoteAccess:[]}};assert.deepEqual(xpStandTestRows(p,{...record,sourceSha:'b'.repeat(40)}),[]);const s=xpStandTestRows(p,record).find(s=>s.id==='xp-stand/69');assert.equal(s.passed,1);assert.equal(s.blocked,1);assert.deepEqual(s.reasons,['No candidate']);assert.equal(xpStandTestRows(p,record,'777-300er').find(s=>s.id==='xp-stand/69').blocked,0);});
