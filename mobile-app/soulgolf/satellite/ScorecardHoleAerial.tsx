import React, { useEffect, useState } from 'react';
import { NativeModules, Platform, Text, UIManager, View, useWindowDimensions } from 'react-native';
import Constants from 'expo-constants';
import { colors, spacing, typography } from '../../design/tokens';
import { satelliteAvailability } from './availability';
import { NativeSatelliteSurface } from './NativeSatelliteSurface';
import { reviewedRoundAerial } from './reviewedRoundAerials';

export function ScorecardHoleAerial({ courseId, hole }: { courseId: string | number; hole: number }) {
  const aerial = reviewedRoundAerial(courseId, hole);
  const [ready, setReady] = useState(false);
  const { width } = useWindowDimensions();
  useEffect(() => {
    if (!aerial) return;
    let active = true;
    const view = Platform.OS === 'ios' ? 'AIRGoogleMap' : 'AIRMap';
    void satelliteAvailability(Platform.OS, NativeModules.SoulGolfTransientModule,
      UIManager.hasViewManagerConfig(view), Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured === true)
      .then(status => { if (active) setReady(status.ready); });
    return () => { active = false; };
  }, [aerial]);

  if (!aerial || !ready) return null;
  return <View style={{ gap: spacing.xs }}>
    <Text style={{ ...typography.caption, color: colors.muted }}>
      {aerial.label} · Satellite preview · Tee area © OpenStreetMap contributors
    </Text>
    <View style={{ borderRadius: 12, overflow: 'hidden' }}>
      <NativeSatelliteSurface key={hole} camera={aerial.camera} width={width - 2 * spacing.md}
        height={190} interactive={false}/>
    </View>
  </View>;
}
