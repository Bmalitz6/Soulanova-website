import {useCallback,useEffect,useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {loadMemberNutritionSummary,type MemberNutritionSummaryData} from './memberNutritionSummary.ts';
import {saveNutritionSummaryVisible} from './nutritionSummaryPreference.ts';

type OwnedSummary={memberId:string;value:MemberNutritionSummaryData};

/** One account-scoped read path shared by HomeHero and My Dashboard. */
export function useMemberNutritionSummary(memberId:string|null){
  const [owned,setOwned]=useState<OwnedSummary|null>(null);
  useEffect(()=>{
    let active=true;
    if(!memberId)return()=>{active=false;};
    void loadMemberNutritionSummary(AsyncStorage,memberId).then(value=>{if(active)setOwned({memberId,value});}).catch(()=>{if(active)setOwned(null);});
    return()=>{active=false;};
  },[memberId]);

  const current=owned?.memberId===memberId?owned.value:null;
  const toggleVisibility=useCallback(async()=>{
    if(!memberId||!current)throw new Error('Sign in and wait for this member’s nutrition summary to load.');
    const visible=!current.visible;
    await saveNutritionSummaryVisible(AsyncStorage,memberId,visible);
    setOwned(previous=>previous?.memberId===memberId?{memberId,value:{...previous.value,visible}}:previous);
  },[current,memberId]);

  return {
    ready:current!==null,
    totals:current?.totals??null,
    diaryReadAt:current?.diaryReadAt??null,
    goals:current?.goals??null,
    goalLabel:current?.goalLabel??'No saved active goal',
    visible:current?.visible??true,
    toggleVisibility,
  };
}
