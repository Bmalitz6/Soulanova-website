import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../../design/tokens';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from '../fieldRound';
import { matchingGolfbertCourses, readGolfbertTeeCards, searchGolfbertCourses } from './golfbertPreview';

export function GolfbertCourseTees({ course, sessionCurrent, onPlay }: {
  course: DiscoveryCourse;
  sessionCurrent: () => boolean;
  onPlay: (card: LocalCourseCard) => void;
}) {
  const [options, setOptions] = useState<{ id: number; label?: string; cards: LocalCourseCard[] }[]>([]);
  useEffect(() => {
    if (!sessionCurrent() || !course.city || !course.state) return;
    const controller = new AbortController();
    void (async () => {
      const candidates = await searchGolfbertCourses(course.name, controller.signal);
      const matches = matchingGolfbertCourses(course, candidates).sort((left, right) => left.id - right.id);
      if (!matches.length || matches.length > 4 || controller.signal.aborted || !sessionCurrent()) return;
      const postalCode = matches[0].zip.slice(0, 5);
      if (matches.length > 1 && (!/^\d{5}$/.test(postalCode) ||
        !matches.every(match => match.zip.slice(0, 5) === postalCode))) return;
      const shortName = course.name
        .replace(/^(?:the )?golf (?:club|course) at /i, '')
        .replace(/,? the$/i, '').trim();
      const rows = await Promise.allSettled(matches.map(async (match, index) => ({
        id: match.id,
        label: matches.length > 1 ? `${shortName} ${index + 1}` : undefined,
        cards: await readGolfbertTeeCards(match.id, controller.signal),
      })));
      if (!controller.signal.aborted && sessionCurrent()) {
        setOptions(rows.flatMap(row => row.status === 'fulfilled' && row.value.cards.length ? [row.value] : []));
      }
    })().catch(() => {});
    return () => controller.abort();
  }, [course, sessionCurrent]);

  if (!options.length || !sessionCurrent()) return null;
  return <View style={{ gap: spacing.sm, padding: spacing.sm, borderRadius: radii.card,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.gold }}>
    <Text accessibilityRole="header" style={{ ...typography.section, color: colors.forest }}>Choose a Tee</Text>
    {options.map(option => <View key={option.id} style={{ gap: spacing.xs }}>
      {option.label && <Text style={{ ...typography.action, color: colors.forest }}>{option.label}</Text>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {option.cards.map(card => <Pressable key={card.teeName} accessibilityRole="button"
          accessibilityLabel={[option.label, 'Choose ' + card.teeName + ' tee'].filter(Boolean).join(' · ')}
          onPress={() => {
            if (sessionCurrent()) onPlay(option.label ? { ...card, courseName: option.label } : card);
          }}
          style={{ minHeight: minimumTouch, padding: spacing.sm, justifyContent: 'center',
            borderRadius: radii.control, backgroundColor: colors.mist }}>
          <Text style={{ ...typography.action, color: colors.forest }}>{card.teeName}</Text>
        </Pressable>)}
      </View>
    </View>)}
  </View>;
}
