import React from 'react';
import {Dashboard} from './restored/Dashboard';
import type {PremiumRoundSummary} from './premiumRoundSummary';
import type {SoulGolfSection} from './SoulGolfBetaEntry';
export function SoulGolfClubhouse({enabled,onChoose,activeRound=null,onResumeRound,onNewRound,roundHistorySummary}:{enabled:boolean;onChoose:(section:SoulGolfSection)=>void;activeRound?:PremiumRoundSummary|null;onResumeRound?:(roundId:string)=>void;onNewRound?:()=>void;roundHistorySummary?:string}){
 const choose=(section:SoulGolfSection)=>{if(enabled)onChoose(section);};
 return<Dashboard activeSelection={activeRound} draft={null} history={[]} roundHistorySummary={roundHistorySummary} ready={enabled} onResume={()=>{if(!enabled)return;if(activeRound?.roundId)onResumeRound?.(activeRound.roundId);else choose('rounds');}} onNewRound={()=>{if(enabled){if(onNewRound)onNewRound();else choose('courses');}}} onScorecard={()=>choose('rounds')} onBag={()=>choose('bag')} onHistory={()=>choose('rounds')} onStats={()=>choose('stats')} onMaps={()=>choose('courses')} onTeeTimes={()=>choose('tee-times')}/>;
}
