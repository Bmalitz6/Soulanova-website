// ORIGINAL OFFLINE DESIGN DATA. Not Otterkill, Stony Ford, provider imagery or a course survey.
// Imported only by tests and source-preview tooling; no member route imports this module.
import type {MapFeature,MapInput,Surface,XY} from '../../soulgolf/premiumMap/geometry';
function organic(points:readonly XY[]):readonly XY[]{
  const ring:XY[]=[];
  for(let i=0;i<points.length;i++){
    const p0=points[(i+points.length-1)%points.length],p1=points[i],p2=points[(i+1)%points.length],p3=points[(i+2)%points.length];
    for(let j=0;j<5;j++){const t=j/5;
      const axis=(k:0|1)=>.5*(2*p1[k]+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t*t+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t*t*t);
      ring.push([axis(0),axis(1)]);
    }
  }
  return [...ring,ring[0]];
}
const ellipse=(x:number,y:number,rx:number,ry:number):readonly XY[]=>organic(Array.from({length:10},(_,i)=>[x+Math.cos(i*Math.PI/5)*rx,y+Math.sin(i*Math.PI/5)*ry] as const));
export function originalMapFixture(hole=7,areas=true){
  const angle=(hole-7)*.07,cos=Math.cos(angle),sin=Math.sin(angle);
  const transform=(points:readonly XY[])=>points.map(([x,y])=>[x*cos-y*sin,x*sin+y*cos] as const);
  const feature=(id:string,kind:Surface,points:readonly XY[]):MapFeature=>({id,kind,points:transform(points),areaReviewed:areas});
  const features=[
    feature('original-rough','rough',organic([[-28,-12],[76,-16],[112,40],[125,140],[92,240],[119,331],[82,451],[13,447],[-36,335],[-43,185]])),
    feature('original-boundary','boundary',organic([[-31,-15],[80,-19],[116,40],[129,140],[96,240],[123,331],[84,456],[10,451],[-40,335],[-47,185]])),
    feature('original-fairway','fairway',organic([[29,40],[60,48],[76,101],[48,178],[45,240],[73,321],[60,389],[30,383],[10,318],[22,240],[20,190],[4,124],[11,65]])),
    feature('original-water','water',organic([[99,199],[112,218],[105,270],[91,286],[80,264],[89,240],[84,215]])),
    feature('original-green','green',ellipse(57,405,24,26)),
    feature('original-bunker-west','bunker',organic([[12,389],[17,413],[26,428],[32,419],[25,402],[27,390],[21,381]])),
    feature('original-bunker-east','bunker',organic([[77,365],[87,352],[98,357],[101,372],[94,388],[83,389],[88,377]])),
    feature('original-bunker-fairway','bunker',ellipse(13,180,10,19)),
    feature('original-tee','tee',ellipse(39,19,8,12)),
  ];
  const input:MapInput={source:'offline-design-fixture',features};
  // Documented named-coordinate/group structure, entirely generated here. Never an auth fixture.
  const gpsType:Record<Surface,string>={boundary:'HoleBoundry',fairway:'FairwayTrace',green:'GreenTrace',bunker:'BunkerTrace',water:'WaterTrace',tee:'TeeboxTrace',path:'CartpathTrace',rough:'OFFLINE_ROUGH_AREA'};
  const raw={publicId:'ORIGINAL-OFFLINE-DESIGN',layouts:[{layoutId:'DESIGN-ONLY',holes:Array.from({length:18},(_,i)=>({holeId:9000+i+1,holeNumber:i+1}))}],gpsItems:features.map(f=>({holeId:9000+hole,gpsType:gpsType[f.kind],shapes:[f.points.map(([x,y])=>({latitude:10+y*.00001,longitude:10+x*.00001}))]}))};
  return {input,raw,courseName:'Willow Park · Design study',hole,holes:Array.from({length:18},(_,i)=>i+1),facts:areas?{source:'offline-design-fixture' as const,par:4,scorecardYards:412}:undefined};
}
