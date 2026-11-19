import type {CompleteCourseAssociationCandidateV3,PartialTeeCardAssociationV2,PartialTeeRowReferenceV2,RootHoleSelectionV2} from './complete-course-association-v2';
export type CompletePoint={latitude:number;longitude:number};
export type CompleteBounds={west:number;east:number;south:number;north:number};
export type ScorecardUnit='yards'|'meters'|'provider-unconfirmed';
export type ScorecardUnitReview={unit:'yards'|'meters';evidenceRef:string}|{unit:'provider-unconfirmed';evidenceRef?:null};
export interface ProviderFact {value:number;sourcePath:string;providedBy:'STRACKA'}
export interface PublishedDistance extends ProviderFact {unit:ScorecardUnit;evidenceRef:string|null}
export interface CompleteFacts {par:ProviderFact|null;handicapAllocation:ProviderFact|null;publishedDistance:PublishedDistance|null}
export interface ProviderReference {point:CompletePoint;role:'tee-reference'|'approach-reference'|'green-reference';sourcePath:string;providedBy:'STRACKA';kind:'provider-reference'}
export interface CompleteReferences {tee:ProviderReference|null;approach:ProviderReference|null;green:ProviderReference|null}
export interface CompleteGeometry {key:string;sourceType:string;sourcePath:string;points:readonly CompletePoint[];explicitlyClosed:boolean;fillAllowed:false;providedBy:'STRACKA'}
export interface ProviderMarker {point:CompletePoint;role:'green-front'|'green-center'|'green-back'|'tee'|'approach'|'sprinkler'|'distance-marker'|'anchor';kind:'provider-marker';providedBy:'STRACKA';sourceType:string;sourcePath:string;hazardMeaning:null}
export interface NormalizedHole extends RootHoleSelectionV2 {sourcePath:string;facts:CompleteFacts;references:CompleteReferences;geometry:readonly CompleteGeometry[];markers:readonly ProviderMarker[]}
export interface NormalizedTeeRow extends PartialTeeRowReferenceV2 {sourcePath:string;facts:CompleteFacts;references:CompleteReferences}
export interface NormalizedTeeCard extends PartialTeeCardAssociationV2 {
 courseName:string|null;teeName:string|null;courseHoleType:string|null;courseTeeType:string|null;teeType:string|null;teeColorType:string|null;sourcePath:string;
 rating:ProviderFact|null;slope:ProviderFact|null;par:ProviderFact|null;publishedDistance:PublishedDistance|null;holes:readonly NormalizedTeeRow[];
}
export interface CompleteCoverage {
 rootIdentities:number;numberedHoles:number;sourceGPSRecords:number;associatedGPSRecords:number;holesWithGeometry:number;
 featureChainCounts:Readonly<Record<string,number>>;featureHoleCounts:Readonly<Record<string,number>>;markerCounts:Readonly<Record<string,number>>;
 referenceCounts:{tee:number;approach:number;green:number};
}
export interface NormalizedCompleteCourse {
 schemaVersion:'soulgolf.complete-course-normalized.v1';publicId:string;name:string|null;association:CompleteCourseAssociationCandidateV3;
 holes:readonly NormalizedHole[];teeCards:readonly NormalizedTeeCard[];providerFrontTeeId:number|null;providerBackTeeId:number|null;
 scorecardUnit:{unit:ScorecardUnit;evidenceRef:string|null};hazardTargets:readonly never[];hazardTargetStatus:'provider-semantics-unconfirmed';
 issues:readonly {code:string;source:string;index:number}[];coverage:CompleteCoverage;
}
export interface SelectedNormalizedHole extends NormalizedHole {publicId:string;selectedTee:NormalizedTeeCard|null;selectedTeeRow:NormalizedTeeRow|null}
export interface SoulanovaCalculatedDistance {meters:number;yards:number;calculatedBy:'Soulanova';method:'haversine-mean-earth-radius-6371008.8m';originKind:'device-gps'|'tee-preview';targetProvidedBy:'STRACKA';targetRole:string;targetSourcePath:string}
export declare const COMPLETE_NORMALIZATION_LIMITS:Readonly<{groups:32;groupPoints:256;responsePoints:50000}>;
export declare const COMPLETE_NORMALIZATION_VERSION:'soulgolf.complete-course-normalized.v1';
export declare const COMPLETE_GEOMETRY_TYPES:readonly string[];
export declare const COMPLETE_MARKER_ROLES:Readonly<Record<string,string>>;
export declare function completeCoordinate(value:unknown,bounds:CompleteBounds):CompletePoint|null;
/** No authority is created. Caller gates every retained/read projection by original native acquisition. */
export declare function normalizeCompleteCourse(root:unknown,gpsItems:readonly unknown[]|null|undefined,review:{expectedPublicId:string;bounds:CompleteBounds;scorecardUnit?:ScorecardUnitReview}):NormalizedCompleteCourse;
export declare function selectNormalizedCompleteHole(course:NormalizedCompleteCourse,holeNumber:number,selection?:{courseId?:string|number;teeId?:string|number}):SelectedNormalizedHole|null;
export declare function calculateCompleteTargetDistance(origin:CompletePoint&{timestamp?:number;horizontalAccuracy?:number;mocked?:boolean},target:ProviderMarker|ProviderReference,options:{originKind:'device-gps'|'tee-preview';now?:number}):SoulanovaCalculatedDistance|null;
