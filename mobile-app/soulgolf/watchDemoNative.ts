import { NativeModules, Platform } from 'react-native';
import { createGolfWatchDemo } from './watchDemo';
// Existing bridge only; old installed native clients fail closed until authorized rebuild.
export function createNativeGolfWatchDemo(verifyDevelopmentOwner: () => Promise<boolean>, source: 'SYNTHETIC'|'OSM_PREVIEW' = 'SYNTHETIC') {
  return createGolfWatchDemo(async payload => {
    if (!__DEV__ || Platform.OS !== 'ios') return {accepted:false};
    const bridge = NativeModules.SoulWalkWatchConnectivityModule;
    if (typeof bridge?.sendGolfDemo !== 'function') return {accepted:false};
    try { return await bridge.sendGolfDemo(payload) as {accepted:boolean}; }
    catch { return {accepted:false}; }
  }, verifyDevelopmentOwner, Date.now, source);
}
