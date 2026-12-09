import {distanceMeters} from '../canonical/src/domain/golf';
import {validTouchPoint} from '../touchTarget/model';
import type {CompleteHoleView} from '../completeCourse/session';
import type {MapPoint} from './model';
import type {MapLabel} from './NativeSatelliteSurface';
type P={x:number;y:number};
const cross=(a:P,b:P)=>a.x*b.y-a.y*b.x,sub=(a:P,b:P):P=>({x:a.x-b.x,y:a.y-b.y}),dot=(a:P,b:P)=>a.x*b.x+a.y*b.y;
function simple(p:readonly P[]){
 const orient=(a:P,b:P,c:P)=>cross(sub(b,a),sub(c,a));
 const on=(a:P,b:P,c:P)=>Math.abs(orient(a,b,c))<1e-8&&c.x>=Math.min(a.x,b.x)-1e-8&&c.x<=Math.max(a.x,b.x)+1e-8&&c.y>=Math.min(a.y,b.y)-1e-8&&c.y<=Math.max(a.y,b.y)+1e-8;
 for(let i=0;i<p.length-1;i++)for(let j=i+2;j<p.length-1;j++){if(i===0&&j===p.length-2)continue;const a=p[i],b=p[i+1],c=p[j],d=p[j+1];if(orient(a,b,c)*orient(a,b,d)<0&&orient(c,d,a)*orient(c,d,b)<0||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))return false;}return true;
}
function inside(p:P,ring:readonly P[]){let value=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)value=!value;}return value;}
/** Per-source-chain mapped-edge estimates, never polygon unions, provider yardages or guaranteed clearance. */
export function hazardMapLabels(hole:CompleteHoleView|null,origin:MapPoint|null,aim:MapPoint|null,now=Date.now()):MapLabel[]{
 if(!hole||hole.displayUntil<=now||!origin||!aim||!validTouchPoint(origin)||!validTouchPoint(aim))return[];
 if(!hole.tee&&!hole.green)return[];
 if(Math.min(...[hole.tee,hole.green].filter((p):p is MapPoint=>!!p).map(p=>distanceMeters(origin,p)))>2000)return[];
 const sx=111195*Math.cos(origin.latitude*Math.PI/180),sy=111195;
 const project=(p:MapPoint):P=>({x:(p.longitude-origin.longitude)*sx,y:(p.latitude-origin.latitude)*sy});
 const unproject=(p:P):MapPoint=>({longitude:origin.longitude+p.x/sx,latitude:origin.latitude+p.y/sy});
 const a=project(aim),length=Math.hypot(a.x,a.y);if(length<1||length>2000)return[];const d={x:a.x/length,y:a.y/length},course=hole.green?project(hole.green):a,courseLength=Math.hypot(course.x,course.y),axis=courseLength>1?{x:course.x/courseLength,y:course.y/courseLength}:d,limit=Math.min(2000,Math.max(length,courseLength)+80);
 const result:{label:MapLabel;meters:number;kind:string}[]=[];
 for(const chain of hole.chains){if(!['WaterTrace','BunkerTrace'].includes(chain.kind)||chain.points.length<2||chain.points.length>1024||!chain.points.every(validTouchPoint))continue;
  const points=chain.points.map(project);if(points.some(p=>Math.hypot(p.x,p.y)>3000))continue;
  const closed=points.length>=4&&chain.points[0].latitude===chain.points[chain.points.length-1].latitude&&chain.points[0].longitude===chain.points[chain.points.length-1].longitude;
  let near:P|null=null,far:P|null=null;
  if(closed){const area=Math.abs(points.slice(0,-1).reduce((n,p,i)=>n+cross(p,points[i+1]),0))/2;if(area<1||area>250000||!simple(points))continue;
   const hits:number[]=[];let ambiguous=inside({x:0,y:0},points);
   for(let i=0;i<points.length-1;i++){const p=points[i],v=sub(points[i+1],p),den=cross(d,v);if(Math.abs(den)<1e-8){if(Math.abs(cross(p,d))<.1)ambiguous=true;continue;}const t=cross(p,v)/den,u=cross(p,d)/den;if(t>0&&t<=limit&&u>=0&&u<=1&&!hits.some(x=>Math.abs(x-t)<.1))hits.push(t);}
   hits.sort((a,b)=>a-b);
   if(hits.length){near={x:d.x*hits[0],y:d.y*hits[0]};if(!ambiguous&&hits.length===2&&inside({x:d.x*(hits[0]+hits[1])/2,y:d.y*(hits[0]+hits[1])/2},points))far={x:d.x*hits[1],y:d.y*hits[1]};}
  }
  // An open trace supplies only an exact nearest mapped-segment point, never a carry/area claim.
  if(!near){let best=Infinity;for(let i=0;i<points.length-1;i++){const p=points[i],v=sub(points[i+1],p),den=dot(v,v);if(den<1e-6)continue;const t=Math.max(0,Math.min(1,-dot(p,v)/den)),q={x:p.x+t*v.x,y:p.y+t*v.y},along=dot(q,axis),side=Math.abs(cross(q,axis)),meters=Math.hypot(q.x,q.y);if(along>0&&along<=limit&&side<=60&&meters<best){best=meters;near=q;}}}
  if(!near)continue;const point=unproject(near),meters=distanceMeters(origin,point);if(meters<1||meters>2000)continue;
  const name=chain.kind==='WaterTrace'?'Water':'Bunker',rows=[{label:far?'Near':'To',yards:meters/.9144},...(far?[{label:'Carry',yards:distanceMeters(origin,unproject(far))/.9144}]:[])];
  const lateral=points.reduce((n,p)=>n+cross(d,p),0)/points.length,side=Math.abs(lateral)<1?undefined:lateral>0?'Left' as const:'Right' as const;
  result.push({kind:chain.kind,meters,label:{side,calculated:true,key:'hazard:'+chain.key,point,label:name,rows}});
 }
 result.sort((a,b)=>a.meters-b.meters);const selected:typeof result=[];
 for(const r of result){if(selected.filter(v=>v.kind===r.kind).length>=4||selected.some(v=>v.kind===r.kind&&distanceMeters(v.label.point,r.label.point)<3))continue;selected.push(r);}
 return selected.map(r=>r.label);
}

/** Straight-line distance to the closest point on a closed, mapped bunker boundary. */
export function nearestMappedEdge(origin:MapPoint,ring:readonly MapPoint[]) {
 if(!validTouchPoint(origin)||ring.length<3||ring.length>1024||!ring.every(validTouchPoint))return null;
 const sx=111195*Math.cos(origin.latitude*Math.PI/180),sy=111195;
 const points=ring.map(point=>({x:(point.longitude-origin.longitude)*sx,y:(point.latitude-origin.latitude)*sy}));
 let nearest:P|null=null;
 let best=Infinity;
 for(let index=0;index<points.length;index++){
  const start=points[index],edge=sub(points[(index+1)%points.length],start),length=dot(edge,edge);
  if(length<1e-6)continue;
  const t=Math.max(0,Math.min(1,-dot(start,edge)/length));
  const point={x:start.x+t*edge.x,y:start.y+t*edge.y},distance=dot(point,point);
  if(distance<best){nearest=point;best=distance;}
 }
 if(!nearest)return null;
 const point={latitude:origin.latitude+nearest.y/sy,longitude:origin.longitude+nearest.x/sx};
 return {point,yards:distanceMeters(origin,point)/.9144};
}
