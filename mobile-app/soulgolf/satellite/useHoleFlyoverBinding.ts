import {useMemo} from 'react';
import {createFlyoverVisits,layoutFlyoverTrack,planHoleFlyover,type FlyoverBinding,type FlyoverVisits} from './holeFlyover';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';
import {v2CatalogLayout} from './v2RouteCatalog';

function resolveTrack(layouts:readonly (OwnerExportLayout|null|undefined)[],hole:number,now:number,green?:MapPoint):Pick<FlyoverBinding,'track'|'expiresAt'|'approximate'>|undefined{
  for(const layout of layouts){
    if(!layout)continue;
    const track=layoutFlyoverTrack(layout,hole,now,green);
    if(track)return {track,expiresAt:layout.expiresAt,approximate:layout.kind==='golfcore'||undefined};
  }
  return undefined;
}

export function useHoleFlyoverBinding({key,hole,layout,fallback,publicCourseId,green,previewPath,now,enabled=true,visits}:{
  key:string;
  hole:number;
  layout?:OwnerExportLayout|null;
  fallback?:OwnerExportLayout|null;
  publicCourseId?:string;
  green?:MapPoint;
  previewPath?:readonly MapPoint[];
  now:number;
  enabled?:boolean;
  visits?:FlyoverVisits;
}):FlyoverBinding|undefined{
  const localVisits=useMemo(()=>createFlyoverVisits(),[]);
  const visited=visits??localVisits;
  const source=useMemo(()=>{
    if(!enabled)return undefined;
    const cached=publicCourseId?v2CatalogLayout(publicCourseId):null;
    const numbered=resolveTrack([layout,fallback,cached],hole,now,green);
    if(numbered)return numbered;
    // The current mapped hole can also provide a camera-only preview from
    // its own aerial framing points, even without a numbered playing line.
    const end=previewPath?.at(-1);
    if(previewPath?.length!==2||!green||!end||end.latitude!==green.latitude||end.longitude!==green.longitude)return undefined;
    const track=planHoleFlyover(previewPath);
    return track?{track,approximate:true}:undefined;
  },[hole,layout,fallback,publicCourseId,green,previewPath,now,enabled]);
  return useMemo(()=>source?{key,...source,visited}:undefined,[key,source,visited]);
}
