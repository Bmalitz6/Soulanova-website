import { NativeModules, Platform } from 'react-native';
import { createGolfWatchDemo } from './watchDemo';
// Prepared, unmounted: host must bind its verified owner and Explorer callbacks and dispose on blur/logout.
export function createNativeGolfWatchDemo(verifyDevelopmentOwner: () => Promise<boolean>) {
  return createGolfWatchDemo(async payload => {
    if (!__DEV__ || Platform.OS !== 'ios') return {accepted:false};
    const bridge = NativeModules.SoulWalkWatchConnectivityModule;
    if (typeof bridge?.sendGolfDemo !== 'function') return {accepted:false};
    try { return await bridge.sendGolfDemo(payload) as {accepted:boolean}; }
    catch { return {accepted:false}; }
  }, verifyDevelopmentOwner);
}
