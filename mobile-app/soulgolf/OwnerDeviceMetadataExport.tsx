import React,{useState} from 'react';
import {NativeModules,Platform,Pressable,Text,View} from 'react-native';
import {enrollDevelopmentPairedWatch} from './watchPairingEnrollmentV1';
import {sanitizeWatchConnectivityPing} from './watchConnectivityPingCore';

type Session={access_token:string;user:{id:string;is_anonymous?:boolean}};
type AuthClient={auth:{getSession():Promise<{data:{session:Session|null};error?:unknown}>;getUser():Promise<{data:{user:{id:string;is_anonymous?:boolean}|null};error?:unknown}>}};
type NativeBridge={
 deviceCacheExportOwnerMetadata?(config:{accessToken:string;publishableKey:string}):Promise<{status:'exported'}>;
 deviceCacheOpen?(config:{developmentProjectRef:string;memberId:string;accessToken:string;publicId:string;publishableKey:string;diagnostic:true}):Promise<Record<string,string|number>>;
};
type Diagnostic=Record<string,string|number>;
type Ping=ReturnType<typeof sanitizeWatchConnectivityPing>;

const rows:[string,string][]=[
 ['Signed-in member session','memberSession'],['Server-verified member session','serverMemberSession'],['Enrolled device profile','deviceProfile'],['V2 challenge request','challengeRequest'],['Challenge HTTP status','challengeHTTPStatus'],
 ['Secure Enclave signature','secureEnclaveSignature'],['Signed authorization request','authorizeRequest'],['Authorization HTTP status','authorizeHTTPStatus'],
 ['Signed decision','signedDecision'],['Development signing pin','developmentPinVerification'],
 ['Device and course authorization','deviceCourseAuthorization'],['Encrypted Stony Ford cache','encryptedCache'],
 ['Course field values available to screen mapping','courseFieldMapping'],['Numbered holes','holeCount'],['Tee cards','teeCount'],['Holes with par','parFieldCount'],['Holes with distance','distanceFieldCount'],['First failing stage','failureStage'],
];

