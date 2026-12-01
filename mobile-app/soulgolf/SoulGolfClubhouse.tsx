import React from 'react';
import {Dashboard} from './restored/Dashboard';
import type {PremiumRoundSummary} from './premiumRoundSummary';
import type {SoulGolfSection} from './SoulGolfBetaEntry';
export function SoulGolfClubhouse({enabled,onChoose,activeRound=null,onResumeRound}:{enabled:boolean;onChoose:(section:SoulGolfSection)=>void;activeRound?:PremiumRoundSummary|null;onResumeRound?:(roundId:string)=>void}){
 const choose=(section:SoulGolfSection)=>{if(enabled)onChoose(section);};
 return<Dashboard activeSelection={activeRound} draft={null} history={[]} ready={enabled} onResume={()=>{if(!enabled)return;if(activeRound?.roundId)onResumeRound?.(activeRound.roundId);else choose('rounds');}} onNewRound={()=>choose('courses')} onScorecard={()=>choose('rounds')} onBag={()=>choose('bag')} onHistory={()=>choose('rounds')} onStats={()=>choose('stats')} onMaps={()=>choose('courses')} onTeeTimes={()=>choose('tee-times')}/>;
}
