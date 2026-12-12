import type {OwnerExportLayout} from '../satellite/ownerExportLayout';
import {mappedHoleHighlights} from '../satellite/thumbnailModel';
import {validatedLayoutContext} from '../satellite/layoutContext';
import {orientedHoleViewport} from '../satellite/holeViewport';
import type {MapPoint} from '../satellite/model';
export type MapTransform=Readonly<{scale:number;x:number;y:number}>;
export const fittedTransform:MapTransform={scale:1,x:0,y:0};
export function mapTransform(value:MapTransform,width:number,height:number):MapTransform{
 if(![value.scale,value.x,value.y,width,height].every(Number.isFinite))return fittedTransform;
 return{scale:Math.min(4,Math.max(1,value.scale)),x:Math.max(-width*3,Math.min(width*3,value.x)),y:Math.max(-height*3,Math.min(height*3,value.y))};
}
export function zoomAt(value:MapTransform,factor:number,anchor:{x:number;y:number},width:number,height:number){
 if(!Number.isFinite(factor)||factor<=0||![anchor.x,anchor.y].every(Number.isFinite))return value;
 const scale=Math.min(4,Math.max(1,value.scale*factor)),ratio=scale/value.scale;
 return mapTransform({scale,x:anchor.x-(anchor.x-value.x)*ratio,y:anchor.y-(anchor.y-value.y)*ratio},width,height);
}
// A dedicated geographic display model, not a Google renderer/snapshot or a new data provider.
// Source path and all rings remain unchanged. Styling depth is ink, never terrain/elevation data.
export function geographicHoleModel(layout:OwnerExportLayout|null,hole:number,width:number,height:number){
 if(layout?.kind!=='fairwaymapper-osm'||layout.sourceURL!=='https://api.fairwaymapper.com/api/interpreter'||!layout.sourceHash||width<160||height<160)return null;
 const path=layout.paths.get(hole);if(!path)return null;
 const candidates=layout.context?.get(hole)??[];if(candidates.length>300)return null;
 const context=candidates.flatMap(s=>{const valid=validatedLayoutContext(s.key,s.kind,s.rings,{south:-85,north:85,west:-180,east:180});return valid?[valid]:[];});
 const selected=new Set(mappedHoleHighlights({...layout,context:new Map([[hole,context]])},hole).map(s=>s.key));
 // Fit selected source surfaces as well as path. A green/tee must not be clipped at an endpoint.
 const extent=[...path,...context.filter(s=>selected.has(s.key)).flatMap(s=>s.rings.flatMap(r=>[...r]))];
 const viewport=orientedHoleViewport(path,width,height,'vertical',{top:22,bottom:32,left:58,right:26},extent);if(!viewport)return null;
 const makePath=(rings:readonly (readonly MapPoint[])[])=>rings.map(r=>r.map((p,i)=>{const q=viewport.project(p);return(i?'L':'M')+q.x.toFixed(3)+','+q.y.toFixed(3);}).join(' ')+' Z').join(' ');
 const order:Record<string,number>={water_hazard:0,fairway:1,tee:2,bunker:3,green:4};
 const surfaces=context.map(s=>({...s,d:makePath(s.rings),selected:selected.has(s.key)})).sort((a,b)=>(order[a.kind]??0)-(order[b.kind]??0)||Number(a.selected)-Number(b.selected));
 if(!surfaces.some(s=>s.selected&&s.kind==='fairway')||!surfaces.some(s=>s.selected&&s.kind==='green'))return null;
 return{hole,viewport,surfaces,sourceHash:layout.sourceHash,unproject:(p:{x:number;y:number},t:MapTransform=fittedTransform)=>!Number.isFinite(t.scale)||t.scale<=0?null:viewport.unproject({x:(p.x-t.x)/t.scale,y:(p.y-t.y)/t.scale}),project:(p:MapPoint,t:MapTransform=fittedTransform)=>{const q=viewport.project(p);return{x:q.x*t.scale+t.x,y:q.y*t.scale+t.y};}};
}

/** A course-wide replacement must preserve each reviewed hole's renderable map. */
export function preferGeographicCourseLayout(
 dynamic:OwnerExportLayout|null,
 reviewed:OwnerExportLayout|null,
):OwnerExportLayout|null{
 if(!dynamic||!reviewed)return dynamic??reviewed;
 const width=288,height=373;
 const preservesReviewedHoles=reviewed.holeNumbers.every(hole=>
  dynamic.paths.has(hole)&&(
   !geographicHoleModel(reviewed,hole,width,height)||
   !!geographicHoleModel(dynamic,hole,width,height)
  )
 );
 return preservesReviewedHoles?dynamic:reviewed;
}