/** Owner-only diagnostics disclose stage/status/counts only; no token, proof, key, receipt, or course payload. */
export function OwnerDeviceMetadataExport({client,currentMember}:{client:AuthClient|null;currentMember:()=>string|null}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[diagnostic,setDiagnostic]=useState<Diagnostic|null>(null),[ping,setPing]=useState<Ping>(null);
 if(__DEV__||process.env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST!=='true'||Platform.OS!=='ios')return null;
 const currentSession=async()=>{
  if(!client)throw Error('Owner Development session unavailable.');
  const result=await client.auth.getSession(),session=result.data.session;
  if(result.error||!session||session.user.is_anonymous||!/^[-0-9a-f]{36}$/i.test(session.user.id))throw Error('Sign in to the authorized owner account.');
  return session;
 };
 const runDiagnostics=async()=>{
  if(busy)return;setBusy(true);setMessage('');setDiagnostic(null);
  try{
   const session=await currentSession(),bridge=NativeModules.SoulGolfTransientModule as NativeBridge|undefined;
   if(!bridge?.deviceCacheOpen)throw Error('Diagnostics require the signed Development field-test app.');
   const value=await bridge.deviceCacheOpen({developmentProjectRef:'rhkaerduobytsmezllpe',memberId:session.user.id,accessToken:session.access_token,publicId:'2XS4FGGP',publishableKey:process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??'',diagnostic:true});
   setDiagnostic(value);
  }catch{setMessage('Diagnostic unavailable. No credentials or course data were displayed.');}
  finally{setBusy(false);}
 };
 const exportMetadata=async()=>{
  if(busy)return;setBusy(true);setMessage('');
  try{
   const session=await currentSession(),bridge=NativeModules.SoulGolfTransientModule as NativeBridge|undefined;
   if(!bridge?.deviceCacheExportOwnerMetadata)throw Error('Owner metadata export requires the signed Development field-test app.');
   await bridge.deviceCacheExportOwnerMetadata({accessToken:session.access_token,publishableKey:process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??''});
   setMessage('Verified device trust evidence exported. Choose AirDrop to send the public certificate and signed profile to your Mac. No private key, login token, or course geometry is included.');
  }catch{setMessage('Export unavailable. No verified file was shared.');}
  finally{setBusy(false);}
 };
 const enrollWatch=async()=>{
  if(busy)return;setBusy(true);setMessage('');setPing(null);
  try{
   await currentSession();
   const native=NativeModules.SoulWalkWatchConnectivityModule as {pingPairedWatch?:()=>Promise<unknown>}|undefined;
   if(!native?.pingPairedWatch){setMessage('Bidirectional Watch ping failed: native pairing bridge unavailable. No enrollment request was sent.');return;}
   const rawPing=await native.pingPairedWatch(),safePing=sanitizeWatchConnectivityPing(rawPing);setPing(safePing);
   if(!safePing?.ok){setMessage(`Bidirectional Watch ping failed at ${safePing?.stage??'reply-validation'} (${safePing?.reason??'invalid-ping-response'}). No pairing server request was sent.`);return;}
   const result=await enrollDevelopmentPairedWatch({client,currentMember});
   if(result.ok)setMessage(result.status==='already-enrolled'?'This paired Watch is already verified for this account.':`Apple Watch pairing verified for this account (generation ${result.generation}). No golf course data was sent.`);
   else if(result.status==='account-changed')setMessage('Account changed. Pairing stopped.');
   else if(result.status==='rejected')setMessage('Development pairing authorization was rejected. No course data was sent.');
   else if(result.stage==='development-challenge-signature'||result.stage==='development-signer-pin'||result.stage==='challenge-validation'||result.stage==='secure-enclave-identity-lookup'||result.stage==='secure-enclave-signing'||result.stage==='phone-attestation-format')setMessage(`Phone attestation diagnostic — stage: ${result.stage}; code: ${result.reason??'diagnostic-unavailable'}.`);
   else{const s=result.readiness;const state=s?`WCSession ${s.activationState??'unknown'} · paired ${s.paired===true?'yes':s.paired===false?'no':'unknown'} · Watch app ${s.appInstalled===true?'installed':s.appInstalled===false?'missing':'unknown'} · reachable ${s.reachable===true?'yes':s.reachable===false?'no':'unknown'}`:'WCSession status unavailable';setMessage(`Pairing unavailable at ${result.stage??'unknown-stage'} (${result.reason??'not reported'}) · ${state} · signed proof ${result.proofState??'not checked'} · proof message ${result.proofMessageOutcome??'not checked'}. No course data was sent.`);}
  }catch{setMessage('Pairing unavailable. No credentials or course data were displayed.');}
  finally{setBusy(false);}
 };
 return <View style={{gap:8,paddingVertical:8}}>
  <Pressable accessibilityRole="button" disabled={busy||!client} onPress={()=>{void runDiagnostics();}} style={{minHeight:48,justifyContent:'center',paddingHorizontal:14,borderRadius:12,backgroundColor:'#E4EEE5'}}>
   <Text>{busy?'Checking authenticated cache access…':'Check Stony Ford authorization'}</Text>
  </Pressable>
  {!!diagnostic&&<View accessibilityLiveRegion="polite" style={{gap:4,padding:10,borderRadius:10,backgroundColor:'#F4F0E7'}}>
   {rows.map(([label,key])=><Text key={key}>{label}: {diagnostic[key]??'not reported'}</Text>)}
   <Text>Diagnostics contain stage results and field counts only.</Text>
  </View>}
  <Pressable accessibilityRole="button" disabled={busy||!client} onPress={()=>{void exportMetadata();}} style={{minHeight:48,justifyContent:'center',paddingHorizontal:14,borderRadius:12,backgroundColor:'#E4EEE5'}}>
   <Text>{busy?'Verifying existing device records…':'Export Stony Ford device trust evidence'}</Text>
  </Pressable>
  <Text>Owner-only Development export. It includes the existing verified public CA certificate and signed enrollment profile; private keys, login tokens, and licensed hole data are excluded.</Text>
  <Pressable accessibilityRole="button" disabled={busy||!client} onPress={()=>{void enrollWatch();}} style={{minHeight:48,justifyContent:'center',paddingHorizontal:14,borderRadius:12,backgroundColor:'#E4EEE5'}}>
   <Text>{busy?'Pinging Watch and verifying pairing…':'Verify and enroll paired Apple Watch (Development)'}</Text>
  </Pressable>
  {!!ping&&<View accessibilityLiveRegion="polite" style={{gap:3,padding:10,borderRadius:10,backgroundColor:'#F4F0E7'}}>
   <Text>Bidirectional ping: {ping.ok?'PASS':'FAIL'} · stage {ping.stage} · {ping.reason}</Text>
   {!!ping.transportError&&<Text>WCSession send error: {ping.transportError.domain} · code {ping.transportError.code} · {ping.transportError.description}</Text>}
   <Text>iPhone WCSession: {ping.iphone.activationState} · paired {ping.iphone.paired?'yes':'no'} · installed {ping.iphone.appInstalled?'yes':'no'} · reachable {ping.iphone.reachable?'yes':'no'} · delegate {ping.iphone.delegateOwned?'owned':'not owned'} · app {ping.iphone.applicationState}</Text>
   {ping.watch&&<Text>Watch WCSession: {ping.watch.activationState} · iPhone app {ping.watch.companionAppInstalled?'installed':'missing'} · reachable {ping.watch.reachable?'yes':'no'} · delegate {ping.watch.delegateOwned?'owned':'not owned'} · app {ping.watch.appForeground}</Text>}
   {ping.watch
    ? <Text>Watch callbacks: activation {ping.watch.lastActivationCallbackState} / {ping.watch.lastActivationCallbackAt??'not observed'} (error {ping.watch.lastActivationCallbackErrorCode??'none'}) · reachability {ping.watch.lastReachabilityCallbackAt??'not observed'} ({ping.watch.lastReachabilityCallbackReachable===null?'not observed':ping.watch.lastReachabilityCallbackReachable?'yes':'no'}) · ping {ping.watch.lastPingReceivedAt??'not observed'}</Text>
    : <Text>Watch-side diagnostics unavailable: the Watch did not return a valid ping response, so its activation and reachability callbacks are unknown.</Text>}
   <Text>iPhone callbacks: activation {ping.iphone.lifecycle.lastActivationCallbackState} / {ping.iphone.lifecycle.lastActivationCallbackAt??'none'} (error {ping.iphone.lifecycle.lastActivationCallbackErrorCode??'none'}) · reachability {ping.iphone.lifecycle.lastReachabilityCallbackAt??'none'} ({ping.iphone.lifecycle.lastReachabilityCallbackReachable===null?'none':ping.iphone.lifecycle.lastReachabilityCallbackReachable?'yes':'no'})</Text>
  </View>}
  {!!message&&<Text accessibilityLiveRegion="polite">{message}</Text>}
 </View>;
}
