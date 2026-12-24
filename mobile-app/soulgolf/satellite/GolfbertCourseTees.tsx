import type {FlyoverVisits} from './holeFlyover';
import {RoundStartButton,TeeBoxPicker,TeeBoxesLoading,compactRoundControlsStyle} from './TeeRoundControls';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../../design/tokens';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from '../fieldRound';
import { RefinedFlag } from '../canonical/src/components/GolfGraphics';
import { golfPremium as premium } from './premiumTheme';
import { GolfbertMappedHoles, type MappedHoleScoreRequest } from './GolfbertMappedHoles';
import type {OwnerExportLayout} from './ownerExportLayout';
import type { MappedHolePreview } from './GolfbertHoleThumbnail';
import { identityName } from '../canonical/src/data/courseIdentity';
import { retryableGolfbertMapError,golfbertNamedLayout, readMappedDirectoryGolfbertLayouts, readGolfbertCourseMatches, preferGolfbertRecordWithTeeCards, resolveGolfbertRecordWithMaps, readGolfbertTeeCards, type PairMap } from './golfbertPreview';

export function GolfbertCourseTees({ course, routeLayout, routeCourseId, flyoverVisits, sessionCurrent, onSelect, onStart, selected, pairCard, pairTeeConfirmed, renderScoring, onMappedOptions, onPairMaps, onDirectMap, autoSelect = true, showControls = true, imageryOnly = false, retryToken = 0, onRetry }: {
  course: DiscoveryCourse;
  routeLayout?:OwnerExportLayout;
  routeCourseId?:string;
  flyoverVisits?:FlyoverVisits;
  sessionCurrent: () => boolean;
  onSelect: (card: LocalCourseCard, confirmed?:boolean) => void;
  onStart?:()=>void;
  selected?: LocalCourseCard;
  pairCard?: LocalCourseCard;
  pairTeeConfirmed?:boolean;
  renderScoring?: (request: MappedHoleScoreRequest, onExit: () => void, onSavedHoleAdvance?: (hole: number) => void) => React.ReactNode;
  onMappedOptions?: (available: boolean) => void;
  onPairMaps?: (maps: readonly PairMap[]) => void;
  onDirectMap?: (map: {id: number; label: string} | undefined,retryable?:boolean) => void;
  autoSelect?: boolean;
  showControls?: boolean;
  imageryOnly?: boolean;
  retryToken?: number;
  onRetry?:()=>void;
}) {
  const [options, setOptions] = useState<{ id: number; label?: string; requiresSelection?: boolean; mapsOnly?: boolean; pairedComponent?: boolean; teeOffset?: number; fetchingCard?: boolean; cards: LocalCourseCard[] }[]>([]);
  const [attempt,setAttempt]=useState(0);
  const [showNines,setShowNines]=useState(false);
  const canLookUpTees=!!(course.state&&(course.city||course.zip||course.course?.postalCode));
  const mappedDirectoryRow=!!course.course?.osmRef&&!!course.course.location;
  const [unavailable,setUnavailable]=useState<'missing'|'failed'|false>(false);
  const thumbnailCache = useRef(new Map<number, Map<number, MappedHolePreview>>());
  const [layout, setLayout] = useState<{ id: number; label: string; teeOffset?: number; previewCache: Map<number, MappedHolePreview> }>();
  const [teePicker,setTeePicker]=useState(false);
  const openLayout = (option: {id: number; label?: string; teeOffset?: number}) => {
    const previewCache = thumbnailCache.current.get(option.id) ?? new Map<number, MappedHolePreview>();
    thumbnailCache.current.set(option.id, previewCache);
    setLayout({id:option.id,label:option.label??course.name,teeOffset:option.teeOffset,previewCache});
  };
  useEffect(() => {
    if (!sessionCurrent()) return;
    if (!canLookUpTees && !mappedDirectoryRow) {
      onDirectMap?.(undefined);
      return;
    }
    const controller = new AbortController();
    void (async () => {
      if (!canLookUpTees) {
        const matches = await readMappedDirectoryGolfbertLayouts(course, controller.signal);
        if (controller.signal.aborted || !sessionCurrent()) return;
        setOptions(matches.map(match => ({
          id:match.id,label:match.label,mapsOnly:true,cards:[],
        })));
        setUnavailable(matches.length ? false : 'missing');
        onDirectMap?.(matches.length === 1 ? {id:matches[0].id,label:matches[0].label} : undefined);
        return;
      }
      const {matches,components,pair,namedLayouts} = await readGolfbertCourseMatches(course, controller.signal);
      if (controller.signal.aborted || !sessionCurrent()) return;
      if (!matches.length) {setUnavailable('missing');onDirectMap?.(undefined);return;}
      const shortName = course.name
        .replace(/^(?:the )?golf (?:club|course) at /i, '')
        .replace(/,? the$/i, '').trim();
      const matchedCourse = !namedLayouts && matches.length === 1 ? matches[0] : undefined;
      if(matchedCourse)onDirectMap?.({id:matchedCourse.id,label:matchedCourse.label});
      const makeRows = (records: {course: typeof matches[number]; cards: LocalCourseCard[] | null}[]) =>
        records.map(({course: match, cards}, index) => ({
          id: match.id,
          label: namedLayouts ? match.label : records.length > 1 ? `${shortName} ${index + 1}` : undefined,
          requiresSelection: namedLayouts || records.length > 1,
          mapsOnly: namedLayouts,
          pairedComponent: components.length > 0,
          teeOffset: pair && components.length ? pair.names.findIndex(name =>
            identityName(name) === identityName(golfbertNamedLayout(match.label)?.name ?? '')) * 9 : undefined,
          fetchingCard: namedLayouts && !pair && cards === null,
          cards: cards ?? [],
        }));
      if (namedLayouts) {
        // Make browsing available immediately and keep each verified card
        // associated with its own course ID as the provider returns it.
        setOptions(makeRows(matches.map(match => ({course: match, cards: null}))));
        setUnavailable(false);
        onDirectMap?.(undefined);
        if (pair || imageryOnly) return;
        for (const match of matches) {
          const cards = await readGolfbertTeeCards(match.id, controller.signal).catch(() => null);
          if (controller.signal.aborted || !sessionCurrent()) return;
          setOptions(current => current.map(option =>
            option.id === match.id ? {...option, cards: cards ?? [], fetchingCard: false} : option));
        }
        return;
      }
      if (imageryOnly && matchedCourse) {
        setOptions(makeRows(matches.map(match => ({course: match, cards: null}))));
        setUnavailable(false);
        return;
      }
      let retryable=false;
      const records = await Promise.all(matches.map(async match => ({
        course: match,
        cards: await readGolfbertTeeCards(match.id, controller.signal).catch(error=>{
          retryable ||= retryableGolfbertMapError(error);
          return null;
        }),
      })));
      const verifiedRecords = await resolveGolfbertRecordWithMaps(records,controller.signal).catch(error=>{
        retryable ||= retryableGolfbertMapError(error);
        return preferGolfbertRecordWithTeeCards(records);
      });
      const rows = makeRows(verifiedRecords);
      if (!controller.signal.aborted && sessionCurrent()) {
        if(!matchedCourse){
          const record=verifiedRecords.length===1?verifiedRecords[0]:undefined;
          onDirectMap?.(record?{id:record.course.id,label:record.course.label}:undefined,retryable);
        }
        setOptions(rows);
        setUnavailable(false);
      }
    })().catch(error => {
      if(!controller.signal.aborted&&sessionCurrent()) {
        const retryable=retryableGolfbertMapError(error);
        setUnavailable(retryable?'failed':'missing');
        onDirectMap?.(undefined,retryable);
      }
    });
    return () => controller.abort();
  }, [course, sessionCurrent, attempt, retryToken, onDirectMap, canLookUpTees, mappedDirectoryRow, imageryOnly]);

  useEffect(() => {
    const option = options[0];
    const first = option?.cards[0];
    if (!imageryOnly && autoSelect && !option?.requiresSelection && first && !selected && sessionCurrent()) {
      onSelect(option.label ? {...first, courseName: option.label} : first);
    }
  }, [imageryOnly, autoSelect, options, onSelect, selected, sessionCurrent]);

  const hasMappedOptions = !imageryOnly && options.some(option => option.mapsOnly || !option.cards.length);
  useEffect(() => {
    onMappedOptions?.(hasMappedOptions);
    return () => onMappedOptions?.(false);
  }, [hasMappedOptions, onMappedOptions]);

  useEffect(() => {
    if (options.length || unavailable || !canLookUpTees) {
      onPairMaps?.(options.flatMap(option => option.pairedComponent && option.label &&
        option.teeOffset !== undefined ? [{id:option.id,label:option.label,teeOffset:option.teeOffset}] : []));
    }
  }, [options, unavailable, canLookUpTees, onPairMaps]);

  if (imageryOnly || !sessionCurrent() || !showControls) return null;
  if (!options.length && !unavailable && !pairCard && (canLookUpTees||mappedDirectoryRow)) {
    return <TeeBoxesLoading key={attempt+':'+retryToken} showStart={!!renderScoring} compact/>;
  }
  if (!options.length) {
    if(pairCard||!unavailable)return null;
    if(unavailable==='missing')return <Text style={{...typography.caption,color:colors.muted}}>Tee boxes aren’t listed for this course.</Text>;
    return <Pressable accessibilityRole="button" onPress={onRetry??(()=>{setUnavailable(false);setAttempt(value=>value+1);})}
      style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm}}>
      <Text style={{...typography.caption,color:colors.muted}}>Retry loading tee boxes</Text>
    </Pressable>;
  }
  const openedLayout = options.find(option => option.id === layout?.id);
  const paired = options.some(option => option.pairedComponent);
  if (paired) return <View style={{gap:spacing.xs}}>
    {pairCard && <Pressable accessibilityRole="button" accessibilityState={{expanded:showNines}}
      onPress={() => setShowNines(value => !value)} style={{minHeight:minimumTouch,justifyContent:'center'}}>
      <Text style={{...typography.caption,color:colors.forest}}>{showNines ? 'Hide individual nines' : 'Browse individual nines'}</Text>
    </Pressable>}
    {(!pairCard || showNines) && options.map(option => {
      const title=(golfbertNamedLayout(option.label ?? '')?.name ?? option.label ?? course.name) + ' Holes';
      return <Pressable key={option.id} accessibilityRole="button" accessibilityLabel={title}
        onPress={()=>openLayout(option)}
        style={{minHeight:58,padding:spacing.sm,flexDirection:'row',alignItems:'center',gap:spacing.sm,
          borderRadius:radii.control,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:premium.surface}}>
        <View style={{padding:spacing.xs,backgroundColor:colors.mist,borderRadius:radii.control}}>
          <RefinedFlag color={premium.forest}/>
        </View>
        <View style={{flex:1,minWidth:0}}>
          <Text style={{...typography.action,color:premium.forest}}>{title}</Text>
          {option.teeOffset!==undefined&&<Text style={{...typography.caption,color:colors.muted}}>
            {option.teeOffset===0?'First nine':'Second nine'}
          </Text>}
        </View>
        <Text accessible={false} style={{fontSize:24,color:premium.goldText}}>›</Text>
      </Pressable>;
    })}
    {layout && <GolfbertMappedHoles key={layout.id} layout={layout} sessionCurrent={sessionCurrent}
      routeLayout={routeLayout} routeCourseId={routeCourseId} flyoverVisits={flyoverVisits}
      previewCache={layout.previewCache} renderScoring={renderScoring}
      teeCard={pairCard?.holes.length === 18 && layout.teeOffset !== undefined ? pairCard : undefined}
      teeConfirmed={pairTeeConfirmed}
      onClose={() => setLayout(undefined)}/>}
  </View>;
  const teeGroups=options.filter(option=>option.cards.length>0);
  return <View style={{gap:4}}>
    {!!teeGroups.length&&<>
      <View style={compactRoundControlsStyle}>
        <View style={{flex:1,minWidth:0}}>
          <TeeBoxPicker selected={selected?.teeName} expanded={teePicker} onPress={()=>setTeePicker(value=>!value)}>
            {teeGroups.flatMap(option=>option.cards.map(card=>{
              const active=selected?.courseId===card.courseId&&selected.teeName===card.teeName;
              return <Pressable key={option.id+':'+card.teeName} accessibilityRole="button"
                accessibilityState={{selected:active}}
                accessibilityLabel={[option.label,'Choose '+card.teeName+' tee'].filter(Boolean).join(' · ')}
                onPress={()=>{
                  if(!sessionCurrent())return;
                  onSelect(option.label?{...card,courseName:option.label}:card,true);
                  setTeePicker(false);
                }}
                style={{minHeight:minimumTouch,paddingHorizontal:spacing.sm,justifyContent:'center',
                  borderRadius:radii.control,backgroundColor:active?colors.forest:colors.mist}}>
                <Text style={{...typography.caption,color:active?colors.surface:colors.forest}}>
                  {[option.label,card.teeName].filter(Boolean).join(' · ')}
                </Text>
              </Pressable>;
            }))}
          </TeeBoxPicker>
        </View>
        <RoundStartButton compact label="Start round" accessibilityLabel="Start Round" onPress={onStart}/>
      </View>
      <Text style={{fontSize:10,color:colors.muted}}>Tee cards · Golfbert</Text>
    </>}
    {options.map(option=>option.fetchingCard?<TeeBoxesLoading key={option.id} compact/>:
      (option.mapsOnly||!option.cards.length)&&<Pressable key={option.id} accessibilityRole="button"
        accessibilityLabel={option.label?'View mapped holes · '+option.label:undefined} onPress={()=>openLayout(option)}
        style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm}}>
        <Text style={{...typography.action,color:colors.forest}}>{option.label?'View mapped holes · '+option.label:'View mapped holes'}</Text>
      </Pressable>)}
    {layout && <GolfbertMappedHoles key={layout.id} layout={layout} sessionCurrent={sessionCurrent}
      routeLayout={routeLayout} routeCourseId={routeCourseId} flyoverVisits={flyoverVisits}
      previewCache={layout.previewCache} renderScoring={renderScoring}
      knownCards={openedLayout?.fetchingCard ? null : openedLayout?.cards}
      onClose={() => setLayout(undefined)}/>}
  </View>;
}
