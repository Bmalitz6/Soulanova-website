import React from 'react';
import {View} from 'react-native';
import {Button,Card,Note,Title} from './canonical/src/components/ui';
import {spacing} from '../design/tokens';
// Navigation only. Does not acquire GPS, create a round, request data or change Watch state.
export function SoulGolfPlayScreen({onExplore,onBag}:{onExplore:()=>void;onBag:()=>void}){
 return<View testID="soulgolf-play-screen" style={{gap:spacing.md}}><Title>Play a Round</Title>
  <Card><Note>Choose a course preview or fictional demonstration in Explore. Verified live GPS yardages and a real-course playing session are not available yet.</Note>
   <Button title="Explore Courses" onPress={onExplore}/><Button title="My Golf Bag" secondary onPress={onBag}/>
  </Card>
  <Note>Nearby course discovery uses a separate, one-time location only when you choose Find Courses Near Me in Tee Times. It does not start on-course GPS.</Note>
 </View>;
}
