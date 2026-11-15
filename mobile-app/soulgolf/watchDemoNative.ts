import { NativeModules, Platform } from 'react-native';
import type {WatchDeliveryResult} from './watchDemo';
import { createGolfWatchDemo } from './watchDemo';
// Existing bridge only; old installed native clients fail closed until authorized rebuild.
export function createNativeGolfWatchDemo(verifyDevelopmentOwner: () => Promise<boolean>, source: 'SYNTHETIC'|'OSM_PREVIEW' = 'SYNTHETIC') {
  return createGolfWatchDemo(async payload => {
    if (!__DEV__ || Platform.OS !== 'ios') return {accepted:false,reason:'development-only'};
    const bridge = NativeModules.SoulWalkWatchConnectivityModule;
    if (typeof bridge?.sendGolfDemo !== 'function') return {accepted:false,reason:'native-bridge-missing'};
    try {
      // Read only the existing connection booleans; never create another WCSession/delegate.
      if(payload.clear!==true&&typeof bridge.status==='function'){
        const status=await bridge.status();
        if(status.activated!==true)return{accepted:false,reason:'watch-activating'};
        if(status.paired!==true)return{accepted:false,reason:'watch-not-paired'};
        if(status.appInstalled!==true)return{accepted:false,reason:'watch-app-missing'};
        if(status.reachable!==true)return{accepted:false,reason:'watch-unreachable'};
      }
      const reply=await bridge.sendGolfDemo(payload) as WatchDeliveryResult;
      return reply.accepted===true?{accepted:true}:{accepted:false,reason:reply.reason==='unreachable'?'watch-unreachable':reply.reason==='delivery-failed'?'message-delivery-failed':'watch-rejected'};
    } catch { return {accepted:false,reason:'message-delivery-failed'}; }
  }, verifyDevelopmentOwner, Date.now, source);
}
