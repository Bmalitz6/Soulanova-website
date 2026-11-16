import React from 'react';
import {View} from 'react-native';
import {Card,Title,Note,Button} from './canonical/src/components/ui';
import type {PremiumRoundSummary} from './premiumRoundSummary';
export function SoulGolfRoundOverview({statistics=false,activeRound,onResume}:{statistics?:boolean;activeRound:PremiumRoundSummary|null;onResume:()=>void}){
 return<View style={{gap:12}}><Title>{statistics?'Statistics':'Your Rounds'}</Title><Card>{activeRound?<><Note>{activeRound.courseName} · Hole {activeRound.hole} · {activeRound.source}</Note><Button title="Resume Round" onPress={onResume}/></>:<Note>No active round selected.</Note>}<Note>No recorded scores or synced round history are available in this member build. Selecting a course does not create a scored round or statistics.</Note></Card></View>;
}
