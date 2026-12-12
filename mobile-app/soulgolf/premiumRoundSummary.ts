import type {CourseExplorerSnapshot} from './canonical/src/domain/explorerSnapshot';
export type PremiumRoundSummary=Readonly<{courseName:string;hole:number;par:number|null;source:string;roundId?:string}>;
// Retain only public fictional selected-round metadata. No geometry, live observations, scores or credentials.
export function premiumSyntheticSummary(event:CourseExplorerSnapshot):PremiumRoundSummary|null{
 const r=event.round,now=Date.now();
 if(!Number.isFinite(event.sampledAt)||event.sampledAt>now||now-event.sampledAt>=30000||event.sourceExpiresAt<=now||event.kind!=='snapshot'||event.classification!=='SYNTHETIC'||!event.courseId.startsWith('DEMO:')||!r||!r.courseName.startsWith('DEMO')||r.courseName.length>80||!Number.isInteger(event.hole)||event.hole<1||event.hole>18||r.par!==null&&(!Number.isInteger(r.par)||r.par<3||r.par>6))return null;
 return Object.freeze({courseName:r.courseName,hole:event.hole,par:r.par,source:'SIMULATED'});
}
