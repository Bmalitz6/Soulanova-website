/** Additive review contract. Native verifies protected signatures before accepting source.
 * Not authorization by itself; no mutation of consumed GPS policies or current baseline.
 */
import type {SignedMetadataV1,CourseBindingV1} from './otterkill-course-first-wire-v1';
import type {ScorecardUnitReview} from '../associationV2/complete-course-normalize.mjs';
/** Provider identity is selected from the authenticated, signed discovery response.
 * This is a shape type only; every runtime use still matches signed policy/receipt/cache identity.
 */
export type CompleteCoursePublicId=string;
export interface CompleteCoursePolicyV1 {
 schemaVersion:'soulgolf.complete-course-policy.v1';publicId:CompleteCoursePublicId;endpoint:'/courses/getCourseGroupDetail';sourceClass:'STRACKA_INTERNAL';
 sessionId:string;enrollmentId:string;clientCertificateSHA256:string;stableProfileSHA256:string;enrollmentExpiresAt:number;
 binding:CourseBindingV1;initialHoleNumber:1;
 discoveryAssociation:{sourceProvider:'OpenGolf';sourceCourseId:string;publicId:CompleteCoursePublicId;evidenceRef:string;reviewed:true};
 identityReview:{displayName:string;approvedNames:readonly string[];approvedLocalities:readonly string[];regionCode:string;countryCode:string;approvedAddresses:readonly string[]};
 coordinateReview:{fieldOrder:'named-latitude-longitude';crs:'provider-geographic-decimal-degrees';providerEvidenceRef:'RYAN-WRITTEN-COORDINATES-20261118';bounds:{west:number;east:number;south:number;north:number};boundsEvidenceRef:string};
 distanceReview:CompleteCourseDistanceReviewV1;
 scorecardUnit?:ScorecardUnitReview;
 review:{nativeIntegrationCommit:string;associationSourceSHA256:string;cameraEvidenceRef:string;membershipRule:CompleteCourseMembershipRule;referenceCoordinatesAreNotTargets:true;holeImagesRequireExplicitAssociation:true;yardageUnit:'provider-unconfirmed'};
 licenseEvidenceRef:string;approvedAt:number;expiresAt:number;licenseUntil:number;hostUntil:number;displayUntil:number;
 maximumRequests:1;maximumCredits:3;ownerSpendingApproval:{approved:true;evidenceRef:string;maximumRequests:1;maximumCredits:3};
 pricing:CompleteCoursePricingV1;
 lifecycle:{temporaryInactive:'hide-within-existing-lease';background:'clear';expiry:'original-deadline'};
 capabilities:{scorecardDisplay:true;referenceCoordinateDisplay:true;sourceGeometry:true;includedImageReferences:true;cameraOrientation:true;targetMarkers:true;extraImageRequests:false;polygonFill:false;frontCenterBackYardages:true;liveDistances:true;devicePersistence:false;serverPersistence:false;watchTransfer:false};
 noAITransfer:true;serverPersistence:false;devicePersistence:false;
}
export interface CompleteCourseCapabilityV1 {
 schemaVersion:'soulgolf.complete-course-source-capability.v1';enrollmentId:string;clientCertificateSHA256:string;stableProfileSHA256:string;memberScope:string;installationScope:string;allowedSourceClass:'STRACKA_INTERNAL';publicId:CompleteCoursePublicId;endpoint:'/courses/getCourseGroupDetail';coursePolicySHA256:string;issuedAt:number;expiresAt:number;
}
/** Protected per-course imports: complete-course-review-<PublicId>.json. <=65536 UTF8 bytes.
 * Legacy complete-course-review.json remains course-verified, never a cross-course fallback.
 * Signed policy <=32768, signed capability <=16384 decoded bytes.
 */
