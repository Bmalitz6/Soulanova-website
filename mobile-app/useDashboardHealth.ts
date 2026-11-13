import {useCallback, useEffect, useRef, useState} from 'react';
import {Alert, AppState, Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as HealthKit from '@appeeky/expo-healthkit';
import {
  emptyDashboardHealth, healthAvailable, HEALTH_PERMISSION_EXPLANATION,
  readDashboardHealth, requestDashboardHealthAccess,
} from './dashboardHealth';

const REQUESTED_KEY='soulanova-dashboard-health-read-v2';
const LEGACY_KEY='soulanova-activity-summary-requested-v1';
const healthProvider=Platform.OS==='ios'?'Apple Health':'Health Connect';

export function useDashboardHealth() {
  const [data,setData]=useState(emptyDashboardHealth);
  const [loading,setLoading]=useState(false);
  const [requested,setRequested]=useState(false);
  const [updatedAt,setUpdatedAt]=useState<string|null>(null);
  const [message,setMessage]=useState(Platform.OS==='ios'?'Connect Apple Health to choose the readings shown here.':'Health Connect readings are not yet available in this mobile build.');
  const [available]=useState(()=>healthAvailable(HealthKit,Platform.OS));
  const mounted=useRef(false),busy=useRef(false),hasRequested=useRef(false),lastRefresh=useRef(0);
  const refresh=useCallback(async()=>{
    if(!mounted.current||!available||busy.current)return;
    busy.current=true;setLoading(true);
    try {
      const next=await readDashboardHealth(HealthKit,Platform.OS);
      if(!mounted.current)return;
      setData(next);setUpdatedAt(new Date().toISOString());lastRefresh.current=Date.now();
      setMessage(next.errors.length
        ?`Some ${healthProvider} readings are unavailable. Check access and refresh after device sync.`
        :`Readings are from ${healthProvider}. Missing or denied readings stay unavailable; Apple Health does not disclose read permission status.`);
    } catch {
      if(mounted.current){setData(emptyDashboardHealth());setMessage(`${healthProvider} is unavailable. Check device access and try again.`);}
    } finally {busy.current=false;if(mounted.current)setLoading(false);}
  },[available]);
  const connect=useCallback(()=>{
    if(!available){setMessage(Platform.OS==='ios'?'Apple Health is unavailable on this simulator or device. Use an iPhone with Health data.':'Health Connect readings are not yet available in this mobile build.');return;}
    Alert.alert('Connect Apple Health',HEALTH_PERMISSION_EXPLANATION,[
      {text:'Cancel',style:'cancel'},
      {text:'Choose access',onPress:()=>{void (async()=>{
        if(!mounted.current||busy.current)return;
        busy.current=true;setLoading(true);
        try {
          const completed=await requestDashboardHealthAccess(HealthKit,Platform.OS);
          if(!mounted.current)return;
          if(!completed){setMessage('The access request did not complete. You can try Connect again.');return;}
          hasRequested.current=true;setRequested(true);
          // Store only that a request completed. Never persist the readings.
          try {await AsyncStorage.setItem(REQUESTED_KEY,'true');} catch {/* Refresh remains available this visit. */}
          busy.current=false;
          await refresh();
        } catch {if(mounted.current)setMessage('Apple Health access could not be requested. Check Health settings or try again on iPhone.');}
        finally {busy.current=false;if(mounted.current)setLoading(false);}
      })();}},
    ]);
  },[available,refresh]);
  useEffect(()=>{
    mounted.current=true;
    if(!available)return()=>{mounted.current=false;};
    void Promise.all([AsyncStorage.getItem(REQUESTED_KEY),AsyncStorage.getItem(LEGACY_KEY)]).then(([current,legacy])=>{
      if(!mounted.current)return;
      hasRequested.current=current==='true'||legacy==='true';
      setRequested(current==='true');
      if(hasRequested.current)void refresh();
    }).catch(()=>{if(mounted.current)setMessage('Saved access preference is unavailable. Tap Connect to choose access.');});
    let previous=AppState.currentState;
    const subscription=AppState.addEventListener('change',next=>{
      const returning=next==='active'&&previous!=='active';previous=next;
      if(returning&&hasRequested.current&&Date.now()-lastRefresh.current>30_000)void refresh();
    });
    return()=>{mounted.current=false;subscription.remove();};
  },[available,refresh]);
  return {data,loading,requested,available,message,updatedAt,refresh,connect};
}
