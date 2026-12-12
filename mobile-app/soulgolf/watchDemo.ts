// Explicit synthetic or local OSM Preview protocol; no identity, provider data, storage or GPS acquisition.
let lastGolfWatchRevision = 0;
export type WatchDeliveryResult={accepted:boolean;reason?:string};
export type GolfWatchObservation = {hole:number; distanceYards:number|null; sampledAt?:number; sourceExpiresAt?:number};
export function createGolfWatchDemo(transport: (payload: Record<string, unknown>) => Promise<WatchDeliveryResult>, verify: () => Promise<boolean>, now = Date.now, source: 'SYNTHETIC'|'OSM_PREVIEW' = 'SYNTHETIC') {
  let active = true, generation = 0;
  const next = () => lastGolfWatchRevision = Math.max(lastGolfWatchRevision + 1, now());
  const identity = source === 'OSM_PREVIEW' ? {type:'golf-osm-preview-v1',sourceClass:'OSM_PREVIEW',measurementOrigin:'VIRTUAL_START',simulated:false} : {type:'golf-demo-v1',simulated:true};
  const clear = async () => { generation++; return transport({...identity,schema:1,revision:next(),clear:true}); };
  return {
    async publish(value: GolfWatchObservation) {
      const current = ++generation;
      const observed = value.sampledAt ?? now();
      const expires = Math.min(value.sourceExpiresAt ?? observed + 30000, observed + 30000);
      if (!active || !Number.isInteger(value.hole) || value.hole < 1 || value.hole > 18 || value.distanceYards !== null && (!Number.isFinite(value.distanceYards) || value.distanceYards < 0 || value.distanceYards > 2500) || !Number.isFinite(observed) || !Number.isFinite(expires) || observed > now() || expires <= now()) return {accepted:false,reason:'invalid-or-expired-observation'};
      if (!await verify() || !active || current !== generation || expires <= now()) return {accepted:false,reason:'member-or-lifecycle-changed'};
      return transport({...identity,schema:1,revision:next(),hole:value.hole,distanceYards:value.distanceYards,sentAt:observed,expiresAt:expires});
    }, clear,
    async dispose() { active = false; return clear(); },
  };
}
