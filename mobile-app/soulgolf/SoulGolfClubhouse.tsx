import React from 'react';
import {Text,View} from 'react-native';
import {CountryClubHero,PhotoFeature} from './canonical/src/components/Premium';
import {GolfIcon} from './canonical/src/components/GolfGraphics';
import {premiumImages} from './canonical/src/theme/assets';
import {palette as c} from './canonical/src/theme/tokens';
import type {SoulGolfSection} from './SoulGolfBetaEntry';
// Restored from b5bfe35 Dashboard / 6977686 premium presentation. No standalone storage or invented round state.
export function SoulGolfClubhouse({enabled,onChoose}:{enabled:boolean;onChoose:(section:SoulGolfSection)=>void}){
 const choose=(section:SoulGolfSection)=>{if(enabled)onChoose(section);};
 return<View testID="soulgolf-restored-clubhouse" style={{gap:10}}>
  <CountryClubHero/>
  <View style={{minHeight:48,padding:10,borderRadius:11,backgroundColor:'#E6EBDF',flexDirection:'row',alignItems:'center',gap:9}}><GolfIcon kind="flag" size={21}/><Text style={{flex:1,color:c.forest,fontSize:13}}>Your next round starts here.</Text></View>
  <Text style={{fontSize:10,fontWeight:'700',letterSpacing:1,color:c.muted}}>PLAY · PLAN · REFLECT</Text>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
   <PhotoFeature label="Play a Round" image={premiumImages.tee} onPress={()=>choose('gps')} disabled={!enabled} testID="clubhouse-play"/>
   <PhotoFeature label="Tee Times" image={premiumImages.hero} onPress={()=>choose('tee-times')} disabled={!enabled} testID="clubhouse-tee-times"/>
   <PhotoFeature label="Explore Courses" image={premiumImages.fairway} onPress={()=>choose('courses')} disabled={!enabled} testID="clubhouse-course-explorer"/>
   <PhotoFeature label="My Golf Bag" image={premiumImages.bag} onPress={()=>choose('bag')} disabled={!enabled} testID="clubhouse-my-bag"/>
  </View>
  <Text style={{fontSize:11,lineHeight:16,color:c.muted}}>Course previews and fictional demos are labeled. Verified live golf yardages are not available yet.</Text>
  <Text style={{fontSize:10,lineHeight:14,color:c.muted,textAlign:'center'}}>Soulanova · Your Active-Lifestyle Platform</Text>
 </View>;
}
