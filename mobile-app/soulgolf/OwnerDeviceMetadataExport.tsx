import React,{useState} from 'react';
import {NativeModules,Platform,Pressable,Text,View} from 'react-native';

type AuthClient={auth:{getSession():Promise<{data:{session:{access_token:string;user:{is_anonymous?:boolean}}|null};error?:unknown}>}};
type ExportBridge={deviceCacheExportOwnerMetadata?(config:{accessToken:string;publishableKey:string}):Promise<{status:'exported'}>};

/** Owner-only button; the native side verifies the bearer token and signed profile before creating any file. */
export function OwnerDeviceMetadataExport({client}:{client:AuthClient|null}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 if(__DEV__||process.env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST!=='true'||Platform.OS!=='ios')return null;
 const run=async()=>{
  if(busy||!client)return;
  setBusy(true);setMessage('');
  try{
   const result=await client.auth.getSession(),session=result.data.session;
   if(result.error||!session||session.user.is_anonymous)throw Error('Sign in to the authorized owner account.');
   const bridge=NativeModules.SoulGolfTransientModule as ExportBridge|undefined;
   if(!bridge?.deviceCacheExportOwnerMetadata)throw Error('Owner metadata export requires the signed Development field-test app.');
   await bridge.deviceCacheExportOwnerMetadata({accessToken:session.access_token,publishableKey:process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??''});
   setMessage('Verified metadata exported. Choose AirDrop to send it to your Mac.');
  }catch{setMessage('Export unavailable. No verified file was shared.');}
  finally{setBusy(false);}
 };
 return <View style={{gap:6,paddingVertical:8}}>
  <Pressable accessibilityRole="button" disabled={busy||!client} onPress={()=>{void run();}} style={{minHeight:48,justifyContent:'center',paddingHorizontal:14,borderRadius:12,backgroundColor:'#E4EEE5'}}>
   <Text>{busy?'Verifying existing device records…':'Export Stony Ford enrollment metadata'}</Text>
  </Pressable>
  {!!message&&<Text accessibilityLiveRegion="polite">{message}</Text>}
 </View>;
}
