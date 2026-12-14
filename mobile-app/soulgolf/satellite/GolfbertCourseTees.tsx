import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../../design/tokens';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from '../fieldRound';
import { GolfbertMappedHoles } from './GolfbertMappedHoles';
import { golfbertFacilityLayouts, golfbertPairComponents, golfbertPairSearch, matchingGolfbertCourses, preferGolfbertRecordWithTeeCards, readGolfbertTeeCards, searchGolfbertCourses } from './golfbertPreview';

export function GolfbertCourseTees({ course, sessionCurrent, onSelect, selected, pairCard, onMappedOptions, autoSelect = true }: {
  course: DiscoveryCourse;
  sessionCurrent: () => boolean;
  onSelect: (card: LocalCourseCard) => void;
  selected?: LocalCourseCard;
  pairCard?: LocalCourseCard;
  onMappedOptions?: (available: boolean) => void;
  autoSelect?: boolean;
}) {
  const [options, setOptions] = useState<{ id: number; label?: string; requiresSelection?: boolean; mapsOnly?: boolean; teeOffset?: number; cards: LocalCourseCard[] }[]>([]);
  const [attempt,setAttempt]=useState(0);
  const [unavailable,setUnavailable]=useState(false);
  const [layout, setLayout] = useState<{ id: number; label: string; teeOffset?: number; standalone?: boolean }>();
  useEffect(() => {
    if (!sessionCurrent() || !course.state || (!course.city && !course.zip && !course.course?.postalCode)) return;
    const controller = new AbortController();
    void (async () => {
      const pair = golfbertPairSearch(course.name);
      let candidates = await searchGolfbertCourses(pair?.facility ?? course.name, controller.signal);
      if (pair && !candidates.length && !controller.signal.aborted) {
        candidates = await searchGolfbertCourses(course.name, controller.signal);
      }
      const directMatches = matchingGolfbertCourses(course, candidates);
      const facilityLayouts = directMatches.length ? [] : golfbertFacilityLayouts(course, candidates);
      const components = pair && !directMatches.length && !facilityLayouts.length
        ? golfbertPairComponents(course, candidates, pair) : [];
      const matches = components.length ? components :
        (directMatches.length ? directMatches : facilityLayouts).sort((left, right) => left.id - right.id);
      if (controller.signal.aborted || !sessionCurrent()) return;
      if (!matches.length || matches.length > 4) {setUnavailable(true);return;}
      const postalCode = matches[0].zip.slice(0, 5);
      if (matches.length > 1 && (!/^\d{5}$/.test(postalCode) ||
        !matches.every(match => match.zip.slice(0, 5) === postalCode))) {setUnavailable(true);return;}
      const shortName = course.name
        .replace(/^(?:the )?golf (?:club|course) at /i, '')
        .replace(/,? the$/i, '').trim();
      const records = await Promise.all(matches.map(async match => ({
        course: match,
        cards: components.length ? [] : await readGolfbertTeeCards(match.id, controller.signal).catch(() => null),
      })));
      const namedLayouts = facilityLayouts.length > 0 || components.length > 0;
      const choices = namedLayouts ? records : preferGolfbertRecordWithTeeCards(records);
      const rows = choices.map(({ course: match, cards }, index) => ({
        id: match.id,
        label: namedLayouts ? match.label : choices.length > 1 ? `${shortName} ${index + 1}` : undefined,
        requiresSelection: namedLayouts || choices.length > 1,
        mapsOnly: components.length > 0,
        teeOffset: components.length === 2 ? index * 9 : undefined,
        cards: cards ?? [],
      }));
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

  const hasMappedOptions = options.some(option => !option.cards.length);
  useEffect(() => {
    onMappedOptions?.(hasMappedOptions);
    return () => onMappedOptions?.(false);
  }, [hasMappedOptions, onMappedOptions]);

  if (!sessionCurrent()) return null;
  if (!options.length) return unavailable ? <Pressable accessibilityRole="button" onPress={()=>{setUnavailable(false);setAttempt(value=>value+1);}} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm}}>
    <Text style={{...typography.caption,color:colors.muted}}>Tee card unavailable · Retry</Text>
  </Pressable> : null;
  const showButton = (label: string, onPress: () => void) => <Pressable accessibilityRole="button" onPress={onPress}
    style={{ minHeight: minimumTouch, justifyContent: 'center', paddingHorizontal: spacing.sm }}>
    <Text style={{ ...typography.action, color: colors.forest }}>{label}</Text>
  </Pressable>;
  return <View style={{ gap: spacing.sm, padding: spacing.sm, borderRadius: radii.card,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.gold }}>
    <Text accessibilityRole="header" style={{ ...typography.section, color: colors.forest }}>{options.some(option => option.cards.length) ? 'Choose a Tee' : 'Explore mapped holes'}</Text>
    {options.map(option => <View key={option.id} style={{ gap: spacing.xs }}>
      {option.label && <Text style={{ ...typography.action, color: colors.forest }}>{option.label}</Text>}
      {!option.cards.length && <>
        {!option.mapsOnly && <Text style={{ ...typography.caption, color: colors.muted }}>Tee card unavailable</Text>}
        {showButton('View mapped holes', () => {
          setLayout({ id: option.id, label: option.label ?? course.name, teeOffset: option.teeOffset, standalone: option.mapsOnly });
        })}
      </>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {option.cards.map(card => <Pressable key={card.teeName} accessibilityRole="button"
          accessibilityState={{selected: selected?.courseId === card.courseId && selected.teeName === card.teeName}}
          accessibilityLabel={[option.label, 'Choose ' + card.teeName + ' tee'].filter(Boolean).join(' · ')}
          onPress={() => {
            if (sessionCurrent()) onSelect(option.label ? { ...card, courseName: option.label } : card);
          }}
          style={{ minHeight: minimumTouch, padding: spacing.sm, justifyContent: 'center',
            borderRadius: radii.control, backgroundColor: selected?.courseId === card.courseId && selected.teeName === card.teeName ? colors.forest : colors.mist }}>
          <Text style={{ ...typography.action, color: selected?.courseId === card.courseId && selected.teeName === card.teeName ? colors.surface : colors.forest }}>{card.teeName}</Text>
        </Pressable>)}
      </View>
    </View>)}
    {layout && <GolfbertMappedHoles key={layout.id} layout={layout} sessionCurrent={sessionCurrent}
      teeCard={pairCard?.holes.length === 18 && layout.teeOffset !== undefined ? pairCard : undefined}
      onClose={() => setLayout(undefined)}/>}
  </View>;
}
