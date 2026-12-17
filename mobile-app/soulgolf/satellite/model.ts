import type {HoleOutlinesV1,NamedCoordinate} from '../outlinesV1/contract';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
export type MapPoint=Readonly<NamedCoordinate>;
export type SatelliteCamera=Readonly<{center:MapPoint;zoom:number;heading:number;pitch:0;altitude:number}>;
const valid=(p:MapPoint)=>Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=85&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180;
// Pure camera fit, not a distance or target calculation. North-up until associated tee/green evidence exists.
export function fitSatelliteCamera(points:readonly MapPoint[],width:number,height:number):SatelliteCamera|null{
 if(!points.length||points.length>50000||!points.every(valid)||!Number.isFinite(width)||!Number.isFinite(height)||width<100||height<100)return null;
 let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
 for(const p of points){west=Math.min(west,p.longitude);east=Math.max(east,p.longitude);south=Math.min(south,p.latitude);north=Math.max(north,p.latitude);}
 if(east-west>1||north-south>1)return null; // Course view only; no dateline or world-spanning repair.
 const merc=(lat:number)=>Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));
 const cx=(west+east)/2,cy=(merc(south)+merc(north))/2;
 const x=Math.max((east-west)/360,1e-7),y=Math.max((merc(north)-merc(south))/(2*Math.PI),1e-7);
 const zoom=Math.max(3,Math.min(20,Math.log2(Math.min((width-48)/(256*x),(height-64)/(256*y)))));
 return{center:{longitude:cx,latitude:(2*Math.atan(Math.exp(cy))-Math.PI/2)*180/Math.PI},zoom,heading:0,pitch:0,altitude:1000};
}
export function courseAreaCamera(center:MapPoint):SatelliteCamera|null{
 return valid(center)?{center,zoom:15,heading:0,pitch:0,altitude:1000}:null;
}
export function discoveryCamera(course:DiscoveryCourse,width:number,height:number):SatelliteCamera|null{
 const source=course.course;if(!source||source.demo||!source.location||!source.locationSource)return null;
 return courseAreaCamera(source.location);
}
// Never convert unconfirmed geographic fields to Google/WGS84 by merely renaming coordinates.
export function satelliteHole(dto:HoleOutlinesV1|null,now:number,width:number,height:number){
 const empty=(reason:string)=>({camera:null,chains:[] as {key:string;kind:string;points:readonly MapPoint[]}[],reason});
 if(!dto||dto.sourceClass!=='STRACKA_INTERNAL'||dto.source.displayUntil<=now)return empty('Verified hole locations are unavailable in this session.');
 if(dto.coordinateReview.crs!=='EPSG:4326'||dto.coordinateReview.fieldOrder!=='named-latitude-longitude'||!dto.coordinateReview.evidenceRef)return empty('Hole alignment is awaiting verified geographic coordinates.');
 if(dto.review.state!=='outline-development-reviewed'||!dto.review.licenseEvidenceRef||!dto.review.selectionEvidenceRef)return empty('Hole data is not approved for this map.');
 const b=dto.coordinateReview.bounds;
 if(![b.west,b.east,b.south,b.north].every(Number.isFinite)||b.west>=b.east||b.south>=b.north)return empty('Course bounds failed validation.');
 const chains=dto.outlines.map(f=>({key:f.sourceItemIndex+':'+f.sourceShapeIndex,kind:f.sourceType,points:f.points}));
 if(chains.length>2000||chains.some(c=>c.points.length<2||c.points.length>256||c.points.some(p=>!valid(p)||p.latitude<b.south||p.latitude>b.north||p.longitude<b.west||p.longitude>b.east)))return empty('Hole coordinates failed validation.');
 const camera=fitSatelliteCamera(chains.flatMap(c=>c.points),width,height);if(!camera)return empty('No supported hole outlines were supplied.');
 return{camera,chains,reason:''};
}

// Geometry math only: callers must establish actual endpoint roles, source binding and datum first.
// No trace centroid/first/last fallback. This function grants no native target or GPS authority.
export function fitTeeToGreenCamera(points:readonly MapPoint[],tee:MapPoint,green:MapPoint,width:number,height:number,padding={horizontal:48,vertical:64}):SatelliteCamera|null{
 if(!valid(tee)||!valid(green)||tee.latitude===green.latitude&&tee.longitude===green.longitude)return null;
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=padding.horizontal||height<=padding.vertical)return null;
 const all=[...points,tee,green];
 const north=fitSatelliteCamera(all,Math.max(100,width),Math.max(100,height));
 if(!north)return null;
 const rad=Math.PI/180,merc=(lat:number)=>Math.log(Math.tan(Math.PI/4+lat*rad/2))/(2*Math.PI);
 // Display rotation in the basemap projection, not a surveyed bearing or a measured range.
 const heading=(Math.atan2((green.longitude-tee.longitude)/360,merc(green.latitude)-merc(tee.latitude))/rad+360)%360;
 const cos=Math.cos(heading*rad),sin=Math.sin(heading*rad);
 const originX=north.center.longitude/360,originY=merc(north.center.latitude);
 let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
 for(const p of all){const x=p.longitude/360-originX,y=merc(p.latitude)-originY,rx=x*cos-y*sin,ry=x*sin+y*cos;left=Math.min(left,rx);right=Math.max(right,rx);bottom=Math.min(bottom,ry);top=Math.max(top,ry);}
 const rx=(left+right)/2,ry=(bottom+top)/2;
 const zoom=Math.max(3,Math.min(20,Math.log2(Math.min((width-padding.horizontal)/(256*Math.max(right-left,1e-7)),(height-padding.vertical)/(256*Math.max(top-bottom,1e-7))))));
 return{center:{longitude:(originX+rx*cos+ry*sin)*360,latitude:(2*Math.atan(Math.exp((originY-rx*sin+ry*cos)*2*Math.PI))-Math.PI/2)/rad},zoom,heading,pitch:0,altitude:1000};
}
