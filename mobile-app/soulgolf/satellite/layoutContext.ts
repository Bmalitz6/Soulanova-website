import type {MapPoint} from './model';
export type LayoutContext=Readonly<{key:string;kind:string;rings:readonly (readonly MapPoint[])[]}>;
const allowed=new Set(['fairway','green','bunker','water_hazard','tee']);
// Validate source polygon topology before filling. Unassigned features stay contextual, never become hole-owned targets.
export function validatedLayoutContext(key:string,kind:string,rings:readonly (readonly MapPoint[])[],bounds={south:41.43,north:41.49,west:-74.26,east:-74.19}):LayoutContext|null{
 if(!allowed.has(kind)||!rings.length||rings.length>32)return null;let total=0;
 const closed=(r:readonly MapPoint[])=>r.length>=4&&r[0].latitude===r[r.length-1].latitude&&r[0].longitude===r[r.length-1].longitude;
 const cross=(a:MapPoint,b:MapPoint,c:MapPoint)=>(b.longitude-a.longitude)*(c.latitude-a.latitude)-(b.latitude-a.latitude)*(c.longitude-a.longitude);
 const on=(a:MapPoint,b:MapPoint,p:MapPoint)=>Math.abs(cross(a,b,p))<1e-16&&p.longitude>=Math.min(a.longitude,b.longitude)-1e-12&&p.longitude<=Math.max(a.longitude,b.longitude)+1e-12&&p.latitude>=Math.min(a.latitude,b.latitude)-1e-12&&p.latitude<=Math.max(a.latitude,b.latitude)+1e-12;
 const intersects=(a:MapPoint,b:MapPoint,c:MapPoint,d:MapPoint)=>cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);
 const inside=(p:MapPoint,r:readonly MapPoint[])=>{let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i].latitude>p.latitude)!==(r[j].latitude>p.latitude)&&p.longitude<(r[j].longitude-r[i].longitude)*(p.latitude-r[i].latitude)/(r[j].latitude-r[i].latitude)+r[i].longitude)yes=!yes;return yes;};
 for(const r of rings){total+=r.length;if(total>4096||!closed(r)||r.some(p=>!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||p.latitude<bounds.south||p.latitude>bounds.north||p.longitude<bounds.west||p.longitude>bounds.east))return null;
  let area=0;for(let i=0;i<r.length-1;i++)area+=(r[i].longitude-r[0].longitude)*(r[i+1].latitude-r[0].latitude)-(r[i+1].longitude-r[0].longitude)*(r[i].latitude-r[0].latitude);if(Math.abs(area)<1e-16)return null;
  for(let i=0;i<r.length-1;i++)for(let j=i+2;j<r.length-1;j++)if(!(i===0&&j===r.length-2)&&intersects(r[i],r[i+1],r[j],r[j+1]))return null;
 }
 for(let i=1;i<rings.length;i++){if(rings[i].slice(0,-1).some(p=>!inside(p,rings[0])))return null;for(let j=0;j<i;j++){for(let a=0;a<rings[i].length-1;a++)for(let b=0;b<rings[j].length-1;b++)if(intersects(rings[i][a],rings[i][a+1],rings[j][b],rings[j][b+1]))return null;if(j>0&&(inside(rings[i][0],rings[j])||inside(rings[j][0],rings[i])))return null;}}
 return{key,kind,rings};
}
