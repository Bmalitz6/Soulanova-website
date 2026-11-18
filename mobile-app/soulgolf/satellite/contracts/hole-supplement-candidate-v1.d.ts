/** OFFLINE REVIEW CONTRACT ONLY. Types/evidence strings cannot grant native authority.
 * Existing HoleOutlinesV1 is unchanged. Live source remains null until a separately
 * reviewed native contract/capability and fresh authorized source exist.
 */
import type {HoleOutlinesV1,NamedCoordinate} from '../../outlinesV1/contract';
export type ReviewedSTRACKACourseId='2FYFPX7Z'|'2XS4FGGP';
export type SourceTeeId=string|number;
export type DistanceUnit='yd'|'m';
export type MissingHoleEvidence='fresh-authorized-source'|'actual-course-layout-hole-association'|'coordinate-datum'|'scorecard-fields'|'distance-units'|'selected-tee-membership'|'gps-marker-presence-and-role'|'native-capability-extension';
export interface HoleSupplementScopeV1 {
 readonly publicId:ReviewedSTRACKACourseId;
 readonly selection:HoleOutlinesV1['selection'];
 readonly binding:HoleOutlinesV1['binding'];
 readonly sourceClass:'STRACKA_INTERNAL'|'SCHEMA_FIXTURE';
 readonly sourcePolicySHA256:string;
 readonly fetchedAt:number;
 readonly displayUntil:number; // Original earliest source expiry, never import/render time.
 readonly sourceEvidenceRef:string; // A reviewed reference, NOT a guessed provider field path.
}
export interface HoleScorecardCandidateV1 {
 readonly par:number|null; // Only an actual positive integer; no default.
 readonly cardDistance:null|{
  readonly value:number;readonly unit:DistanceUnit;readonly unitEvidenceRef:string;
 }; // Generic card distance does not establish a selected tee.
 readonly selectedTeeDistance:null|{
  readonly value:number;readonly unit:DistanceUnit;readonly sourceTeeId:SourceTeeId;
  readonly unitEvidenceRef:string;readonly membershipEvidenceRef:string;
 };
 readonly sourceEvidenceRef:string;
}
export interface HoleTargetCandidateV1 {
 readonly sourceItemIndex:number;
 readonly sourceHoleId:number;
 readonly sourceGpsType:'FrontMarker'|'CenterMarker'|'BackMarker'|'TeeboxMarker'|'ApproachMarker';
 readonly reviewedRole:'tee'|'approach'|'green-front'|'green-center'|'green-back';
 readonly coordinate:NamedCoordinate;
 readonly datum:'EPSG:4326'; // Requires actual separate evidence; not inferred from SDK/ranges.
 readonly datumEvidenceRef:string;
 readonly roleEvidenceRef:string;
}
export interface HoleSupplementNoLiveAuthorityV1 {
 readonly liveActivationReady:false;
 readonly nativeAuthorization:null;
 readonly capabilities:{
  readonly scorecardDisplay:false;readonly targetMarkers:false;readonly liveDistances:false;
  readonly frontCenterBackYardages:false;readonly polygonFill:false;readonly imagery:false;
  readonly devicePersistence:false;readonly serverPersistence:false;readonly watchTransfer:false;
 };
}
export interface HoleSupplementUnavailableV1 extends HoleSupplementNoLiveAuthorityV1 {
 readonly schemaVersion:'soulgolf.hole-supplement-candidate.v1';
 readonly use:'offline-review-only';readonly status:'unavailable';
 readonly scope:null;readonly scorecard:null;readonly targets:readonly [];
 readonly missingEvidence:readonly MissingHoleEvidence[];
}
export interface HoleSupplementReviewV1 extends HoleSupplementNoLiveAuthorityV1 {
 readonly schemaVersion:'soulgolf.hole-supplement-candidate.v1';
 readonly use:'offline-review-only';readonly status:'review-candidate';
 readonly scope:HoleSupplementScopeV1;
 readonly scorecard:HoleScorecardCandidateV1|null;
 readonly targets:readonly HoleTargetCandidateV1[];
 readonly missingEvidence:readonly MissingHoleEvidence[];
}
export type HoleSupplementCandidateV1=HoleSupplementUnavailableV1|HoleSupplementReviewV1;
