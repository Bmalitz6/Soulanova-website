/** Session5 -> Session3 review contract. Licensed values exist only in authorized device RAM.
 * Types describe shape, not proof of authorization/validation. Enforce accompanying normative MD.
 * No course/tee/scorecard synthesis, GeoJSON inference, polygon filling or range targets.
 */
export type SourceGPSFeature = 'HoleBoundry' | 'GreenTrace' | 'FairwayTrace' |
  'BunkerTrace' | 'WaterTrace' | 'TeeboxTrace' | 'CartpathTrace' | 'WaterPath';
export interface NamedCoordinate { readonly latitude: number; readonly longitude: number }
export interface SourceChainV1 {
  readonly sourceItemIndex: number;
  readonly sourceShapeIndex: number;
  readonly sourceHoleId: number;
  readonly sourceType: SourceGPSFeature;
  readonly points: readonly NamedCoordinate[];
  readonly closure: 'explicitly-closed' | 'open-as-supplied';
  readonly topology: 'single-chain' | 'multiple-shapes-unresolved';
  readonly semanticReview: 'trace-candidate' | 'provider-path-unreviewed';
  readonly fill: 'none';
  readonly pointsModified: false;
}
export interface HoleOutlinesV1 {
  readonly schemaVersion: 'soulgolf.hole-outlines.v1';
  readonly sourceClass: 'STRACKA_INTERNAL' | 'SCHEMA_FIXTURE';
  readonly publicId: string;
  readonly selection: {
    readonly sourceLayoutIndex: number;
    readonly sourceLayoutId: string | number | null;
    readonly holeId: number;
    readonly holeNumber: number;
  };
  readonly source: {
    readonly endpoint: '/courses/getCourseGroupGPS';
    readonly fetchedAt: number;
    readonly displayUntil: number;
    readonly representation: 'gpsItems' | 'compressed-data';
    readonly attribution: string;
  };
  readonly binding: {
    readonly memberScope: string;
    readonly installationScope: string;
    readonly grantScope: string;
  };
  readonly coordinateReview: {
    readonly fieldOrder: 'named-latitude-longitude';
    readonly crs: 'provider-geographic-unconfirmed' | 'EPSG:4326';
    readonly evidenceRef: string | null;
    readonly bounds: { readonly west: number; readonly east: number; readonly south: number; readonly north: number };
    readonly boundsEvidenceRef: string;
  };
  readonly outlines: readonly SourceChainV1[];
  readonly quarantined: readonly { readonly sourceItemIndex: number; readonly sourceShapeIndex: number | null; readonly reason: string }[];
  readonly review: {
    readonly state: 'blocked' | 'outline-development-reviewed';
    readonly licenseEvidenceRef: string | null;
    readonly coordinateEvidenceRef: string | null;
    readonly selectionEvidenceRef: string | null;
    readonly reviewerEvidenceRef: string | null;
    readonly strictFullCourseAccepted: false;
  };
  readonly capabilities: {
    readonly polygonFill: false;
    readonly greenTargets: false;
    readonly frontCenterBackYardages: false;
    readonly liveDistances: false;
    readonly imagery: false;
    readonly devicePersistence: false;
    readonly serverPersistence: false;
    readonly watchTransfer: false;
  };
}
