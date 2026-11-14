// Synthetic protocol only: no identity, provider data, storage or GPS acquisition.
export type GolfWatchObservation = {hole:number; distanceYards:number|null; sampledAt?:number; sourceExpiresAt?:number};
export function createGolfWatchDemo(transport: (payload: Record<string, unknown>) => Promise<{accepted:boolean}>, verify: () => Promise<boolean>, now = Date.now) {
  let active = true, generation = 0, revision = 0;
  const next = () => revision = Math.max(revision + 1, now());
  const clear = async () => { generation++; return transport({type:'golf-demo-v1',schema:1,revision:next(),clear:true}); };
  return {
    async publish(value: GolfWatchObservation) {
      const current = ++generation;
      const observed = value.sampledAt ?? now();
      const expires = Math.min(value.sourceExpiresAt ?? observed + 30000, observed + 30000);
      if (!active || !Number.isInteger(value.hole) || value.hole < 1 || value.hole > 18 || value.distanceYards !== null && (!Number.isFinite(value.distanceYards) || value.distanceYards < 0 || value.distanceYards > 2500) || !Number.isFinite(observed) || !Number.isFinite(expires) || observed > now() || expires <= now()) return {accepted:false};
      if (!await verify() || !active || current !== generation || expires <= now()) return {accepted:false};
      return transport({type:'golf-demo-v1',schema:1,revision:next(),simulated:true,hole:value.hole,distanceYards:value.distanceYards,sentAt:observed,expiresAt:expires});
    }, clear,
    async dispose() { active = false; return clear(); },
  };
}
