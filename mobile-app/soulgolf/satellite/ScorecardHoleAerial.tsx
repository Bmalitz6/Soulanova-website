import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, NativeModules, Platform, Pressable, Text, UIManager, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import Constants from 'expo-constants';
import { spacing, typography } from '../../design/tokens';
import { hasSatelliteMapView, satelliteAvailability } from './availability';
import { NativeSatelliteSurface } from './NativeSatelliteSurface';
import type { NativeSatelliteControls, SatelliteControls } from './mapControls';
import { fitSatelliteCamera, fitTeeToGreenCamera, type MapPoint } from './model';
import { riverbendGolfbertAerial } from './riverbendGolfbertSandbox';
import { golfbertFramingStart, golfbertPreviewCourse, plausibleMapReference, type readGolfbertPreviewHole } from './golfbertPreview';
import { reviewedRoundAerial } from './reviewedRoundAerials';
import { golfPremium as premium } from './premiumTheme';
import { distanceMeters } from '../canonical/src/domain/golf';
import { HoleDistancePanel, holeDistancePanelWidth } from './HoleDistancePanel';
import { mapEstimateYards, mapReferenceDistanceRows, nationalGreenDistanceRows, nearbyMappedHazards } from './mapReferenceDistances';
import {nationalGreenPoints} from './nationalCoursePack';
import { useHoleGPS, type GolfFixReader } from './useHoleGPS';
import { holeFocusOutline, holeTarget } from './holeFocus';
import { holeImageHeight } from './holeViewport';
import { mappedHighlightSet, mappedHoleFocusRings } from './mappedHighlights';
import type { OwnerExportLayout } from './ownerExportLayout';
import { PremiumCourseThumbnail } from './PremiumCourseThumbnail';
import { GolfbertHoleThumbnail } from './GolfbertHoleThumbnail';
import { HoleMapActions, holeMapActionsWidth, withHoleFlyover, type HoleMapAction } from './HoleMapActions';
import {matchingFlyoverControls,type FlyoverControls,type FlyoverVisits} from './holeFlyover';
import {useHoleFlyoverBinding} from './useHoleFlyoverBinding';
import { PremiumGeographicHole } from '../geographicHole/PremiumGeographicHole';
import { geographicHoleModel } from '../geographicHole/model';
import {HoleMapNotice} from './HoleMapNotice';
import {PublicHoleSatellite} from './PublicHoleSatellite';
import {PublicHoleAerialPhoto} from './PublicHoleAerialPhoto';
import {publicPlayingPath} from './publicHoleAerial';
import {watchGreenTargets,type ManualWatchMap} from './manualWatchHoleImage';
import {HoleShotTrack,type HoleTrackPoint,type ShotTrackReading} from './HoleShotTrack';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import { useOpenGolfHoleDiagrams } from './openGolfHoleDiagrams';
import {GolfCoreSourceLink} from '../GolfCoreSourceLink';
import { editorialFont } from '../canonical/src/components/ui';

