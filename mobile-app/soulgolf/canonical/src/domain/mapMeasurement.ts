// Coordinate-only preview never manufactures a live Fix. No provider/storage/location ownership.
import type {Coordinate,Fix} from './types.ts';
import {distanceMeters,fixIssue,validCoordinate} from './golf.ts';
export type MeasurementMode='preview'|'live';
export type MapMeasurement={mode:MeasurementMode;meters:number|null;origin:Coordinate|null;issue:string|null};
export function mapMeasurement(mode:MeasurementMode,virtualStart:Coordinate|null,fix:Fix|null,target:Coordinate|null,now:number):MapMeasurement{
 const unavailable=(issue:string):MapMeasurement=>({mode,meters:null,origin:null,issue});
 if(mode!=='preview'&&mode!=='live')return unavailable('Select Course Preview or Live GPS.');
 if(!validCoordinate(target))return unavailable('Select a mapped target.');
 if(!Number.isFinite(now))return unavailable('Device time unavailable.');
 if(mode==='live'){const issue=fixIssue(fix,now);if(issue||!fix)return unavailable(issue??'Live location unavailable.');const meters=distanceMeters(fix,target);return meters>2000?unavailable('More than 2 km from target. Travel to the course; live distances withheld.'):{mode,meters,origin:{latitude:fix.latitude,longitude:fix.longitude},issue:null};}
 if(!validCoordinate(virtualStart))return unavailable('Place a virtual starting position on the map.');
 const meters=distanceMeters(virtualStart,target);return meters>2000?unavailable('Map points exceed the supported 2 km range.'):{mode,meters,origin:{latitude:virtualStart.latitude,longitude:virtualStart.longitude},issue:null};
}

export type PreviewTee={id:string;label:string;coordinate:Coordinate;courseId:string;hole:number;verified:true;source:string;license:string;expiresAt:number};
// Caller must supply independently reviewed semantics; a field name is not that review.
export function reviewedPreviewTees(items:PreviewTee[],courseId:string,hole:number,license:string,now:number){
 if(!Number.isFinite(now))return[];
 return items.filter(t=>t&&t.verified===true&&t.courseId===courseId&&t.hole===hole&&typeof t.id==='string'&&!!t.id.trim()&&typeof t.label==='string'&&!!t.label.trim()&&typeof t.source==='string'&&!!t.source.trim()&&t.license===license&&Number.isFinite(t.expiresAt)&&t.expiresAt>now&&validCoordinate(t.coordinate));
}
