import React, { useEffect, useMemo, useState } from 'react';
import { NativeModules, Platform, Pressable, Text, UIManager, View, useWindowDimensions } from 'react-native';
import Constants from 'expo-constants';
import { spacing, typography } from '../../design/tokens';
import { satelliteAvailability } from './availability';
import { NativeSatelliteSurface } from './NativeSatelliteSurface';
import type { SatelliteControls } from './mapControls';
import { fitSatelliteCamera, fitTeeToGreenCamera, type MapPoint } from './model';
import { riverbendGolfbertAerial } from './riverbendGolfbertSandbox';
import { golfbertPreviewCourse, type readGolfbertPreviewHole } from './golfbertPreview';
import { reviewedRoundAerial } from './reviewedRoundAerials';
import { golfPremium as premium } from './premiumTheme';
import { distanceMeters } from '../canonical/src/domain/golf';
import { nearestMappedEdge } from './hazardDistances';
import { useHoleGPS, type GolfFixReader } from './useHoleGPS';
import { holeFocusOutline, holeTarget } from './holeFocus';
import { editorialFont } from '../canonical/src/components/ui';

export function ScorecardHoleAerial({ courseId, hole, par, yards, strokeIndex, teeName, courseName, readFix, fitAvailableHeight, holeActions, paidPreview, onRetryImagery, mapOnly = false, scorecardCaption }: {
  courseId: string | number; hole: number; par: number | null; yards: number; strokeIndex?: number | null; teeName: string; courseName?:string; readFix?: GolfFixReader; fitAvailableHeight?: boolean;
  onRetryImagery?: () => void;
  mapOnly?: boolean;
  scorecardCaption?: string;
  paidPreview?: { data?: Awaited<ReturnType<typeof readGolfbertPreviewHole>> };
  holeActions?: readonly {label:string; glyph:string; disabled?:boolean; selected?:boolean; onPress:()=>void}[];
}) {
  const previewCourse = golfbertPreviewCourse(courseId);
  const sandboxAerial = useMemo(() => riverbendGolfbertAerial(courseId, hole), [courseId, hole]);
  const golfbert = sandboxAerial ?? paidPreview?.data;
  const aerial = golfbert ?? reviewedRoundAerial(courseId, hole);
  const [targetSelection, setTargetSelection] = useState<{hole: number; courseId: string | number; point: MapPoint}>();
  const target = golfbert && !mapOnly ? targetSelection?.hole === hole && targetSelection.courseId === courseId
    ? targetSelection.point : holeTarget(golfbert.tee, golfbert.green) : undefined;
  const focusRings = useMemo(() => {
    if (!golfbert?.polygons.length) return undefined;
    const points = golfbert.polygons.flatMap(polygon => polygon.points);
    return Array.from({length:9}, (_, step) => holeFocusOutline(points, golfbert.tee, golfbert.green, 24 - step * .625));
  }, [golfbert]);
  const focusOutline = focusRings?.[0];
  const [ready, setReady] = useState(false);
  const [controls, setControls] = useState<SatelliteControls | null>(null);
  const { width, height: windowHeight } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const yardageWidth = golfbert && !mapOnly ? Math.round(Math.min(84, width * 0.22)) : 0;
  const mapFrameInset = golfbert ? spacing.xs : 0;
  const rightRailWidth = golfbert && holeActions ? 46 : 0;
  const mapWidth = measuredWidth || width - 2 * spacing.md - yardageWidth - rightRailWidth - 2 * mapFrameInset;
  const height = fitAvailableHeight ? Math.max(1, measuredHeight) : (golfbert ? Math.round(Math.max(390, Math.min(540, windowHeight * 0.59))) : 320);
  const gps=useHoleGPS(null,undefined,readFix,ready&&!!golfbert&&!mapOnly);
  const fix=golfbert&&gps.live?gps.fix:null;
  const nearHole=!!(fix&&golfbert&&Math.min(distanceMeters(fix,golfbert.tee),distanceMeters(fix,golfbert.green))<=500);
  const distanceOrigin = nearHole ? fix : golfbert?.tee;
  const yardages = useMemo(() => {
    if (!distanceOrigin || !golfbert) return [];
    const bunkers = golfbert.polygons.flatMap(polygon => {
      if (!polygon.key.startsWith('Sand')) return [];
      const edge = nearestMappedEdge(distanceOrigin, polygon.points);
      return edge ? [{key: polygon.key, yards: edge.yards}] : [];
    }).sort((a, b) => a.yards - b.yards);
    return [
      {key: 'green', label: 'Green ref.', yards: distanceMeters(distanceOrigin, golfbert.green) / .9144},
      ...bunkers.map((bunker, index) => ({...bunker, label: `Bunker ${index + 1}`})),
    ];
  }, [distanceOrigin, golfbert]);
  const camera = useMemo(() => {
    if (!aerial) return null;
    const fit = (bounds: readonly MapPoint[]) =>
      fitTeeToGreenCamera(bounds, aerial.tee, aerial.green, mapWidth, height, golfbert ? {horizontal:20, vertical:32} : undefined) ??
      fitSatelliteCamera(bounds, mapWidth, height);
    if (golfbert) return fit(focusOutline ?? [golfbert.tee, golfbert.green]);
    if (!('bounds' in aerial)) return null;
    const [sw, ne] = aerial.bounds;
    const bounds = [sw, ne, { latitude: sw.latitude, longitude: ne.longitude },
      { latitude: ne.latitude, longitude: sw.longitude }];
    return fit(bounds);
  }, [aerial, golfbert, focusOutline, mapWidth, height]);
  useEffect(() => {
    if (!aerial) return;
    let active = true;
    const view = Platform.OS === 'ios' ? 'AIRGoogleMap' : 'AIRMap';
    void satelliteAvailability(Platform.OS, NativeModules.SoulGolfTransientModule,
      UIManager.hasViewManagerConfig(view), Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured === true)
      .then(status => { if (active) setReady(status.ready); });
    return () => { active = false; };
  }, [aerial]);

  if (!aerial && previewCourse) return <View style={{flex:1,padding:spacing.md,gap:spacing.sm}}>
    <Text style={{...typography.title,color:premium.forest}}>{previewCourse.label ?? courseName} · Hole {hole}</Text>
    {scorecardCaption && <Text style={typography.caption}>{scorecardCaption}</Text>}
    <Text accessibilityLiveRegion="polite">{paidPreview ? 'Hole imagery is unavailable.' : 'Loading hole imagery…'}</Text>
    {paidPreview && onRetryImagery && <Pressable accessibilityRole="button" onPress={onRetryImagery}
      style={{minHeight:44,justifyContent:'center'}}>
      <Text style={{...typography.action,color:premium.forest}}>Retry imagery</Text>
    </Pressable>}
    {holeActions?.map(action => <Pressable key={action.label} accessibilityRole="button" disabled={action.disabled} onPress={action.onPress}>
      <Text style={{color:premium.forest,paddingVertical:8}}>{action.label}</Text>
    </Pressable>)}
  </View>;
  if (!aerial) return null;
  const header = <View style={{ backgroundColor: premium.forest, paddingHorizontal: spacing.md, paddingVertical: golfbert ? spacing.sm : spacing.md, gap: spacing.xs }}>
    <Text accessibilityRole="header" style={{ fontFamily: editorialFont, fontSize: 22, color: premium.surface }}>
      {aerial.label}
    </Text>
    <Text style={{ ...typography.caption, color: premium.surface }}>
      {scorecardCaption ?? (mapOnly ? 'Mapped hole' : golfbert ? [
        `${teeName} tee`, `${yards} yd from tee`, par ? `Par ${par}` : null,
        golfbert.slope == null ? null : `Slope ${golfbert.slope}`, (strokeIndex ?? golfbert.strokeIndex) ? `Hcp ${strokeIndex ?? golfbert.strokeIndex}` : null,
      ].filter(Boolean).join(' · ') : `${par ? `Par ${par} · ` : ''}${yards} yd from tee${strokeIndex ? ` · Hcp ${strokeIndex}` : ''}`)}
    </Text>
  </View>;
  if (!ready) return golfbert ? header : null;
  if (!fitAvailableHeight && !camera) return null;
  return <View style={{ flex: fitAvailableHeight ? 1 : undefined, minHeight: 0, borderRadius: 18, overflow: 'hidden', backgroundColor: premium.surface,
    borderColor: premium.goldBorder, borderWidth: 1 }}>
    {header}
    <View style={{ flexDirection: 'row', flex: fitAvailableHeight ? 1 : undefined, minHeight: 0, padding: mapFrameInset,
      backgroundColor: golfbert ? premium.ivory : premium.surface }}>
      {golfbert && !mapOnly && <View style={{ width: yardageWidth, paddingVertical: spacing.sm,
        paddingRight: spacing.sm, gap: 3 }}>
        <Text style={{ ...typography.caption, color: premium.forest }}>{nearHole ? 'Live · yd' : 'From tee · yd'}</Text>
        {yardages.map(item => <View key={item.key} accessibilityLabel={`${item.label}${item.key==='green'?'':' near edge'}, ${Math.round(item.yards)} yards`}
          style={{ borderTopWidth: 1, borderColor: premium.line, paddingTop: 3 }}>
          <Text style={{ ...typography.caption, color: premium.forest }}>{item.label}</Text>
          <Text style={{ fontFamily: editorialFont, fontSize: 21, color: item.key === 'green' ? premium.forest : premium.goldText }}>
            {Math.round(item.yards)}
          </Text>

        </View>)}
      </View>}
      <View onLayout={event => {
        const {width, height} = event.nativeEvent.layout;
        setMeasuredWidth(width - (golfbert ? 2 : 0));
        if (fitAvailableHeight) setMeasuredHeight(height - 2);
      }} style={{
          flex: 1, alignSelf: fitAvailableHeight ? 'stretch' : 'flex-start', overflow: 'hidden', borderRadius: golfbert ? 12 : 0,
          borderWidth: golfbert ? 1 : 0, borderColor: premium.goldBorder,
        }}>
          {camera && <NativeSatelliteSurface key={hole} camera={camera} width={mapWidth}
            height={height} polygons={golfbert?.polygons} focusRings={focusRings}
            interactive={!golfbert} lockedTargetAxis={!!golfbert}
            target={target} onTarget={golfbert && !mapOnly ? point => setTargetSelection({hole, courseId,
              point}) : undefined}
            shot={golfbert && target ? {start: golfbert.tee, target, green: golfbert.green,
              toTargetYards: distanceMeters(golfbert.tee, target) / .9144,
              toGreenYards: distanceMeters(target, golfbert.green) / .9144} : null}
            position={nearHole ? fix : null} onControls={setControls}/>}
      </View>
      {golfbert&&holeActions&&<View style={{width:rightRailWidth,alignItems:'center',justifyContent:'center',gap:6}}>
        {[...holeActions,...(readFix ? [{label:gps.live?'Turn off live GPS':'Enable live GPS',glyph:'GPS',
          onPress:()=>gps.setLive(!gps.live),selected:gps.live,disabled:false}] : [])].map(action=>
          <Pressable key={action.glyph} accessibilityRole="button" accessibilityLabel={action.label}
            accessibilityState={{disabled:action.disabled,selected:action.selected}}
            disabled={action.disabled} onPress={action.onPress}
            style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}>
            <View style={{width:36,height:36,borderRadius:18,backgroundColor:
              action.disabled?premium.line:action.selected?premium.goldLight:premium.forest,alignItems:'center',justifyContent:'center'}}>
              <Text style={{color:action.disabled||action.selected?premium.forest:premium.surface,
                fontSize:action.glyph.length===1||action.glyph==='Score'?23:10,fontWeight:'700'}} numberOfLines={1}>{action.glyph==='Score'?'✎':action.glyph}</Text>
            </View>
          </Pressable>)}
      </View>}
    </View>
    {(!golfbert||!holeActions||gps.live&&!nearHole)&&<View style={{ paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, gap: spacing.xs }}>
      {!golfbert && <View style={{ flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' }}>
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
      </View>}
      {!!golfbert&&!holeActions&&!!readFix&&<Pressable accessibilityRole="button" accessibilityState={{selected:gps.live}}
        onPress={()=>gps.setLive(!gps.live)} style={{minHeight:44,justifyContent:'center',alignItems:'center'}}>
        <Text style={{...typography.action,color:premium.forest}}>{gps.live?'Turn off live GPS':'Enable live GPS'}</Text>
      </Pressable>}
      {!!golfbert&&gps.live&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:premium.forest,textAlign:'center'}}>
        {nearHole?'Live GPS · Green reference and nearest bunker edges':fix?'Live yardages are available near this hole.':gps.message||'Waiting for a fresh GPS fix…'}
      </Text>}
      {(!golfbert||!holeActions)&&<Text style={{ ...typography.caption, color: premium.forest, textAlign: 'center' }}>
        {mapOnly ? 'Hole map · Golfbert' : golfbert ? focusOutline ? 'Drag the ball to measure · Golfbert' : 'Tee and green imagery · Golfbert' : 'Hole framing · © OpenStreetMap contributors'}
      </Text>}
    </View>}
  </View>;
}