export function ScorecardHoleAerial({ courseId, hole, displayHole, par, yards, strokeIndex, teeName, courseName, readFix, pauseLiveGPS = false, fitAvailableHeight, holeActions, holeLayout, paidPreview, onRetryImagery, onWatchMap, mapOnly = false, scorecardCaption, scorecardAttribution, golfCoreSourceURL, reviewedImage, reviewedTrack, reviewedAttribution, lookingUpImagery = false, imageryRetryable, publicGeometryCourseId, publicDirectoryCourse, publicGeometryHole = hole, publicGeometryManaged = false, flyoverKey, flyoverVisits, flyoverLayout, flyoverPublicCourseId }: {
  courseId: string | number; hole: number; displayHole?:number; par: number | null; yards: number; strokeIndex?: number | null; teeName: string; courseName?:string; readFix?: GolfFixReader; pauseLiveGPS?: boolean; fitAvailableHeight?: boolean;
  onRetryImagery?: () => void;
  onWatchMap?: (map: ManualWatchMap) => void;
  lookingUpImagery?: boolean;
  imageryRetryable?: boolean;
  publicGeometryCourseId?: string;
  publicDirectoryCourse?: DiscoveryCourse;
  publicGeometryHole?: number;
  publicGeometryManaged?: boolean;
  reviewedImage?: ImageSourcePropType;
  reviewedTrack?: readonly HoleTrackPoint[];
  reviewedAttribution?: string;
  holeLayout?: OwnerExportLayout;
  mapOnly?: boolean;
  scorecardCaption?: string;
  scorecardAttribution?: string;
  golfCoreSourceURL?: string;
  paidPreview?: { data?: Awaited<ReturnType<typeof readGolfbertPreviewHole>>;retryable?:boolean };
  holeActions?: readonly HoleMapAction[];
  flyoverKey?: string;
  flyoverVisits?: FlyoverVisits;
  flyoverLayout?: OwnerExportLayout;
  flyoverPublicCourseId?: string;
}) {
  const [ready, setReady] = useState(false);
  const previewCourse = golfbertPreviewCourse(courseId);
  const sandboxAerial = useMemo(() => riverbendGolfbertAerial(courseId, hole), [courseId, hole]);
  const golfbert = sandboxAerial ?? paidPreview?.data;
  const [clock,setClock]=useState(Date.now);
  const layoutDeadline=holeLayout?.expiresAt;
  useEffect(()=>{
    if(layoutDeadline===undefined)return;
    const timer=setTimeout(()=>setClock(Date.now()),Math.min(2_147_483_647,Math.max(0,layoutDeadline-Date.now())));
    return()=>clearTimeout(timer);
  },[layoutDeadline]);
  const retainedLayout = holeLayout && !(holeLayout.geometryFallback&&golfbert) &&
    (layoutDeadline===undefined || layoutDeadline>clock) ? holeLayout : undefined;
  const retainedPath = retainedLayout?.paths.get(publicGeometryHole);
  const [diagramRetry,setDiagramRetry]=useState(0);
  // The numbered route and the optional aerial layer arrive independently.
  // Retain the selected hole's route when Golfbert imagery becomes available.
  const {diagrams,loading:diagramLoading,retryable:diagramRetryable}=useOpenGolfHoleDiagrams(
    publicGeometryManaged||retainedPath?undefined:publicGeometryCourseId,[publicGeometryHole],diagramRetry,publicDirectoryCourse);
  const diagram=retainedPath?undefined:diagrams[publicGeometryHole];
  const availableLayout=retainedPath?retainedLayout:diagram??retainedLayout;
  const layoutPath = availableLayout?.paths.get(publicGeometryHole);
  const nationalTargets=useMemo(()=>nationalGreenPoints(availableLayout,publicGeometryHole),[availableLayout,publicGeometryHole]);
  const layoutAerial = useMemo(() => layoutPath && layoutPath.length >= 2 ? {
    tee: layoutPath[0], green: layoutPath[layoutPath.length - 1],
    label: (courseName ?? 'Course') + ' · Hole ' + publicGeometryHole,
  } : undefined, [courseName, publicGeometryHole, layoutPath]);
  const reviewedAerial = reviewedRoundAerial(courseId, hole);
  const aerial = golfbert ?? layoutAerial ?? reviewedAerial;
  const hasGolfbertTee = !!sandboxAerial || !!paidPreview?.data?.teeName;
  const mappedTeeUsable = !!golfbert && hasGolfbertTee &&
    (!yards || plausibleMapReference(golfbert.tee, golfbert.green, yards));
  const referencePath = availableLayout?.kind!=='opengolf-osm' && layoutAerial && (!golfbert || mapOnly &&
    distanceMeters(layoutAerial.green, golfbert.green) < 35) ? layoutPath : undefined;
  const pathMatchesYardage=!!referencePath&&!!layoutAerial&&(!yards||plausibleMapReference(layoutAerial.tee,layoutAerial.green,yards));
  const teeReference = mappedTeeUsable ? golfbert?.tee : pathMatchesYardage ? referencePath?.[0] : undefined;
  const mappedPath=publicPlayingPath(availableLayout,publicGeometryHole,clock);
  const publicPath=!golfbert&&availableLayout?.kind==='opengolf-osm'?mappedPath:undefined;
  const publicTee=publicPath?.[0];
  const estimatedRoute=!golfbert?mappedPath??diagram?.paths.get(publicGeometryHole):undefined;
  const mapTee=estimatedRoute?.[0];
  const mapGreen=estimatedRoute?.at(-1);
  const golfbertAttribution = referencePath && golfbert
    ? 'Golfbert · © OpenStreetMap contributors via FairwayMapper'
    : 'Golfbert';
  const greenReference = nationalTargets?.center ?? golfbert?.green ?? mapGreen ?? (teeReference ? aerial?.green : undefined);
  const framingStart = useMemo(() => golfbert && golfbertFramingStart(golfbert, yards, mappedTeeUsable), [golfbert, mappedTeeUsable, yards]);
  const previewFlightPath = useMemo(() => {
    const start=golfbert&&(mappedTeeUsable?golfbert.tee:framingStart);
    return start&&golfbert?[start,golfbert.green]:undefined;
  },[golfbert,mappedTeeUsable,framingStart]);
  const playingPoints = useMemo(() => golfbert?.polygons.filter(polygon=>!polygon.key.startsWith('Water'))
    .flatMap(polygon=>polygon.points) ?? [], [golfbert]);
  const layoutHighlights = useMemo(() => layoutPath ? mappedHighlightSet(availableLayout, publicGeometryHole) : null,
    [availableLayout, publicGeometryHole, layoutPath]);
  const layoutFocusRings = useMemo(() => layoutHighlights ? mappedHoleFocusRings(availableLayout, publicGeometryHole, layoutHighlights) : undefined,
    [availableLayout, publicGeometryHole, layoutHighlights]);
  const [targetSelection, setTargetSelection] = useState<{scope: string; point: MapPoint}>();
  const targetScope = JSON.stringify([courseId, hole, publicGeometryHole, teeName, teeReference, mapTee, greenReference]);
  const selectedTarget = targetSelection?.scope === targetScope ? targetSelection.point : undefined;
  const focusOutline = useMemo(() => golfbert
    ? holeFocusOutline(playingPoints, teeReference ?? framingStart ?? golfbert.green, golfbert.green, 18)
    : undefined, [golfbert, teeReference, framingStart, playingPoints]);
  const [loadedSatelliteScope, setLoadedSatelliteScope] = useState<string>();
  const satelliteScope = JSON.stringify([courseId, hole, publicGeometryHole, teeName]);
  const satelliteViewScope = flyoverKey?JSON.stringify([flyoverKey,publicGeometryHole,teeName]):satelliteScope;
  const flyover=useHoleFlyoverBinding({key:flyoverKey??satelliteScope,hole:publicGeometryHole,layout:availableLayout,
    fallback:flyoverLayout,publicCourseId:publicGeometryCourseId??flyoverPublicCourseId,green:golfbert?.green,
    previewPath:previewFlightPath,now:clock,enabled:ready,visits:flyoverVisits});
  const [photoReading,setPhotoReading] = useState<{scope:string;reading:ShotTrackReading}>();
  const onPhotoReading=useCallback((reading:ShotTrackReading)=>setPhotoReading({scope:satelliteScope,reading}),[satelliteScope]);
  const reviewedReading=reviewedImage&&photoReading?.scope===satelliteScope?photoReading.reading:undefined;
  const [controls, setControls] = useState<(SatelliteControls & Partial<Pick<NativeSatelliteControls, 'center'>>) | null>(null);
  const { width, height: windowHeight } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const geographicFallback = useMemo(() => !ready && referencePath &&
    geographicHoleModel(availableLayout ?? null, publicGeometryHole, 288, 373) ? availableLayout : undefined,
  [ready, referencePath, availableLayout, publicGeometryHole]);
  const gps = useHoleGPS(null, undefined, readFix, !pauseLiveGPS && (ready || !!geographicFallback || !!nationalTargets) && !!greenReference);
  const fix = gps.live && greenReference ? gps.fix : null;
  const coursePosition = fix && greenReference &&
    Math.min(distanceMeters(fix, teeReference ?? mapTee ?? greenReference), distanceMeters(fix, greenReference)) <= 500 ? fix : null;
  const distanceOrigin = coursePosition ?? teeReference ?? mapTee;
  const targetAnchor = teeReference ?? mapTee ?? framingStart ?? coursePosition;
  const canMeasure = !!greenReference && !!targetAnchor;
  const targetPath = estimatedRoute ?? referencePath;
  const target = targetAnchor && greenReference
    ? selectedTarget ?? (targetPath && targetPath.length > 2 ? targetPath[Math.floor(targetPath.length / 2)]
      : holeTarget(targetAnchor, greenReference))
    : undefined;
  const shot = target && greenReference ? {
    start: distanceOrigin ?? target, target, green: greenReference, approximate:true,
    toTargetYards: mapEstimateYards(distanceOrigin,target),
    toGreenYards: mapEstimateYards(target,greenReference),
  } : null;
  const selectTarget = canMeasure ? (point: MapPoint) => setTargetSelection({scope: targetScope, point}) : undefined;
  const yardageWidth = Math.min(72,holeDistancePanelWidth(width));
  const mapFrameInset = golfbert || diagram ? spacing.xs : 0;
  const rightRailWidth = holeActions ? holeMapActionsWidth : 0;
  const mapWidth = measuredWidth || width - 2 * spacing.md - yardageWidth - rightRailWidth - 2 * mapFrameInset;
  const height = fitAvailableHeight ? Math.max(1, measuredHeight || Math.min(380,windowHeight*.48))
    : holeImageHeight(Math.max(windowHeight * 0.61, golfbert ? 390 : 320));
  const hazards = useMemo(() => {
    if (!golfbert) return nearbyMappedHazards(availableLayout,publicGeometryHole,layoutFocusRings?.[0],clock);
    return golfbert.polygons.flatMap(polygon => {
      const label = polygon.key.startsWith('Sand') ? 'Bunker' : polygon.key.startsWith('Water') ? 'Water' : null;
      return label ? [{key:polygon.key,label,points:polygon.points}] as const : [];
    });
  }, [golfbert,availableLayout,publicGeometryHole,layoutFocusRings,clock]);
  const yardageOrigin=coursePosition??selectedTarget??distanceOrigin??target;
  const referenceRows=mapReferenceDistanceRows(yardageOrigin,greenReference,hazards);
  const yardages=nationalTargets?[...nationalGreenDistanceRows(yardageOrigin,nationalTargets),...referenceRows.filter(row=>row.key!=='green-reference')]:referenceRows;
  const distanceMode = coursePosition ? 'live-reference' : selectedTarget||!distanceOrigin ? 'target-reference' : 'reference';
  const golfbertWatchStart = golfbert ? teeReference ?? framingStart : undefined;
  const watchGreen = golfbert?.green;
  const golfbertPhotoPath=useMemo(()=>golfbertWatchStart&&watchGreen
    ? referencePath??[golfbertWatchStart,watchGreen]:undefined,[golfbertWatchStart,watchGreen,referencePath]);
  const watchTargets=useMemo(()=>onWatchMap
    ? nationalTargets??watchGreenTargets(greenReference,golfbertWatchStart??mapTee,teeReference,golfbert,layoutHighlights)
    : undefined,[onWatchMap,nationalTargets,greenReference,golfbertWatchStart,mapTee,teeReference,golfbert,layoutHighlights]);
  const watchTargetLatitude = target?.latitude;
  const watchTargetLongitude = target?.longitude;
  const watchGreenFrom = coursePosition ? 'gps' : shot?.toGreenYards != null || reviewedReading?.remainingYards!==undefined ? 'ball' : 'map';
  const watchGreenYards = (watchGreenFrom === 'ball' ? shot?.toGreenYards??reviewedReading?.remainingYards : yardages.find(row=>row.center)?.yards) ?? undefined;
  const watchTargetYards = shot?.toTargetYards ?? undefined;
  const reviewedTarget=reviewedReading?.target;
  useEffect(() => {
    if (!onWatchMap) return;
    const target = watchTargetLatitude === undefined || watchTargetLongitude === undefined ? undefined :
      {latitude:watchTargetLatitude,longitude:watchTargetLongitude};
    onWatchMap({
      golfbert:golfbertPhotoPath ? {path:golfbertPhotoPath,outline:focusOutline} : undefined,
      target,
      reviewedTarget,
      greenTargets:watchTargets,
      yardage:watchGreenYards === undefined ? undefined : {
        greenYards:Math.round(watchGreenYards),greenFrom:watchGreenFrom,
        targetYards:watchTargetYards===undefined?undefined:Math.round(watchTargetYards),
      },
    });
  }, [onWatchMap,golfbertPhotoPath,focusOutline,watchTargetLatitude,
    watchTargetLongitude,watchGreenFrom,watchGreenYards,watchTargetYards,reviewedTarget,watchTargets]);
  const camera = useMemo(() => {
    if (!aerial) return null;
    const fit = (bounds: readonly MapPoint[]) =>
      fitTeeToGreenCamera(bounds, aerial.tee, aerial.green, mapWidth, height, golfbert ? {horizontal:20, vertical:32} : undefined) ??
      fitSatelliteCamera(bounds, mapWidth, height);
    if (golfbert) {
      if (mappedTeeUsable && !referencePath) return fit(focusOutline ?? [golfbert.tee, golfbert.green]);
      const bounds = [...(focusOutline ?? playingPoints), ...(referencePath ?? [])];
      const start = teeReference ?? framingStart;
      if (start) {
        return fitTeeToGreenCamera(bounds, start, golfbert.green, mapWidth, height) ??
          fitSatelliteCamera(bounds, mapWidth, height);
      }
      return fitSatelliteCamera(bounds, mapWidth, height);
    }
    if (layoutPath) return fit(layoutFocusRings?.[0] ?? layoutPath);
    if (!reviewedAerial) return null;
    const [sw, ne] = reviewedAerial.bounds;
    const bounds = [sw, ne, { latitude: sw.latitude, longitude: ne.longitude },
      { latitude: ne.latitude, longitude: sw.longitude }];
    return fit(bounds);
  }, [aerial, golfbert, mappedTeeUsable, playingPoints, referencePath, focusOutline, framingStart, teeReference, mapWidth, height, layoutPath, layoutFocusRings, reviewedAerial]);
  const mayUseSatellite=!!aerial||!!publicGeometryCourseId;
  useEffect(() => {
    if (!mayUseSatellite) return;
    let active = true;
    void satelliteAvailability(Platform.OS, NativeModules.SoulGolfTransientModule,
      hasSatelliteMapView(Platform.OS, name => UIManager?.hasViewManagerConfig?.(name) === true), Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured === true)
      .then(status => { if (active) setReady(status.ready); });
    return () => { active = false; };
  }, [mayUseSatellite]);

  const [flightControls,setFlightControls]=useState<FlyoverControls|null>(null);
  const flight=matchingFlyoverControls(flyover,flightControls);
  const canUseGPS = (ready || !!geographicFallback || !!nationalTargets) && !!greenReference && !!readFix;
  const actionRail = holeActions && <HoleMapActions actions={withHoleFlyover([
    ...holeActions,
    ...(canUseGPS ? [{label:gps.live?'Turn off live GPS':'Enable live GPS', glyph:'GPS',
      onPress:()=>gps.setLive(!gps.live), selected:gps.live}] : []),
  ],flyover,flightControls)}/>;
  const renderGolfbertDiagram = (diagramWidth:number,diagramHeight:number) => golfbert &&
    <View testID="golfbert-hole-diagram" style={{gap:spacing.xs,alignItems:'center'}}>
      <GolfbertHoleThumbnail data={golfbert} hole={hole} publishedYards={yards} loading={false}
        width={diagramWidth} height={diagramHeight} showShotTrack/>
      <Text style={typography.caption}>Hole map · Golfbert</Text>
    </View>;
  const renderGolfbertAerial = (photoWidth:number,photoHeight:number,waitForSatellite:boolean) => {
    const diagram=renderGolfbertDiagram(photoWidth,Math.min(380,photoHeight-24));
    return golfbertPhotoPath && photoWidth>=80 && photoHeight>=160
      ? <PublicHoleAerialPhoto path={golfbertPhotoPath} extent={focusOutline} hole={publicGeometryHole}
          width={photoWidth} height={photoHeight} attribution={golfbertAttribution} fallback={diagram}
          waitForSatellite={waitForSatellite} onTarget={selectTarget}/>
      : diagram;
  };
  const loadingMap=!!(lookingUpImagery||diagramLoading||previewCourse&&!paidPreview);
  const retryMap=diagramRetryable||((imageryRetryable||paidPreview?.retryable)&&onRetryImagery)
    ?()=>{if(diagramRetryable)setDiagramRetry(value=>value+1);if(imageryRetryable||paidPreview?.retryable)onRetryImagery?.();}
    :undefined;
  const scoreAction=holeActions?.find(action=>action.glyph==='Score');
  const otherActions=holeActions?.filter(action=>action!==scoreAction);
  const showScorecard=!reviewedImage&&!golfbert&&!layoutPath&&!diagram;
  const publicPreview = diagram??(availableLayout?.kind==='opengolf-osm'&&layoutPath?availableLayout:undefined);
  const measurePreview = !!publicPreview || !!reviewedImage || !!golfbertPhotoPath;
  const previewInset = spacing.xs;
  const previewWidth = measuredWidth || Math.max(1,width-2*spacing.sm-yardageWidth-rightRailWidth-2*previewInset);
  const previewHeight = fitAvailableHeight && measuredHeight>0
    ? measuredHeight : Math.min(380,windowHeight*.48);
  const golfCoreMap = availableLayout?.kind === 'golfcore' && layoutPath ? availableLayout : undefined;
  const sourceCredit = scorecardAttribution ?? (holeLayout?.kind==='opengolf-osm'&&layoutPath
    ? holeLayout.attribution : publicPreview?.attribution);
  const publishedRows = yards>0&&(!teeReference||!yardages.length)
    ? [{key:'published-tee',label:yardages.length?'Card tee':'From tee',yards,center:!yardages.length,published:true}] : [];
  const panelRows=[...yardages,...publishedRows];
  const panelMode=yardages.length?distanceMode:publishedRows.length?'published':'unavailable';
  const photoWidth=Math.min(previewWidth,Math.max(100,previewHeight-34)*.768);
  const photoHeight=photoWidth/.768;
  const reviewedPhoto = reviewedImage && <View style={{gap:spacing.xs,alignItems:'center'}}>
    <View style={{width:photoWidth,height:photoHeight}}>
      <Image source={reviewedImage} style={{width:photoWidth,height:photoHeight}}
        resizeMode="stretch" accessibilityLabel={`Aerial image of Hole ${publicGeometryHole}`}/>
      {reviewedTrack&&<HoleShotTrack key={satelliteScope} points={reviewedTrack}
        width={photoWidth} height={photoHeight} yards={yards>0?yards:undefined} drawLine={false} approximate onReading={onPhotoReading}/>}
    </View>
    {reviewedAttribution&&<Text maxFontSizeMultiplier={1.3}
      style={{fontSize:10,lineHeight:14,color:premium.forest,textAlign:'center'}}>{reviewedAttribution}</Text>}
  </View>;
  const titleCourse = previewCourse?.label ?? courseName ?? 'Course';
  const mapText = {fontSize:12,lineHeight:17,color:premium.forest};
  const header = <View style={{ backgroundColor: premium.forest, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, gap: 3 }}>
    <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={{ fontFamily: editorialFont, fontSize: 19, lineHeight:23, color: premium.surface }}>
      {displayHole!==undefined?(courseName??'Course')+' · Hole\u00a0'+displayHole:aerial?.label ?? (titleCourse+' · Hole\u00a0'+hole)}
    </Text>
    <Text maxFontSizeMultiplier={1.3} style={{ ...mapText, color: premium.surface }}>
      {scorecardCaption ?? (mapOnly && !yards ? 'Mapped hole' : golfbert ? [
        `${teeName} tee`, yards?`${yards} yd from tee`:null, par ? `Par ${par}` : null,
        golfbert.slope == null ? null : `Slope ${golfbert.slope}`, (strokeIndex ?? golfbert.strokeIndex) ? `Hcp ${strokeIndex ?? golfbert.strokeIndex}` : null,
      ].filter(Boolean).join(' · ') : `${teeName} tee · ${par ? `Par ${par} · ` : ''}${yards ? yards+' yd from tee' : 'Hole yardage unavailable'}${strokeIndex ? ` · Hcp ${strokeIndex}` : ''}`)}
    </Text>
    <GolfCoreSourceLink sourceURL={golfCoreSourceURL} onDark/>
    {golfCoreMap&&<GolfCoreSourceLink sourceURL={golfCoreMap.sourceURL} onDark map/>}
    {sourceCredit&&<Text maxFontSizeMultiplier={1.3} style={{fontSize:10,lineHeight:14,color:premium.surface}}>{sourceCredit}</Text>}
    {!holeActions&&flight&&<Pressable accessibilityRole="button" accessibilityLabel={flight.playing?'Skip hole flyover':flyover?.approximate?'Replay approximate hole flyover':'Replay hole flyover'}
      testID="hole-flyover-action" onPress={flight.playing?flight.skip:flight.play} style={{minHeight:44,alignSelf:'flex-start',justifyContent:'center'}}>
      <Text style={{color:premium.surface,fontWeight:'700'}}>✈ {flight.playing?'Skip':'Flyover'}</Text>
    </Pressable>}
  </View>;
  if (!aerial && !previewCourse && !holeActions && !reviewedImage && !publicGeometryCourseId) return null;
  if (!aerial || (!ready && !geographicFallback)) return <View style={{flex:fitAvailableHeight?1:undefined,minHeight:0}}>
    {header}
    <View style={{flexDirection:'row',flex:fitAvailableHeight&&!showScorecard?1:undefined,minHeight:0}}>
      {!showScorecard&&(measurePreview || layoutPath || yardages.length>0 || publishedRows.length>0)&&
        <HoleDistancePanel rows={panelRows} width={yardageWidth} mode={panelMode}/>}
      <View testID={measurePreview?'hole-preview-frame':undefined}
        onLayout={measurePreview?event=>{
          const {width,height}=event.nativeEvent.layout;
          setMeasuredWidth(Math.max(1,width-2*previewInset));
          if(fitAvailableHeight)setMeasuredHeight(Math.max(1,height-2*previewInset));
        }:undefined}
        style={{flex:1,minHeight:0,padding:measurePreview?previewInset:spacing.md,gap:spacing.sm}}>
        {publicPreview ? <PublicHoleSatellite layout={publicPreview} hole={publicGeometryHole} satelliteReady={ready}
          width={previewWidth} height={previewHeight} showAttribution={sourceCredit!==publicPreview.attribution}
          flyover={flyover} onFlyoverControls={setFlightControls}
          allowPublicAerial={!reviewedImage} position={coursePosition} selectedTarget={selectedTarget} onTarget={selectTarget}
          fallback={reviewedPhoto||<PremiumCourseThumbnail layout={publicPreview} hole={publicGeometryHole}
            width={previewWidth} height={Math.max(100,previewHeight-34)} showShotTrack/>}/> :
         reviewedPhoto || (golfbert ? renderGolfbertAerial(previewWidth,previewHeight,false)
          : availableLayout && layoutPath ? <PremiumCourseThumbnail layout={availableLayout} hole={publicGeometryHole}
          width={Math.max(1,width-2*spacing.md-yardageWidth-rightRailWidth)}
          height={Math.min(320,Math.round(windowHeight*.4))} showShotTrack/> :
          <HoleMapNotice key={satelliteScope} loading={loadingMap} onRetry={retryMap}
            scoreAction={scoreAction} allowPlanner publishedYards={yards||undefined}/>)}
      </View>
      {showScorecard?(otherActions?.length?<HoleMapActions actions={otherActions}/>:null):actionRail}
    </View>
  </View>;
  if (!fitAvailableHeight && !camera && !geographicFallback) return null;
  return <View style={{ flex: fitAvailableHeight ? 1 : undefined, minHeight: 0, borderRadius: 18, overflow: 'hidden', backgroundColor: premium.surface,
    borderColor: premium.goldBorder, borderWidth: 1 }}>
    {header}
    <View style={{ flexDirection: 'row', flex: fitAvailableHeight ? 1 : undefined, minHeight: 0, padding: mapFrameInset,
      backgroundColor: golfbert ? premium.ivory : premium.surface }}>
      <HoleDistancePanel rows={panelRows} width={yardageWidth} mode={panelMode}/>
      <View testID={diagram?'hole-preview-frame':undefined} onLayout={event => {
        const {width, height} = event.nativeEvent.layout;
        setMeasuredWidth(width - (golfbert ? 2 : 0));
        if (fitAvailableHeight) setMeasuredHeight(height - 2);
      }} style={{
          flex: 1, alignSelf: fitAvailableHeight ? 'stretch' : 'flex-start', overflow: 'hidden', borderRadius: golfbert ? 12 : 0,
          borderWidth: golfbert ? 1 : 0, borderColor: premium.goldBorder,
        }}>
          {ready && camera && <NativeSatelliteSurface key={satelliteViewScope} camera={camera} width={mapWidth}
            flyover={flyover} onFlyoverControls={setFlightControls}
            onImageryReady={()=>setLoadedSatelliteScope(satelliteViewScope)}
            height={height} polygons={golfbert?.polygons}
            mappedHighlights={golfbert?undefined:layoutHighlights}
            interactive
            target={target} onTarget={selectTarget} shot={shot}
            position={coursePosition} previewOrigin={publicTee} onControls={setControls}/>}
          {ready && camera && golfbert && loadedSatelliteScope!==satelliteViewScope && height>=160 && mapWidth>=80 &&
            <View style={{position:'absolute',inset:0,backgroundColor:premium.ivory,justifyContent:'center'}}>
              {renderGolfbertAerial(mapWidth,height,true)}
            </View>}
          {ready&&camera&&!golfbert&&(publicPath||diagram)&&loadedSatelliteScope!==satelliteViewScope&&height>=160&&mapWidth>=160&&
            <View pointerEvents={diagram?'auto':'none'} style={{position:'absolute',top:0,left:0}}>
              {reviewedPhoto||(publicPath&&<PublicHoleAerialPhoto path={publicPath} hole={publicGeometryHole} width={mapWidth}
                height={height} waitForSatellite onTarget={diagram?selectTarget:undefined}
                fallback={diagram?<PremiumCourseThumbnail layout={diagram} hole={publicGeometryHole}
                  width={mapWidth} height={Math.max(100,height-34)} showShotTrack/>:null}/>)}
            </View>}
          {geographicFallback && height>=160 && mapWidth>=160 &&
            <PremiumGeographicHole key={publicGeometryHole} layout={geographicFallback} hole={publicGeometryHole} width={mapWidth} height={height}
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
          <Text maxFontSizeMultiplier={1.3} style={{ ...mapText, fontWeight:'600' }}>{button.text}</Text>
        </Pressable>)}
      </View>}
      {canUseGPS&&!holeActions&&<Pressable accessibilityRole="button" accessibilityState={{selected:gps.live}}
        onPress={()=>gps.setLive(!gps.live)} style={{minHeight:44,justifyContent:'center',alignItems:'center'}}>
        <Text maxFontSizeMultiplier={1.3} style={mapText}>{gps.live?'Turn off live GPS':'Enable live GPS'}</Text>
      </Pressable>}
      {canUseGPS&&gps.live&&<Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3} style={{...mapText,textAlign:'center'}}>
        {coursePosition?'Live GPS · Distances from your location':fix?'Live yardages are available near this hole.':gps.message||'Waiting for a fresh GPS fix…'}
      </Text>}
      {golfCoreMap?<Text maxFontSizeMultiplier={1.3} style={{...mapText,textAlign:'center'}}>Approximate playing path</Text>:
      diagram&&!golfbert?loadedSatelliteScope===satelliteViewScope&&
        <Text maxFontSizeMultiplier={1.3} style={{...mapText,textAlign:'center'}}>Approximate playing path</Text>
      :(!golfbert||!holeActions||mapOnly)&&<Text maxFontSizeMultiplier={1.3} style={{...mapText,textAlign:'center'}}>
        {geographicFallback ? 'Drag the ball · Approximate distances · © OpenStreetMap contributors via FairwayMapper' : mapOnly && golfbert ? teeReference || coursePosition ? `Drag the ball · Approximate distances · ${golfbertAttribution}` : canMeasure ? `Drag the ball for target-to-green yardage · ${golfbertAttribution}` : 'Tee position is unavailable · Golfbert' : golfbert ? canMeasure ? 'Drag the ball to measure · Golfbert' : 'Tee and green imagery · Golfbert' : canMeasure ? 'Drag the ball · Map estimates · © OpenStreetMap contributors' : 'Hole framing · © OpenStreetMap contributors'}
      </Text>}
    </View>}
  </View>;
}
