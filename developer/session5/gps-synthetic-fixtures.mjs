// Entirely fictional coordinates/IDs. Not Otterkill or licensed provider payloads.
const point=(latitude,longitude)=>({latitude,longitude});
const ring=(x,y,size=.001)=>[point(y,x),point(y,x+size),point(y+size,x+size),point(y+size,x),point(y,x)];
export function syntheticGPS() {
  const scope={publicId:'SYNTHETIC-NOT-A-COURSE', expectedHoleIds:[101,102], expectedHoleCount:2, bounds:{west:9,east:11,south:9,north:11}, requiredTraces:['TeeboxTrace','FairwayTrace','GreenTrace','HoleBoundry']};
  const holes=[101,102].map((holeId,i)=>({holeId,holeNumber:i+1,par:4,yardage:350,holeDataStats:{gpsCount:999},teeGPSCoordinate:point(10,10+i*.01),approachGPSCoordinate:point(10.001,10+i*.01),greenGPSCoordinate:point(10.002,10+i*.01)}));
  const gpsItems=holes.flatMap((h,i)=>[
    ...scope.requiredTraces.map((gpsType,j)=>({holeId:h.holeId,gpsType,shapes:[ring(10+i*.01+j*.002,10)]})),
    ...['FrontMarker','CenterMarker','BackMarker'].map((gpsType,j)=>({holeId:h.holeId,gpsType,gpsCoordinate:point(10+j*.0001,10+i*.01),shapes:[]})),
  ]);
  return {raw:{publicId:scope.publicId,layouts:[{holes}],gpsItems,profileImage:null,coverImage:null},scope};
}

// Explicit fictional 18-hole source, never inferred from a real course payload.
export const SYNTHETIC_COURSE_18='synthetic-reviewed-18-v1';
export function syntheticCourseGPS18(){
  const {scope}=syntheticGPS();
  const holes=Array.from({length:18},(_,i)=>({holeId:101+i,holeNumber:i+1,par:4,yardage:350,teeGPSCoordinate:point(10,10+i*.01),approachGPSCoordinate:point(10.001,10+i*.01),greenGPSCoordinate:point(10.002,10+i*.01)}));
  const gpsItems=holes.flatMap((h,i)=>[
    ...scope.requiredTraces.map((gpsType,j)=>({holeId:h.holeId,gpsType,shapes:[ring(10+i*.01+j*.002,10)]})),
    ...['FrontMarker','CenterMarker','BackMarker'].map((gpsType,j)=>({holeId:h.holeId,gpsType,gpsCoordinate:point(10+j*.0001,10+i*.01),shapes:[]})),
  ]);
  return {raw:{publicId:'SYNTHETIC-OTTERKILL',layouts:[{holes}],gpsItems,profileImage:null,coverImage:null},scope:{...scope,publicId:'SYNTHETIC-OTTERKILL',expectedHoleIds:holes.map(h=>h.holeId),expectedHoleCount:18}};
}
