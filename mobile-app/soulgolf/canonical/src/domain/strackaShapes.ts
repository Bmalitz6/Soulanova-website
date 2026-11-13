// GPSCoordinateDto[][] structure only; nesting alone never establishes polygon topology.
import type {Coordinate,Feature} from './types.ts';
import {validCoordinate,distanceMeters} from './golf.ts';
import {pointInRing} from './holeGeometry.ts';
import {MERCATOR_LIMIT} from './mapProjection.ts';
import {reviewGPSTypeName} from './strackaGPSType.ts';
export type ShapeCoordinates={availability:'available'|'unavailable';groups:Coordinate[][];pointCount:number;topologyVerified:false};
export function parseGPSCoordinateShapes(value:unknown):ShapeCoordinates{
 if(value===null||value===undefined)return{availability:'unavailable',groups:[],pointCount:0,topologyVerified:false};
 if(!Array.isArray(value)||value.length>256)throw Error('Expected bounded GPSCoordinateDto[][]');let pointCount=0;
 const groups=value.map(group=>{if(!Array.isArray(group))throw Error('Expected coordinate group array');return group.map(p=>{
  if(!p||typeof p!=='object'||Array.isArray(p)||!validCoordinate(p)||++pointCount>10000)throw Error('Invalid or excessive named shape coordinates');return{latitude:p.latitude,longitude:p.longitude};
 });});return{availability:'available',groups,pointCount,topologyVerified:false};
}
export type ShapeObservation={courseRecordId:string;holeId:number;holeNumber:number;gpsItemIndex:number;gpsType:unknown;shapes:ShapeCoordinates};
export type ReviewedShapeFeature=Feature&{properties:Feature['properties']&{appPartIndex:number}};
export type ShapeApproval={courseRecordId:string;holeId:number;holeNumber:number;gpsItemIndex:number;approvedGroups:Coordinate[][];gpsTypeName:string;kind:'green'|'fairway'|'bunker'|'water'|'tee';topology:'polygon-rings'|'independent-polygons';coordinateSystem:'EPSG:4326';wireFormatVerified:true;membershipVerified:true;topologyVerified:true;typeMeaningVerified:true;dataUsePermitted:true;evidence:{wire:string;membership:string;topology:string;type:string;crs:string;license:string};bounds:{west:number;east:number;south:number;north:number};sourceId:string;source:string;license:string;fetchedAt:number;expiresAt:number};
// Candidate pairs, not automatic interpretation: every conversion still requires a bound approval.
const candidates={green:'GreenTrace',fairway:'FairwayTrace',bunker:'BunkerTrace',water:'WaterTrace',tee:'TeeBoxTrace'} as const;
const cross=(a:number[],b:number[],c:number[])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const on=(a:number[],b:number[],p:number[])=>cross(a,b,p)===0&&p[0]>=Math.min(a[0],b[0])&&p[0]<=Math.max(a[0],b[0])&&p[1]>=Math.min(a[1],b[1])&&p[1]<=Math.max(a[1],b[1]);
function intersects(a:number[],b:number[],c:number[],d:number[]){const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);return(x*y<0&&z*w<0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);}
function ring(points:Coordinate[]){if(points.length<4||points.length>2000)throw Error('Unsupported polygon vertex count');const r=points.map(p=>[p.longitude,p.latitude]);if(r[0][0]!==r.at(-1)![0]||r[0][1]!==r.at(-1)![1])throw Error('Unclosed polygon; no inferred closing vertex');
 let area=0;for(let i=0;i<r.length-1;i++){if(r[i][0]===r[i+1][0]&&r[i][1]===r[i+1][1])throw Error('Duplicate adjacent vertex');area+=(r[i][0]-r[0][0])*(r[i+1][1]-r[0][1])-(r[i+1][0]-r[0][0])*(r[i][1]-r[0][1]);for(let j=i+1;j<r.length-1;j++){if(j===i+1||i===0&&j===r.length-2)continue;if(intersects(r[i],r[i+1],r[j],r[j+1]))throw Error('Self-intersecting polygon');}}
 if(Math.abs(area)<1e-16)throw Error('Degenerate polygon');return r;}
