import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../../design/tokens';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from '../fieldRound';
import { matchingGolfbertCourses, readGolfbertTeeCards, searchGolfbertCourses } from './golfbertPreview';

export function GolfbertCourseTees({ course, sessionCurrent, onSelect, selected, autoSelect = true }: {
  course: DiscoveryCourse;
  sessionCurrent: () => boolean;
  onSelect: (card: LocalCourseCard) => void;
  selected?: LocalCourseCard;
  autoSelect?: boolean;
}) {
  const [options, setOptions] = useState<{ id: number; label?: string; cards: LocalCourseCard[] }[]>([]);
  const [attempt,setAttempt]=useState(0);
  const [unavailable,setUnavailable]=useState(false);
  useEffect(() => {
    if (!sessionCurrent() || !course.state || (!course.city && !course.zip && !course.course?.postalCode)) return;
    const controller = new AbortController();
    void (async () => {
      const candidates = await searchGolfbertCourses(course.name, controller.signal);
      const matches = matchingGolfbertCourses(course, candidates).sort((left, right) => left.id - right.id);
      if (controller.signal.aborted || !sessionCurrent()) return;
      if (!matches.length || matches.length > 4) {setUnavailable(true);return;}
      const postalCode = matches[0].zip.slice(0, 5);
      if (matches.length > 1 && (!/^\d{5}$/.test(postalCode) ||
        !matches.every(match => match.zip.slice(0, 5) === postalCode))) {setUnavailable(true);return;}
      const shortName = course.name
        .replace(/^(?:the )?golf (?:club|course) at /i, '')
        .replace(/,? the$/i, '').trim();
      const rows = await Promise.allSettled(matches.map(async (match, index) => ({
        id: match.id,
        label: matches.length > 1 ? `${shortName} ${index + 1}` : undefined,
        cards: await readGolfbertTeeCards(match.id, controller.signal),
      })));
      if (!controller.signal.aborted && sessionCurrent()) {
        const available=rows.flatMap(row => row.status === 'fulfilled' && row.value.cards.length ? [row.value] : []);
        setOptions(available);
        setUnavailable(!available.length);
      }
    })().catch(() => {if(!controller.signal.aborted&&sessionCurrent())setUnavailable(true);});
    return () => controller.abort();
  }, [course, sessionCurrent, attempt]);

  useEffect(() => {
    const option = options[0];
    const first = option?.cards[0];
    if (autoSelect && first && !selected && sessionCurrent()) {
      onSelect(option.label ? {...first, courseName: option.label} : first);
    }
  }, [autoSelect, options, onSelect, selected, sessionCurrent]);

  if (!sessionCurrent()) return null;
  if (!options.length) return unavailable ? <Pressable accessibilityRole="button" onPress={()=>{setUnavailable(false);setAttempt(value=>value+1);}} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm}}>
    <Text style={{...typography.caption,color:colors.muted}}>Tee card unavailable · Retry</Text>
  </Pressable> : null;
  return <View style={{ gap: spacing.sm, padding: spacing.sm, borderRadius: radii.card,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.gold }}>
    <Text accessibilityRole="header" style={{ ...typography.section, color: colors.forest }}>Choose a Tee</Text>
    {options.map(option => <View key={option.id} style={{ gap: spacing.xs }}>
      {option.label && <Text style={{ ...typography.action, color: colors.forest }}>{option.label}</Text>}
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
  </View>;
}
