// Screen-space styling only. No source coordinate changes, targets, hazards or slope inference.
import type {Point} from './mapProjection.ts';
export const MAP_FINISH={fairway:{fill:'#6F985D',edge:'#426B41'},green:{fill:'#B7CD82',edge:'#547440'},bunker:{fill:'#F3E2B8',edge:'#9D8C62'},water:{fill:'#83B9C1',edge:'#3C7580'},tee:{fill:'#D2DDB0',edge:'#536B42'},hole:{fill:'none',edge:'#405E43'}} as const;
// Even-odd scanlines clip each texture stroke to original projected rings, including holes.
export function textureSegments(rings:Point[][],height:number,spacing=12):{a:Point;b:Point}[]{
 if(!Number.isFinite(height)||height<=0||height>2000||!Number.isFinite(spacing)||spacing<3)return[];
 if(rings.flat().some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return[];
 const result:{a:Point;b:Point}[]=[];
 for(let y=spacing/2;y<height;y+=spacing){const xs:number[]=[];for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[j],b=ring[i];if((a.y>y)!==(b.y>y))xs.push(a.x+(y-a.y)*(b.x-a.x)/(b.y-a.y));}xs.sort((a,b)=>a-b);for(let i=0;i+1<xs.length;i+=2)if(xs[i+1]>xs[i])result.push({a:{x:xs[i],y},b:{x:xs[i+1],y}});}
 return result;
}
