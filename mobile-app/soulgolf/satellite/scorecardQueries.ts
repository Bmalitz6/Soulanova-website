import {coursePairName} from '../canonical/src/data/coursePairName';
import {normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {courseLayoutName} from '../memberCourses/courseSearchGroups';

export function scorecardQueries(course: DiscoveryCourse) {
  const city = course.city.trim() || course.course?.city.trim();
  const region = course.state.trim() || course.course?.state.trim();
  const country = (course.countryCode ?? course.course?.countryCode ??
    course.discoveryCountryCode ?? (region && normalizeUSStateCode(region) ? 'US' : ''))?.trim().toUpperCase();
  if (!city || !region || country !== 'US') return [];

  const named = courseLayoutName(course.name);
  const pair = coursePairName(course.name);
  const pairClubNames = pair ? [...new Set([pair.facility,
    pair.facility.replace(/ Golf Club$/i, ' Country Club')])] : [];
  const identities = pair
    ? [...pairClubNames.flatMap(clubName => [pair.names.join('/'), pair.names.join(' ')].map(layout => ({clubName, layout}))),
      {clubName:course.name, layout:course.name}]
    : [{clubName:named?.facility ?? course.name, layout:named?.names.join('/') ?? course.name}];
  const localities = [...new Set([city, course.booking?.city, ...(course.booking?.searchLocalities ?? [])]
    .filter((value): value is string => !!value))];
  return identities.flatMap(identity => localities.map(locality => ({...identity, city:locality, region, country})));
}
