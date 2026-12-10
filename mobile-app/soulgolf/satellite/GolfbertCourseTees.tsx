import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../../design/tokens';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from '../fieldRound';
import { matchGolfbertCourse, readGolfbertTeeCards, searchGolfbertCourses } from './golfbertPreview';

export function GolfbertCourseTees({ course, sessionCurrent, onPlay }: {
  course: DiscoveryCourse;
  sessionCurrent: () => boolean;
  onPlay: (card: LocalCourseCard) => void;
}) {
  const [cards, setCards] = useState<LocalCourseCard[]>([]);
  useEffect(() => {
    if (!sessionCurrent() || !course.city || !course.state) return;
    const controller = new AbortController();
    void (async () => {
      const candidates = await searchGolfbertCourses(course.name, controller.signal);
      const match = matchGolfbertCourse(course, candidates);
      if (!match || controller.signal.aborted || !sessionCurrent()) return;
      const scorecards = await readGolfbertTeeCards(match.id, controller.signal);
      if (!controller.signal.aborted && sessionCurrent()) setCards(scorecards);
    })().catch(() => {});
    return () => controller.abort();
  }, [course, sessionCurrent]);

  if (!cards.length) return null;
  return <View style={{ gap: spacing.sm, padding: spacing.sm, borderRadius: radii.card,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.gold }}>
    <Text accessibilityRole="header" style={{ ...typography.section, color: colors.forest }}>Choose a Tee</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
      {cards.map(card => <Pressable key={card.teeName} accessibilityRole="button"
        accessibilityLabel={'Choose ' + card.teeName + ' tee'} onPress={() => { if (sessionCurrent()) onPlay(card); }}
        style={{ minHeight: minimumTouch, padding: spacing.sm, justifyContent: 'center',
          borderRadius: radii.control, backgroundColor: colors.mist }}>
        <Text style={{ ...typography.action, color: colors.forest }}>{card.teeName}</Text>
      </Pressable>)}
    </View>
  </View>;
}
