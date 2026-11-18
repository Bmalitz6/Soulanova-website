import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AppState,NativeModules,Platform,Pressable,Text,View} from 'react-native';
import type {GPSHost,GPSNativeBridge} from './nativeClient';
import {createGPSNativeClient} from './nativeClient';
import {OutlinePreview} from './OutlinePreview';
// Separate private internal route; never replaces the approved Clubhouse or Explore.
export function NativeOutlineDevelopment({host}:{host:GPSHost}){
 const bridge=__DEV__&&Platform.OS==='ios'?NativeModules.SoulGolfTransientModule as GPSNativeBridge|undefined:undefined;
 const available=!!bridge&&typeof bridge.gpsPrepare==='function'&&typeof bridge.gpsReceive==='function'&&typeof bridge.gpsClear==='function';
 const client=useMemo(()=>createGPSNativeClient(available?bridge!:null,host),[available,bridge,host]);
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(available?'Synthetic outline delivery only. Live STRACKA delivery is disabled.':'Updated Development native client required. Existing enrollment is unchanged.');
 const epoch=useRef(0);
 const expiry=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const cancelExpiry=useCallback(()=>{if(expiry.current)clearTimeout(expiry.current);expiry.current=undefined;},[]);
 const invalidate=useCallback(()=>{epoch.current++;},[]);
 useEffect(()=>{invalidate();const sub=AppState.addEventListener('change',s=>{if(s!=='active'){cancelExpiry();invalidate();client.clear('background');setReady(false);setBusy(false);setMessage('Outline data cleared when this app became inactive.');}});return()=>{cancelExpiry();invalidate();sub.remove();client.dispose();};},[client,invalidate,cancelExpiry]);
 async function prepare(){cancelExpiry();const current=epoch.current;setBusy(true);setReady(false);try{const scope=await client.prepare();if(current!==epoch.current)return;expiry.current=setTimeout(()=>{invalidate();client.clear('expiry');setReady(false);setBusy(false);setMessage('Synthetic delivery window expired. Course data cleared.');},Math.max(0,scope.displayUntil-Date.now()));setReady(true);setMessage('Synthetic delivery ready. No provider request will be made.');}catch{if(current!==epoch.current)return;setMessage(available?'Native TLS enrollment and independently reviewed synthetic profile are required.':'Updated Development native client required. Existing enrollment is unchanged.');}finally{if(current===epoch.current)setBusy(false);}}
 async function receive(){const current=epoch.current;setBusy(true);setReady(false);try{const ok=await client.receive();if(current!==epoch.current)return;setMessage(ok?'Synthetic outlines received. Not real Otterkill geometry or live GPS.':'Synthetic delivery did not complete. No automatic retry.');}catch{if(current===epoch.current)setMessage('Synthetic delivery is no longer ready. No automatic retry.');}finally{if(current===epoch.current)setBusy(false);}}
 return <View style={{gap:8,padding:12}}><Text accessibilityRole="header">Native outline review · Development only</Text><Text accessibilityLiveRegion="polite">{message}</Text><Pressable accessibilityRole="button" disabled={busy||!available} accessibilityState={{disabled:busy||!available}} onPress={()=>{void prepare();}} style={{minHeight:44,padding:10}}><Text>Check native synthetic enrollment</Text></Pressable><Pressable accessibilityRole="button" disabled={!ready||busy} accessibilityState={{disabled:!ready||busy}} onPress={()=>{void receive();}} style={{minHeight:44,padding:10}}><Text>Receive synthetic outlines once</Text></Pressable><Pressable accessibilityRole="button" onPress={()=>{cancelExpiry();invalidate();client.clear('end-round');setReady(false);setBusy(false);setMessage('Outline review ended. Course data cleared.');}} style={{minHeight:44,padding:10}}><Text>Clear outline review</Text></Pressable><OutlinePreview session={client.session}/></View>;
}
