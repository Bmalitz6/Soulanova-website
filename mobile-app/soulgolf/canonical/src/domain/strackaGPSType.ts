// Complete 35-name PUBLIC catalog supplied by owner. Array positions are NOT numeric wire values.
export const DOCUMENTED_GPS_TYPE_NAMES=Object.freeze([
 'FrontMarker','CenterMarker','BackMarker','TeeBoxMarker','ApproachMarker','SprinklerMarker','DistanceMarker',
 'TeeBoxTrace','FairwayTrace','GreenTrace','BunkerTrace','WaterTrace','GenericTrace','ContourTrace','CartpathTrace','VegetationTrace','TreesTrace',
 'WaterPath','CartpathPath','DistancePath','DownSlopeRadius','UpSlopeRadius','LeafyTree','PineTree','ShrubTree','PalmTree','ElevationPath','HazardPath','YardageGreenFront','YardageBackofTee',
 'OuterArrows','FairwayArrows','WidthPath','HoleBoundry','SLAnchorMarker',
] as const);
export const GPS_TYPE_CATALOG_STATUS=Object.freeze({complete:true,namesReceived:35,ownerReportedTotal:35,wireFormatVerified:false,numericMappingEnabled:false,geometryMappingEnabled:false});
export type GPSTypeNameReview={status:'recognized-name';name:typeof DOCUMENTED_GPS_TYPE_NAMES[number];mappingEnabled:false}|{status:'numeric-definition-unavailable'|'unknown-name'|'unavailable'|'invalid-type';mappingEnabled:false};
export function reviewGPSTypeName(value:unknown):GPSTypeNameReview{
 if(value===null||value===undefined)return{status:'unavailable',mappingEnabled:false};
 if(typeof value==='number')return{status:Number.isSafeInteger(value)?'numeric-definition-unavailable':'invalid-type',mappingEnabled:false};
 if(typeof value!=='string')return{status:'invalid-type',mappingEnabled:false};
 if((DOCUMENTED_GPS_TYPE_NAMES as readonly string[]).includes(value))return{status:'recognized-name',name:value as typeof DOCUMENTED_GPS_TYPE_NAMES[number],mappingEnabled:false};
 return{status:'unknown-name',mappingEnabled:false};
}
