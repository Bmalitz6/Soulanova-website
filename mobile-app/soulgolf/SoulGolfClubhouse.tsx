import React from 'react';
import {Dashboard} from './restored/Dashboard';
import type {PremiumRoundSummary} from './premiumRoundSummary';
import type {SoulGolfSection} from './SoulGolfBetaEntry';
export function SoulGolfClubhouse({enabled,onChoose,activeRound=null}:{enabled:boolean;onChoose:(section:SoulGolfSection)=>void;activeRound?:PremiumRoundSummary|null}){
 const choose=(section:SoulGolfSection)=>{if(enabled)onChoose(section);};
 return<Dashboard activeSelection={activeRound} draft={null} history={[]} ready={enabled} onResume={()=>choose('courses')} onNewRound={()=>choose('courses')} onScorecard={()=>choose('rounds')} onBag={()=>choose('bag')} onHistory={()=>choose('rounds')} onStats={()=>choose('stats')} onMaps={()=>choose('courses')} onTeeTimes={()=>choose('tee-times')}/>;
}
