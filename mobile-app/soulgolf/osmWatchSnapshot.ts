import type { createGolfWatchDemo } from './watchDemo';
export type OSMPreviewMeasurement={hole:number;distanceMeters:number|null;observedAt:number;clear:boolean};
// Only the committed local Otterkill Preview renderer calls this adapter.
// These are community-map estimates from a virtual start, never GPS/STRACKA.
export function createOSMWatchAdapter(watch:ReturnType<typeof createGolfWatchDemo>,isCurrent:()=>boolean,now=Date.now) {
  return async (value:OSMPreviewMeasurement)=>{
    if(value.clear||!isCurrent()||!Number.isInteger(value.hole)||value.hole<1||value.hole>18||!Number.isFinite(value.observedAt)||value.observedAt>now()||now()-value.observedAt>=30000||value.distanceMeters!==null&&(!Number.isFinite(value.distanceMeters)||value.distanceMeters<0||value.distanceMeters>2000))return watch.clear();
    return watch.publish({hole:value.hole,distanceYards:value.distanceMeters===null?null:value.distanceMeters/.9144,sampledAt:value.observedAt});
  };
}
