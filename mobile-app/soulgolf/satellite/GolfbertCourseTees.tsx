import {RoundStartButton,TeeBoxInstruction,TeeBoxesLoading} from './TeeRoundControls';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../../design/tokens';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from '../fieldRound';
import { RefinedFlag } from '../canonical/src/components/GolfGraphics';
import { golfPremium as premium } from './premiumTheme';
import { GolfbertMappedHoles, type MappedHoleScoreRequest } from './GolfbertMappedHoles';
import type { MappedHolePreview } from './GolfbertHoleThumbnail';
import { identityName } from '../canonical/src/data/courseIdentity';
import { retryableGolfbertMapError,golfbertNamedLayout, readMappedDirectoryGolfbertLayouts, golfbertFacilityLayouts, golfbertFacilitySearchName, golfbertPairComponents, golfbertPairSearch, matchingGolfbertCourses, preferGolfbertRecordWithTeeCards, readGolfbertTeeCards, searchGolfbertCourses, type PairMap } from './golfbertPreview';

export function GolfbertCourseTees({ course, sessionCurrent, onSelect, onStart, selected, pairCard, pairTeeConfirmed, renderScoring, onMappedOptions, onPairMaps, onDirectMap, autoSelect = true, showControls = true, imageryOnly = false, retryToken = 0, onRetry }: {
  course: DiscoveryCourse;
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
      const pair = golfbertPairSearch(course.name);
      const named = !pair ? golfbertNamedLayout(course.name) : undefined;
      const initialQuery = pair?.facility ?? named?.facility ?? course.name;
      const matchesNamedLayout = (rows: Awaited<ReturnType<typeof searchGolfbertCourses>>) => named
        ? golfbertFacilityLayouts({...course, name: named.facility}, rows).filter(row =>
          identityName(golfbertNamedLayout(row.label)?.name ?? '') === identityName(named.name))
        : [];
      const hasCandidate = (rows: Awaited<ReturnType<typeof searchGolfbertCourses>>) =>
        matchingGolfbertCourses(course, rows).length > 0 || matchesNamedLayout(rows).length > 0 ||
        (pair && golfbertPairComponents(course, rows, pair).length > 0);
      let candidates = await searchGolfbertCourses(initialQuery, controller.signal);
      const facilityQuery = golfbertFacilitySearchName(named?.facility ?? course.name);
      if (facilityQuery && facilityQuery !== initialQuery &&
        !hasCandidate(candidates) && !controller.signal.aborted) {
        candidates = await searchGolfbertCourses(facilityQuery, controller.signal);
      }
      if ((pair || named) && !hasCandidate(candidates) && !controller.signal.aborted) {
        candidates = await searchGolfbertCourses(course.name, controller.signal);
      }
      const directMatches = matchingGolfbertCourses(course, candidates);
      const matchingNamed = directMatches.length ? [] : matchesNamedLayout(candidates);
      const facilityLayouts = directMatches.length || named ? [] : golfbertFacilityLayouts(course, candidates);
      const components = pair && !directMatches.length && !facilityLayouts.length
        ? golfbertPairComponents(course, candidates, pair) : [];
      const matches = components.length ? components :
        (directMatches.length ? directMatches : matchingNamed.length === 1 ? matchingNamed : facilityLayouts).sort((left, right) => left.id - right.id);
      if (controller.signal.aborted || !sessionCurrent()) return;
      if (!matches.length || matches.length > 4) {setUnavailable('missing');onDirectMap?.(undefined);return;}
      const postalCode = matches[0].zip.slice(0, 5);
      if (matches.length > 1 && (!/^\d{5}$/.test(postalCode) ||
        !matches.every(match => match.zip.slice(0, 5) === postalCode))) {setUnavailable('missing');onDirectMap?.(undefined);return;}
      const shortName = course.name
        .replace(/^(?:the )?golf (?:club|course) at /i, '')
        .replace(/,? the$/i, '').trim();
      const namedLayouts = facilityLayouts.length > 0 || components.length > 0;
      const matchedCourse = !namedLayouts && matches.length === 1 ? matches[0] : undefined;
      onDirectMap?.(matchedCourse && {id:matchedCourse.id,label:matchedCourse.label});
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
        if (pair || imageryOnly) return;
        for (const match of matches) {
          const cards = await readGolfbertTeeCards(match.id, controller.signal).catch(() => null);
          if (controller.signal.aborted || !sessionCurrent()) return;
          setOptions(current => current.map(option =>
            option.id === match.id ? {...option, cards: cards ?? [], fetchingCard: false} : option));
        }
        return;
      }
      if (imageryOnly) {
        setOptions(makeRows(matches.map(match => ({course: match, cards: null}))));
        setUnavailable(false);
        return;
      }
      const records = await Promise.all(matches.map(async match => ({
        course: match,
        cards: await readGolfbertTeeCards(match.id, controller.signal).catch(() => null),
      })));
      const verifiedRecords = preferGolfbertRecordWithTeeCards(records);
      const rows = makeRows(verifiedRecords);
      if (!controller.signal.aborted && sessionCurrent()) {
        if (!matchedCourse && verifiedRecords.length === 1) {
          const [record] = verifiedRecords;
          onDirectMap?.({id:record.course.id,label:record.course.label});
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
    return <TeeBoxesLoading key={attempt+':'+retryToken} showStart={!!renderScoring}/>;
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
      previewCache={layout.previewCache} renderScoring={renderScoring}
      teeCard={pairCard?.holes.length === 18 && layout.teeOffset !== undefined ? pairCard : undefined}
      teeConfirmed={pairTeeConfirmed}
      onClose={() => setLayout(undefined)}/>}
  </View>;
  return <View style={{ gap: spacing.sm, padding: spacing.sm, borderRadius: radii.card,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.gold }}>
    <Text accessibilityRole="header" style={{ ...typography.section, color: colors.forest }}>{options.some(option => option.cards.length) ? 'Choose a Tee' : 'Explore mapped holes'}</Text>
    {options.map(option => <View key={option.id} style={{ gap: spacing.xs }}>
      {option.label && <Text style={{ ...typography.action, color: colors.forest }}>{option.label}</Text>}
      {option.fetchingCard&&<TeeBoxesLoading/>}
      {!option.fetchingCard&&(option.mapsOnly || !option.cards.length) && <>
        {!option.mapsOnly && <Text style={{ ...typography.caption, color: colors.muted }}>Tee card unavailable</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel={option.label ? 'View mapped holes · '+option.label : undefined} onPress={()=>openLayout(option)}
          style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm}}>
          <Text style={{...typography.action,color:colors.forest}}>View mapped holes</Text>
        </Pressable>
      </>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {option.cards.map(card => <Pressable key={card.teeName} accessibilityRole="button"
          accessibilityState={{selected: selected?.courseId === card.courseId && selected.teeName === card.teeName}}
          accessibilityLabel={[option.label, 'Choose ' + card.teeName + ' tee'].filter(Boolean).join(' · ')}
          onPress={() => {
            if (!sessionCurrent()) return;
            onSelect(option.label ? {...card, courseName: option.label} : card,true);
          }}
          style={{ minHeight: minimumTouch, padding: spacing.sm, justifyContent: 'center',
            borderRadius: radii.control, backgroundColor: selected?.courseId === card.courseId && selected.teeName === card.teeName ? colors.forest : colors.mist }}>
          <Text style={{ ...typography.action, color: selected?.courseId === card.courseId && selected.teeName === card.teeName ? colors.surface : colors.forest }}>{card.teeName}</Text>
        </Pressable>)}
      </View>
    </View>)}
    {options.some(option=>option.cards.length>0)&&<>
      <Text style={{...typography.caption,color:colors.muted}}>Tee cards · Golfbert</Text>
      {!selected&&<TeeBoxInstruction/>}
      <RoundStartButton onPress={onStart}/>
    </>}
    {layout && <GolfbertMappedHoles key={layout.id} layout={layout} sessionCurrent={sessionCurrent}
      previewCache={layout.previewCache} renderScoring={renderScoring}
      knownCards={openedLayout?.fetchingCard ? null : openedLayout?.cards}
      onClose={() => setLayout(undefined)}/>}
  </View>;
}
