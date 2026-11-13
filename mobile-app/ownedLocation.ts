import * as NativeLocation from 'expo-location';
import { backgroundShareBlocksGolf } from './soulsafeBackground';
import { AppState } from 'react-native';
import { createLocationOwnership } from './locationOwnership';
import { createOwnedLocation } from './ownedLocationCore';
// Read-only native task checks happen only when Golf explicitly prepares location.
export const foregroundLocationOwnership = createLocationOwnership({
  foreground: () => AppState.currentState === 'active',
  backgroundActive: async () => {
    const tasks = ['soulanova-freestyle-gps-v1', 'soulanova-guided-walk-gps-v1'];
    const active = await Promise.all(tasks.map(task => NativeLocation.hasStartedLocationUpdatesAsync(task)));
    return active.some(Boolean) || await backgroundShareBlocksGolf();
  },
});
const owned = createOwnedLocation(NativeLocation, foregroundLocationOwnership);
export const guidedLocation = owned.guided;
export const freestyleLocation = owned.freestyle;
export const soulSafeLocation = owned.soulsafe;
