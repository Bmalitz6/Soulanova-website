import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../../design/tokens';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from '../fieldRound';
import { GolfbertMappedHoles } from './GolfbertMappedHoles';
import { identityName } from '../canonical/src/data/courseIdentity';
import { golfbertNamedLayout, golfbertFacilityLayouts, golfbertPairComponents, golfbertPairSearch, matchingGolfbertCourses, preferGolfbertRecordWithTeeCards, readGolfbertTeeCards, searchGolfbertCourses, type PairMap } from './golfbertPreview';

export function GolfbertCourseTees({ course, sessionCurrent, onSelect, selected, pairCard, onMappedOptions, onPairMaps, autoSelect = true }: {
  course: DiscoveryCourse;
  sessionCurrent: () => boolean;
  onSelect: (card: LocalCourseCard) => void;
  selected?: LocalCourseCard;
  pairCard?: LocalCourseCard;
  onMappedOptions?: (available: boolean) => void;
  onPairMaps?: (maps: readonly PairMap[]) => void;
  autoSelect?: boolean;
}) {
  const [options, setOptions] = useState<{ id: number; label?: string; requiresSelection?: boolean; mapsOnly?: boolean; pairedComponent?: boolean; teeOffset?: number; fetchingCard?: boolean; cards: LocalCourseCard[] }[]>([]);
  const [attempt,setAttempt]=useState(0);
  const [showNines,setShowNines]=useState(false);
  const [unavailable,setUnavailable]=useState(false);
  const [layout, setLayout] = useState<{ id: number; label: string; teeOffset?: number }>();
  useEffect(() => {
    if (!sessionCurrent() || !course.state || (!course.city && !course.zip && !course.course?.postalCode)) return;
    const controller = new AbortController();
    void (async () => {
      const pair = golfbertPairSearch(course.name);
      const named = !pair ? golfbertNamedLayout(course.name) : undefined;
      let candidates = await searchGolfbertCourses(pair?.facility ?? named?.facility ?? course.name, controller.signal);
      if ((pair || named) && !candidates.length && !controller.signal.aborted) {
        candidates = await searchGolfbertCourses(course.name, controller.signal);
      }
      const directMatches = matchingGolfbertCourses(course, candidates);
      const matchingNamed = named && !directMatches.length
        ? golfbertFacilityLayouts({...course, name: named.facility}, candidates).filter(row =>
          identityName(/\(([^()]+)\)$/.exec(row.label)?.[1] ?? '') === identityName(named.name))
        : [];
      const facilityLayouts = directMatches.length || named ? [] : golfbertFacilityLayouts(course, candidates);
      const components = pair && !directMatches.length && !facilityLayouts.length
        ? golfbertPairComponents(course, candidates, pair) : [];
      const matches = components.length ? components :
        (directMatches.length ? directMatches : matchingNamed.length === 1 ? matchingNamed : facilityLayouts).sort((left, right) => left.id - right.id);
      if (controller.signal.aborted || !sessionCurrent()) return;
      if (!matches.length || matches.length > 4) {setUnavailable(true);return;}
      const postalCode = matches[0].zip.slice(0, 5);
      if (matches.length > 1 && (!/^\d{5}$/.test(postalCode) ||
        !matches.every(match => match.zip.slice(0, 5) === postalCode))) {setUnavailable(true);return;}
      const shortName = course.name
        .replace(/^(?:the )?golf (?:club|course) at /i, '')
        .replace(/,? the$/i, '').trim();
      const namedLayouts = facilityLayouts.length > 0 || components.length > 0;
      const makeRows = (records: {course: typeof matches[number]; cards: LocalCourseCard[] | null}[]) =>
        records.map(({course: match, cards}, index) => ({
          id: match.id,
          label: namedLayouts ? match.label : records.length > 1 ? `${shortName} ${index + 1}` : undefined,
          requiresSelection: namedLayouts || records.length > 1,
          mapsOnly: namedLayouts,
          pairedComponent: components.length > 0,
          teeOffset: components.length === 2 ? index * 9 : undefined,
          fetchingCard: namedLayouts && !pair && cards === null,
          cards: cards ?? [],
        }));
      if (namedLayouts) {
        // Make browsing available immediately and keep each verified card
        // associated with its own course ID as the provider returns it.
        setOptions(makeRows(matches.map(match => ({course: match, cards: null}))));
        setUnavailable(false);
        if (pair) return;
        for (const match of matches) {
          const cards = await readGolfbertTeeCards(match.id, controller.signal).catch(() => null);
          if (controller.signal.aborted || !sessionCurrent()) return;
          setOptions(current => current.map(option =>
            option.id === match.id ? {...option, cards: cards ?? [], fetchingCard: false} : option));
        }
        return;
      }
      const records = await Promise.all(matches.map(async match => ({
        course: match,
        cards: await readGolfbertTeeCards(match.id, controller.signal).catch(() => null),
      })));
      const rows = makeRows(preferGolfbertRecordWithTeeCards(records));
      if (!controller.signal.aborted && sessionCurrent()) {
        setOptions(rows);
        setUnavailable(false);
      }
    })().catch(() => {if(!controller.signal.aborted&&sessionCurrent())setUnavailable(true);});
    return () => controller.abort();
  }, [course, sessionCurrent, attempt]);

  useEffect(() => {
    const option = options[0];
    const first = option?.cards[0];
    if (autoSelect && !option?.requiresSelection && first && !selected && sessionCurrent()) {
      onSelect(option.label ? {...first, courseName: option.label} : first);
    }
  }, [autoSelect, options, onSelect, selected, sessionCurrent]);

  const hasMappedOptions = options.some(option => option.mapsOnly || !option.cards.length);
  useEffect(() => {
    onMappedOptions?.(hasMappedOptions);
    return () => onMappedOptions?.(false);
  }, [hasMappedOptions, onMappedOptions]);

  useEffect(() => {
    if (options.length || unavailable) {
      onPairMaps?.(options.flatMap(option => option.pairedComponent && option.label &&
        option.teeOffset !== undefined ? [{id:option.id,label:option.label,teeOffset:option.teeOffset}] : []));
    }
  }, [options, unavailable, onPairMaps]);

  if (!sessionCurrent()) return null;
  if (!options.length) return unavailable && !pairCard ? <Pressable accessibilityRole="button" onPress={()=>{setUnavailable(false);setAttempt(value=>value+1);}} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm}}>
    <Text style={{...typography.caption,color:colors.muted}}>Tee card unavailable · Retry</Text>
  </Pressable> : null;
  const showButton = (label: string, onPress: () => void) => <Pressable accessibilityRole="button" onPress={onPress}
    style={{ minHeight: minimumTouch, justifyContent: 'center', paddingHorizontal: spacing.sm }}>
    <Text style={{ ...typography.action, color: colors.forest }}>{label}</Text>
  </Pressable>;
  const openedLayout = options.find(option => option.id === layout?.id);
  const paired = options.some(option => option.pairedComponent);
  if (paired) return <View style={{gap:spacing.xs}}>
    {pairCard && <Pressable accessibilityRole="button" accessibilityState={{expanded:showNines}}
      onPress={() => setShowNines(value => !value)} style={{minHeight:minimumTouch,justifyContent:'center'}}>
      <Text style={{...typography.caption,color:colors.forest}}>{showNines ? 'Hide individual nines' : 'Browse individual nines'}</Text>
    </Pressable>}
    {(!pairCard || showNines) && options.map(option => <React.Fragment key={option.id}>
      {showButton((/\(([^()]+)\)$/.exec(option.label ?? '')?.[1] ?? option.label ?? course.name) + ' holes', () => {
        setLayout({id:option.id,label:option.label ?? course.name,teeOffset:option.teeOffset});
      })}
    </React.Fragment>)}
    {layout && <GolfbertMappedHoles key={layout.id} layout={layout} sessionCurrent={sessionCurrent}
      teeCard={pairCard?.holes.length === 18 && layout.teeOffset !== undefined ? pairCard : undefined}
      onClose={() => setLayout(undefined)}/>}
  </View>;
  return <View style={{ gap: spacing.sm, padding: spacing.sm, borderRadius: radii.card,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.gold }}>
    <Text accessibilityRole="header" style={{ ...typography.section, color: colors.forest }}>{options.some(option => option.cards.length) ? 'Choose a Tee' : 'Explore mapped holes'}</Text>
    {options.map(option => <View key={option.id} style={{ gap: spacing.xs }}>
      {option.label && <Text style={{ ...typography.action, color: colors.forest }}>{option.label}</Text>}
      {(option.mapsOnly || !option.cards.length) && <>
        {!option.mapsOnly && <Text style={{ ...typography.caption, color: colors.muted }}>Tee card unavailable</Text>}
        {showButton('View mapped holes', () => {
          setLayout({ id: option.id, label: option.label ?? course.name, teeOffset: option.teeOffset });
        })}
      </>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {option.cards.map(card => <Pressable key={card.teeName} accessibilityRole="button"
          accessibilityState={{selected: selected?.courseId === card.courseId && selected.teeName === card.teeName}}
          accessibilityLabel={[option.label, 'Choose ' + card.teeName + ' tee'].filter(Boolean).join(' · ')}
          onPress={() => {
            if (!sessionCurrent()) return;
            onSelect(option.label ? {...card, courseName: option.label} : card);
          }}
          style={{ minHeight: minimumTouch, padding: spacing.sm, justifyContent: 'center',
            borderRadius: radii.control, backgroundColor: selected?.courseId === card.courseId && selected.teeName === card.teeName ? colors.forest : colors.mist }}>
          <Text style={{ ...typography.action, color: selected?.courseId === card.courseId && selected.teeName === card.teeName ? colors.surface : colors.forest }}>{card.teeName}</Text>
        </Pressable>)}
      </View>
    </View>)}
    {layout && <GolfbertMappedHoles key={layout.id} layout={layout} sessionCurrent={sessionCurrent}
      knownCards={openedLayout?.fetchingCard ? null : openedLayout?.cards}
      onClose={() => setLayout(undefined)}/>}
  </View>;
}
