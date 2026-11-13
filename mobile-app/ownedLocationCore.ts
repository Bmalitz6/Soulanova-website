import type * as Location from 'expo-location';
import type { createLocationOwnership, LocationOwner } from './locationOwnership';
type Native = Pick<typeof Location, 'getCurrentPositionAsync' | 'watchPositionAsync' | 'startLocationUpdatesAsync' | 'stopLocationUpdatesAsync' | 'hasStartedLocationUpdatesAsync'>;
/** Injected native API; reservations cover async starts and survive uncertain stops. */
export function createOwnedLocation(native: Native, broker: ReturnType<typeof createLocationOwnership>) {
  const tasks = new Map<string, () => void>();
  const queues = new Map<string, Promise<unknown>>();
  function queue<T>(task: string, work: () => Promise<T>): Promise<T> { const next = (queues.get(task) ?? Promise.resolve()).catch(() => {}).then(work); queues.set(task, next); return next; }
  function releaseTask(task: string) { tasks.get(task)?.(); tasks.delete(task); }
  function activity(owner: Exclude<LocationOwner, 'golf'>) {
    return {
      reserve: () => broker.acquireLegacy(owner),
      async getCurrentPositionAsync(...args: Parameters<Native['getCurrentPositionAsync']>) {
        const release = broker.acquireLegacy(owner);
        try { return await native.getCurrentPositionAsync(...args); } finally { release(); }
      },
      async watchPositionAsync(...args: Parameters<Native['watchPositionAsync']>) {
        const release = broker.acquireLegacy(owner);
        try { const watch = await native.watchPositionAsync(...args); let removed = false; return { remove() { if (removed) return; watch.remove(); removed = true; release(); } }; } catch (error) { release(); throw error; }
      },
      startLocationUpdatesAsync(...args: Parameters<Native['startLocationUpdatesAsync']>) {
        const task = args[0], reservation = broker.acquireLegacy(owner);
        return queue(task, async () => {
          let retained = false;
          const retain = () => { if (!tasks.has(task)) { tasks.set(task, reservation); retained = true; } };
          try { await native.startLocationUpdatesAsync(...args); retain(); }
          catch (error) {
            // A failed start can still have reached native code. Keep unknown ownership.
            let active = true;
            try { active = await native.hasStartedLocationUpdatesAsync(task); } catch { /* unknown */ }
            if (active) retain(); else releaseTask(task);
            throw error;
          } finally { if (!retained) reservation(); }
        });
      },
      stopLocationUpdatesAsync(task: string) {
        // Keep the reservation through stop and positive native confirmation.
        return queue(task, async () => { await native.stopLocationUpdatesAsync(task); if (await native.hasStartedLocationUpdatesAsync(task)) throw Error('Location task stop was not confirmed.'); releaseTask(task); });
      },
      hasStartedLocationUpdatesAsync(task: string) {
        return queue(task, async () => { const active = await native.hasStartedLocationUpdatesAsync(task); if (active && !tasks.has(task)) tasks.set(task, broker.acquireLegacy(owner)); if (!active) releaseTask(task); return active; });
      },
    };
  }
  return { guided: activity('guided'), freestyle: activity('freestyle'), soulsafe: activity('soulsafe') };
}
