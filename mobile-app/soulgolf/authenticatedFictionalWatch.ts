import {distanceMeters,validCoordinate} from './canonical/src/domain/golf';
import type {GolfWatchObservation} from './watchDemo';
// Only the explicitly fictional response from the authenticated synthetic endpoint.
// No raw course payload/identity/geometry crosses the existing Watch v1 contract.
export function authenticatedFictionalHole(raw:unknown,hole:number,expiresAt:number,now=Date.now()):GolfWatchObservation{
 const d=raw as {publicId?:unknown;courses?:{courseId?:unknown;name?:unknown;tees?:{teeId?:unknown;holes?:{holeNumber?:unknown;teeGPSCoordinate?:unknown;greenGPSCoordinate?:unknown}[]}[]}[]};
 const course=d?.courses?.find(c=>c.courseId===101),tee=course?.tees?.find(t=>t.teeId===10),selected=tee?.holes?.find(h=>h.holeNumber===hole);
 if(d?.publicId!=='DEMO-course-group'||typeof course?.name!=='string'||!course.name.startsWith('DEMO')||tee?.holes?.length!==18||!selected||!Number.isInteger(hole)||hole<1||hole>18||!Number.isFinite(now)||!Number.isFinite(expiresAt)||expiresAt<=now)throw Error('Fictional observation unavailable');
 let distanceYards:number|null=null;
 if(validCoordinate(selected.teeGPSCoordinate)&&validCoordinate(selected.greenGPSCoordinate)){
  const yards=distanceMeters(selected.teeGPSCoordinate,selected.greenGPSCoordinate)/.9144;
  if(Number.isFinite(yards)&&yards>=0&&yards<=2500)distanceYards=yards;
 }
 return{hole,distanceYards,sampledAt:now,sourceExpiresAt:Math.min(expiresAt,now+30000)};
}
