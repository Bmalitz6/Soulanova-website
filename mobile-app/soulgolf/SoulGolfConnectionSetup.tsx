import React,{useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,TextInput,View} from 'react-native';
import type {bindDevelopmentOwnerDelivery} from './nativeTransientModule';
import {authenticatedFictionalHole} from './authenticatedFictionalWatch';
import type {GolfWatchObservation} from './watchDemo';
type Connection=ReturnType<typeof bindDevelopmentOwnerDelivery>;
// No effects open a connection. Only an owner action invokes the injected, private-gated factory.
export function SoulGolfConnectionSetup({createConnection,onWatchObservation}:{onWatchObservation?:(value:GolfWatchObservation)=>Promise<{accepted:boolean}>;createConnection:(onClear:()=>void)=>Connection}){
 const [selectedHole,setSelectedHole]=useState(1);
 const connection=useRef<Connection|null>(null),mounted=useRef(false);
 const [pairing,setPairing]=useState(''),[busy,setBusy]=useState(false),[paired,setPaired]=useState(false),[message,setMessage]=useState('Synthetic connection test · no STRACKA data or credits.');
 // Detach first: expected disposal clears native secrets without replacing the result UI.
 const disposeCurrent=useCallback(()=>{const previous=connection.current;connection.current=null;previous?.dispose();},[]);
 useEffect(()=>{mounted.current=true;const listener=AppState.addEventListener('change',state=>{if(state!=='active'){setPairing('');setBusy(false);setPaired(false);disposeCurrent();setMessage('Connection cleared. Pair again when the operator is ready.');}});return()=>{mounted.current=false;listener.remove();disposeCurrent();};},[disposeCurrent]);
 const pair=async()=>{
  const code=pairing.trim();setPairing('');setBusy(true);setPaired(false);
  try{disposeCurrent();const next=createConnection(()=>{if(mounted.current&&connection.current===next){setPaired(false);setMessage('Connection cleared. Pair again when the operator is ready.');}});connection.current=next;await next.prepareInstallation();await next.enrollSynthetic(code);if(mounted.current&&connection.current===next){setPaired(true);setMessage('Paired for this foreground test. Only fictional course data is available.');}}
  catch{disposeCurrent();if(mounted.current)setMessage('Pairing unavailable. Ask the operator for a fresh code; no provider request was made.');}
  finally{if(mounted.current)setBusy(false);}
 };
 const test=async()=>{
  setBusy(true);const current=connection.current;
  try{if(!current)throw Error('Closed');const receipt=await current.session.receiveForLocalReview({executionApproved:true,publicId:'DEMO-course-group',requestId:'DEMO-physical-connection'});const valid=await current.session.reviewLocally(raw=>{const d=raw as {publicId?:string;courses?:{name?:string;tees?:{holes?:unknown[]}[]}[]};return d.publicId==='DEMO-course-group'&&d.courses?.[0]?.name?.startsWith('DEMO')&&d.courses[0].tees?.[0]?.holes?.length===18;});if(!valid)throw Error('Invalid fixture');if(mounted.current&&connection.current===current){
    setMessage('PASS · authenticated HTTPS received the fictional 18-hole course. Not a live STRACKA or Watch test.');
    if(onWatchObservation){let accepted=false;try{const observation=await current.session.reviewLocally(raw=>authenticatedFictionalHole(raw,selectedHole,receipt.expiresAt));if(mounted.current&&connection.current===current)accepted=(await onWatchObservation(observation)).accepted;}catch{/* HTTPS success remains separate from Watch availability. */}
     if(mounted.current&&connection.current===current)setMessage(accepted?'PASS · HTTPS fictional course received. Watch acknowledged simulated hole '+selectedHole+'. Check the Watch screen; observation expires within 30 seconds.':'PASS · HTTPS fictional course received. Watch unavailable or observation rejected. Open the Watch app before a fresh test.');
    }
   }}
  catch{if(mounted.current&&connection.current===current)setMessage('Connection test unavailable. No retry or paid request was made.');}
  finally{if(connection.current===current)disposeCurrent();if(mounted.current){setBusy(false);setPaired(false);}}
 };
 return <View accessibilityLabel="Private synthetic connection setup" style={{marginTop:18,padding:16,borderRadius:16,backgroundColor:'#FFFFFF',gap:12}}>
  <Text accessibilityRole="header" style={{fontSize:19,fontWeight:'600',color:'#173D35'}}>Development connection</Text>
  <Text style={{fontSize:14,lineHeight:21,color:'#52685D'}}>Enter the temporary operator code directly here. Leaving SoulGolf or backgrounding clears the key and test data.</Text>
  {onWatchObservation&&<View style={{flexDirection:'row',alignItems:'center',gap:12}}>
   <Pressable accessibilityRole="button" accessibilityLabel="Previous fictional test hole" disabled={busy||selectedHole===1} onPress={()=>setSelectedHole(h=>Math.max(1,h-1))} style={{minHeight:44,minWidth:44,justifyContent:'center'}}><Text>−</Text></Pressable>
   <Text style={{flex:1,color:'#173D35'}}>Fictional hole {selectedHole} · simulated tee-to-green reference, not GPS</Text>
   <Pressable accessibilityRole="button" accessibilityLabel="Next fictional test hole" disabled={busy||selectedHole===18} onPress={()=>setSelectedHole(h=>Math.min(18,h+1))} style={{minHeight:44,minWidth:44,justifyContent:'center'}}><Text>+</Text></Pressable>
  </View>}
  <TextInput accessibilityLabel="Temporary pairing code" value={pairing} onChangeText={setPairing} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="none" autoComplete="off" editable={!busy} maxLength={100} style={{minHeight:48,borderWidth:1,borderColor:'#A5B8B0',borderRadius:10,padding:12,color:'#173D35'}}/>
  <Pressable accessibilityRole="button" accessibilityLabel="Pair this iPhone for synthetic testing" disabled={busy||pairing.trim().length<32} onPress={()=>{void pair();}} style={{minHeight:48,borderRadius:10,padding:12,backgroundColor:'#E4EEE5',opacity:busy||pairing.trim().length<32?.5:1}}><Text style={{color:'#173D35',fontWeight:'600'}}>Pair this iPhone</Text></Pressable>
  <Pressable accessibilityRole="button" accessibilityLabel="Run one fictional course HTTPS test" disabled={busy||!paired} onPress={()=>{void test();}} style={{minHeight:48,borderRadius:10,padding:12,backgroundColor:'#E4EEE5',opacity:busy||!paired?.5:1}}><Text style={{color:'#173D35',fontWeight:'600'}}>Test fictional course connection</Text></Pressable>
  <Text accessibilityLiveRegion="polite" style={{fontSize:14,lineHeight:21,color:'#52685D'}}>{busy?'Checking the private connection…':message}</Text>
 </View>;
}
