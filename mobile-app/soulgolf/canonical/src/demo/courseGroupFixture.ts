// Generated fictional values ONLY. Public field names are not a claim of real course coverage.
import {parseCourseGroupDetail,normalizeCourseGroupSelection,courseGroupSelectionId} from '../domain/strackaCourseGroup.ts';
import type {SourceId} from '../domain/strackaCourseGroup.ts';
import type {Provenance} from '../domain/courseLibrary.ts';
import type {ShapeApproval} from '../domain/strackaShapes.ts';
export const DEMO_GROUP_REVIEW={topLevelHoleIdField:'DEMOHoleId',topLevelHoleNumberField:'DEMOHoleNumber',topLevelMembershipReviewed:true as const};
const definitions:readonly (readonly [string,'fairway'|'green'|'bunker'|'water'|'tee',number,number,number,number])[]=[['FairwayTrace','fairway',35,35.001,-80.0002,-79.9998],['GreenTrace','green',35.001,35.0013,-80.0002,-79.9998],['BunkerTrace','bunker',35.0009,35.00105,-80.00045,-80.00025],['WaterTrace','water',35.0004,35.0007,-79.9997,-79.9995],['TeeBoxTrace','tee',34.9999,35.00005,-80.00008,-79.99992]];
export function makeCourseGroupFixture(){
 const tees=(base:number,count:number)=>[10,20].map(teeId=>({teeId,teeName:teeId===10?'DEMO White':'DEMO Gold',teeColorType:null,holes:Array.from({length:count},(_,i)=>({holeId:base+i+1,holeNumber:i+1,holeName:`DEMO hole ${i+1}`,par:teeId===20&&i===0?3:i%3===0?5:4,yardage:(teeId===10?370:310)+i*2,allocation:i+1,isHoleActive:true,teeGPSCoordinate:i===0?{latitude:teeId===10?35:35.00005,longitude:-80}:null,approachGPSCoordinate:null,greenGPSCoordinate:i===0?{latitude:35.00115,longitude:-80}:null}))}));
 return{courseGroupId:500,publicId:'DEMO-course-group',slug:'demo-fictional-group',name:'DEMO Fictional Golf Group',facility:{gpsCoordinate:{latitude:35,longitude:-80.002}},courses:[{courseId:101,name:'DEMO North · 18 holes',courseHoleType:null,tees:tees(1000,18)},{courseId:202,name:'DEMO South · 9 holes',courseHoleType:null,tees:tees(2000,9)}],holes:[...Array.from({length:18},(_,i)=>({DEMOHoleId:1001+i,DEMOHoleNumber:i+1})),...Array.from({length:9},(_,i)=>({DEMOHoleId:2001+i,DEMOHoleNumber:i+1}))],gpsItems:[...definitions.map(([gpsType,,south,north,west,east])=>({holeId:1001,gpsType,gpsCoordinate:null,shapes:[[{latitude:south,longitude:west},{latitude:south,longitude:east},{latitude:north,longitude:east},{latitude:north,longitude:west},{latitude:south,longitude:west}]]})),{holeId:1001,gpsType:'FrontMarker',gpsCoordinate:{latitude:35.001,longitude:-80},shapes:[]}]};
}
export function demoCourseGroupSelection(raw:ReturnType<typeof makeCourseGroupFixture>,courseId:SourceId,teeId:SourceId,fetchedAt:number,now:number,includeReviewedShapes=true){
 const group=parseCourseGroupDetail(raw,DEMO_GROUP_REVIEW),course=group.courses.find(c=>c.courseId===courseId),tee=course?.tees.find(t=>t.teeId===teeId);if(!course||!tee)throw Error('DEMO selection missing');
 const provenance:Provenance={provider:'DEMO',recordId:group.publicId,version:'DEMO-course-group-1',attribution:'DEMO generated fixture · no actual STRACKA data',license:'CC0-1.0',fetchedAt,expiresAt:fetchedAt+600000,audience:'private-testing',coordinateSystem:'EPSG:4326',distanceUnit:'yd'};
 const geometryApprovals:ShapeApproval[]=includeReviewedShapes?group.gpsItems.flatMap(item=>{const definition=definitions.find(d=>d[0]===item.gpsTypeName),hole=tee.holes.find(h=>h.holeId===item.holeId);if(!definition||!hole)return[];return[{courseRecordId:courseGroupSelectionId(group.publicId,courseId,teeId),holeId:hole.holeId,holeNumber:hole.holeNumber,gpsItemIndex:item.sourceIndex,approvedGroups:item.shapes.groups.map(group=>group.map(point=>({...point}))),gpsTypeName:definition[0],kind:definition[1],topology:'polygon-rings',coordinateSystem:'EPSG:4326',wireFormatVerified:true,membershipVerified:true,topologyVerified:true,typeMeaningVerified:true,dataUsePermitted:true,evidence:{wire:'DEMO fixture string contract, not provider runtime',membership:'DEMO fixture IDs',topology:'DEMO explicitly closed exterior rings',type:'DEMO fixture kind definitions',crs:'DEMO WGS84 fixture',license:'DEMO generated CC0 geometry'},bounds:{west:-80.01,east:-79.99,south:34.99,north:35.01},sourceId:`DEMO gpsItems[${item.sourceIndex}]`,source:provenance.attribution,license:provenance.license,fetchedAt,expiresAt:provenance.expiresAt}];}):[];
 return{group,record:normalizeCourseGroupSelection(group,{courseId,teeId,selectedMembershipReviewed:true,yardageUnitsReviewed:true,geometryApprovals},provenance,now,true)};
}

// Expanded offline demo only: five independently authored polygons per North hole.
// Translation generates fictional fixtures, NEVER fills missing real provider geometry.
export function makeExplorerFixture(){
 const raw=makeCourseGroupFixture();raw.gpsItems=[];
 for(let i=0;i<18;i++){
  const dy=Math.floor(i/6)*.003,dx=(i%6)*.0015,holeId=1001+i;
  for(const [gpsType,,south,north,west,east] of definitions)raw.gpsItems.push({holeId,gpsType,gpsCoordinate:null,shapes:[[{latitude:south+dy,longitude:west+dx},{latitude:south+dy,longitude:east+dx},{latitude:north+dy,longitude:east+dx},{latitude:north+dy,longitude:west+dx},{latitude:south+dy,longitude:west+dx}]]});
  for(const tee of raw.courses[0].tees){tee.holes[i].teeGPSCoordinate={latitude:35+dy+(tee.teeId===20?.00005:0),longitude:-80+dx};tee.holes[i].greenGPSCoordinate={latitude:35.00115+dy,longitude:-80+dx};}
 }
 return raw;
}
