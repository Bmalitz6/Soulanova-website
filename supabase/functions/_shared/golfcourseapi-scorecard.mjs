// Server-side scorecard lookup. Provider credentials stay in the request header.
const origin = 'https://api.golfcourseapi.com';
const normalize = value => typeof value === 'string'
  ? value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\s*\/\s*/g, '/')
  : '';
const countryName = value => normalize(value).replace(/^(united states(?: of america)?|usa)$/, 'us');
const clubName = value => normalize(value).replace(/['’]/g, '');
const layoutName = (value, club) => {
  const name = clubName(value);
  const facility = clubName(club);
  const atFacility = ' at ' + facility;
  const qualifiedPrefix = facility + ' ';
  const shortName = facility && name.endsWith(atFacility) ? name.slice(0, -atFacility.length)
    : facility && name.startsWith(qualifiedPrefix) ? name.slice(qualifiedPrefix.length) : name;
  return shortName.replace(/^\(([^()]+)\)$/, '$1').replace(/(?: |\/)course$/, '')
    .replace(/\bwoodlands\b/g, 'woodland');
};
const locality = value => normalize(value).replace(/\s+township$/, '').replace(/[\s.'’]/g, '');
const identity = (club, layout, city, region, country) =>
  [clubName(club), layoutName(layout, club), locality(city), normalize(region), countryName(country)];
const providerId = /^[a-z0-9]{8}$/i;

/** @param {{ apiKey: string, fetcher?: typeof fetch }} options */
export function createGolfCourseScorecardLookup({ apiKey, fetcher = fetch }) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || /\s/.test(apiKey.trim())) {
    throw Error('GOLFCOURSEAPI_CREDENTIALS_INVALID');
  }

  async function get(path, signal) {
    const response = await fetcher(origin + path, {
      headers: { Authorization: 'Bearer ' + apiKey.trim(), Accept: 'application/json' },
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw Error('GOLFCOURSEAPI_REQUEST_FAILED');
    return response.json();
  }

  return async function lookup({ clubName, layout, city, region, country }, signal = AbortSignal.timeout(10000)) {
    const expected = identity(clubName, layout, city, region, country);
    if (expected.some(value => !value)) return null;
    const matches = row => {
      const location = row?.location;
      return identity(row?.club_name, row?.course_name, location?.city, location?.state, location?.country)
        .every((value, index) => value === expected[index]);
    };
    const search = await get('/v1/search?' + new URLSearchParams({ search_query: clubName }), signal);
    const candidates = Array.isArray(search?.courses) ? search.courses.filter(matches) : [];
    if (candidates.length !== 1 || !providerId.test(candidates[0].id)) return null;

    const id = candidates[0].id;
    const { course } = await get('/v1/courses/' + id, signal);
    if (course?.id !== id || !matches(course)) return null;

    const tees = Object.entries(course.tees ?? {}).flatMap(([group, cards]) =>
      Array.isArray(cards) ? cards.flatMap(tee => {
        const holes = tee?.holes;
        if (!normalize(tee?.tee_name) || ![9, 18].includes(tee.number_of_holes) ||
            !Array.isArray(holes) || holes.length !== tee.number_of_holes ||
            holes.some(hole => !Number.isInteger(hole?.par) || hole.par < 3 || hole.par > 6 ||
              !Number.isInteger(hole?.yardage) || hole.yardage <= 0)) return [];
        return [{
          group, name: tee.tee_name,
          courseRating: Number.isFinite(tee.course_rating) ? tee.course_rating : null,
          slopeRating: Number.isFinite(tee.slope_rating) ? tee.slope_rating : null,
          holes: holes.map((hole, index) => ({
            number: index + 1, par: hole.par, yards: hole.yardage,
            handicap: Number.isInteger(hole.handicap) ? hole.handicap : null,
          })),
        }];
      }) : []
    );
    const { latitude, longitude } = course.location ?? {};
    const location = Number.isFinite(latitude) && Math.abs(latitude) <= 85 &&
      Number.isFinite(longitude) && Math.abs(longitude) <= 180 ? { latitude, longitude } : undefined;
    return tees.length ? {
      provider: 'GolfCourseAPI', id, clubName: course.club_name, layout: course.course_name, tees,
      ...(location ? { location } : {}),
    } : null;
  };
}
