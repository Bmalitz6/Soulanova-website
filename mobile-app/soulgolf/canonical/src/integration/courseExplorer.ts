// Stable native/public-schema boundary. No auth client, storage, watcher or provider request.
export {ProviderHoleMap,ProviderVector} from '../components/ProviderHoleMap';
export type {ProviderHoleMapProps,ReferenceMarker,PreviewTee} from '../components/ProviderHoleMap';
export {COURSE_EXPLORER_CONTRACT} from '../domain/courseExplorerContract';
export {parseCourseGroupDetail,normalizeCourseGroupSelection,courseGroupSelectionId} from '../domain/strackaCourseGroup';
export type {SourceId,GroupReview,SelectionReview,DocumentedCourseGroup,GroupCourse,GroupTee,GroupGPS} from '../domain/strackaCourseGroup';
export {providerMapData} from '../domain/providerMap';
export type {Hole,Fix,Club,Unit,Coordinate} from '../domain/types';
export type {Provenance} from '../domain/courseLibrary';
export type {ShapeApproval} from '../domain/strackaShapes';

export {mapMeasurement} from '../domain/mapMeasurement';
export type {MeasurementMode,MapMeasurement} from '../domain/mapMeasurement';

export type {CourseExplorerSnapshot,SnapshotListener} from '../domain/explorerSnapshot';
export type {ReviewedHoleImagery} from '../domain/reviewedImagery';
