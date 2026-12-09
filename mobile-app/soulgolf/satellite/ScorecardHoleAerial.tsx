import React, { useEffect, useMemo, useState } from 'react';
import { NativeModules, Platform, Pressable, Text, UIManager, View, useWindowDimensions } from 'react-native';
import Constants from 'expo-constants';
import { spacing, typography } from '../../design/tokens';
import { satelliteAvailability } from './availability';
import { NativeSatelliteSurface } from './NativeSatelliteSurface';
import type { SatelliteControls } from './mapControls';
import { fitSatelliteCamera, fitTeeToGreenCamera, type MapPoint } from './model';
import { riverbendGolfbertAerial } from './riverbendGolfbertSandbox';
import { reviewedRoundAerial } from './reviewedRoundAerials';
import { golfPremium as premium } from './premiumTheme';
import { editorialFont } from '../canonical/src/components/ui';

export function ScorecardHoleAerial({ courseId, hole, par, yards }: {
  courseId: string | number; hole: number; par: number | null; yards: number;
}) {
  const golfbert = useMemo(() => riverbendGolfbertAerial(courseId, hole), [courseId, hole]);
  const aerial = golfbert ?? reviewedRoundAerial(courseId, hole);
  const [ready, setReady] = useState(false);
  const [controls, setControls] = useState<SatelliteControls | null>(null);
  const { width } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const mapWidth = measuredWidth || width - 2 * spacing.md;
  const height = 320;
  const landmarks = useMemo(() => golfbert ? [
    { key: 'tee', label: 'White tee', point: golfbert.tee },
    { key: 'green', label: 'Green reference', point: golfbert.green },
  ] : undefined, [golfbert]);
  const camera = useMemo(() => {
    if (!aerial) return null;
    const fit = (bounds: readonly MapPoint[]) =>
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
  return <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: premium.surface,
    borderColor: premium.goldBorder, borderWidth: 1 }}>
    <View style={{ backgroundColor: premium.forest, padding: spacing.md, gap: spacing.xs }}>
      <Text accessibilityRole="header" style={{ fontFamily: editorialFont, fontSize: 22, color: premium.surface }}>
        {aerial.label}
      </Text>
      <Text style={{ ...typography.caption, color: premium.surface }}>
        {par ? `Par ${par} · ` : ''}{yards} yd · Published tee yardage
      </Text>
    </View>
    <View onLayout={event => setMeasuredWidth(event.nativeEvent.layout.width)} style={{ overflow: 'hidden' }}>
      <NativeSatelliteSurface key={hole} camera={camera} width={mapWidth}
        height={height} polygons={golfbert?.polygons} landmarks={landmarks} onControls={setControls}/>
    </View>
    <View style={{ paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' }}>
        {[
          { label: 'Zoom out', text: '−', onPress: () => void controls?.zoom(-1) },
          { label: 'Fit hole', text: 'Fit hole', onPress: () => controls?.fit() },
          { label: 'Zoom in', text: '+', onPress: () => void controls?.zoom(1) },
        ].map(button => <Pressable key={button.label} accessibilityRole="button" accessibilityLabel={button.label}
          onPress={button.onPress} disabled={!controls} style={{ minWidth: 44, minHeight: 44,
            paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center',
            backgroundColor: premium.ivory, borderColor: premium.goldBorder, borderWidth: 1, borderRadius: 12 }}>
          <Text style={{ ...typography.action, color: premium.forest }}>{button.text}</Text>
        </Pressable>)}
      </View>
      <Text style={{ ...typography.caption, color: premium.forest, textAlign: 'center' }}>
        {golfbert ? 'Course overlays · Golfbert Sandbox' : 'Hole framing · © OpenStreetMap contributors'}
      </Text>
    </View>
  </View>;
}
