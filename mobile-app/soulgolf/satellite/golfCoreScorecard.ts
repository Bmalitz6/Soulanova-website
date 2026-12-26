import {useEffect, useMemo, useState} from 'react';
import {supabase, supabaseProjectUrl} from '../../supabase';
import {golfCoreAttribution, validGolfCoreSourceURL} from '../golfCoreCredit';
import {hostedNationalCourseEnabled} from './hostedNationalCourse';
import {validNationalCourseTees, type NationalCoursePack, type NationalCourseScorecard} from './nationalCoursePack';

export const golfCoreScorecardSchema = 'soulgolf-golfcore-scorecard-v1';
export type GolfCoreScorecard = Omit<NationalCourseScorecard, 'provider'> & {provider: 'GolfCore'};
export type AppScorecard = NationalCourseScorecard | GolfCoreScorecard;
const endpoint = 'https://rhkaerduobytsmezllpe.supabase.co/functions/v1/soulgolf-golfcore-beta';

export function decodeGolfCoreScorecard(value: unknown, identity: NationalCoursePack['identity']): GolfCoreScorecard | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const card = value as Record<string, unknown>;
  if (card.schema !== golfCoreScorecardSchema || card.provider !== 'GolfCore' ||
      card.id !== identity.publicCourseId || card.courseId !== identity.courseId ||
      card.physicalHoles !== identity.physicalHoles || !validGolfCoreSourceURL(card.sourceURL) ||
      !validNationalCourseTees(card.tees, identity.physicalHoles)) return null;
  return {id: identity.publicCourseId, provider: 'GolfCore', sourceURL: card.sourceURL,
    attribution: golfCoreAttribution, documentDate: null, tees: card.tees};
}

export function useGolfCoreScorecard(pack: NationalCoursePack | null, memberId?: string) {
  const client = supabase;
  const identity = pack?.identity;
  const enabled = process.env.EXPO_PUBLIC_SOULGOLF_GOLFCORE_TESTFLIGHT === 'true' &&
    hostedNationalCourseEnabled() && supabaseProjectUrl === 'https://dscbavbnlubfmfhudqwy.supabase.co' &&
    pack?.scorecardStatus === 'missing';
  const request = useMemo(() => enabled && client && identity && memberId ? {memberId, identity, client} : null,
    [enabled, client, identity, memberId]);
  const [result, setResult] = useState<{request: NonNullable<typeof request>; card: GolfCoreScorecard | null}>();
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      setResult({request, card: null});
    }, 4500);
    void (async () => {
      const active = await request.client.auth.getSession();
      if (controller.signal.aborted) return null;
      const session = active.data.session;
      if (active.error || session?.user.id !== request.memberId || session.user.is_anonymous || !session.access_token) return null;
      const response = await fetch(endpoint, {
        method: 'POST', redirect: 'error',
        headers: {Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json'},
        body: JSON.stringify({courseId: request.identity.publicCourseId}), signal: controller.signal,
      });
      if (!response.ok || controller.signal.aborted) return null;
      const raw = await response.text();
      if (raw.length > 128_000) return null;
      const current = await request.client.auth.getSession();
      if (current.error || current.data.session?.user.id !== request.memberId) return null;
      return decodeGolfCoreScorecard(JSON.parse(raw), request.identity);
    })().catch(() => null).then(card => {
      clearTimeout(timer);
      if (!controller.signal.aborted) setResult({request, card});
    });
    return () => { clearTimeout(timer); controller.abort(); };
  }, [request]);
  return {golfCoreScorecard: request && result?.request === request ? result.card : null,
    golfCorePending: !!request && result?.request !== request};
}
