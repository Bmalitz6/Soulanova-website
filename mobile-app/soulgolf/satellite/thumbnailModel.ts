import type {OwnerExportLayout} from './ownerExportLayout';
import type {MapPoint} from './model';
import {orientedHoleViewport} from './holeViewport';
const inside=(p:MapPoint,ring:readonly MapPoint[])=>{let value=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a.latitude>p.latitude)!==(b.latitude>p.latitude)&&p.longitude<(b.longitude-a.longitude)*(p.latitude-a.latitude)/(b.latitude-a.latitude)+a.longitude)value=!value;}return value;};
// Display framing only. Spatial containment does not promote a source surface to a GPS target or surveyed hole association.
export function premiumThumbnailModel(layout:OwnerExportLayout,hole:number,width:number,height:number){
 const path=layout.paths.get(hole);if(!path)return null;
 const padding={left:10,right:10,top:Math.min(8,height*.12),bottom:Math.min(8,height*.12)};
 const context=layout.context?.get(hole)??[];
 // Only endpoint-containing tee/green surfaces may enlarge fit. Nearby rivers/other fairways never shrink this hole.
 const anchors=context.filter(s=>(s.kind==='green'&&inside(path[path.length-1],s.rings[0]))||(s.kind==='tee'&&inside(path[0],s.rings[0])));
 const extent=[...path,...anchors.flatMap(s=>s.rings.flatMap(r=>[...r]))],viewport=orientedHoleViewport(path,width,height,height>width?'vertical':'horizontal',padding,extent);if(!viewport)return null;
 const shapes=context.flatMap(s=>{const p=s.rings[0].map(viewport.project),xs=p.map(v=>v.x),ys=p.map(v=>v.y);if(Math.min(...xs)>=width||Math.max(...xs)<=0||Math.min(...ys)>=height||Math.max(...ys)<=0)return[];return[{...s,d:s.rings.map(r=>r.map((p,i)=>{const v=viewport.project(p);return(i?'L':'M')+v.x.toFixed(2)+','+v.y.toFixed(2);}).join(' ')+' Z').join(' ')}];});
 return{viewport,shapes};
}
// Geographic highlights stay OSM context. Only endpoint-containing surfaces and path-crossed fairways qualify.
export function mappedHoleHighlights(layout:OwnerExportLayout|null|undefined,hole:number){
 const path=layout?.paths.get(hole);if(!path||!layout)return[];
 const cross=(a:MapPoint,b:MapPoint,c:MapPoint)=>(b.longitude-a.longitude)*(c.latitude-a.latitude)-(b.latitude-a.latitude)*(c.longitude-a.longitude);
 const crosses=(ring:readonly MapPoint[])=>path.some((p,i)=>i>0&&ring.some((q,j)=>j>0&&Math.max(path[i-1].longitude,p.longitude)>=Math.min(ring[j-1].longitude,q.longitude)&&Math.max(ring[j-1].longitude,q.longitude)>=Math.min(path[i-1].longitude,p.longitude)&&Math.max(path[i-1].latitude,p.latitude)>=Math.min(ring[j-1].latitude,q.latitude)&&Math.max(ring[j-1].latitude,q.latitude)>=Math.min(path[i-1].latitude,p.latitude)&&cross(path[i-1],p,ring[j-1])*cross(path[i-1],p,q)<=0&&cross(ring[j-1],q,path[i-1])*cross(ring[j-1],q,p)<=0));
 return(layout.context?.get(hole)??[]).filter(s=>s.kind==='green'?inside(path[path.length-1],s.rings[0]):s.kind==='tee'?inside(path[0],s.rings[0]):s.kind==='fairway'&&(path.some(p=>inside(p,s.rings[0]))||crosses(s.rings[0])));
}
