import {useCallback,useEffect,useState} from 'react';
import {AppState} from 'react-native';
import type {MapPoint} from '../satellite/model';
import {validTouchPoint} from './model';
export function useTouchTarget(scope:string,enabled:boolean){
 const [selected,setSelected]=useState<{scope:string;point:MapPoint}|null>(null);
 useEffect(()=>{let active=true;void Promise.resolve().then(()=>{if(active)setSelected(old=>enabled&&old?.scope===scope?old:null);});return()=>{active=false;};},[scope,enabled]);
 const point=enabled&&selected?.scope===scope?selected.point:null;
 const choose=useCallback((value:MapPoint)=>{if(enabled&&AppState.currentState==='active'&&validTouchPoint(value))setSelected({scope,point:{latitude:value.latitude,longitude:value.longitude}});},[scope,enabled]);
 const clear=useCallback(()=>setSelected(null),[]);
 useEffect(()=>{const listener=AppState.addEventListener('change',state=>{if(state==='background')setSelected(null);});return()=>listener.remove();},[]);
 return{point,choose,clear};
}
