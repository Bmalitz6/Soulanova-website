import React,{useMemo} from 'react';
import type {MappedHighlightSet} from './mappedHighlights';
// The native SDK keeps these translucent source surfaces geographically anchored during pan/zoom.
// No polygon is made from STRACKA chains; its outline-only contract remains unchanged.
export function MappedSurfaceHighlight({source}:{source:MappedHighlightSet}){
 // eslint-disable-next-line @typescript-eslint/no-require-imports
 const sdk=useMemo(()=>require('react-native-maps') as typeof import('react-native-maps'),[]),Polygon=sdk.Polygon;
 if(source.source!=='FairwayMapper / OpenStreetMap'||!source.sourceHash)return null;
 return <>{source.surfaces.map(surface=><Polygon key={surface.key} coordinates={surface.rings[0].map(p=>({...p}))} holes={surface.rings.slice(1).map(r=>r.map(p=>({...p})))} fillColor={surface.kind==='green'?'#B9D88938':'#82AF7824'} strokeColor={surface.kind==='green'?'#DDEBC06B':'#DCE7B330'} strokeWidth={surface.kind==='green'?.8:.5} tappable={false}/>)}</>;
}
