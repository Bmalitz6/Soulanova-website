// On-device-only documented DTO validation. No provider requests, logging, persistence or inferred features.
export type DeliveryClass='SCHEMA_FIXTURE'|'STRACKA_INTERNAL';
export type OutlinePoint={latitude:number;longitude:number};
export type Outline={kind:string;points:OutlinePoint[]};
export type DeliveredHole={id:number;number:number;par:number|null;publishedYardage:number|null;outlines:Outline[]};
export type DeliveredTee={id:string|number;name:string;holes:DeliveredHole[]};
export type DeliveredCourse={id:string|number;name:string;tees:DeliveredTee[]};
export type GeometryKind='tee'|'fairway'|'green'|'bunker'|'water'|'hole boundary';
export type SourceGeometryCounts={gpsItemsState:'missing'|'null'|'array';gpsRecords:number;recognizedRecords:number;unsupportedRecords:number;recordsByKind:Record<GeometryKind,number>;emptyPaths:number};
export type DeliveredGroup={sourceClass:DeliveryClass;publicId:string;name:string;courses:DeliveredCourse[];expiresAt:number;attribution:string;geometryCounts?:SourceGeometryCounts};
const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Documented course object required');return v as Record<string,unknown>;};
const list=(v:unknown,max:number):unknown[]=>{if(!Array.isArray(v)||v.length>max)throw Error('Documented bounded array required');return v;};
const text=(v:unknown)=>{if(typeof v!=='string'||!v.trim()||v.length>200)throw Error('Source label unavailable');return v;};
const id=(v:unknown)=>{if(typeof v==='string'&&v.trim().length>0&&v.length<=150||typeof v==='number'&&Number.isSafeInteger(v))return v as string|number;throw Error('Source ID unavailable');};
const integer=(v:unknown,min:number,max:number)=>{if(!Number.isInteger(v)||(v as number)<min||(v as number)>max)throw Error('Source number unavailable');return v as number;};
const kinds:Record<string,string>={HoleBoundry:'hole boundary',TeeboxTrace:'tee',TeeBoxTrace:'tee',FairwayTrace:'fairway',GreenTrace:'green',BunkerTrace:'bunker',WaterTrace:'water'};
export function validateDeliveredCourse(raw:unknown,scope:{sourceClass:DeliveryClass;publicId:string;expiresAt:number},now=Date.now()):DeliveredGroup{
 if(!['SCHEMA_FIXTURE','STRACKA_INTERNAL'].includes(scope.sourceClass)||!Number.isFinite(scope.expiresAt)||scope.expiresAt<=now)throw Error('Current approved delivery required');
 const root=obj(raw);if(root.publicId!==scope.publicId)throw Error('Exact course-group mismatch');
 const top=new Map<number,number|null>();for(const h of list(root.holes,500)){const v=obj(h),key=integer(v.holeId,0,Number.MAX_SAFE_INTEGER);if(top.has(key))throw Error('Duplicate source hole');top.set(key,v.holeNumber==null?null:integer(v.holeNumber,1,18));}
 const shapes=new Map<number,Outline[]>();let points=0;
 const geometryCounts:SourceGeometryCounts={gpsItemsState:root.gpsItems===undefined?'missing':root.gpsItems===null?'null':'array',gpsRecords:0,recognizedRecords:0,unsupportedRecords:0,recordsByKind:{tee:0,fairway:0,green:0,bunker:0,water:0,'hole boundary':0},emptyPaths:0};
 for(const g of list(root.gpsItems??[],5000)){const v=obj(g),hole=integer(v.holeId,0,Number.MAX_SAFE_INTEGER);if(!top.has(hole))throw Error('GPS source outside course membership');const kind=typeof v.gpsType==='string'?kinds[v.gpsType] as GeometryKind|undefined:undefined;geometryCounts.gpsRecords++;if(!kind){geometryCounts.unsupportedRecords++;continue;}geometryCounts.recognizedRecords++;geometryCounts.recordsByKind[kind]++;if(v.shapes==null)continue;
  for(const ring of list(v.shapes,256)){const coordinates=list(ring,4096);if(coordinates.length<2){geometryCounts.emptyPaths++;continue;}const path=coordinates.map(p=>{const c=obj(p);if(typeof c.latitude!=='number'||!Number.isFinite(c.latitude)||Math.abs(c.latitude)>85||typeof c.longitude!=='number'||!Number.isFinite(c.longitude)||Math.abs(c.longitude)>180||++points>100000)throw Error('Invalid bounded source coordinates');return{latitude:c.latitude,longitude:c.longitude};});if(!path.some(p=>p.latitude!==path[0].latitude||p.longitude!==path[0].longitude)){geometryCounts.emptyPaths++;continue;}const a=shapes.get(hole)??[];a.push({kind,points:path});shapes.set(hole,a);}
 }
 const courseIDs=new Set<string>();const courses=list(root.courses,100).map(c=>{const v=obj(c),courseID=id(v.courseId),key=typeof courseID+':'+courseID;if(courseIDs.has(key))throw Error('Duplicate course');courseIDs.add(key);const teeIDs=new Set<string>();const tees=list(v.tees,100).map(t=>{const q=obj(t),teeID=id(q.teeId),key=typeof teeID+':'+teeID;if(teeIDs.has(key))throw Error('Duplicate tee');teeIDs.add(key);const numbers=new Set<number>();const holes=list(q.holes,18).map(h=>{const x=obj(h),holeID=integer(x.holeId,0,Number.MAX_SAFE_INTEGER),number=integer(x.holeNumber,1,18);if(numbers.has(number)||!top.has(holeID)||top.get(holeID)!==null&&top.get(holeID)!==number||x.isHoleActive===false)throw Error('Hole membership/number mismatch');numbers.add(number);return{id:holeID,number,par:typeof x.par==='number'&&Number.isInteger(x.par)&&x.par>=3&&x.par<=6?x.par:null,publishedYardage:x.yardage==null?null:integer(x.yardage,0,2000),outlines:shapes.get(holeID)??[]};});return{id:teeID,name:text(q.teeName),holes};});return{id:courseID,name:text(v.name),tees};});
 if(!courses.some(c=>c.tees.some(t=>t.holes.length)))throw Error('No supported source holes');
 return{sourceClass:scope.sourceClass,publicId:scope.publicId,name:text(root.name),courses,geometryCounts,expiresAt:scope.expiresAt,attribution:scope.sourceClass==='SCHEMA_FIXTURE'?'Generated schema-test fixture · not STRACKA data':'Source: STRACKA / Golf Intelligence · private Development use'};
}
