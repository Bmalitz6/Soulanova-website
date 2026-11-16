import React from 'react';
import {Text,View} from 'react-native';
import {PhotoFeature} from './canonical/src/components/Premium';
import {premiumImages} from './canonical/src/theme/assets';
import {SoulGolfPhotographicHeader} from './SoulGolfPhotographicHeader';
import {colors,spacing,typography} from '../design/tokens';
import type {SoulGolfSection} from './SoulGolfBetaEntry';
export function SoulGolfClubhouse({enabled,onChoose}:{enabled:boolean;onChoose:(section:SoulGolfSection)=>void}){
 const choose=(section:SoulGolfSection)=>{if(enabled)onChoose(section);};
 return<View testID="soulgolf-premium-home" style={{gap:spacing.md}}>
  <SoulGolfPhotographicHeader expanded/>
  <Text style={{...typography.body,color:colors.muted}}>Your next round, thoughtfully prepared.</Text>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:spacing.sm}}>
   <PhotoFeature label="Explore Courses" image={premiumImages.fairway} onPress={()=>choose('courses')} disabled={!enabled} testID="clubhouse-course-explorer"/>
   <PhotoFeature label="Tee Times" image={premiumImages.scorecard} onPress={()=>choose('tee-times')} disabled={!enabled} testID="clubhouse-tee-times"/>
   <PhotoFeature label="My Golf Bag" image={premiumImages.bag} onPress={()=>choose('bag')} disabled={!enabled} testID="clubhouse-my-bag"/>
   <PhotoFeature label="GPS / Play a Round" image={premiumImages.tee} onPress={()=>choose('gps')} disabled={!enabled} testID="clubhouse-play"/>
  </View>
  <Text style={{...typography.caption,color:colors.muted}}>Course previews and fictional demonstrations are labeled in Explore. Verified live golf yardages are not available in this Beta.</Text>
  <Text style={{...typography.caption,color:colors.muted}}>Clubhouse photos are decorative artwork, not course aerial imagery.</Text>
 </View>;
}
