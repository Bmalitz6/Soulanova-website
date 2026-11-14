// Synthetic protocol only: no identity, provider data, storage or GPS acquisition.
export function createGolfWatchDemo(transport: (payload: Record<string, unknown>) => Promise<{accepted:boolean}>, verify: () => Promise<boolean>, now = Date.now) {
  let active = true, generation = 0, revision = 0;
  const next = () => revision = Math.max(revision + 1, now());
  const clear = async () => { generation++; return transport({type:'golf-demo-v1',schema:1,revision:next(),clear:true}); };
  return {
    async publish(value: {hole:number;distanceYards:number}) {
      const current = ++generation;
      if (!active || !Number.isInteger(value.hole) || value.hole < 1 || value.hole > 18 || !Number.isFinite(value.distanceYards) || value.distanceYards < 0 || value.distanceYards > 2000) return {accepted:false};
      if (!await verify() || !active || current !== generation) return {accepted:false};
      return transport({type:'golf-demo-v1',schema:1,revision:next(),simulated:true,hole:value.hole,distanceYards:value.distanceYards,sentAt:now()});
    }, clear,
    async dispose() { active = false; return clear(); },
  };
}
