import type {OwnerExportLayout} from './ownerExportLayout';
import {mappedHoleHighlights} from './thumbnailModel';
import {validatedLayoutContext,type LayoutContext} from './layoutContext';

export type MappedHighlightSet=Readonly<{source:'FairwayMapper / OpenStreetMap';sourceHash:string;surfaces:readonly LayoutContext[]}>;
// This permission is specific to independently licensed OSM surfaces, never provider outline traces.
// Spatial selection improves contrast only; it establishes no surveyed target or distance authority.
export function mappedHighlightSet(layout:OwnerExportLayout|null|undefined,hole:number):MappedHighlightSet|null{
 if(layout?.kind!=='fairwaymapper-osm'||!/^https:\/\/api\.fairwaymapper\.com\/api\/interpreter$/.test(layout.sourceURL)||!layout.sourceHash||!layout.paths.has(hole))return null;
 const surfaces=mappedHoleHighlights(layout,hole).flatMap(shape=>{
  if(!['fairway','green'].includes(shape.kind))return[];
  const valid=validatedLayoutContext(shape.key,shape.kind,shape.rings,{south:-85,north:85,west:-180,east:180});
  return valid?[valid]:[];
 });
 return surfaces.length?{source:'FairwayMapper / OpenStreetMap',sourceHash:layout.sourceHash,surfaces}:null;
}
