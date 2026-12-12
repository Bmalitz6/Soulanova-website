import { cachedShareBlocksGolf } from './locationOwnership';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from './supabase';
import {restoreSoulSafeShare,stopSoulSafeShare,type SoulSafeShareSession,type ShareRevocation} from './soulsafeShareLifecycle';

const KEY='soulsafe-background-session-v1';
type ActiveShare=Pick<SoulSafeShareSession,'id'|'expires_at'>;
export async function setBackgroundShare(s:ActiveShare|null){if(s)await AsyncStorage.setItem(KEY,JSON.stringify(s));else await AsyncStorage.removeItem(KEY)}
export async function restoreBackgroundShare(findActive:()=>Promise<SoulSafeShareSession|null>){
 return restoreSoulSafeShare({findActive,cache:setBackgroundShare,clear:()=>setBackgroundShare(null)});
}
export async function backgroundSharePoint(latitude:number,longitude:number,accuracy:number|null,timestamp:number){
 if(!supabase)return;
 const raw=await AsyncStorage.getItem(KEY);if(!raw)return;
 let share:ActiveShare;
 try{share=JSON.parse(raw) as ActiveShare}catch{await setBackgroundShare(null);return}
 if(!share?.id||!share.expires_at||Date.now()>=Date.parse(share.expires_at)){await setBackgroundShare(null);return}
 // The database enforces owner-only updates, terminal revocation and expiration.
 const {error}=await supabase.from('soulsafe_sessions').update({latitude,longitude,accuracy_m:accuracy,updated_at:new Date(timestamp).toISOString()}).eq('id',share.id).is('ended_at',null).gt('expires_at',new Date().toISOString());
 if(error)console.warn('SoulSafe background update failed:',error.message);
}
export async function endBackgroundShare(){
 return stopSoulSafeShare({
  load:async()=>{
   const raw=await AsyncStorage.getItem(KEY);if(!raw)return null;
   let session:unknown;
   try{session=JSON.parse(raw)}catch{throw Error('The saved SoulSafe session could not be parsed. Sharing status was not changed.')}
   if(!session||typeof session!=='object')throw Error('The saved SoulSafe session could not be verified. Sharing status was not changed.');
   const value=session as Partial<SoulSafeShareSession>;
   if(typeof value.id!=='string'||typeof value.expires_at!=='string')throw Error('The saved SoulSafe session is incomplete. Sharing status was not changed.');
   return value as SoulSafeShareSession;
  },
  revoke:async(sessionId,endedAt):Promise<ShareRevocation>=>{
   if(!supabase)throw Error('A saved live-sharing session exists, but the Soulanova account connection is unavailable. It was not cleared or reported stopped.');
   const {data,error}=await supabase.from('soulsafe_sessions').update({ended_at:endedAt}).eq('id',sessionId).is('ended_at',null).select('id,ended_at').maybeSingle();
   if(error)throw error;
   if(data?.id===sessionId&&data.ended_at)return 'revoked';
   const {data:current,error:readError}=await supabase.from('soulsafe_sessions').select('id,ended_at,expires_at').eq('id',sessionId).maybeSingle();
   if(readError)throw readError;
   if(!current)return 'unverified';
   if(current.ended_at||Date.parse(current.expires_at)<=Date.now())return 'already-ended';
   return 'still-active';
  },
  clear:()=>setBackgroundShare(null),
 });
}

// Read-only status for Golf preflight; never returns a session, identity or token.
export async function backgroundShareBlocksGolf(){return cachedShareBlocksGolf(await AsyncStorage.getItem(KEY),Date.now());}
