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
  const {center:{latitude,longitude},heading,pitch,zoom,altitude}=fit;
  const fittedCamera=useMemo(()=>({center:{latitude,longitude},heading,pitch,zoom,altitude}),
    [latitude,longitude,heading,pitch,zoom,altitude]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);

  const skip=useCallback(()=>playback.current?.stop(),[]);
  const allowed=ready&&foreground&&!!binding;
  useEffect(()=>{
    if(!binding)return;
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
  },[binding,skip]);

  const play=useCallback(()=>{
    const port=read();
    if(!allowed||!binding||playback.current||!port?.setCamera||
      binding.expiresAt!==undefined&&binding.expiresAt<=Date.now())return;
    binding.visited.mark(binding.key);
    playingRef.current=true;
    setPlaying(true);
    onMotion();
    playback.current=startHoleFlyover(binding.track,fittedCamera,{
      now:Date.now,
      request:callback=>requestAnimationFrame(callback),
      cancel:cancelAnimationFrame,
      apply:camera=>{
        if(read()!==port||AppState?.currentState==='background'||AppState?.currentState==='inactive'||
          binding.expiresAt!==undefined&&Date.now()>=binding.expiresAt)return false;
        port.setCamera!(camera);
        return true;
      },
      restore:()=>{
        playingRef.current=false;
        if(read()===port){
          try{onMotion();port.setCamera!(fittedCamera);}catch{/* A detached map needs no camera reset. */}
        }
      },
      complete:()=>{
        playingRef.current=false;
        playback.current=null;
        if(alive.current)setPlaying(false);
      },
    });
  },[allowed,binding,fittedCamera,read,onMotion]);

  // An explicit replay is available even when the system reduces automatic motion.
  useEffect(()=>{
    if(!allowed||!binding||playing||reduceMotion===null||binding.visited.has(binding.key))return;
    if(reduceMotion){binding.visited.mark(binding.key);return;}
    play();
  },[allowed,binding,play,playing,reduceMotion]);

  useEffect(()=>{
    if(!allowed||!binding){skip();onControls?.(null);return;}
    if(!read()?.setCamera){onControls?.(null);return;}
    onControls?.({key:binding.key,playing,play,skip});
    return()=>onControls?.(null);
  },[allowed,binding,playing,play,skip,read,onControls]);

  // Stop on a hole/source or viewport change, before a camera can move the next hole.
  useEffect(()=>()=>{playback.current?.stop();},[binding?.key,binding?.track,fittedCamera]);
  return {playing,playingRef,skip};
}
