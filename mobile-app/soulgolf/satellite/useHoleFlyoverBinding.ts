import {useMemo} from 'react';
import {createFlyoverVisits,layoutFlyoverTrack,type FlyoverBinding,type FlyoverVisits} from './holeFlyover';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';
import {v2CatalogLayout} from './v2RouteCatalog';

function resolveTrack(layouts:readonly (OwnerExportLayout|null|undefined)[],hole:number,now:number,green?:MapPoint):Pick<FlyoverBinding,'track'|'expiresAt'>|undefined{
  for(const layout of layouts){
    if(!layout)continue;
    const track=layoutFlyoverTrack(layout,hole,now,green);
    if(track)return {track,expiresAt:layout.expiresAt};
  }
  return undefined;
}

export function useHoleFlyoverBinding({key,hole,layout,fallback,publicCourseId,green,now,enabled=true,visits}:{
  key:string;
  hole:number;
  layout?:OwnerExportLayout|null;
  fallback?:OwnerExportLayout|null;
  publicCourseId?:string;
  green?:MapPoint;
  now:number;
  enabled?:boolean;
  visits?:FlyoverVisits;
}):FlyoverBinding|undefined{
  const localVisits=useMemo(()=>createFlyoverVisits(),[]);
  const visited=visits??localVisits;
  const source=useMemo(()=>{
    if(!enabled)return undefined;
    const cached=publicCourseId?v2CatalogLayout(publicCourseId):null;
    return resolveTrack([layout,fallback,cached],hole,now,green);
  },[hole,layout,fallback,publicCourseId,green,now,enabled]);
  return useMemo(()=>source?{key,...source,visited}:undefined,[key,source,visited]);
}
