// Provider classification is descriptive metadata, never booking eligibility or a URL allowlist.
import type{Course}from'../../domain/types';
export type CourseAccessKind='public'|'private'|'municipal'|'resort'|'military'|'par3'|'unknown';
export type CourseAccessReport={source:'OpenGolfAPI'|'FairwayMapper / OpenStreetMap';field:'course_type'|'type'|'golf:course'|'access'|null;kind:CourseAccessKind;status:'reported'|'missing'|'unrecognized'|'conflict';reportedValue:string|null;alternateValue?:string};
export type AccessClassifiedCourse=Course & {providerAccess?:CourseAccessReport};
const value=(raw:unknown)=>typeof raw==='string'&&raw.trim()&&raw.trim().length<=80?raw.trim():null;
function kind(raw:string|null):CourseAccessKind{
 const token=raw?.toLowerCase();if(token==='public/municipal'||token==='public / municipal')return'municipal';
 if(token==='par 3'||token==='par-3')return'par3';
 return(['public','private','municipal','resort','military','par3']as const).find(x=>x===token)??'unknown';
}
export function classifyCourseAccess(raw:Record<string,unknown>):CourseAccessReport{
 const documented=value(raw.course_type),legacy=value(raw.type),selected=documented??legacy;
 const field=documented?'course_type':legacy?'type':Object.hasOwn(raw,'course_type')?'course_type':Object.hasOwn(raw,'type')?'type':null;
 const base:CourseAccessReport={source:'OpenGolfAPI',field,kind:kind(selected),status:selected?'reported':'missing',reportedValue:selected};
 if(!selected){if(raw.course_type!=null||raw.type!=null)base.status='unrecognized';return base;}
 if(base.kind==='unknown')base.status='unrecognized';
 if(documented&&legacy){const a=kind(documented),b=kind(legacy);if(a!=='unknown'&&b!=='unknown'&&a!==b&&!([a,b].every(x=>x==='public'||x==='municipal'))){return{...base,kind:'unknown',status:'conflict',alternateValue:legacy};}}
 return base;
}
export function reportedCourseAccess(course:Course):CourseAccessReport|undefined{return(course as AccessClassifiedCourse).providerAccess;}
export function accessPresentation(report?:CourseAccessReport){
 const labels:Record<CourseAccessKind,string>={public:'Public',municipal:'Public / Municipal',private:'Private',resort:'Resort',military:'Military',par3:'Par-3 layout',unknown:'Access unconfirmed'};
 const guidance:Record<CourseAccessKind,string>={public:'Public booking may be available; the course sets eligibility and availability.',municipal:'Public booking may be available; residency or course rules may apply.',private:'Membership or guest approval may be required.',resort:'Guest, stay or advance-booking restrictions may apply. Confirm with the resort.',military:'Military affiliation, identification or other access restrictions may apply.',par3:'Par-3 describes the layout; it does not establish public access.',unknown:'Confirm access with the course before booking.'};
 const k=report?.kind??'unknown';
 return{label:report?.status==='conflict'?'Access unconfirmed · conflicting provider types':labels[k],guidance:guidance[k],provenance:report?`Provider-reported · ${report.source} · ${report.field??'type missing'} · booking eligibility not verified`:'Access classification unavailable · confirm with the course'};
}
