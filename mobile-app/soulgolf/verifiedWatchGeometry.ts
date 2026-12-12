// Prepared v2 transport only; not registered on the existing Watch bridge.
// No GPS acquisition, target invention, raw source payload, persistence or background queue.
import type {CourseRecord} from './canonical/src/domain/courseLibrary';
import {validGeometry} from './canonical/src/domain/courseLibrary';
export interface VerifiedGeometryScope { approved:boolean;foreground:boolean;reachable:boolean;memberCurrent:boolean;scopeId:string;courseId:string;teeId:string;observedAt:number;expiresAt:number }
export function prepareVerifiedWatchGeometry(record:CourseRecord,holeNumber:number,scope:VerifiedGeometryScope,now=Date.now()){
 if(![now,scope.expiresAt,record.provenance.fetchedAt,record.provenance.expiresAt].every(Number.isFinite)||scope.observedAt<record.provenance.fetchedAt||!record.provenance.license?.trim()||!record.provenance.attribution?.trim()||record.provenance.attribution.length>500||record.course.providerSelection?.groupPublicId!==record.provenance.recordId||String(record.course.providerSelection?.courseId)!==scope.courseId||String(record.course.providerSelection?.teeId)!==scope.teeId||scope.approved!==true||!scope.foreground||!scope.reachable||!scope.memberCurrent||!/^DEV-[A-Za-z0-9_-]{16,80}$/.test(scope.scopeId)||!scope.courseId||!scope.teeId||!Number.isInteger(holeNumber)||holeNumber<1||holeNumber>18||record.course.demo||record.provenance.provider!=='GolfIntelligence'||record.provenance.audience!=='private-testing'||record.provenance.coordinateSystem!=='EPSG:4326'||record.provenance.fetchedAt>now||record.provenance.expiresAt<=now||!Number.isFinite(scope.observedAt)||!Number.isFinite(scope.expiresAt)||scope.observedAt>now||now-scope.observedAt>=30000||scope.expiresAt<=now||scope.expiresAt>record.provenance.expiresAt)throw Error('Verified current foreground Watch scope required');
 const hole=record.course.holes.find(h=>h.number===holeNumber);if(!hole||hole.par!==undefined&&(!Number.isInteger(hole.par)||hole.par<3||hole.par>6))throw Error('Reviewed selected hole unavailable');
 const features=[];let points=0;
 for(const f of hole.features){if(f.properties.source!=='GolfIntelligence'||f.properties.hole!==holeNumber||!['tee','green','fairway','bunker','water','hole'].includes(f.properties.kind)||f.geometry.type!=='Polygon')continue;
  const g=validGeometry(f.geometry);if(g.type!=='Polygon')continue;
  if(g.coordinates.length>8)throw Error('Watch geometry bound exceeded');
  for(const ring of g.coordinates){points+=ring.length;if(ring.length>128||points>256||ring.some(p=>Math.abs(p[1])>85))throw Error('Watch geometry bound exceeded');}
  features.push({kind:f.properties.kind,rings:g.coordinates});
 }
 if(features.length>16)throw Error('Watch geometry bound exceeded');
 const packet={schema:2,type:'golf-verified-geometry-v2',sourceClass:'STRACKA_INTERNAL',scopeId:scope.scopeId,courseId:scope.courseId,teeId:scope.teeId,hole:holeNumber,par:hole.par??null,distanceYards:null,attribution:record.provenance.attribution,observedAt:scope.observedAt,expiresAt:Math.min(scope.expiresAt,scope.observedAt+30000),geometry:features};
 if(new TextEncoder().encode(JSON.stringify(packet)).length>24000)throw Error('Watch transport bound exceeded');
 return packet;
}
export function createVerifiedGeometryTransport(send:(packet:unknown)=>Promise<boolean>,current:()=>boolean){let active=true;return{
 async publish(record:CourseRecord,hole:number,scope:VerifiedGeometryScope,now:number){if(!active||!current())return false;const packet=prepareVerifiedWatchGeometry(record,hole,scope,now);if(!active||!current())return false;return send(packet);},
 // Caller must deliver this only through reachable sendMessage; never queue/context/files.
 async clear(){return send({schema:2,type:'golf-verified-geometry-v2',clear:true});},
 async dispose(){active=false;return this.clear();},
 };}
