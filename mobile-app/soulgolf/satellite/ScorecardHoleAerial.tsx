import React, { useEffect, useMemo, useState } from 'react';
import { NativeModules, Platform, Pressable, ScrollView, Text, UIManager, View, useWindowDimensions } from 'react-native';
import Constants from 'expo-constants';
import { spacing, typography } from '../../design/tokens';
import { satelliteAvailability } from './availability';
import { NativeSatelliteSurface } from './NativeSatelliteSurface';
import type { NativeSatelliteControls, SatelliteControls } from './mapControls';
import { fitSatelliteCamera, fitTeeToGreenCamera, type MapPoint } from './model';
import { riverbendGolfbertAerial } from './riverbendGolfbertSandbox';
import { golfbertFramingStart, golfbertPreviewCourse, plausibleMapReference, type readGolfbertPreviewHole } from './golfbertPreview';
import { reviewedRoundAerial } from './reviewedRoundAerials';
import { golfPremium as premium } from './premiumTheme';
import { distanceMeters } from '../canonical/src/domain/golf';
import { nearestMappedEdge } from './hazardDistances';
import { useHoleGPS, type GolfFixReader } from './useHoleGPS';
import { holeFocusOutline, holeTarget } from './holeFocus';
import { mappedHighlightSet, mappedHoleFocusRings } from './mappedHighlights';
import type { OwnerExportLayout } from './ownerExportLayout';
import { PremiumCourseThumbnail } from './PremiumCourseThumbnail';
import { PremiumGeographicHole } from '../geographicHole/PremiumGeographicHole';
import { geographicHoleModel } from '../geographicHole/model';
import { editorialFont } from '../canonical/src/components/ui';

