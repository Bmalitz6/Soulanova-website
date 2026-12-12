import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import {fixIssue} from '../canonical/src/domain/golf';
import type {CourseMapSession} from '../memberCourses/flow';
import type {Fix} from '../canonical/src/domain/types';
export type GolfFixReader=(signal?:AbortSignal)=>Promise<Fix>;
// One existing authenticated exclusive-lease reader, shared by green and touch-target ranges.
// No parallel manager/watch, background polling, provider request or implicit preview fallback.
export function useHoleGPS(map:CourseMapSession|null,deadline:number|undefined,independentReadFix?:GolfFixReader,enabled=true,automatic=false){
 const readFix=deadline===undefined&&independentReadFix?independentReadFix:map?.readFix??independentReadFix,scope=map??independentReadFix??null;
 const [mode,setMode]=useState<{scope:typeof scope;live:boolean;attempt:number}>(()=>({scope,live:automatic,attempt:0})),[position,setPosition]=useState<{scope:typeof scope;fix:Fix}|null>(null),[message,setMessage]=useState(''),[visibility,setVisibility]=useState(AppState.currentState);
 const blockedRequest=useRef<{scope:typeof scope;attempt:number}|null>(null);
 const live=mode.scope===scope&&mode.live;
 useEffect(()=>{let active=true;void Promise.resolve().then(()=>{if(active){setPosition(old=>old?.scope===scope?old:null);setMode(old=>old.scope===scope?old:{scope,live:automatic,attempt:0});if(blockedRequest.current?.scope!==scope)blockedRequest.current=null;}});return()=>{active=false;};},[scope,automatic]);
 useEffect(()=>{const listener=AppState.addEventListener('change',state=>{setVisibility(state);if(state==='background'){setPosition(null);setMode(old=>({...old,live:false}));}});return()=>listener.remove();},[]);
 useEffect(()=>{let active=true;if(automatic&&enabled&&visibility==='active')void Promise.resolve().then(()=>{if(active)setMode(old=>old.scope===scope&&old.live?old:{scope,live:true,attempt:old.attempt+1});});return()=>{active=false;};},[automatic,enabled,visibility,scope]);
 useEffect(()=>{if(!enabled||!live||!readFix||(deadline===undefined&&!independentReadFix)||(blockedRequest.current?.scope===scope&&blockedRequest.current?.attempt===mode.attempt))return;let active=true,busy=false,blocked=false,request:AbortController|null=null;
  const current=()=>active&&AppState.currentState==='active'&&(deadline===undefined||deadline>Date.now()&&!!map?.complete?.read());
  const update=async()=>{if(busy||blocked||!current())return;busy=true;const controller=new AbortController();request=controller;try{const fix=await readFix(controller.signal);const issue=fixIssue(fix,Date.now());if(issue)throw Error(issue);if(current()&&!controller.signal.aborted){setPosition({scope,fix});setMessage('');}}catch(error){if(active&&!controller.signal.aborted){setPosition(null);const text=error instanceof Error?error.message:'';blocked=/in use|another activity|allow location/i.test(text);if(blocked)blockedRequest.current={scope,attempt:mode.attempt};setMessage(/in use|another activity/i.test(text)?'Location is in use by another activity. Your walk remains active.':/allow location/i.test(text)?'Location permission is needed for live distances.':/accuracy/i.test(text)?'GPS accuracy is low. Live distances withheld.':/stale/i.test(text)?'Waiting for a fresh GPS fix.':/simulated|mocked/i.test(text)?'Simulated GPS cannot supply live distances.':'Location is unavailable. Try GPS again.');}}finally{busy=false;}};
  void update();const timer=setInterval(()=>{void update();},5000);return()=>{active=false;clearInterval(timer);request?.abort();};
 },[live,mode.attempt,enabled,map,deadline,readFix,scope,independentReadFix]);
 useEffect(()=>{if(!position)return;const timer=setTimeout(()=>{setPosition(null);setMessage('Waiting for a fresh GPS fix.');},Math.max(0,Math.min(position.fix.timestamp+15000,deadline??Infinity)-Date.now()));return()=>clearTimeout(timer);},[position,deadline]);
 const setLive=useCallback((value:boolean)=>{setMessage('');setMode(old=>({scope,live:value,attempt:old.attempt+1}));},[scope]);
 return{live,fix:visibility==='active'&&(deadline!==undefined||!!independentReadFix)&&position?.scope===scope?position.fix:null,message,foreground:visibility==='active',setLive};
}
