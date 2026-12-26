import {useEffect, useState} from 'react';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {AppScorecard} from '../satellite/golfCoreScorecard';
import {austriaBetaEnabled, isAustriaBetaCourse, readAustriaScorecard} from './austriaBeta';

export function useAustriaScorecard(course: DiscoveryCourse | undefined, memberId?: string) {
  const selected = austriaBetaEnabled() && isAustriaBetaCourse(course) && memberId ? course : undefined;
  const [result, setResult] = useState<{course: DiscoveryCourse; memberId: string; card: AppScorecard | null}>();
  useEffect(() => {
    if (!selected || !memberId) return;
    const controller = new AbortController();
    void readAustriaScorecard(selected, memberId, controller.signal).catch(() => null).then(card => {
      if (!controller.signal.aborted) setResult({course: selected, memberId, card});
    });
    return () => controller.abort();
  }, [selected, memberId]);

  const matches = !!selected && result?.course === selected && result.memberId === memberId;
  return {regionalScorecard: matches ? result.card : null, regionalPending: !!selected && !matches};
}
