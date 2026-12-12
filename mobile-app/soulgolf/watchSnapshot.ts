import type { CourseExplorerSnapshot } from './canonical/src/domain/explorerSnapshot';
import type { createGolfWatchDemo } from './watchDemo';
// Callback observations only; never poll view state or synthesize a target.
export function createGolfWatchSnapshotAdapter(watch: ReturnType<typeof createGolfWatchDemo>, isCurrent: () => boolean, now = Date.now) {
  let active = true;
  return {
    async snapshot(event: CourseExplorerSnapshot) {
      if (!active || !isCurrent()) {await watch.clear();return{accepted:false,reason:'member-or-lifecycle-changed'};}
      // Clear even with old/invalid timestamps: freshness must not preserve an old distance.
      if (event.kind === 'clear') return watch.clear();
      if (event.kind !== 'snapshot' || !['m','yd'].includes(event.unit) || event.schema !== 1 || event.classification !== 'SYNTHETIC' || !event.courseId.startsWith('DEMO:') || !['live','preview'].includes(event.mode) || !Number.isInteger(event.hole) || event.hole < 1 || event.hole > 18 || !Number.isFinite(event.sampledAt) || !Number.isFinite(event.sourceExpiresAt) || event.sampledAt > now() || event.sourceExpiresAt <= now() || now() - event.sampledAt >= 30000 || event.distanceMeters !== null && (!event.targetSelected || !Number.isFinite(event.distanceMeters) || event.distanceMeters < 0 || event.distanceMeters > 2000)) {await watch.clear();return{accepted:false,reason:'invalid-or-expired-observation'};}
      return watch.publish({hole:event.hole,distanceYards:event.distanceMeters === null ? null : event.distanceMeters / 0.9144,sampledAt:event.sampledAt,sourceExpiresAt:event.sourceExpiresAt});
    },
    clear: () => watch.clear(),
    async dispose() { active = false; return watch.dispose(); },
  };
}