export interface CompleteCourseReviewV1 {
 schemaVersion:'soulgolf.complete-course-review.v1';activationState:'pending-native-owner-review';createdAt:number;importBy:number;
 policy:CompleteCoursePolicyV1;signedPolicy:SignedMetadataV1;capability:CompleteCourseCapabilityV1;signedCapability:SignedMetadataV1;
}
/** POST /session5/course-detail-once; no source URL, source tee/layout or price from JS. */
export interface CompleteCourseRequestV1 {publicId:CompleteCoursePublicId;requestId:string;coursePolicySHA256:string;initialHoleNumber:1}
/** POST /session5/course-detail-status; no paid request or reservation. */
export interface CompleteCourseStatusRequestV1 {publicId:CompleteCoursePublicId;coursePolicySHA256:string}
export interface CompleteCourseStatusV1 {
 schemaVersion:'soulgolf.complete-course-enrollment-status.v1';deliveryReady:boolean;publicId:CompleteCoursePublicId;coursePolicySHA256:string;enrollmentId:string;sessionId:string;active:true;checkedAt:number;validUntil:number;clientCertificateSHA256:string;binding:CourseBindingV1;
}
/** X-SoulGolf-Complete-Course-Envelope: Base64 JSON <=8192 chars/6144 decoded bytes.
 * Full upstream JSON (courses/tees/holes/gpsItems/data/image fields) follows unchanged.
 */
export interface CompleteCourseEnvelopeV1 {
 schemaVersion:'soulgolf.complete-course-delivery.v1';sourceClass:'STRACKA_INTERNAL';publicId:CompleteCoursePublicId;endpoint:'/courses/getCourseGroupDetail';coursePolicySHA256:string;binding:CourseBindingV1;initialHoleNumber:1;fetchedAt:number;displayUntil:number;
 contractVersion:'soulgolf.complete-course-contract.v1';associationSourceSHA256:string;nativeIntegrationCommit:string;devicePersistence:false;serverPersistence:false;
}
/** Internal native RAM selection: no fabricated layout or index-based hole matching. */
export interface CompleteCourseHoleSelectionV1 {sourceCourseIndex:number;courseId:string|number;sourceTeeIndex:number;teeId:string|number;holeId:number;holeNumber:number}

/** Authorization to calculate only from actual validated source points, not a claim of coverage. */
export interface CompleteCourseDistanceReviewV1 {
 providerEvidenceRef:'RYAN-WRITTEN-COORDINATES-20261118';inputUnit:'decimal-degrees';method:'haversine-mean-earth-radius-6371008.8m';outputUnit:'meters';yardsConversion:'meters-divided-by-0.9144';
 referenceCoordinateRoles:{teeGPSCoordinate:'tee-reference';approachGPSCoordinate:'approach-reference';greenGPSCoordinate:'green-reference'};
 markerRoles:{FrontMarker:'green-front';CenterMarker:'green-center';BackMarker:'green-back';TeeboxMarker:'tee';ApproachMarker:'approach'};
 markerCoordinateField:'gpsCoordinate';association:'exact-selected-hole-id';ambiguousMarkers:'withhold-role';outlineDerivedTargets:false;greenReferenceIsNotCenterOrPin:true;
 maximumFixAgeMs:15000;maximumFutureFixMs:2000;maximumHorizontalAccuracyMeters:20;maximumDisplayedDistanceMeters:2000;mockedFixAllowed:false;providerAccuracyMeters:null;
}

/** confirmedAt is current reconciliation time, not a rewritten email date. */
export type CompleteCoursePricingV1 =
 | {accountPriceCredits:1|2|3;priceSource:'owner-current-account-specific-confirmation';confirmedAt:number}
 | {accountPriceCredits:3;priceSource:'provider-account-specific-written-confirmation';evidenceRef:'RYAN-STONY-DETAIL-3CREDITS-20261117';quotedAt:1794951729000;confirmedAt:number};

/** Association version is signed along with its independently reviewed native commit/source hash.
 * V2 never changes an existing v1 signature or authorizes old legacy receiver bindings.
 * Root identity/geometry is independent of partial tee cards; no missing9/18 composition.
 */
export type CompleteCourseMembershipRule=
 | 'declared-course-tee-18-by-hole-id-v1'
 | 'root-holes-geometry-partial-tee-scorecards-v2'
 | 'reviewed-course-root-partial-scorecards-v3';
