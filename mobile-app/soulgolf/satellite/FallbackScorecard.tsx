import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { supabase, supabaseProjectUrl } from '../../supabase';
import { colors, spacing, typography } from '../../design/tokens';
import {golfbertPairSearch} from './golfbertPreview';
import {scorecardRoundCourseId} from './reviewedRoundAerials';
import type { LocalCourseCard } from '../fieldRound';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';

type Tee = {
  group: string;
  name: string;
  courseRating: number | null;
  slopeRating: number | null;
  holes: { number: number; par: number; yards: number }[];
};
type Scorecard = { tees: Tee[] };

export function FallbackScorecard({ course, memberId, unavailable, onPlay, onCard, showHoleList = true }: { course: DiscoveryCourse; memberId?: string; unavailable: string; showHoleList?: boolean; onCard?: (card:LocalCourseCard) => void; onPlay?: (card:LocalCourseCard) => void }) {
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    // Directory results may carry only a country search hint. The server
    // verifies the returned club, layout, city, state and country before use.
    const countryCode = (course.countryCode ?? course.course?.countryCode ??
      course.discoveryCountryCode)?.trim().toUpperCase();
    const city = course.city.trim() || course.course?.city.trim();
    const region = course.state.trim() || course.course?.state.trim();
    if (supabaseProjectUrl !== 'https://rhkaerduobytsmezllpe.supabase.co' ||
        !supabase || !memberId || !city || !region || countryCode !== 'US') return;
    const parenthesized = /^(.+?)\s*\(([^()]+)\)$/.exec(course.name);
    const alternate = /^(.+?)\s+at\s+(.+)$/i.exec(course.name);
    const clubName = parenthesized?.[1] ?? alternate?.[2] ?? course.name;
    const layout = parenthesized?.[2] ?? alternate?.[1].trim().split(/\s+/).join('/') ?? course.name;
    const pair = !parenthesized && !alternate ? golfbertPairSearch(course.name) : undefined;
    const pairClubNames = pair ? [...new Set([pair.facility,
      pair.facility.replace(/ Golf Club$/i, ' Country Club')])] : [];
    const identities = pair
      ? [...pairClubNames.map(name => ({clubName: name, layout: pair.names.join('/')})), {clubName, layout}]
      : [{clubName, layout}];
    const localities = [...new Set([city, course.booking?.city, ...(course.booking?.searchLocalities ?? [])]
      .filter((value): value is string => !!value))];
    const controller = new AbortController();
    const client = supabase;
    void (async () => {
      const session = await client.auth.getSession();
      for (const identity of identities) for (const locality of localities) {
        if (controller.signal.aborted || session.data.session?.user.id !== memberId) return;
        const result = await client.functions.invoke<{ scorecard: Scorecard | null }>('soulgolf-scorecard', {
          body: { ...identity, city: locality, region, country: countryCode },
          signal: controller.signal,
        });
        if (result.error || controller.signal.aborted) return;
        if (!result.data?.scorecard?.tees.length) continue;
        const latest = await client.auth.getSession();
        if (!controller.signal.aborted && latest.data.session?.user.id === memberId) setScorecard(result.data.scorecard);
        return;
      }
    })().catch(() => {});
    return () => controller.abort();
  }, [course, memberId]);

  const tee = scorecard?.tees[selected];
  const courseId = scorecardRoundCourseId(course);
  useEffect(() => {
    if (tee) onCard?.({courseId,courseName:course.name,teeName:tee.name+' · '+tee.group,holes:tee.holes});
  }, [tee,onCard,courseId,course.name]);
  if (!scorecard || !tee) return unavailable ? <Text style={{ ...typography.body, color: colors.muted }}>{unavailable}</Text> : null;
  return <View style={{ gap: spacing.sm, paddingVertical: spacing.md }}>
    <Text style={typography.section}>Scorecard</Text>
    <Text style={typography.caption}>GolfCourseAPI</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {scorecard.tees.map((card, index) =>
        <Pressable key={index} accessibilityRole="button" accessibilityState={{ selected: index === selected }}
          accessibilityLabel={card.name + ' ' + card.group} onPress={() => setSelected(index)}
          style={{ padding: spacing.sm, borderWidth: 1, borderRadius: 8, borderColor: colors.forest,
            backgroundColor: index === selected ? colors.forest : colors.surface }}>
          <Text style={{ color: index === selected ? colors.surface : colors.forest }}>{card.name} · {card.group}</Text>
        </Pressable>)}
    </View>
    <Text style={typography.caption}>Rating {tee.courseRating ?? '—'} · Slope {tee.slopeRating ?? '—'}</Text>
    {onPlay && <Pressable accessibilityRole="button"
      onPress={() => onPlay({courseId:scorecardRoundCourseId(course),courseName:course.name,teeName:tee.name+' · '+tee.group,holes:tee.holes})}
      style={{minHeight:48,padding:spacing.md,borderRadius:8,backgroundColor:colors.forest}}>
      <Text style={{...typography.action,color:colors.surface}}>Play this tee</Text>
    </Pressable>}
    {showHoleList && tee.holes.map(hole => <Text key={hole.number} style={{ color: colors.ink }}>
      Hole {hole.number} · Par {hole.par} · {hole.yards} yd
    </Text>)}
  </View>;
}
