import * as Location from 'expo-location';
import {AppState} from 'react-native';
import {foregroundLocationOwnership} from '../ownedLocation';
import {createCourseFix} from './completeCourse/location';
import {createNearbyLocation} from './nearbyLocation';
async function requestNearbyPermission(){
 const permission=await Location.requestForegroundPermissionsAsync();
 // iOS permission sheets temporarily make the app inactive. Do not mistake that for leaving SoulGolf.
 if(AppState.currentState==='inactive')await new Promise<void>(resolve=>{
  const finish=()=>{clearTimeout(timer);subscription.remove();resolve();};
  const subscription=AppState.addEventListener('change',state=>{if(state==='active'||state==='background')finish();});
  const timer=setTimeout(finish,1500);
 });
 return permission;
}
export function createNativeNearbyLocation(verify:()=>Promise<unknown>,current:()=>boolean,memberFlowAlreadyVerified=false){
 // MemberCourses verifies the signed-in member once before public directory
 // discovery. Its synchronous member/foreground checks guard each later stage;
 // do not repeat remote `auth.getUser()` calls around GPS acquisition.
 const verifyBeforeLocation=memberFlowAlreadyVerified?async()=>{}:verify;
 return createNearbyLocation({verify:verifyBeforeLocation,current:()=>AppState.currentState==='active'&&current(),prepare:()=>foregroundLocationOwnership.prepareGolf(),acquire:()=>foregroundLocationOwnership.acquireGolfForeground(),permission:requestNearbyPermission,position:async()=>{const recent=await Location.getLastKnownPositionAsync({maxAge:30000,requiredAccuracy:1000}).catch(()=>null);return recent?{...recent,discoverySource:'last-known' as const}:{...await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced}),discoverySource:'current' as const};}});
}

// Same shared lease and existing foreground permission flow, stricter fresh-fix acceptance for ranges.
export function createNativeCourseFix(verify:()=>Promise<unknown>,current:()=>boolean){
 return createCourseFix({verify,current:()=>AppState.currentState==='active'&&current(),prepare:()=>foregroundLocationOwnership.prepareGolf(),acquire:()=>foregroundLocationOwnership.acquireGolfForeground(),permission:requestNearbyPermission,position:()=>Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High})});
}

// Read-only permission check: automatic discovery must never open an OS prompt.
export async function nearbyLocationAlreadyPermitted(){return (await Location.getForegroundPermissionsAsync()).granted===true;}
