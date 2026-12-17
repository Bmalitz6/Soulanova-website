import type {CompleteHoleView,PointRole} from '../completeCourse/session';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';
import {validatedLayoutContext} from './layoutContext';
import {distanceMeters} from '../canonical/src/domain/golf';
type P={x:number;y:number};
const cross=(a:P,b:P)=>a.x*b.y-a.y*b.x;
const inside=(p:P,r:readonly P[])=>{let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i].y>p.y)!==(r[j].y>p.y)&&p.x<(r[j].x-r[i].x)*(p.y-r[i].y)/(r[j].y-r[i].y)+r[i].x)yes=!yes;return yes;};
export type GreenMeasures={source:'STRACKA boundary'|'FairwayMapper / OpenStreetMap boundary'|'Golfbert boundary';front:MapPoint;center:MapPoint;back:MapPoint;depthMeters:number};
type GreenBoundary={rings:readonly(readonly MapPoint[])[];source:GreenMeasures['source']};
// Calculated intersections of ONE validated, uniquely reference-containing source boundary.
// A scorecard reference is association evidence, NEVER an assumed center. No closing, filling,
// unions, inference from imagery or missing-ring repair. Ambiguous/concave multiple intervals withhold F/C/B.
export function calculatedGreen(hole:CompleteHoleView|null,origin:MapPoint|null,layout?:OwnerExportLayout|null,now=Date.now(),sourceGeometryComplete=false):GreenMeasures|null{
 if(!hole||hole.displayUntil<=now||!hole.green||!origin||distanceMeters(origin,hole.green)>2000)return null;
 const candidates:GreenBoundary[]=hole.chains.filter(c=>sourceGeometryComplete&&c.kind==='GreenTrace').map(c=>({rings:[c.points],source:'STRACKA boundary'}));
 if(!candidates.length&&layout?.kind==='fairwaymapper-osm'&&layout.sourceURL==='https://api.fairwaymapper.com/api/interpreter'&&layout.sourceHash&&layout.paths.has(hole.holeNumber))for(const c of layout.context?.get(hole.holeNumber)??[])if(c.kind==='green')candidates.push({rings:c.rings,source:'FairwayMapper / OpenStreetMap boundary'});
 return greenBoundaryTargets(hole.green,origin,candidates);
}

export function greenBoundaryTargets(ref:MapPoint,origin:MapPoint,candidates:readonly GreenBoundary[]):GreenMeasures|null{
 if(distanceMeters(origin,ref)>2000)return null;
 const sx=111195*Math.cos(ref.latitude*Math.PI/180),sy=111195;
 const project=(p:MapPoint):P=>({x:(p.longitude-ref.longitude)*sx,y:(p.latitude-ref.latitude)*sy}),unproject=(p:P):MapPoint=>({latitude:ref.latitude+p.y/sy,longitude:ref.longitude+p.x/sx});
 const valid=candidates.flatMap((c,i)=>{if(c.rings.length!==1||!validatedLayoutContext(String(i),'green',c.rings,{south:-85,north:85,west:-180,east:180}))return[];const ring=c.rings[0].map(project);if(ring.some(p=>Math.hypot(p.x,p.y)>150)||!inside({x:0,y:0},ring))return[];return[{ring,source:c.source}];});
 if(valid.length!==1)return null;const {ring,source}=valid[0];let twiceArea=0,cx=0,cy=0;for(let i=0;i<ring.length-1;i++){const k=cross(ring[i],ring[i+1]);twiceArea+=k;cx+=(ring[i].x+ring[i+1].x)*k;cy+=(ring[i].y+ring[i+1].y)*k;}
 if(Math.abs(twiceArea)/2<10||Math.abs(twiceArea)/2>15000)return null;
 const centroid={x:cx/(3*twiceArea),y:cy/(3*twiceArea)};if(!inside(centroid,ring))return null;
 const start=project(origin),dx=centroid.x-start.x,dy=centroid.y-start.y,len=Math.hypot(dx,dy);if(len<1)return null;const d={x:dx/len,y:dy/len},hits:number[]=[];
 if(inside(start,ring))return null;
 for(let i=0;i<ring.length-1;i++){const p={x:ring[i].x-start.x,y:ring[i].y-start.y},v={x:ring[i+1].x-ring[i].x,y:ring[i+1].y-ring[i].y},den=cross(d,v);if(Math.abs(den)<1e-8){if(Math.abs(cross(p,d))<.1)return null;continue;}const t=cross(p,v)/den,u=cross(p,d)/den;if(t>0&&u>=0&&u<=1){if(hits.some(n=>Math.abs(n-t)<.1))return null;hits.push(t);}}
 hits.sort((a,b)=>a-b);if(hits.length!==2||hits[1]-hits[0]<2||hits[1]-hits[0]>150)return null;const at=(t:number)=>({x:start.x+d.x*t,y:start.y+d.y*t}),mid=at((hits[0]+hits[1])/2);if(!inside(mid,ring))return null;
 return{source,front:unproject(at(hits[0])),center:unproject(mid),back:unproject(at(hits[1])),depthMeters:hits[1]-hits[0]};
}
export function greenDistanceRows(hole:CompleteHoleView|null,origin:MapPoint|null,layout?:OwnerExportLayout|null,now=Date.now(),sourceGeometryComplete=false){
 const computed=calculatedGreen(hole,origin,layout,now,sourceGeometryComplete);if(!computed||!origin)return[];
 return(['back','center','front'] as const).flatMap(k=>{const role=('green-'+k) as PointRole;if(hole?.targets.some(t=>t.role===role))return[];return[{role,meters:distanceMeters(origin,computed[k]),yards:distanceMeters(origin,computed[k])/.9144,calculated:true,source:computed.source}];});
}
