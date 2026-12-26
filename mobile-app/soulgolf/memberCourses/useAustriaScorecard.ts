import {useEffect, useState} from 'react';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {austriaBetaEnabled, isAustriaBetaCourse, readAustriaCourse} from './austriaBeta';

export function useAustriaScorecard(course: DiscoveryCourse | undefined, memberId?: string) {
  const selected = austriaBetaEnabled() && isAustriaBetaCourse(course) && memberId ? course : undefined;
  const [result, setResult] = useState<Awaited<ReturnType<typeof readAustriaCourse>> & {course: DiscoveryCourse; memberId: string}>();
  useEffect(() => {
    if (!selected || !memberId) return;
    const controller = new AbortController();
    void readAustriaCourse(selected, memberId, controller.signal).catch(() => ({card: null, layout: null})).then(data => {
      if (!controller.signal.aborted) setResult({course: selected, memberId, ...data});
    });
    return () => controller.abort();
  }, [selected, memberId]);

  const matches = !!selected && result?.course === selected && result.memberId === memberId;
  const layout = matches ? result.layout : null;
  const expiresAt = layout?.expiresAt;
  useEffect(() => {
    if (!expiresAt || !result || !matches) return;
    const timer = setTimeout(() => {
      setResult(current => current === result ? {...current, layout: null} : current);
    }, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAt, matches, result]);
  return {regionalScorecard: matches ? result.card : null, regionalLayout: layout,
    regionalPending: !!selected && !matches};
}
