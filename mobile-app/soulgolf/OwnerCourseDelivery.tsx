import React,{useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,TextInput,View} from 'react-native';
import type {bindDevelopmentOwnerDelivery} from './nativeTransientModule';
import {validateDeliveredCourse} from './realCourseOutline';
import type {DeliveredGroup,DeliveryClass} from './realCourseOutline';
import {endSyntheticRound} from './roundWatch';
import type {DeliveredSnapshot} from './deliveredCourseState';
import type {WatchDeliveryResult} from './watchDemo';
import {permittedWatchFeedback} from './watchFeedback';
import {receiveFailure} from './receiveOperation';
import type {DeliveryReadiness} from './nativeTransientDelivery';
import type {ReceiveStage} from './receiveOperation';
import {firstDisplaySelection} from './geometryCoverage';
import {DeliveredCourseView} from './DeliveredCourseView';
type Connection=ReturnType<typeof bindDevelopmentOwnerDelivery>;
type State='checking'|'connected'|'expired'|'revoked'|'disconnected'|'enrollment-required'|'signed-out';
const stateFor=(error:unknown):State=>({GOLF_BALANCE_EVIDENCE_EXPIRED:'connected',GOLF_GRANT_NOT_READY:'connected',GOLF_GRANT_NOT_ISSUED:'connected',GOLF_DELIVERY_DISABLED:'connected',GOLF_GRANT_EXPIRED:'connected',GOLF_GRANT_CONSUMED:'connected',GOLF_GRANT_PREFLIGHT:'connected',GOLF_GRANT_UNAVAILABLE:'connected',GOLF_ENROLLMENT_REQUIRED:'enrollment-required',GOLF_EXPIRED:'expired',GOLF_REVOKED:'revoked',GOLF_SIGNED_OUT:'signed-out'}as Record<string,State>)[(error as {code?:string})?.code??'']??'disconnected';
export function OwnerCourseDelivery({createConnection,onGroup,received,endRound,onOpenExplore,readWatchStatus,onReceipt,initialSource='STRACKA_INTERNAL'}:{onReceipt?:(group:DeliveredGroup,hole:number,courseId:string|number,teeId:string|number,isCurrentScope:()=>boolean)=>boolean;initialSource?:DeliveryClass;readWatchStatus?:()=>Promise<string>;received?:DeliveredSnapshot|null;endRound?:()=>Promise<WatchDeliveryResult>;onOpenExplore?:()=>void;createConnection:(source:DeliveryClass,onClear:()=>void)=>Connection;onGroup?:(group:DeliveredGroup,hole:number,courseId?:string|number,teeId?:string|number,isCurrentScope?:()=>boolean)=>Promise<WatchDeliveryResult>}){
 const [open,setOpen]=useState(false),[source,setSource]=useState<DeliveryClass>(received?.group.sourceClass??initialSource),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[state,setState]=useState<State>('checking'),[message,setMessage]=useState('Checking secure device enrollment…'),[group,setGroup]=useState<DeliveredGroup|null>(null),[readyUntil,setReadyUntil]=useState(0);
 const ready=useRef<{c:Connection;scope:DeliveryReadiness}|null>(null),readyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const visibleGroup=group??received?.group;const finishRound=endRound??endSyntheticRound;
 const current=useRef<Connection|null>(null),mounted=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|null>(null),generation=useRef(0),factory=useRef(createConnection);
 useEffect(()=>{factory.current=createConnection;},[createConnection]);
 const clear=useCallback(()=>{ready.current=null;if(readyTimer.current)clearTimeout(readyTimer.current);readyTimer.current=null;if(mounted.current)setReadyUntil(0);generation.current++;const c=current.current;current.current=null;c?.dispose();if(timer.current)clearTimeout(timer.current);timer.current=null;},[]);
 const prepare=useCallback(async()=>{clear();const rev=generation.current;const c=factory.current(source,()=>{if(mounted.current&&current.current===c){setGroup(null);setState('disconnected');setMessage('Course connection cleared. Enrollment retained; no current receipt is claimed.');}});current.current=c;await c.prepareInstallation();return{c,valid:()=>mounted.current&&generation.current===rev&&current.current===c};},[clear,source]);
 const check=useCallback(async()=>{const op=generation.current+1;try{const{c,valid}=await prepare();let v=await c.deviceStatus();if(!valid())return;
  if(source==='STRACKA_INTERNAL'&&v.delivery?.eligible&&!v.delivery.ready){await c.reconnect();if(!valid())return;v=await c.deviceStatus();}
  const watch=readWatchStatus?await readWatchStatus():'';if(valid()){setState(v.state==='connected'?'connected':'revoked');
   if(source==='STRACKA_INTERNAL'){
    const d=v.delivery;if(d?.ready&&d.grantId&&d.publicId&&d.expiresAt&&d.expiresAt>Date.now()){ready.current={c,scope:d};setReadyUntil(d.expiresAt);readyTimer.current=setTimeout(()=>{if(valid()){ready.current=null;setReadyUntil(0);setMessage('Receive grant expired. Device enrollment remains connected.');}},Math.max(0,d.expiresAt-Date.now()));setMessage('Delivery ready · active single-use server grant. '+watch);}
    else{ready.current=null;setReadyUntil(0);setMessage(receiveFailure('scope',{code:d?.code??'GOLF_GRANT_NOT_READY'}));}
   }else setMessage('Secure enrollment restored. No pairing code needed. '+watch);
  }}catch(e){if(mounted.current&&generation.current===op){ready.current=null;setReadyUntil(0);setState(stateFor(e));setMessage(receiveFailure('scope',e));}}},[prepare,readWatchStatus,source]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;clear();};},[clear]);
 useEffect(()=>{if(!open)return;const tick=setTimeout(()=>{void check();},0);const sub=AppState.addEventListener('change',s=>{if(s!=='active'){clear();setCode('');setGroup(null);setBusy(false);setState('disconnected');}else void check();});return()=>{clearTimeout(tick);sub.remove();clear();};},[open,check,clear]);
 const run=async(register=false)=>{
  let stage:ReceiveStage='prepare';const pairing=code.trim();setCode('');setBusy(true);setGroup(null);setMessage('Authorizing this delivery; no new course received yet.');const op=source==='STRACKA_INTERNAL'?generation.current:generation.current+1;let valid=()=>mounted.current&&generation.current===op;
  try{let p:{c:Connection;valid:()=>boolean};let scope:{publicId:string;expiresAt:number};
   if(source==='STRACKA_INTERNAL'){
    const r=ready.current,revision=generation.current;if(!r||r.c!==current.current||!r.scope.ready||!r.scope.expiresAt||r.scope.expiresAt<=Date.now())throw Object.assign(Error('Grant not ready'),{code:'GOLF_GRANT_NOT_READY'});
    p={c:r.c,valid:()=>mounted.current&&current.current===r.c&&generation.current===revision};valid=p.valid;stage='scope';const status=await p.c.deviceStatus();const d=status.delivery;
    if(!valid())return;if(!d?.ready||d.grantId!==r.scope.grantId||d.publicId!==r.scope.publicId||d.expiresAt!==r.scope.expiresAt||!d.expiresAt||d.expiresAt<=Date.now())throw Object.assign(Error('Grant not ready'),{code:d?.code??'GOLF_GRANT_NOT_READY'});
    scope={publicId:d.publicId!,expiresAt:d.expiresAt};ready.current=null;setReadyUntil(0);
   }else{p=await prepare();valid=p.valid;if(register)await p.c.registerDevice(pairing);if(!valid())return;stage='scope';scope=await p.c.reconnect();if(!valid())return;}
   setState('connected');stage='receive';await p.c.session.receiveForLocalReview({executionApproved:true,publicId:scope.publicId,requestId:'OWNER-device-once'});
   stage='parse';const value=await p.c.session.reviewLocally(raw=>validateDeliveredCourse(raw,{sourceClass:source,publicId:scope.publicId,expiresAt:scope.expiresAt}));if(!valid())return;
   setGroup(value);setMessage(source==='SCHEMA_FIXTURE'?'Connected · authenticated schema test received. Generated data, not STRACKA.':'Connected · authenticated STRACKA course received.');
   timer.current=setTimeout(()=>{if(valid()){setGroup(null);setMessage('Course-data window expired. Enrollment remains connected; no automatic paid download.');clear();}},Math.max(0,scope.expiresAt-Date.now()));
   const selection=firstDisplaySelection(value);
   if(selection&&value.sourceClass==='STRACKA_INTERNAL'&&onReceipt){
    if(!onReceipt(value,selection.hole,selection.courseId,selection.teeId,valid)){setMessage('Course validated but real Explore publication was denied. No provider retry.');return;}
    // The host now owns the normalized receipt and Watch outcome across this screen's unmount.
    if(onGroup)void onGroup(value,selection.hole,selection.courseId,selection.teeId).catch(()=>{});
    return;
   }
   if(selection&&onGroup){stage='watch';try{const reply=await onGroup(value,selection.hole,selection.courseId,selection.teeId,valid);if(valid())setMessage('Connected · '+(value.sourceClass==='STRACKA_INTERNAL'?'STRACKA course':'generated schema fixture')+' received; '+permittedWatchFeedback(reply));}catch{if(valid())setMessage('Connected · '+(value.sourceClass==='STRACKA_INTERNAL'?'STRACKA course':'generated schema fixture')+' received; Watch delivery failed. No provider retry.');}}
  }catch(e){if(valid()){clear();setState(stateFor(e));setMessage(receiveFailure(stage,e));setBusy(false);}}
  finally{if(valid())setBusy(false);}
 };
 const revoke=async()=>{const op=generation.current+1;setBusy(true);try{const{c,valid}=await prepare();await c.revokeDevice();if(!valid())return;await finishRound();if(!valid())return;setGroup(null);setState('revoked');setMessage('Device revoked. A fresh authorized enrollment is required.');setBusy(false);clear();}catch(e){if(mounted.current&&generation.current===op){setMessage('Revocation not confirmed. Connect again to revoke; no success claimed.');setState(stateFor(e));}}finally{if(mounted.current&&generation.current===op)setBusy(false);}};
 if(!open)return<Pressable accessibilityRole="button" accessibilityLabel="Open owner STRACKA delivery" onPress={()=>setOpen(true)} style={{minHeight:48,padding:12}}><Text>Development connection</Text></Pressable>;
 const needsCode=['enrollment-required','expired','revoked'].includes(state);
 return<View style={{padding:12,gap:12,backgroundColor:'#FFF',borderRadius:16}}>
  <Text accessibilityRole="header" style={{fontSize:20,fontWeight:'600'}}>Development connection</Text>
  <Text accessibilityLiveRegion="polite">{state==='enrollment-required'?'Enroll this iPhone once':state==='signed-out'?'Sign in to reconnect':state.charAt(0).toUpperCase()+state.slice(1)}</Text>
  <Text accessibilityLiveRegion="polite">{source!=='STRACKA_INTERNAL'?'Delivery not ready · generated connection test selected':readyUntil>0?'Delivery ready · server grant active':'Delivery not ready · Receive disabled'}</Text>
  <Text accessibilityLiveRegion="polite">{message}</Text>
  <View style={{flexDirection:'row',flexWrap:'wrap'}}>{(['SCHEMA_FIXTURE','STRACKA_INTERNAL']as const).map(v=><Pressable key={v} accessibilityRole="button" disabled={busy||!!visibleGroup} accessibilityState={{selected:source===v}} onPress={()=>{ready.current=null;setReadyUntil(0);setSource(v);}} style={{minHeight:48,padding:10}}><Text>{v==='SCHEMA_FIXTURE'?'Connection test':'Authorized Otterkill once'}</Text></Pressable>)}</View>
  {needsCode&&<><Text>One-time enrollment code. Saved enrollment is reused until it expires or is revoked. The code is never saved.</Text><TextInput accessibilityLabel="One-time device enrollment code" secureTextEntry autoComplete="off" autoCorrect={false} autoCapitalize="none" value={code} onChangeText={setCode} editable={!busy} style={{minHeight:48,borderWidth:1,borderRadius:8,padding:10}}/></>}
  <Pressable accessibilityRole="button" disabled={busy||!!visibleGroup||(source==='STRACKA_INTERNAL'&&readyUntil===0)||state==='signed-out'||(needsCode&&code.trim().length<32)} onPress={()=>{void run(needsCode);}} style={{minHeight:48,padding:10,backgroundColor:'#E4EEE5'}}><Text>{busy?'Connecting…':needsCode?'Enroll and test connection':source==='SCHEMA_FIXTURE'?'Test Development connection':'Receive authorized Otterkill once · maximum 3 credits'}</Text></Pressable>
  <Text>Enrollment is device/account-bound in iOS Keychain. Logout clears access and round data; it does not revoke this device. Course data is never saved. Reconnecting never automatically spends credits.</Text>
  {state==='connected'&&<Pressable accessibilityRole="button" disabled={busy} onPress={()=>{void revoke();}} style={{minHeight:48,padding:10}}><Text>Revoke this device</Text></Pressable>}
  {visibleGroup&&<Pressable accessibilityRole="button" accessibilityLabel="End permitted Development round" onPress={()=>{clear();setGroup(null);void finishRound().then(result=>setMessage(result.accepted?'Round ended. Secure device enrollment retained.':'End Round requested; Watch acknowledgment pending. Enrollment retained.'));}} style={{minHeight:48,padding:10}}><Text>End Round</Text></Pressable>}
  {visibleGroup&&onOpenExplore&&<Pressable accessibilityRole="button" onPress={onOpenExplore} style={{minHeight:48,padding:10}}><Text>View received STRACKA course in Explore</Text></Pressable>}
  {visibleGroup&&<DeliveredCourseView group={visibleGroup} initialSelection={received?.selection} onHole={(hole,courseId,teeId)=>{const c=current.current,rev=generation.current;const valid=()=>mounted.current&&current.current===c&&generation.current===rev;if(onGroup&&c)void onGroup(visibleGroup,hole.number,courseId,teeId,valid).then(v=>{if(valid())setMessage(permittedWatchFeedback(v));});}}/>}
 </View>;
}
