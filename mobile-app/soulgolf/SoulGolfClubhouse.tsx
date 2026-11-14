import React from 'react';
import { Text, View } from 'react-native';
import { CountryClubHero, PhotoFeature } from './canonical/src/components/Premium';
import { premiumImages } from './canonical/src/theme/assets';
import type { SoulGolfSection } from './SoulGolfBetaEntry';
export function SoulGolfClubhouse({enabled,onChoose}:{enabled:boolean;onChoose:(section:SoulGolfSection)=>void}) {
  const choose=(section:SoulGolfSection)=>{if(enabled)onChoose(section);};
  return <View style={{gap:12}}><CountryClubHero/>
    <Text>Private Beta · Otterkill OSM maps · Preview only. Photo cards are decorative artwork, not course aerials.</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
      <PhotoFeature label="Course Explorer" image={premiumImages.fairway} onPress={()=>choose('courses')} disabled={!enabled} testID="clubhouse-course-explorer"/>
      <PhotoFeature label="My Golf Bag" image={premiumImages.bag} onPress={()=>choose('bag')} disabled={!enabled} testID="clubhouse-my-bag"/>
      <PhotoFeature label="GPS & provider status" image={premiumImages.tee} onPress={()=>choose('gps')} disabled={!enabled} testID="clubhouse-provider-status"/>
    </View>
    <Text>18 existing Otterkill OSM layouts. Real STRACKA data and phone GPS are not enabled. Fictional demonstration is separate inside Course Explorer.</Text>
  </View>;
}
