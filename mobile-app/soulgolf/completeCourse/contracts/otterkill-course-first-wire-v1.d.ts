/** REVIEW CANDIDATE ONLY. No wire object is authority until verified/stored by native.
 * Signatures cover exact UTF8 payload bytes; hashes are lowercase SHA256 of those bytes.
 * All times epoch ms, positive safe integers. Root package <=65536; payload <=32768.
 */
export type SHA256 = string;
export interface SignedMetadataV1 {algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}
export interface CourseBindingV1 {memberScope:string;installationScope:string;grantScope:string}
export interface CourseSelectionV1 {sourceLayoutIndex:number;sourceLayoutId:string|number|null;holeId:number;holeNumber:number}
export interface OtterkillCoursePolicyV1 {
 schemaVersion:'soulgolf.gps.real-course-policy.v1';
 enrollmentId:string;clientCertificateSHA256:SHA256;stableProfileSHA256:SHA256;
 sourceClass:'STRACKA_INTERNAL';publicId:'2FYFPX7Z';endpoint:'/courses/getCourseGroupGPS';
 binding:CourseBindingV1;initialHoleNumber:1;
 association:{schemaVersion:'soulgolf.course-runtime-association.v1';algorithmSourceSHA256:SHA256;layoutRule:'unique-valid-declared-18-quarantine-nonselected-v1';expectedHoleNumbers:readonly number[]};
 coordinateReview:{fieldOrder:'named-latitude-longitude';crs:'provider-geographic-unconfirmed';bounds:{west:-74.26;east:-74.19;south:41.43;north:41.49};boundsEvidenceRef:'OSM-WAY-296970960-V7-COARSE-REGION-20261118'};
 courseReviewEvidence:string;licenseEvidenceRef:'RYAN-PRIVATE-INTERNAL-MAPS-20261112-NO-SERVER-CACHE-20261113';reviewerEvidenceRef:string;
 approvedAt:number;expiresAt:number;licenseUntil:number;hostUntil:number;displayUntil:number;
 maximumRequests:1;maximumCredits:3;
 pricing:{accountPriceCredits:1|2|3;priceSource:'owner-current-account-specific-confirmation';confirmedAt:number};
 serverPersistence:false;devicePersistence:false;noAITransfer:true;
 capabilities:{unfilledSourceChains:true;polygonFill:false;greenTargets:false;frontCenterBackYardages:false;liveDistances:false;imagery:false;watchTransfer:false};
}
/** Explicit separately reviewed capability amendment; never inferred from a synthetic session.
 * Native owner confirms import against protected existing CA; store only in protected Keychain.
 * Does not modify CA/cert/key or extend stable enrollment, paid grant or data expiry.
 */
export interface RealSourceCapabilityV1 {
 schemaVersion:'soulgolf.gps.real-source-capability.v1';
 enrollmentId:string;clientCertificateSHA256:SHA256;stableProfileSHA256:SHA256;
 memberScope:string;installationScope:string;
 allowedSourceClass:'STRACKA_INTERNAL';publicId:'2FYFPX7Z';coursePolicySHA256:SHA256;
 issuedAt:number;expiresAt:number;
}
export interface RealCourseReviewPackageV1 {
 schemaVersion:'soulgolf.gps.real-course-review-package.v1';createdAt:number;importBy:number;
 enrollmentId:string;clientCertificateSHA256:SHA256;
 policy:OtterkillCoursePolicyV1;signedPolicy:SignedMetadataV1;
 capability:RealSourceCapabilityV1;signedCapability:SignedMetadataV1;
}
/** Distinct POST /session5/otterkill-course-gps-once. No preclaimed static hole/layout IDs. */
export interface CourseAcquisitionRequestV1 {
 publicId:'2FYFPX7Z';requestId:string;coursePolicySHA256:SHA256;initialHoleNumber:1;
}
/** TLS-authenticated X-SoulGolf-Course-Envelope; <=8192 Base64 characters and <=6144 decoded bytes.
 * Native matches exact protected policy/binding/hash and timing before decoding body.
 * Selection MUST NOT appear here; reject v1 static-selection envelope on this route.
 */
export interface CourseDeliveryEnvelopeV2 {
 schemaVersion:'soulgolf.gps-course-delivery.v2';sourceClass:'STRACKA_INTERNAL';
 publicId:'2FYFPX7Z';endpoint:'/courses/getCourseGroupGPS';coursePolicySHA256:SHA256;
 binding:CourseBindingV1;initialHoleNumber:1;fetchedAt:number;displayUntil:number;
 contractCommit:'19ffb90f05d983eac16194dc87e494bcfdfe38ce';
 parserCommit:'cbe43755dbffd68a60da860b4db34f17d78e4e88';
 devicePersistence:false;serverPersistence:false;
}
/** Internal native-only RAM result AFTER authenticated envelope + bounded body association.
 * Existing course consumer receives separate actual-ID HostReviews; original envelope retained.
 */
export interface ResolvedCourseAuthorityV1 {
 scope:'soulgolf.course-outline-ram.v1';courseReviewEvidence:string;
 coursePolicySHA256:SHA256;originalCourseEnvelope:CourseDeliveryEnvelopeV2;
 acquisitionSelection:CourseSelectionV1;permittedSelections:readonly CourseSelectionV1[];
 fetchedAt:number;displayUntil:number;binding:CourseBindingV1;
}
