import React, { useEffect, useMemo, useState } from 'react';
import { NativeModules, Platform, Text, UIManager, View, useWindowDimensions } from 'react-native';
import Constants from 'expo-constants';
import { colors, spacing, typography } from '../../design/tokens';
import { satelliteAvailability } from './availability';
import { NativeSatelliteSurface } from './NativeSatelliteSurface';
import { fitSatelliteCamera, fitTeeToGreenCamera } from './model';
import { riverbendGolfbertAerial } from './riverbendGolfbertSandbox';
import { reviewedRoundAerial } from './reviewedRoundAerials';

export function ScorecardHoleAerial({ courseId, hole }: { courseId: string | number; hole: number }) {
  const golfbert = useMemo(() => riverbendGolfbertAerial(courseId, hole), [courseId, hole]);
  const aerial = golfbert ?? reviewedRoundAerial(courseId, hole);
  const [ready, setReady] = useState(false);
  const { width } = useWindowDimensions();
  const mapWidth = width - 2 * spacing.md;
  const height = 250;
  const camera = useMemo(() => {
    if (!aerial) return null;
    const fit = (bounds: readonly import('./model').MapPoint[]) =>
      fitTeeToGreenCamera(bounds, aerial.tee, aerial.green, mapWidth, height) ??
      fitSatelliteCamera(bounds, mapWidth, height);
    if (golfbert) return fit(golfbert.polygons.filter(p => !p.key.startsWith('Woods')).flatMap(p => p.points));
    if (!('bounds' in aerial)) return null;
    const [sw, ne] = aerial.bounds;
    const bounds = [sw, ne, { latitude: sw.latitude, longitude: ne.longitude },
      { latitude: ne.latitude, longitude: sw.longitude }];
    return fit(bounds);
  }, [aerial, golfbert, mapWidth]);
  useEffect(() => {
    if (!aerial) return;
    let active = true;
    const view = Platform.OS === 'ios' ? 'AIRGoogleMap' : 'AIRMap';
    void satelliteAvailability(Platform.OS, NativeModules.SoulGolfTransientModule,
      UIManager.hasViewManagerConfig(view), Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured === true)
      .then(status => { if (active) setReady(status.ready); });
    return () => { active = false; };
  }, [aerial]);

  if (!aerial || !ready || !camera) return null;
  return <View style={{ gap: spacing.xs }}>
    <Text style={{ ...typography.caption, color: colors.muted }}>
      {aerial.label} · Tee to green · {golfbert ? 'Golfbert Sandbox' : '© OpenStreetMap contributors'}
    </Text>
    <View style={{ borderRadius: 12, overflow: 'hidden' }}>
      <NativeSatelliteSurface key={hole} camera={camera} width={mapWidth}
        height={height} polygons={golfbert?.polygons} interactive={false}/>
    </View>
  </View>;
}
