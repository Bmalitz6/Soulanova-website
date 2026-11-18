import type {HoleOutlinesV1,NamedCoordinate} from '../outlinesV1/contract';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
export type MapPoint=Readonly<NamedCoordinate>;
export type SatelliteCamera=Readonly<{center:MapPoint;zoom:number;heading:0;pitch:0;altitude:number}>;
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
export function discoveryCamera(course:DiscoveryCourse,width:number,height:number):SatelliteCamera|null{
 const source=course.course;if(!source||source.demo||!source.location||!source.locationSource||!valid(source.location))return null;
 return{center:{...source.location},zoom:15,heading:0,pitch:0,altitude:1000};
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
