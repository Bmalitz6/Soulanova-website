import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { golfPremium as premium } from './premiumTheme';
import type { FlyoverBinding,FlyoverControls } from './holeFlyover';
import { matchingFlyoverControls } from './holeFlyover';

export type HoleMapAction = {
  label: string;
  glyph: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  testID?: string;
};

export const holeMapActionsWidth = 46;

export function withHoleFlyover(actions:readonly HoleMapAction[],binding:FlyoverBinding|undefined,controls:FlyoverControls|null):readonly HoleMapAction[]{
  const flight=matchingFlyoverControls(binding,controls);
  if(!flight)return actions;
  const action:HoleMapAction={label:flight.playing?'Skip flyover':binding?.approximate?'Replay approximate hole flyover':'Replay hole flyover',glyph:'✈',
    testID:'hole-flyover-action',selected:flight.playing,onPress:flight.playing?flight.skip:flight.play};
  const score=actions.findIndex(item=>item.glyph==='Score');
  return score<0?[...actions,action]:[...actions.slice(0,score+1),action,...actions.slice(score+1)];
}

export function HoleMapActions({ actions }: { actions: readonly HoleMapAction[] }) {
  return <View testID="hole-map-actions" style={{width:holeMapActionsWidth, flexShrink:0, alignItems:'center', justifyContent:'center', gap:6}}>
    {actions.map(action => <Pressable key={action.glyph} testID={action.testID} accessibilityRole="button"
      accessibilityLabel={action.label} accessibilityState={{disabled:action.disabled, selected:action.selected}}
      disabled={action.disabled} onPress={action.onPress}
      style={{width:44, height:44, alignItems:'center', justifyContent:'center'}}>
      <View style={{width:36, height:36, borderRadius:18, alignItems:'center', justifyContent:'center',
        backgroundColor:action.disabled?premium.line:action.selected?premium.goldLight:premium.forest}}>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={{
          color:action.disabled||action.selected?premium.forest:premium.surface,
          fontSize:action.glyph.length===1||action.glyph==='Score'?23:10, fontWeight:'700',
        }}>{action.glyph==='Score'?'✎':action.glyph}</Text>
      </View>
    </Pressable>)}
  </View>;
}
