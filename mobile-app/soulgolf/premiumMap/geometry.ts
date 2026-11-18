import type {HoleOutlinesV1} from '../outlinesV1/contract';

export type XY = readonly [number, number];
export type Surface = 'boundary'|'fairway'|'green'|'bunker'|'water'|'rough'|'tee'|'path';
export type MapFeature = Readonly<{id:string;kind:Surface;points:readonly XY[];areaReviewed:boolean}>;
export type MapInput = Readonly<{source:'licensed-outlines'|'offline-design-fixture';features:readonly MapFeature[]}>;
export type MapScene = Readonly<{
  source:MapInput['source'];northRotation:number;
  features:readonly {id:string;kind:Surface;points:readonly XY[];fillAllowed:boolean}[];
  rejected:number;
}>;

const finitePoint=(p:XY)=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e9);
const equal=(a:XY,b:XY)=>a[0]===b[0]&&a[1]===b[1];
const cross=(a:XY,b:XY,c:XY)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function intersects(a:XY,b:XY,c:XY,d:XY){
  const within=(p:XY,x:XY,y:XY)=>Math.abs(cross(x,y,p))<1e-10&&p[0]>=Math.min(x[0],y[0])-1e-10&&p[0]<=Math.max(x[0],y[0])+1e-10&&p[1]>=Math.min(x[1],y[1])-1e-10&&p[1]<=Math.max(x[1],y[1])+1e-10;
  if(within(a,c,d)||within(b,c,d)||within(c,a,b)||within(d,a,b))return true;
  return Math.sign(cross(a,b,c))!==Math.sign(cross(a,b,d))&&Math.sign(cross(c,d,a))!==Math.sign(cross(c,d,b));
}
// Explicit closure is required. Never close, snap, simplify, reorder or repair a source chain.
export function validArea(points:readonly XY[]):boolean{
  if(points.length<4||points.length>256||!points.every(finitePoint)||!equal(points[0],points[points.length-1]))return false;
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
  for(const [x,y] of points){west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);}
  const scale=Math.max(east-west,north-south);if(!Number.isFinite(scale)||scale===0)return false;
  const ring=points.slice(0,-1).map(([x,y])=>[(x-west)/scale,(y-south)/scale] as const),seen=new Set<string>();let area=0;
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],key=a.join(',');
    if(seen.has(key)||equal(a,b))return false;seen.add(key);area+=a[0]*b[1]-b[0]*a[1];
    for(let j=i+1;j<ring.length;j++){
      if(j===i+1||i===0&&j===ring.length-1)continue;
      if(intersects(a,b,ring[j],ring[(j+1)%ring.length]))return false;
    }
  }
  return Math.abs(area)>1e-10;
}

const kinds:Record<string,Surface>={HoleBoundry:'boundary',GreenTrace:'green',FairwayTrace:'fairway',BunkerTrace:'bunker',WaterTrace:'water',TeeboxTrace:'tee',CartpathTrace:'path',WaterPath:'path'};
// The working live contract is outline-only. No body field or closed ring can lift that gate.
export function fromLicensedOutlines(dto:HoleOutlinesV1):MapInput{
  const all=dto.outlines.flatMap(f=>f.points);
  const latitude=all.length?all.reduce((s,p)=>s+p.latitude,0)/all.length:0;
  const longitude=all.length?all.reduce((s,p)=>s+p.longitude,0)/all.length:0;
  const factor=Math.cos(latitude*Math.PI/180);
  return {source:dto.sourceClass==='SCHEMA_FIXTURE'?'offline-design-fixture':'licensed-outlines',features:dto.outlines.map(f=>({
    id:f.sourceItemIndex+':'+f.sourceShapeIndex,kind:kinds[f.sourceType]??'path',areaReviewed:false,
    points:f.points.map(p=>[(p.longitude-longitude)*factor,p.latitude-latitude] as const),
  }))};
}

const order:Record<Surface,number>={rough:0,boundary:1,water:2,fairway:3,bunker:4,green:5,tee:6,path:7};
export function fitMap(input:MapInput,width:number,height:number,northUp=false,insets={top:32,right:32,bottom:32,left:32}):MapScene{
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<160||height<160||width>1600||height>1600)throw Error('MAP_VIEWPORT');
  if(input.features.length>2000)throw Error('MAP_FEATURE_LIMIT');
  let count=0,rejected=0;
  const features=input.features.filter(f=>{
    count+=f.points.length;if(count>50000)throw Error('MAP_POINT_LIMIT');
    const ok=f.points.length>=2&&f.points.length<=256&&f.points.every(finitePoint)&&f.points.some(p=>!equal(p,f.points[0]));
    if(!ok)rejected++;return ok;
  });
  const points=features.flatMap(f=>f.points);if(!points.length)return{source:input.source,features:[],northRotation:0,rejected};
  const center:XY=[points.reduce((s,p)=>s+p[0],0)/points.length,points.reduce((s,p)=>s+p[1],0)/points.length];
  let xx=0,yy=0,xy=0;for(const p of points){const x=p[0]-center[0],y=p[1]-center[1];xx+=x*x;yy+=y*y;xy+=x*y;}
  let principal=.5*Math.atan2(2*xy,xx-yy);if(Math.sin(principal)<0)principal+=Math.PI;
  const rotation=northUp?0:Math.PI/2-principal,cos=Math.cos(rotation),sin=Math.sin(rotation);
  const rotate=(p:XY):XY=>{const x=p[0]-center[0],y=p[1]-center[1];return[x*cos-y*sin,x*sin+y*cos];};
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
  for(const point of points){const p=rotate(point);west=Math.min(west,p[0]);east=Math.max(east,p[0]);south=Math.min(south,p[1]);north=Math.max(north,p[1]);}
  const contentWidth=Math.max(80,width-insets.left-insets.right),contentHeight=Math.max(80,height-insets.top-insets.bottom);
  const scale=Math.min(contentWidth/Math.max(east-west,1e-12),contentHeight/Math.max(north-south,1e-12));
  const transform=(p:XY):XY=>{const r=rotate(p);return[insets.left+contentWidth/2+(r[0]-(east+west)/2)*scale,insets.top+contentHeight/2-(r[1]-(north+south)/2)*scale];};
  return{source:input.source,northRotation:northUp?0:-rotation*180/Math.PI,rejected,features:[...features].sort((a,b)=>order[a.kind]-order[b.kind]).map(f=>({
    id:f.id,kind:f.kind,points:f.points.map(transform),
    // Explicit original fictional area roles are permitted only in offline design tooling.
    // Live polygon authority is deliberately absent until Session5 supplies a reviewed contract.
    fillAllowed:input.source==='offline-design-fixture'&&f.areaReviewed&&f.kind!=='path'&&f.kind!=='boundary'&&validArea(f.points),
  }))};
}
