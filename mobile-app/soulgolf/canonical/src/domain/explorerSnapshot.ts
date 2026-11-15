// Coordinated Session3 boundary: synthetic-only primitive observations, never coordinates/provider data.
import type {MeasurementMode} from './mapMeasurement.ts';
import type {Unit} from './types.ts';
export type CourseExplorerSnapshot={schema:1;kind:'snapshot'|'clear';classification:'SYNTHETIC';courseId:string;teeId?:string|number;hole:number;mode:MeasurementMode;distanceMeters:number|null;unit:Unit;sampledAt:number;sourceExpiresAt:number;targetSelected:boolean;round?:{selectionCourseId?:string|number;courseName:string;par:number|null;referenceYardage:number|null};reason?:'unavailable'|'expired'|'invalid'|'transition'|'unmount'};
export type SnapshotListener=(event:CourseExplorerSnapshot)=>void;
export function syntheticSnapshot(input:{demo:boolean;courseId:string;license:string;hole:number;mode:MeasurementMode;unit:Unit;now:number;sampledAt:number;sourceExpiresAt:number;targetSelected:boolean;distanceMeters:number|null;unavailable?:boolean}):CourseExplorerSnapshot|null{
 if(!input.demo||!input.courseId.startsWith('DEMO:')||input.courseId.length>512||input.license!=='CC0-1.0')return null;
 const {courseId,hole,mode,unit,sampledAt,sourceExpiresAt,targetSelected}=input;
 if(!Number.isInteger(hole)||hole<1||hole>18||!['live','preview'].includes(mode)||!['yd','m'].includes(unit))return null;
 const invalid=![input.now,sampledAt,sourceExpiresAt].every(Number.isFinite)||sampledAt<0||sampledAt>input.now||sourceExpiresAt<=sampledAt||input.distanceMeters!==null&&(!Number.isFinite(input.distanceMeters)||input.distanceMeters<0||input.distanceMeters>2000);
 const reason=invalid?'invalid':sourceExpiresAt<=input.now?'expired':input.unavailable?'unavailable':undefined;
 return{schema:1,kind:reason?'clear':'snapshot',classification:'SYNTHETIC',courseId,hole,mode,unit,sampledAt:Number.isFinite(sampledAt)&&sampledAt>=0?sampledAt:0,sourceExpiresAt:Number.isFinite(sourceExpiresAt)&&sourceExpiresAt>=0?sourceExpiresAt:0,targetSelected:reason?false:targetSelected,distanceMeters:reason||!targetSelected?null:input.distanceMeters,...(reason?{reason}:{})};
}
export function clearSnapshot(event:CourseExplorerSnapshot,reason:'transition'|'unmount'):CourseExplorerSnapshot{return{...event,kind:'clear',distanceMeters:null,targetSelected:false,reason};}
