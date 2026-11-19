import {useEffect,useState} from 'react';
import type {CourseMapSession} from '../memberCourses/flow';
import type {Fix} from '../canonical/src/domain/types';
// Uses the existing one-fix adapter/shared exclusive lease, never a second location manager.
export function useHoleGPS(map:CourseMapSession|null,deadline:number|undefined){
 const [mode,setMode]=useState<{scope:CourseMapSession|null;live:boolean}>(()=>({scope:map,live:false})),[position,setPosition]=useState<{scope:CourseMapSession;fix:Fix}|null>(null),[message,setMessage]=useState('');
 const live=mode.scope===map&&mode.live;
 useEffect(()=>{if(!live||!map?.readFix||!deadline)return;let active=true,busy=false,request:AbortController|null=null;const readFix=map.readFix;
  const update=async()=>{if(busy||!active||!map.complete?.read())return;busy=true;const controller=new AbortController();request=controller;try{const fix=await readFix(controller.signal);if(active&&!controller.signal.aborted&&map.complete?.read()){setPosition({scope:map,fix});setMessage('');}}catch(error){if(active&&!controller.signal.aborted){setMode({scope:map,live:false});setMessage(error instanceof Error&&/in use|another activity/i.test(error.message)?'Location is in use by another activity.':'Location is unavailable. Preview remains available.');}}finally{busy=false;}};
  void update();const timer=setInterval(()=>{void update();},10000);return()=>{active=false;clearInterval(timer);request?.abort();};
 },[live,map,deadline]);
 useEffect(()=>{if(!position)return;const timer=setTimeout(()=>setPosition(null),Math.max(0,Math.min(position.fix.timestamp+15000,deadline??0)-Date.now()));return()=>clearTimeout(timer);},[position,deadline]);
 return{live,fix:position?.scope===map?position.fix:null,message,setLive:(value:boolean)=>{setMessage('');setMode({scope:map,live:value});}};
}
