// Device-memory normalization only. No HTTP, auth, storage, cache or provider payload logging.
import {parseCourseGroupDetail,normalizeCourseGroupSelection} from './strackaCourseGroup.ts';
import type {GroupReview,SelectionReview} from './strackaCourseGroup.ts';import type {Provenance} from './courseLibrary.ts';
export type TransientCourseApproval={publicId:string;fieldReview:GroupReview;selectionReview:SelectionReview;licensedLocalProcessingApproved:true;fixtureOnly?:boolean};
export function reviewTransientGroup(raw:unknown,approval:TransientCourseApproval,provenance:Provenance,now:number){
 if(approval?.licensedLocalProcessingApproved!==true||provenance.provider!=='GolfIntelligence'||provenance.recordId!==approval.publicId||!Number.isFinite(now)||provenance.expiresAt<=now||provenance.fetchedAt>now)throw Error('Permitted current device review required');
 const group=parseCourseGroupDetail(raw,approval.fieldReview);if(group.publicId!==approval.publicId)throw Error('Exact course-group identity mismatch');
 const fixture=group.publicId.startsWith('DEMO-');if(fixture!==!!approval.fixtureOnly)throw Error('Real/synthetic identity mismatch');
 return{group,fixture};
}

export function normalizeTransientCourse(raw:unknown,approval:TransientCourseApproval,provenance:Provenance,now:number){const {group,fixture}=reviewTransientGroup(raw,approval,provenance,now);return normalizeCourseGroupSelection(group,approval.selectionReview,provenance,now,fixture);}
