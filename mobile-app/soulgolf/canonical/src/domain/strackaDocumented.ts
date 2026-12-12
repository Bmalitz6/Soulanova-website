// Owner-reported PUBLIC Swagger DTO fields. Not a live response/schema verification.
import type {Coordinate,Fix} from './types.ts';
import {validCoordinate,rangeTo} from './golf.ts';
import {reviewGPSTypeName} from './strackaGPSType.ts';
import type {GPSTypeNameReview} from './strackaGPSType.ts';
import {parseGPSCoordinateShapes} from './strackaShapes.ts';
import type {ShapeCoordinates} from './strackaShapes.ts';
export type DeclaredPoint={courseRecordId:string;holeId:number;origin:'scoring'|'gps';rowIndex:number;field:string;coordinate:Coordinate};
export type DocumentedScoringHole={holeId:number;holeNumber:number;holeName?:string;par?:number;publishedYardage?:number;sourceFields:Record<string,string|number|boolean|null>;points:DeclaredPoint[];gpsItems:{rowIndex:number;point?:DeclaredPoint;typeNameReview?:GPSTypeNameReview;shapeCoordinateReview?:ShapeCoordinates}[]};
function integer(v:unknown){if(!Number.isSafeInteger(v))throw Error('Integer source identity required');return v as number;}
function point(v:unknown,meta:Omit<DeclaredPoint,'coordinate'>):DeclaredPoint|undefined{if(v===null||v===undefined)return undefined;if(!validCoordinate(v))throw Error('Invalid named latitude/longitude fields');return{...meta,coordinate:{latitude:v.latitude,longitude:v.longitude}};}
export function parseDocumentedHoleData(courseRecordId:string,scoringHoles:unknown,gpsItems:unknown,options?:{reviewGPSTypeNames?:boolean;reviewShapeCoordinates?:boolean}){
 for(const key of ['reviewGPSTypeNames','reviewShapeCoordinates']as const)if(options?.[key]!==undefined&&typeof options[key]!=='boolean')throw Error('Review options must be boolean');
 if(typeof courseRecordId!=='string'||!courseRecordId.trim()||!Array.isArray(scoringHoles)||!scoringHoles.length||!Array.isArray(gpsItems))throw Error('Explicit selected scorecard/GPS arrays required');
 const ids=new Map<number,DocumentedScoringHole>(),numbers=new Set<number>();
 const holes=scoringHoles.map((h,rowIndex)=>{if(!h||typeof h!=='object')throw Error('Invalid scoring DTO');const holeId=integer(h.holeId),holeNumber=integer(h.holeNumber);if(ids.has(holeId)||numbers.has(holeNumber)||holeNumber<1||holeNumber>18)throw Error('Duplicate identity/number or unsupported hole number in selected configuration');
  const result:DocumentedScoringHole={holeId,holeNumber,sourceFields:{},points:[],gpsItems:[]};
  if(h.holeName!==null&&h.holeName!==undefined){if(typeof h.holeName!=='string')throw Error('Invalid hole name');result.holeName=h.holeName;}
  if(h.par!==null&&h.par!==undefined){const par=integer(h.par);if(par<3||par>6)throw Error('Unsupported published par');result.par=par;}
  if(h.yardage!==null&&h.yardage!==undefined){if(typeof h.yardage!=='number'||!Number.isFinite(h.yardage)||h.yardage<=0)throw Error('Invalid published yardage; units/sentinels require review');result.publishedYardage=h.yardage;}
  // Preserve source values without assigning handicap, alternate-hole or enum meanings.
  if(h.isHoleActive!==undefined&&h.isHoleActive!==null&&typeof h.isHoleActive!=='boolean')throw Error('Active status must be boolean or unavailable');
  for(const k of ['allocation','altHoleNumber','holeType','isHoleActive'])if(h[k]!==undefined){const v=h[k];if(v!==null&&!['string','number','boolean'].includes(typeof v)||typeof v==='number'&&!Number.isFinite(v))throw Error('Unsupported scalar field');result.sourceFields[k]=v;}
  for(const field of ['teeGPSCoordinate','approachGPSCoordinate','greenGPSCoordinate']){const p=point(h[field],{courseRecordId,holeId,origin:'scoring',rowIndex,field});if(p)result.points.push(p);}
  ids.set(holeId,result);numbers.add(holeNumber);return result;
 });
 gpsItems.forEach((g,rowIndex)=>{if(!g||typeof g!=='object')throw Error('Invalid GPS DTO');const holeId=integer(g.holeId),hole=ids.get(holeId);if(!hole)throw Error('GPS item does not belong to selected scorecard');
  // Multiple GPS items may legitimately reference one hole. No GPS item ID is documented.
  const p=point(g.gpsCoordinate,{courseRecordId,holeId,origin:'gps',rowIndex,field:'gpsCoordinate'}),typeNameReview=options?.reviewGPSTypeNames===true?reviewGPSTypeName(g.gpsType):undefined;if(typeNameReview?.status==='invalid-type')throw Error('Invalid GPSType representation');hole.gpsItems.push({rowIndex,...(p?{point:p}:{}),...(typeNameReview?{typeNameReview}:{}),...(options?.reviewShapeCoordinates===true?{shapeCoordinateReview:parseGPSCoordinateShapes(g.shapes)}:{})});
  // Default remains unread; opt-in shape review validates structure only, not geometry/targets.
 });
 return{holes,shapesEnabled:false,gpsTypeMappingEnabled:false,gpsTypeNameReviewEnabled:options?.reviewGPSTypeNames===true,shapeCoordinateReviewEnabled:options?.reviewShapeCoordinates===true,coordinateReferenceSystemVerified:false,yardageUnitsVerified:false};
}
export type PointApproval={courseRecordId:string;holeId:number;origin:DeclaredPoint['origin'];rowIndex:number;field:string;coordinate:Coordinate;coordinateSystem:'EPSG:4326';pointVerified:true;accuracyM:number;source:string;license:string;expiresAt:number};
// Returns meters. Caller must supply the ORIGINAL source-cache deadline, separately from point approval.
export function documentedPointDistance(fix:Fix|null,observation:DeclaredPoint|undefined,approval:PointApproval|undefined,now=Date.now(),sourceExpiresAt=0){
 if(!Number.isFinite(now)||!Number.isFinite(sourceExpiresAt)||sourceExpiresAt<=now||!observation||!approval||approval.expiresAt<=now||!Number.isFinite(approval.expiresAt)||approval.coordinateSystem!=='EPSG:4326'||approval.pointVerified!==true||approval.courseRecordId!==observation.courseRecordId||approval.holeId!==observation.holeId||approval.origin!==observation.origin||approval.rowIndex!==observation.rowIndex||approval.field!==observation.field||!validCoordinate(approval.coordinate)||approval.coordinate.latitude!==observation.coordinate.latitude||approval.coordinate.longitude!==observation.coordinate.longitude)return null;
 // Point approval supplies independent accuracy/provenance; field names alone never do.
 return rangeTo(fix,{...observation.coordinate,verified:true,accuracyM:approval.accuracyM,source:approval.source,license:approval.license},now);
}
