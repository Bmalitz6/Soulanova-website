import React, { useEffect, useState } from 'react';
import { Modal, Pressable, SafeAreaView, Text, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../../design/tokens';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from '../fieldRound';
import { ScorecardHoleAerial } from './ScorecardHoleAerial';
import { golfbertFacilityLayouts, golfbertPairComponents, golfbertPairSearch, matchingGolfbertCourses, readGolfbertMappedHoles, readGolfbertPreviewHole, readGolfbertTeeCards, searchGolfbertCourses } from './golfbertPreview';

export function GolfbertCourseTees({ course, sessionCurrent, onSelect, selected, autoSelect = true }: {
  course: DiscoveryCourse;
  sessionCurrent: () => boolean;
  onSelect: (card: LocalCourseCard) => void;
  selected?: LocalCourseCard;
  autoSelect?: boolean;
}) {
  const [options, setOptions] = useState<{ id: number; label?: string; requiresSelection?: boolean; mapsOnly?: boolean; cards: LocalCourseCard[] }[]>([]);
  const [attempt,setAttempt]=useState(0);
  const [unavailable,setUnavailable]=useState(false);
  const [layout, setLayout] = useState<{ id: number; label: string }>();
  const [index, setIndex] = useState<{ id: number; holes: number[]; failed?: boolean }>();
  const [hole, setHole] = useState<number>();
  const [preview, setPreview] = useState<{ id: number; hole: number; data?: Awaited<ReturnType<typeof readGolfbertPreviewHole>> }>();

  useEffect(() => {
    if (!layout || !sessionCurrent()) return;
    const controller = new AbortController();
    void readGolfbertMappedHoles(layout.id, controller.signal)
      .then(holes => { if (!controller.signal.aborted && sessionCurrent()) setIndex({ id: layout.id, holes }); })
      .catch(() => { if (!controller.signal.aborted && sessionCurrent()) setIndex({ id: layout.id, holes: [], failed: true }); });
    return () => controller.abort();
  }, [layout, sessionCurrent]);

  useEffect(() => {
    if (!layout || hole === undefined || !sessionCurrent()) return;
    const controller = new AbortController();
    const result = { id: layout.id, hole };
    void readGolfbertPreviewHole('golfbert-preview-' + layout.id, hole, undefined, layout.label, controller.signal)
      .then(data => { if (!controller.signal.aborted && sessionCurrent()) setPreview({ ...result, data }); })
      .catch(() => { if (!controller.signal.aborted && sessionCurrent()) setPreview(result); });
    return () => controller.abort();
  }, [layout, hole, sessionCurrent]);

  useEffect(() => {
    if (!sessionCurrent() || !course.state || (!course.city && !course.zip && !course.course?.postalCode)) return;
    const controller = new AbortController();
    void (async () => {
      const candidates = await searchGolfbertCourses(course.name, controller.signal);
      const directMatches = matchingGolfbertCourses(course, candidates);
      const facilityLayouts = directMatches.length ? [] : golfbertFacilityLayouts(course, candidates);
      const pair = !directMatches.length && !facilityLayouts.length ? golfbertPairSearch(course.name) : undefined;
      const components = pair ? golfbertPairComponents(
        course, await searchGolfbertCourses(pair.facility, controller.signal), pair,
      ) : [];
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
      const rows = await Promise.all(matches.map(async (match, index) => ({
        id: match.id,
        label: facilityLayouts.length || components.length ? match.label : matches.length > 1 ? `${shortName} ${index + 1}` : undefined,
        requiresSelection: facilityLayouts.length > 0 || components.length > 0,
        mapsOnly: components.length > 0,
        cards: components.length ? [] : await readGolfbertTeeCards(match.id, controller.signal).catch(() => []),
      })));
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

  if (!sessionCurrent()) return null;
  if (!options.length) return unavailable ? <Pressable accessibilityRole="button" onPress={()=>{setUnavailable(false);setAttempt(value=>value+1);}} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm}}>
    <Text style={{...typography.caption,color:colors.muted}}>Tee card unavailable · Retry</Text>
  </Pressable> : null;
  const mapped = index?.id === layout?.id ? index : undefined;
  const activePreview = preview?.id === layout?.id && preview?.hole === hole ? preview : undefined;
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
          setIndex(undefined);
          setPreview(undefined);
          setHole(undefined);
          setLayout({ id: option.id, label: option.label ?? course.name });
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
    {layout && <View style={{ gap: spacing.xs }}>
      <Text accessibilityRole="header" style={{ ...typography.action, color: colors.forest }}>{layout.label}</Text>
      {!mapped && <Text accessibilityLiveRegion="polite">Loading mapped holes…</Text>}
      {mapped && !mapped.holes.length && <Text accessibilityLiveRegion="polite">
        {mapped.failed ? 'Could not load mapped holes. Try again.' : 'No mapped holes available for this layout.'}
      </Text>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {mapped?.holes.map(number => <React.Fragment key={number}>
          {showButton('Hole ' + number, () => { setPreview(undefined); setHole(number); })}
        </React.Fragment>)}
      </View>
    </View>}
    {layout && hole !== undefined && <Modal visible onRequestClose={() => setHole(undefined)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }}>
        {showButton('Back to mapped holes', () => setHole(undefined))}
        <ScorecardHoleAerial courseId={'golfbert-preview-' + layout.id} hole={hole} par={null} yards={0}
          teeName="" courseName={layout.label} fitAvailableHeight mapOnly paidPreview={activePreview} />
      </SafeAreaView>
    </Modal>}
  </View>;
}
