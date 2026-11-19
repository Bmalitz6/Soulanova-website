/** Offline review only. Existing v1 policies, packets, headers, source hashes and grants are unchanged. */
export type AssociationSourceId=string|number;
export interface RootHoleSelectionV2 {sourceRootHoleIndex:number;holeId:number;holeNumber:number}
export interface PartialTeeRowReferenceV2 {
 sourceTeeHoleIndex:number;holeId:number;sourceRootHoleIndex:number;
 canonicalHoleNumber:number|null;sourceHoleNumber:number|null;sourceAltHoleNumber:number|null;
 numberingRelation:'same-source-number'|'different-source-number'|'root-unavailable'|'scorecard-unavailable';
}
export interface PartialTeeCardAssociationV2 {
 sourceCourseIndex:number;courseId:AssociationSourceId;sourceTeeIndex:number;teeId:AssociationSourceId;
 declaredRows:number;rowRefs:readonly PartialTeeRowReferenceV2[];canonicalHoleNumbers:readonly number[];coversAll18RootIdentities:boolean;
}
export interface CompleteCourseAssociationCandidateV2 {
 schemaVersion:'soulgolf.complete-course-association-candidate.v2';
 membershipRule:'root-holes-geometry-partial-tee-scorecards-v2';use:'offline-review-only';publicId:'2XS4FGGP';
 runtimeActivated:false;nativeAuthorization:null;
 rootMembership:readonly {sourceRootHoleIndex:number;holeId:number;holeNumber:number|null;numberState:'declared'|'unavailable'|'invalid';eligibleForAssociation:boolean;numberingUsable:boolean}[];
 canonicalHoles:readonly RootHoleSelectionV2[];all18Numbered:boolean;
 gpsAssociations:readonly {sourceItemIndex:number;sourceRootHoleIndex:number;holeId:number;canonicalHoleNumber:number|null}[];
 teeCards:readonly PartialTeeCardAssociationV2[];
 rejected:readonly {source:string;index:number;sourceCourseIndex?:number;sourceTeeIndex?:number;reason:string}[];
 coordinateAndGeometryValidation:'not-performed';
 capabilities:{liveSource:false;geometryDisplay:false;scorecardDisplay:false;targetDistances:false;frontCenterBackYardages:false;polygonFill:false;imagery:false;devicePersistence:false;serverPersistence:false;watchTransfer:false};
}
/** Future signing/native integration must explicitly review this NEW rule and its exact algorithm/source hash.
 * A count of18 root rows does not establish18 numbered holes. Partial tee cards do not authorize gap filling.
 */
export declare const COMPLETE_ASSOCIATION_V2_RULE:'root-holes-geometry-partial-tee-scorecards-v2';
export declare function associateCompleteCourseV2(root:unknown,items:readonly unknown[]):CompleteCourseAssociationCandidateV2;
