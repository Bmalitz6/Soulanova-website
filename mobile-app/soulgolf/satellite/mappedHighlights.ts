import {holeFocusOutline} from './holeFocus';
import type {OwnerExportLayout} from './ownerExportLayout';
import {mappedHoleHighlights} from './thumbnailModel';
import {validatedLayoutContext,type LayoutContext} from './layoutContext';

export type MappedHighlightSet=Readonly<{source:'FairwayMapper / OpenStreetMap';sourceHash:string;surfaces:readonly LayoutContext[]}>;
// This permission is specific to independently licensed OSM surfaces, never provider outline traces.
// Spatial selection improves contrast only; it establishes no surveyed target or distance authority.
export function mappedHighlightSet(layout:OwnerExportLayout|null|undefined,hole:number):MappedHighlightSet|null{
 const independentSource=layout?.nationalPack?.geometry.license==='ODbL-1.0'&&layout.sourceHash===layout.nationalPack.revision;
 const fairwayMapperSource=layout?.kind==='fairwaymapper-osm'&&layout.sourceURL==='https://api.fairwaymapper.com/api/interpreter';
 if(!layout||(!independentSource&&!fairwayMapperSource)||!layout.sourceHash||!layout.paths.has(hole))return null;
 const surfaces=mappedHoleHighlights(layout,hole).flatMap(shape=>{
  if(!['fairway','green'].includes(shape.kind))return[];
  const valid=validatedLayoutContext(shape.key,shape.kind,shape.rings,{south:-85,north:85,west:-180,east:180});
  return valid?[valid]:[];
 });
 return surfaces.length?{source:'FairwayMapper / OpenStreetMap',sourceHash:layout.sourceHash,surfaces}:null;
}

export function mappedHoleFocusRings(layout:OwnerExportLayout|null|undefined,hole:number,highlights:MappedHighlightSet|null){
 const path=layout?.paths.get(hole);
 if(!path||path.length<2||!highlights||highlights.sourceHash!==layout?.sourceHash)return undefined;
 const points=[...path,...highlights.surfaces.flatMap(surface=>surface.rings[0])];
 return Array.from({length:9},(_,step)=>holeFocusOutline(points,path[0],path[path.length-1],24-step*.625));
}
