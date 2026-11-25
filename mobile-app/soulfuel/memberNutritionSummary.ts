import {localDiaryDay,nutritionTotalsForDay,type NutritionTotals} from '../dashboardNutrition.ts';
import {GOAL_PROFILE_KEY_PREFIX,loadMemberNutritionGoals,memberStorageKey,type MemberNutritionGoals} from '../foodDiaryUiCore.ts';
import {soulFuelDiaryStorageKey} from '../foodScoreDiary.ts';
import {loadNutritionSummaryVisible,type NutritionSummaryStorage} from './nutritionSummaryPreference.ts';

export type MemberNutritionSummaryData={
  totals:NutritionTotals|null;
  diaryReadAt:string|null;
  goals:MemberNutritionGoals;
  goalLabel:string;
  visible:boolean;
};

export function savedNutritionGoalLabel(goal:string|undefined,goals:MemberNutritionGoals){
  if(!(typeof goals.calories==='number'&&goals.calories>0)&&!(typeof goals.protein==='number'&&goals.protein>0))return 'No saved active goal';
  const labels:Record<string,string>={lose_weight:'Lose Weight',maintain:'Maintain',build_muscle:'Build Muscle',custom:'Custom'};
  return `Saved active goal · ${labels[goal??'']??'Personal target'}`;
}

/** Shared read path for Home and My Dashboard; all keys derive from the authenticated member ID. */
export async function loadMemberNutritionSummary(storage:NutritionSummaryStorage,memberId:string,now=new Date()):Promise<MemberNutritionSummaryData>{
  if(!memberId)throw new Error('Sign in to read member nutrition data.');
  const [diaryRaw,goals,profileRaw,visible]=await Promise.all([
    storage.getItem(soulFuelDiaryStorageKey(memberId)),
    loadMemberNutritionGoals(storage,memberId),
    storage.getItem(memberStorageKey(GOAL_PROFILE_KEY_PREFIX,memberId)),
    loadNutritionSummaryVisible(storage,memberId),
  ]);
  let totals:NutritionTotals|null=null,diaryReadAt:string|null=null;
  try{
    const entries=diaryRaw?JSON.parse(diaryRaw):[];
    if(Array.isArray(entries)){totals=nutritionTotalsForDay(entries,localDiaryDay(now));diaryReadAt=now.toISOString();}
  }catch{/* Preserve unavailable as unavailable; never turn malformed diary data into zero. */}
  let goal:string|undefined;
  try{const profile=profileRaw?JSON.parse(profileRaw):null;if(profile&&typeof profile==='object'&&typeof profile.goal==='string')goal=profile.goal;}catch{/* saved targets remain usable without the optional profile label */}
  return {totals,diaryReadAt,goals,goalLabel:savedNutritionGoalLabel(goal,goals),visible};
}
