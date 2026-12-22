import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AccessibilityInfo,AppState} from 'react-native';
import {startHoleFlyover,type FlyoverBinding,type FlyoverControls} from './holeFlyover';
import type {SatelliteCamera} from './model';
import type {MapPort} from './mapControls';

export function useNativeHoleFlyover({binding,fit,ready,read,onControls,onMotion}:{
  binding?:FlyoverBinding;
  fit:SatelliteCamera;
  ready:boolean;
  read:()=>MapPort|null;
  onControls?:(controls:FlyoverControls|null)=>void;
  onMotion:()=>void;
}){
  const playback=useRef<ReturnType<typeof startHoleFlyover>|null>(null);
  const playingRef=useRef(false);
  const [playing,setPlaying]=useState(false);
  const [reduceMotion,setReduceMotion]=useState<boolean|null>(null);
  const [foreground,setForeground]=useState(AppState?.currentState!=='background'&&AppState?.currentState!=='inactive');
  const alive=useRef(true);
  const [clock,setClock]=useState(Date.now);
  const {center:{latitude,longitude},heading,pitch,zoom,altitude}=fit;
  const fittedCamera=useMemo(()=>({center:{latitude,longitude},heading,pitch,zoom,altitude}),
    [latitude,longitude,heading,pitch,zoom,altitude]);
  const routeSignature=useMemo(()=>binding?JSON.stringify([binding.key,
    binding.track.points.map(point=>[point.latitude,point.longitude])]):undefined,[binding]);
  const latest=useRef({binding,routeSignature,fit:fittedCamera});
  useEffect(()=>{
    const changed=latest.current.routeSignature!==routeSignature;
    latest.current={binding,routeSignature,fit:fittedCamera};
    // Equivalent routes and a changing viewport can keep their existing
    // camera animation. A changed hole or playing line must stop it.
    if(changed)playback.current?.stop();
  },[binding,routeSignature,fittedCamera]);
  useEffect(()=>{
    alive.current=true;
    return()=>{alive.current=false;playback.current?.stop(false);};
  },[]);

  const skip=useCallback(()=>playback.current?.stop(),[]);
  const deadline=binding?.expiresAt;
  useEffect(()=>{
    if(deadline===undefined)return;
    const timer=setTimeout(()=>setClock(Date.now()),Math.min(2_147_483_647,Math.max(0,deadline-Date.now())));
    return()=>clearTimeout(timer);
  },[deadline]);
  const hasBinding=!!binding;
  const allowed=ready&&foreground&&hasBinding&&(deadline===undefined||deadline>clock);
  useEffect(()=>{
    if(!hasBinding)return;
    let active=true;
    const update=(value:boolean)=>{if(active)setReduceMotion(value);};
    if(AccessibilityInfo?.isReduceMotionEnabled){
      void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(()=>update(true));
    }else update(false);
    const motion=AccessibilityInfo?.addEventListener?.('reduceMotionChanged',update);
    const lifecycle=AppState?.addEventListener?.('change',state=>{
      setForeground(state==='active');
      if(state!=='active')skip();
    });
    return()=>{active=false;motion?.remove();lifecycle?.remove();};
  },[hasBinding,skip]);

  const play=useCallback(()=>{
    const port=read();
    const active=latest.current;
    if(!allowed||!active.binding||playback.current||!port?.setCamera||
      active.binding.expiresAt!==undefined&&active.binding.expiresAt<=Date.now())return;
    active.binding.visited.mark(active.binding.key);
    playingRef.current=true;
    setPlaying(true);
    onMotion();
    playback.current=startHoleFlyover(active.binding.track,active.fit,{
      now:Date.now,
      request:callback=>requestAnimationFrame(callback),
      cancel:cancelAnimationFrame,
      apply:camera=>{
        const current=latest.current;
        if(read()!==port||AppState?.currentState==='background'||AppState?.currentState==='inactive'||
          current.routeSignature!==active.routeSignature||!current.binding||
          current.binding.expiresAt!==undefined&&Date.now()>=current.binding.expiresAt)return false;
        port.setCamera!(camera);
        return true;
      },
      restore:()=>{
        playingRef.current=false;
        if(read()===port){
          try{onMotion();port.setCamera!(latest.current.fit);}catch{/* A detached map needs no camera reset. */}
        }
      },
      complete:()=>{
        playingRef.current=false;
        playback.current=null;
        if(alive.current)setPlaying(false);
      },
    });
  },[allowed,read,onMotion]);

  // An explicit replay is available even when the system reduces automatic motion.
  useEffect(()=>{
    if(!allowed||!binding||playing||reduceMotion===null||binding.visited.has(binding.key))return;
    if(reduceMotion){binding.visited.mark(binding.key);return;}
    play();
  },[allowed,binding,play,playing,reduceMotion]);

  const bindingKey=binding?.key;
  useEffect(()=>{
    if(!allowed||bindingKey===undefined){skip();onControls?.(null);return;}
    if(!read()?.setCamera){onControls?.(null);return;}
    onControls?.({key:bindingKey,playing,play,skip});
  },[allowed,bindingKey,playing,play,skip,read,onControls]);
  useEffect(()=>()=>onControls?.(null),[onControls]);
  return {playing,playingRef,skip};
}
