import type {ImageSourcePropType} from 'react-native';
import {supabase} from '../../supabase';
import {identityName} from '../canonical/src/data/courseIdentity';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {golfbertFacilityLayouts, golfbertFacilitySearchName, golfbertNamedLayout, matchingGolfbertCourses,
  readGolfbertPreviewHole, searchGolfbertCourses} from '../satellite/golfbertPreview';
import type {MappedHolePreview} from '../satellite/GolfbertHoleThumbnail';
import {findReviewedHoleThumbnails, type ScorecardIdentity} from '../satellite/reviewedHoleThumbnails';
import {scorecardQueries} from '../satellite/scorecardQueries';
import type {OwnerExportLayout} from '../satellite/ownerExportLayout';
import {readDirectoryOsmCourseLayout} from '../satellite/osmHoleLayouts';

type FavoriteCourseArtwork =
  | {kind:'reviewed'; image:ImageSourcePropType; attribution:string}
  | {kind:'golfbert'; preview:MappedHolePreview}
  | {kind:'osm'; layout:OwnerExportLayout};

export type FavoriteArtworkLoader = (course:DiscoveryCourse, signal:AbortSignal) => Promise<FavoriteCourseArtwork | null>;

export async function readFavoriteCourseArtwork(
  course:DiscoveryCourse, memberId:string, sessionCurrent:()=>boolean, signal:AbortSignal,
): Promise<FavoriteCourseArtwork | null> {
  const client = supabase;
  if (!client || signal.aborted || !sessionCurrent()) return null;
  const session = await client.auth.getSession();
  const stillCurrent = () => !signal.aborted && sessionCurrent();
  if (session.error || session.data.session?.user.is_anonymous || session.data.session?.user.id !== memberId || !stillCurrent()) return null;

  const load = async (): Promise<FavoriteCourseArtwork | null> => {
    for (const body of scorecardQueries(course)) {
      if (!stillCurrent()) return null;
      const result = await client.functions.invoke<{scorecard:ScorecardIdentity | null}>('soulgolf-scorecard', {
        body, signal, timeout: 6_000,
      });
      if (result.error?.context?.status === 401 || result.error?.context?.status === 403) return null;
      if (result.error) break;
      const reviewed = findReviewedHoleThumbnails(result.data?.scorecard ?? undefined);
      const image = reviewed?.images[1];
      if (image && reviewed) return {kind:'reviewed', image, attribution:reviewed.attribution};
      if (result.data?.scorecard) break;
    }

    const named = golfbertNamedLayout(course.name);
    const initialQuery = named?.facility ?? course.name;
    const queries = new Set([initialQuery, golfbertFacilitySearchName(initialQuery), course.name]);
    for (const query of queries) {
      if (!stillCurrent()) return null;
      if (query.length < 3) continue;
      const rows = await searchGolfbertCourses(query, signal).catch(() => null);
      if (!rows) break;
      const exact = matchingGolfbertCourses(course, rows);
      const matches = exact.length || !named ? exact : golfbertFacilityLayouts({...course, name:named.facility}, rows)
        .filter(row => identityName(golfbertNamedLayout(row.label)?.name ?? '') === identityName(named.name));
      if (matches.length > 1) break;
      if (matches.length === 1) {
        const preview = await readGolfbertPreviewHole('golfbert-preview-'+matches[0].id, 1, undefined, course.name, signal)
          .catch(() => null);
        if (preview) return {kind:'golfbert', preview};
        break;
      }
    }

    const layout = stillCurrent() ? await readDirectoryOsmCourseLayout(course).catch(() => null) : null;
    return layout?.paths.has(1) ? {kind:'osm', layout} : null;
  };

  const artwork = await load();
  if (!artwork || !stillCurrent()) return null;
  const latest = await client.auth.getSession();
  return !latest.error && latest.data.session?.user.id === memberId && stillCurrent() ? artwork : null;
}
