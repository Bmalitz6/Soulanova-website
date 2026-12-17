import type {ImageSourcePropType} from 'react-native';
import {supabase} from '../../supabase';
import {identityName} from '../canonical/src/data/courseIdentity';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {Coordinate} from '../canonical/src/domain/types';
import {validCoordinate} from '../canonical/src/domain/golf';
import type {SatelliteCamera} from '../satellite/model';
import {golfbertFacilityLayouts, golfbertFacilitySearchName, golfbertNamedLayout, matchingGolfbertCourses,
  readGolfbertPreviewHole, searchGolfbertCourses} from '../satellite/golfbertPreview';
import type {MappedHolePreview} from '../satellite/GolfbertHoleThumbnail';
import {findReviewedHoleThumbnails, type ScorecardIdentity} from '../satellite/reviewedHoleThumbnails';
import {scorecardQueries} from '../satellite/scorecardQueries';
import type {OwnerExportLayout} from '../satellite/ownerExportLayout';
import {readDirectoryOsmCourseLayout} from '../satellite/osmHoleLayouts';

type FavoriteCourseArtwork =
  | {kind:'reviewed'; hole:number; image:ImageSourcePropType; attribution:string}
  | {kind:'golfbert'; preview:MappedHolePreview}
  | {kind:'osm'; hole:number; layout:OwnerExportLayout}
  | {kind:'satellite'; camera:SatelliteCamera};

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
    let location:Coordinate|undefined;
    for (const body of scorecardQueries(course)) {
      if (!stillCurrent()) return null;
      const result = await client.functions.invoke<{scorecard:(ScorecardIdentity & {location?:Coordinate}) | null}>('soulgolf-scorecard', {
        body, signal, timeout: 6_000,
      }).catch(() => null);
      if (!result || result.error) break;
      const scorecard = result.data?.scorecard;
      const reviewed = findReviewedHoleThumbnails(scorecard ?? undefined);
      const hole = reviewed && Object.keys(reviewed.images).map(Number).sort((a,b)=>a-b)[0];
      const image = hole && reviewed?.images[hole];
      if (image && reviewed && hole) return {kind:'reviewed', hole, image, attribution:reviewed.attribution};
      if (scorecard) {
        if (scorecard.location && validCoordinate(scorecard.location)) location=scorecard.location;
        break;
      }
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
        const match=matches[0];
        if (match.location && validCoordinate(match.location)) location=match.location;
        const preview = await readGolfbertPreviewHole('golfbert-preview-'+match.id, 1, undefined, course.name, signal)
          .catch(() => null);
        if (preview) return {kind:'golfbert', preview};
        break;
      }
    }

    const layout = stillCurrent() ? await readDirectoryOsmCourseLayout(course).catch(() => null) : null;
    const hole=layout?.holeNumbers.find(number=>layout.paths.has(number));
    if (layout && hole) return {kind:'osm', hole, layout};
    return location ? {kind:'satellite', camera:{center:location,zoom:15,heading:0,pitch:0,altitude:1000}} : null;
  };

  const artwork = await load();
  if (!artwork || !stillCurrent()) return null;
  const latest = await client.auth.getSession();
  return !latest.error && latest.data.session?.user.id === memberId && stillCurrent() ? artwork : null;
}
