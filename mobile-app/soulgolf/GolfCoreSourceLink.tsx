import React from 'react';
import {Linking, Text} from 'react-native';
import {colors, typography} from '../design/tokens';
import {golfCoreAttribution, validGolfCoreSourceURL} from './golfCoreCredit';

export function GolfCoreSourceLink({sourceURL, onDark = false, map = false}: {sourceURL?: string; onDark?: boolean; map?: boolean}) {
  if (!validGolfCoreSourceURL(sourceURL)) return null;
  const credit = (map ? 'Map data by ' : 'Scorecard by ') + golfCoreAttribution;
  return <Text accessibilityRole="link" accessibilityLabel={credit + ', open original course page'}
    onPress={() => { void Linking.openURL(sourceURL).catch(() => {}); }}
    style={{...typography.caption, color: onDark ? colors.onDark : colors.forest, textDecorationLine: 'underline'}}>
    {credit}
  </Text>;
}