export function ScorecardHoleAerial({ courseId, hole, par, yards, strokeIndex, teeName, courseName, readFix, fitAvailableHeight, holeActions, holeLayout, paidPreview, onRetryImagery, mapOnly = false, scorecardCaption, lookingUpImagery = false }: {
  courseId: string | number; hole: number; par: number | null; yards: number; strokeIndex?: number | null; teeName: string; courseName?:string; readFix?: GolfFixReader; fitAvailableHeight?: boolean;
  onRetryImagery?: () => void;
  lookingUpImagery?: boolean;
  holeLayout?: OwnerExportLayout;
  mapOnly?: boolean;
  scorecardCaption?: string;
  paidPreview?: { data?: Awaited<ReturnType<typeof readGolfbertPreviewHole>> };
  holeActions?: readonly {label:string; glyph:string; disabled?:boolean; selected?:boolean; onPress:()=>void}[];
}) {
  const previewCourse = golfbertPreviewCourse(courseId);
  const sandboxAerial = useMemo(() => riverbendGolfbertAerial(courseId, hole), [courseId, hole]);
  const golfbert = sandboxAerial ?? paidPreview?.data;
  const layoutPath = holeLayout?.paths.get(hole);
  const layoutAerial = useMemo(() => layoutPath && layoutPath.length >= 2 ? {
    tee: layoutPath[0], green: layoutPath[layoutPath.length - 1],
    label: (courseName ?? 'Course') + ' · Hole ' + hole,
  } : undefined, [courseName, hole, layoutPath]);
  const reviewedAerial = reviewedRoundAerial(courseId, hole);
  const aerial = golfbert ?? layoutAerial ?? reviewedAerial;
  const mappedTeeUsable = !!golfbert && (!mapOnly || plausibleMapReference(golfbert.tee, golfbert.green, yards));
  const referencePath = layoutAerial && (!golfbert || mapOnly &&
    distanceMeters(layoutAerial.green, golfbert.green) < 35) ? layoutPath : undefined;
  const teeReference = referencePath?.[0] ?? (mappedTeeUsable ? golfbert?.tee : undefined);
  const greenReference = golfbert?.green ?? (teeReference ? aerial?.green : undefined);
  const framingStart = useMemo(() => golfbert && golfbertFramingStart(golfbert), [golfbert]);
  const playingPoints = useMemo(() => golfbert?.polygons.filter(polygon=>!polygon.key.startsWith('Water'))
    .flatMap(polygon=>polygon.points) ?? [], [golfbert]);
  const layoutHighlights = useMemo(() => layoutPath ? mappedHighlightSet(holeLayout, hole) : null, [holeLayout, hole, layoutPath]);
  const layoutFocusRings = useMemo(() => layoutHighlights ? mappedHoleFocusRings(holeLayout, hole, layoutHighlights) : undefined,
    [holeLayout, hole, layoutHighlights]);
  const [targetSelection, setTargetSelection] = useState<{scope: string; point: MapPoint}>();
  const targetScope = JSON.stringify([courseId, hole, teeName, teeReference, greenReference]);
  const focusRings = useMemo(() => {
    if (!golfbert || !playingPoints.length) return undefined;
    const start = referencePath?.[0] ?? (mappedTeeUsable ? golfbert.tee : golfbert.green);
    return Array.from({length:9}, (_, step) => holeFocusOutline(playingPoints, start, golfbert.green, 24 - step * .625));
  }, [golfbert, mappedTeeUsable, playingPoints, referencePath]);
  const focusOutline = focusRings?.[0];
  const [ready, setReady] = useState(false);
  const [controls, setControls] = useState<(SatelliteControls & Partial<Pick<NativeSatelliteControls, 'center'>>) | null>(null);
  const { width, height: windowHeight } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const geographicFallback = useMemo(() => !ready && referencePath &&
    geographicHoleModel(holeLayout ?? null, hole, 288, 373) ? holeLayout : undefined,
  [ready, referencePath, holeLayout, hole]);
  const gps = useHoleGPS(null, undefined, readFix, (ready || !!geographicFallback) && !!greenReference);
  const fix = gps.live && greenReference ? gps.fix : null;
  const coursePosition = fix && greenReference &&
    Math.min(distanceMeters(fix, teeReference ?? greenReference), distanceMeters(fix, greenReference)) <= 500 ? fix : null;
  const distanceOrigin = coursePosition ?? teeReference;
  const targetAnchor = teeReference ?? framingStart ?? coursePosition;
  const canMeasure = !!greenReference && !!targetAnchor;
  const target = targetAnchor && greenReference
    ? targetSelection?.scope === targetScope ? targetSelection.point
      : referencePath && referencePath.length > 2 ? referencePath[Math.floor(referencePath.length / 2)]
        : holeTarget(targetAnchor, greenReference)
    : undefined;
  const shot = target && greenReference ? {
    start: distanceOrigin ?? target, target, green: greenReference,
    toTargetYards: distanceOrigin ? distanceMeters(distanceOrigin, target) / .9144 : null,
    toGreenYards: distanceMeters(target, greenReference) / .9144,
  } : null;
  const selectTarget = canMeasure ? (point: MapPoint) => setTargetSelection({scope: targetScope, point}) : undefined;
  const yardageWidth = distanceOrigin ? Math.round(Math.min(84, width * 0.22)) : 0;
  const mapFrameInset = golfbert ? spacing.xs : 0;
  const rightRailWidth = holeActions ? 46 : 0;
  const mapWidth = measuredWidth || width - 2 * spacing.md - yardageWidth - rightRailWidth - 2 * mapFrameInset;
  const height = fitAvailableHeight ? Math.max(1, measuredHeight) : (golfbert ? Math.round(Math.max(390, Math.min(540, windowHeight * 0.59))) : 320);
  const yardages = useMemo(() => {
    if (!distanceOrigin || !aerial) return [];
    const hazards = (golfbert?.polygons ?? []).flatMap(polygon => {
      const label = polygon.key.startsWith('Sand') ? 'Bunker' : polygon.key.startsWith('Water') ? 'Water' : null;
      const edge = label && nearestMappedEdge(distanceOrigin, polygon.points);
      return edge && label ? [{key: polygon.key, label, yards: edge.yards}] : [];
    }).sort((a, b) => a.yards - b.yards);
    return [
      {key: 'green', label: 'Green ref.', yards: distanceMeters(distanceOrigin, aerial.green) / .9144},
      ...hazards,
    ];
  }, [distanceOrigin, aerial, golfbert]);
  const camera = useMemo(() => {
    if (!aerial) return null;
    const fit = (bounds: readonly MapPoint[]) =>
      fitTeeToGreenCamera(bounds, aerial.tee, aerial.green, mapWidth, height, golfbert ? {horizontal:20, vertical:32} : undefined) ??
      fitSatelliteCamera(bounds, mapWidth, height);
    if (golfbert) {
      if (mappedTeeUsable && !referencePath) return fit(focusOutline ?? [golfbert.tee, golfbert.green]);
      const bounds = [...(focusOutline ?? playingPoints), ...(referencePath ?? [])];
      const start = referencePath?.[0] ?? framingStart;
      if (start) {
        return fitTeeToGreenCamera(bounds, start, golfbert.green, mapWidth, height) ??
          fitSatelliteCamera(bounds, mapWidth, height);
      }
      return fitSatelliteCamera(bounds, mapWidth, height);
    }
    if (layoutPath) return fit(layoutPath);
    if (!reviewedAerial) return null;
    const [sw, ne] = reviewedAerial.bounds;
    const bounds = [sw, ne, { latitude: sw.latitude, longitude: ne.longitude },
      { latitude: ne.latitude, longitude: sw.longitude }];
    return fit(bounds);
  }, [aerial, golfbert, mappedTeeUsable, playingPoints, referencePath, focusOutline, framingStart, mapWidth, height, layoutPath, reviewedAerial]);
  useEffect(() => {
    if (!aerial) return;
    let active = true;
    const view = Platform.OS === 'ios' ? 'AIRGoogleMap' : 'AIRMap';
    void satelliteAvailability(Platform.OS, NativeModules.SoulGolfTransientModule,
      UIManager.hasViewManagerConfig(view), Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured === true)
      .then(status => { if (active) setReady(status.ready); });
    return () => { active = false; };
  }, [aerial]);

  const canUseGPS = (ready || !!geographicFallback) && !!greenReference && !!readFix;
  const yardageHeading = coursePosition ? 'Live · yd' : mapOnly || !golfbert ? 'Map ref. · yd' : 'From tee · yd';
  const actionRail = holeActions&&<View style={{width:rightRailWidth,alignItems:'center',justifyContent:'center',gap:6}}>
        {[...holeActions,...(canUseGPS ? [{label:gps.live?'Turn off live GPS':'Enable live GPS',glyph:'GPS',
          onPress:()=>gps.setLive(!gps.live),selected:gps.live,disabled:false}] : [])].map(action=>
          <Pressable key={action.glyph} accessibilityRole="button" accessibilityLabel={action.label}
            accessibilityState={{disabled:action.disabled,selected:action.selected}}
            disabled={action.disabled} onPress={action.onPress}
            style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}>
            <View style={{width:36,height:36,borderRadius:18,backgroundColor:
              action.disabled?premium.line:action.selected?premium.goldLight:premium.forest,alignItems:'center',justifyContent:'center'}}>
              <Text maxFontSizeMultiplier={1.3} style={{color:action.disabled||action.selected?premium.forest:premium.surface,
                fontSize:action.glyph.length===1||action.glyph==='Score'?23:10,fontWeight:'700'}} numberOfLines={1}>{action.glyph==='Score'?'✎':action.glyph}</Text>
            </View>
          </Pressable>)}
      </View>;
  const header = <View style={{ backgroundColor: premium.forest, paddingHorizontal: spacing.md, paddingVertical: golfbert ? spacing.sm : spacing.md, gap: spacing.xs }}>
    <Text accessibilityRole="header" style={{ fontFamily: editorialFont, fontSize: 22, color: premium.surface }}>
      {aerial?.label ?? ((previewCourse?.label ?? courseName ?? 'Course') + ' · Hole ' + hole)}
    </Text>
    <Text style={{ ...typography.caption, color: premium.surface }}>
      {scorecardCaption ?? (mapOnly && !yards ? 'Mapped hole' : golfbert ? [
        `${teeName} tee`, `${yards} yd from tee`, par ? `Par ${par}` : null,
        golfbert.slope == null ? null : `Slope ${golfbert.slope}`, (strokeIndex ?? golfbert.strokeIndex) ? `Hcp ${strokeIndex ?? golfbert.strokeIndex}` : null,
      ].filter(Boolean).join(' · ') : `${teeName} tee · ${par ? `Par ${par} · ` : ''}${yards} yd from tee${strokeIndex ? ` · Hcp ${strokeIndex}` : ''}`)}
    </Text>
  </View>;
  if (!aerial && !previewCourse && !holeActions) return null;
  if (!aerial || (!ready && !geographicFallback)) return <View style={{flex:fitAvailableHeight?1:undefined,minHeight:0}}>
    {header}
    <View style={{flexDirection:'row',flex:fitAvailableHeight?1:undefined,minHeight:0}}>
      <View style={{flex:1,padding:spacing.md,gap:spacing.sm}}>
        {holeLayout && layoutPath ? <PremiumCourseThumbnail layout={holeLayout} hole={hole}
          width={Math.max(1,mapWidth)} height={Math.min(320,Math.round(windowHeight*.4))}/> :
          <Text accessibilityLiveRegion="polite">{(lookingUpImagery || previewCourse && !paidPreview) && !aerial ?
            'Loading hole imagery…' : 'Hole imagery is unavailable.'}</Text>}
        {!lookingUpImagery && (!previewCourse || !!paidPreview) && !aerial && onRetryImagery &&
          <Pressable accessibilityRole="button" onPress={onRetryImagery} style={{minHeight:44,justifyContent:'center'}}>
            <Text style={{...typography.action,color:premium.forest}}>Retry imagery</Text>
          </Pressable>}
      </View>
      {actionRail}
    </View>
  </View>;
  if (!fitAvailableHeight && !camera && !geographicFallback) return null;
  return <View style={{ flex: fitAvailableHeight ? 1 : undefined, minHeight: 0, borderRadius: 18, overflow: 'hidden', backgroundColor: premium.surface,
    borderColor: premium.goldBorder, borderWidth: 1 }}>
    {header}
    <View style={{ flexDirection: 'row', flex: fitAvailableHeight ? 1 : undefined, minHeight: 0, padding: mapFrameInset,
      backgroundColor: golfbert ? premium.ivory : premium.surface }}>
      {!!yardages.length && <ScrollView style={{ width: yardageWidth, flexGrow: 0, flexShrink: 0, paddingVertical: spacing.sm,
        paddingRight: spacing.sm }} contentContainerStyle={{gap:3}}>
        <Text style={{ ...typography.caption, color: premium.forest }}>{yardageHeading}</Text>
        {yardages.map(item => <View key={item.key} accessibilityLabel={`${item.label}${item.key==='green'?'':' near edge'}, ${Math.round(item.yards)} yards`}
          style={{ borderTopWidth: 1, borderColor: premium.line, paddingTop: 3 }}>
          <Text style={{ ...typography.caption, color: premium.forest }}>{item.label}</Text>
          <Text style={{ fontFamily: editorialFont, fontSize: 21, color: item.key === 'green' ? premium.forest : premium.goldText }}>
            {Math.round(item.yards)}
          </Text>

        </View>)}
      </ScrollView>}
      <View onLayout={event => {
        const {width, height} = event.nativeEvent.layout;
        setMeasuredWidth(width - (golfbert ? 2 : 0));
        if (fitAvailableHeight) setMeasuredHeight(height - 2);
      }} style={{
          flex: 1, alignSelf: fitAvailableHeight ? 'stretch' : 'flex-start', overflow: 'hidden', borderRadius: golfbert ? 12 : 0,
          borderWidth: golfbert ? 1 : 0, borderColor: premium.goldBorder,
        }}>
          {ready && camera && <NativeSatelliteSurface key={hole} camera={camera} width={mapWidth}
            height={height} polygons={golfbert?.polygons}
            mappedHighlights={golfbert?undefined:layoutHighlights}
            focusRings={gps.live ? undefined : golfbert ? focusRings : layoutFocusRings}
            interactive
            target={target} onTarget={selectTarget} shot={shot}
            position={coursePosition} onControls={setControls}/>}
          {geographicFallback && height>=160 && mapWidth>=160 &&
            <PremiumGeographicHole key={hole} layout={geographicFallback} hole={hole} width={mapWidth} height={height}
              target={target} onTarget={selectTarget} shot={shot} position={coursePosition} onControls={setControls}/>}
      </View>
      {actionRail}
    </View>
    {(!golfbert || canMeasure || !holeActions || mapOnly) && <View style={{ paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, gap: spacing.xs }}>
      {(!golfbert || canMeasure) && <View style={{ flexDirection: 'row', gap: spacing.sm, justifyContent: 'center', flexWrap:'wrap' }}>
        {[
          { label: 'Zoom out', text: '−', onPress: () => void controls?.zoom(-1) },
          { label: 'Fit hole', text: 'Fit hole', onPress: () => controls?.fit() },
          { label: 'Zoom in', text: '+', onPress: () => void controls?.zoom(1) },
          ...(coursePosition && ready ? [{label: 'Center on my location', text: 'My location', onPress: () => controls?.center?.(coursePosition)}] : []),
        ].map(button => <Pressable key={button.label} accessibilityRole="button" accessibilityLabel={button.label}
          onPress={button.onPress} disabled={!controls} style={{ minWidth: 44, minHeight: 44,
            paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center',
            backgroundColor: premium.ivory, borderColor: premium.goldBorder, borderWidth: 1, borderRadius: 12 }}>
          <Text style={{ ...typography.action, color: premium.forest }}>{button.text}</Text>
        </Pressable>)}
      </View>}
      {canUseGPS&&!holeActions&&<Pressable accessibilityRole="button" accessibilityState={{selected:gps.live}}
        onPress={()=>gps.setLive(!gps.live)} style={{minHeight:44,justifyContent:'center',alignItems:'center'}}>
        <Text style={{...typography.action,color:premium.forest}}>{gps.live?'Turn off live GPS':'Enable live GPS'}</Text>
      </Pressable>}
      {canUseGPS&&gps.live&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:premium.forest,textAlign:'center'}}>
        {coursePosition?'Live GPS · Distances from your location':fix?'Live yardages are available near this hole.':gps.message||'Waiting for a fresh GPS fix…'}
      </Text>}
      {(!golfbert||!holeActions||mapOnly)&&<Text style={{ ...typography.caption, color: premium.forest, textAlign: 'center' }}>
        {geographicFallback ? 'Drag the ball · Approximate distances · © OpenStreetMap contributors via FairwayMapper' : mapOnly && golfbert ? teeReference || coursePosition ? 'Drag the ball · Approximate distances · Golfbert' : canMeasure ? 'Drag the ball for target-to-green yardage · Golfbert' : 'Tee position is unavailable · Golfbert' : golfbert ? canMeasure ? 'Drag the ball to measure · Golfbert' : 'Tee and green imagery · Golfbert' : canMeasure ? 'Drag the ball · Approximate distances · © OpenStreetMap contributors' : 'Hole framing · © OpenStreetMap contributors'}
      </Text>}
    </View>}
  </View>;
}
