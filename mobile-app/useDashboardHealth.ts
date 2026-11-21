import {useCallback, useEffect, useRef, useState} from 'react';
import {Alert, AppState, Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as HealthKit from '@appeeky/expo-healthkit';
import {
  emptyDashboardHealth, healthAvailable, HEALTH_PERMISSION_EXPLANATION, HEALTH_CONNECT_PERMISSION_EXPLANATION, dashboardHealthAccessKey, restoreDashboardHealthAccess,
  readDashboardHealth, requestDashboardHealthAccess,
} from './dashboardHealth';

const healthProvider=Platform.OS==='ios'?'Apple Health':'Health Connect';

export function useDashboardHealth(memberId:string|null,legacyAccessOwnerId:string|null=null) {
  const [data,setData]=useState(emptyDashboardHealth);
  const [loading,setLoading]=useState(false);
  const [requested,setRequested]=useState(false);
  const [updatedAt,setUpdatedAt]=useState<string|null>(null);
  const [dataOwner,setDataOwner]=useState<string|null>(memberId);
  const [message,setMessage]=useState(Platform.OS==='ios'?'Connect Apple Health to choose the readings shown here.':'Connect Health Connect to choose the readings shown here.');
  const available=Boolean(memberId)&&healthAvailable(HealthKit,Platform.OS);
  const mounted=useRef(false),busy=useRef(false),hasRequested=useRef(false),lastRefresh=useRef(0);
  const activeMember=useRef<string|null>(memberId);
  const refresh=useCallback(async()=>{
    if(!mounted.current||!memberId||activeMember.current!==memberId||!available||busy.current)return;
    busy.current=true;setLoading(true);
    try {
      const next=await readDashboardHealth(HealthKit,Platform.OS);
      if(!mounted.current||activeMember.current!==memberId)return;
      setDataOwner(memberId);setData(next);setUpdatedAt(new Date().toISOString());lastRefresh.current=Date.now();
      setMessage(next.errors.length
        ?`Some ${healthProvider} readings are unavailable. Check access and refresh after device sync.`
        :Platform.OS==='ios'
          ?'Readings are from Apple Health. Missing or denied readings stay unavailable; Apple Health does not disclose read permission status.'
          :'Readings are from Health Connect. Missing or denied readings stay unavailable. Source apps may sync with a delay.');
    } catch {
      if(mounted.current){setData(emptyDashboardHealth());setMessage(`${healthProvider} is unavailable. Check device access and try again.`);}
    } finally {busy.current=false;if(mounted.current)setLoading(false);}
  },[available,memberId]);
  const connect=useCallback(()=>{
    if(!memberId){setMessage('Sign in to connect health readings for this Soulanova account.');return;}
    if(!available){setMessage(Platform.OS==='ios'?'Apple Health is unavailable on this simulator or device. Use an iPhone with Health data.':'Health Connect is unavailable on this Android device.');return;}
    Alert.alert(healthProvider,Platform.OS==='ios'?HEALTH_PERMISSION_EXPLANATION:HEALTH_CONNECT_PERMISSION_EXPLANATION,[
      {text:'Cancel',style:'cancel'},
      {text:'Choose access',onPress:()=>{void (async()=>{
        if(!mounted.current||busy.current)return;
        busy.current=true;setLoading(true);
        try {
          const completed=await requestDashboardHealthAccess(HealthKit,Platform.OS);
          if(!mounted.current||activeMember.current!==memberId)return;
          if(!completed){setMessage('The access request did not complete. You can try Connect again.');return;}
          setDataOwner(memberId);
          hasRequested.current=true;setRequested(true);
          // Store only that a request completed. Never persist the readings.
          try {await AsyncStorage.setItem(dashboardHealthAccessKey(memberId),'true');} catch {/* Refresh remains available this visit. */}
          busy.current=false;
          await refresh();
        } catch {if(mounted.current&&activeMember.current===memberId)setMessage(Platform.OS==='ios'?'Apple Health access could not be requested. Check Health settings or try again on iPhone.':'Health Connect access could not be requested. Check Health Connect settings and try again.');}
        finally {busy.current=false;if(mounted.current)setLoading(false);}
      })();}},
    ]);
  },[available,memberId,refresh]);
  useEffect(()=>{
    mounted.current=true;activeMember.current=memberId;hasRequested.current=false;lastRefresh.current=0;
    if(!memberId)return()=>{mounted.current=false;};
    if(!available){return()=>{mounted.current=false;};}
    void restoreDashboardHealthAccess(AsyncStorage,memberId,legacyAccessOwnerId).then(current=>{
      if(!mounted.current||activeMember.current!==memberId)return;
      hasRequested.current=current;
      setRequested(current);
      if(hasRequested.current)void refresh();
    }).catch(()=>{if(mounted.current&&activeMember.current===memberId)setMessage('Saved access preference is unavailable. Tap Connect to choose access.');});
    let previous=AppState.currentState;
    const subscription=AppState.addEventListener('change',next=>{
      const returning=next==='active'&&previous!=='active';previous=next;
      if(returning&&hasRequested.current&&Date.now()-lastRefresh.current>30_000)void refresh();
    });
    return()=>{mounted.current=false;subscription.remove();};
  },[available,legacyAccessOwnerId,memberId,refresh]);
  const belongsToCurrentMember=dataOwner===memberId;
  return {data:belongsToCurrentMember?data:emptyDashboardHealth(),loading:belongsToCurrentMember?loading:false,requested:belongsToCurrentMember&&requested,available,message:memberId===null?'Sign in to connect this device’s health readings to your account.':belongsToCurrentMember?message:'Loading this account’s health access preference…',updatedAt:belongsToCurrentMember?updatedAt:null,refresh,connect};
}
