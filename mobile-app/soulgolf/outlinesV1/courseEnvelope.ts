import type {HostReview} from './adapter';
import {CONTRACT_COMMIT,PARSER_COMMIT} from './envelope';
import {fail,record} from './decode';
export type CourseProof=Readonly<{policySHA256:string;originalEnvelope:unknown}>;
function stable(v:unknown):string{if(Array.isArray(v))return '['+v.map(stable).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable((v as Record<string,unknown>)[k])).join(',')+'}';return JSON.stringify(v);}
// Native must authenticate the real capability/policy/peer before this boundary is constructed.
export function verifyCourseEnvelope(input:unknown,h:HostReview,proof:CourseProof){
 const e=record(input),binding=record(e.binding);
 if(!/^[a-f0-9]{64}$/.test(proof.policySHA256)||stable(input)!==stable(proof.originalEnvelope)||Object.hasOwn(e,'selection')||e.schemaVersion!=='soulgolf.gps-course-delivery.v2'||e.sourceClass!=='STRACKA_INTERNAL'||h.sourceClass!=='STRACKA_INTERNAL'||e.publicId!==h.publicId||e.endpoint!=='/courses/getCourseGroupGPS'||e.coursePolicySHA256!==proof.policySHA256||e.initialHoleNumber!==1||h.selection.holeNumber!==1||e.contractCommit!==CONTRACT_COMMIT||e.parserCommit!==PARSER_COMMIT||e.devicePersistence!==false||e.serverPersistence!==false||e.fetchedAt!==h.fetchedAt||e.displayUntil!==h.displayUntil)return fail('COURSE_ENVELOPE_MISMATCH');
 for(const key of ['memberScope','installationScope','grantScope'] as const)if(binding[key]!==h.binding[key])return fail('COURSE_BINDING_MISMATCH');
}