function ringsIntersect(a:number[][],b:number[][]){for(let i=0;i<a.length-1;i++)for(let j=0;j<b.length-1;j++)if(intersects(a[i],a[i+1],b[j],b[j+1]))return true;return false;}
export function prepareReviewedShapeFeatures(observation:ShapeObservation,approval:ShapeApproval|undefined,now=Date.now(),sourceExpiresAt=0):{status:'ready';features:ReviewedShapeFeature[];expiresAt:number;greenTargetsDerived:false}|{status:'unavailable';reason:string}{
 try{
  const a=approval,o=observation;if(!a||!Number.isFinite(now)||!Number.isFinite(sourceExpiresAt)||sourceExpiresAt<=now||!Number.isFinite(a.fetchedAt)||a.fetchedAt<0||a.fetchedAt>now||!Number.isFinite(a.expiresAt)||a.expiresAt<=now||a.coordinateSystem!=='EPSG:4326'||![a.wireFormatVerified,a.membershipVerified,a.topologyVerified,a.typeMeaningVerified,a.dataUsePermitted].every(v=>v===true)||!['wire','membership','topology','type','crs','license'].every(k=>typeof a.evidence?.[k as keyof ShapeApproval['evidence']]==='string'&&a.evidence[k as keyof ShapeApproval['evidence']].trim().length>=5))throw Error();
  if(a.courseRecordId!==o.courseRecordId||a.holeId!==o.holeId||a.holeNumber!==o.holeNumber||a.gpsItemIndex!==o.gpsItemIndex||!Number.isSafeInteger(o.holeId)||!Number.isInteger(o.holeNumber)||o.holeNumber<1||o.holeNumber>18||!Number.isInteger(o.gpsItemIndex)||o.gpsItemIndex<0||JSON.stringify(a.approvedGroups)!==JSON.stringify(o.shapes.groups))throw Error();
  const label=reviewGPSTypeName(o.gpsType);if(label.status!=='recognized-name'||label.name!==a.gpsTypeName||candidates[a.kind]!==label.name||!a.sourceId?.trim()||!a.source?.trim()||!a.license?.trim())throw Error();
  const shape=parseGPSCoordinateShapes(o.shapes.groups);if(shape.availability!=='available'||!shape.groups.length||!shape.pointCount)throw Error();
  const b=a.bounds;if(!b||![b.west,b.east,b.south,b.north].every(Number.isFinite)||b.west>=b.east||b.south>=b.north||b.west< -180||b.east>180||b.south< -MERCATOR_LIMIT||b.north>MERCATOR_LIMIT)throw Error();
  const points=shape.groups.flat();if(points.some(p=>p.longitude<b.west||p.longitude>b.east||p.latitude<b.south||p.latitude>b.north||distanceMeters(points[0],p)>2500))throw Error();
  const rings=shape.groups.map(ring);let polygons:number[][][][];
  if(a.topology==='polygon-rings'){for(let i=1;i<rings.length;i++){if(ringsIntersect(rings[0],rings[i])||!shape.groups[i].slice(0,-1).every(p=>pointInRing(p,rings[0])))throw Error();for(let j=1;j<i;j++)if(ringsIntersect(rings[j],rings[i])||pointInRing(shape.groups[i][0],rings[j])||pointInRing(shape.groups[j][0],rings[i]))throw Error();}polygons=[rings];}
  else if(a.topology==='independent-polygons')polygons=rings.map(r=>[r]);else throw Error();
  return{status:'ready',features:polygons.map((coordinates,index)=>({type:'Feature',geometry:{type:'Polygon',coordinates},properties:{kind:a.kind,hole:o.holeNumber,sourceId:a.sourceId,appPartIndex:index,source:a.source,license:a.license}})),expiresAt:Math.min(a.expiresAt,sourceExpiresAt),greenTargetsDerived:false};
 }catch{return{status:'unavailable',reason:'Shape rendering requires verified identity, wire format, topology, coordinates, license and original source window.'};}
}
