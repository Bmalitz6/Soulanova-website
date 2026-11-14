import type { Coordinate, Course } from '../domain/types.ts';
import { distanceMeters, validCoordinate } from '../domain/golf.ts';
export const identityName = (name: string) => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const stateName = (value: string) => ({ newyork: 'ny', newjersey: 'nj', connecticut: 'ct', pennsylvania: 'pa', massachusetts: 'ma' }[identityName(value)] ?? identityName(value).replace(/^us/, ''));
export function mergeCourseSelection(search: Course, detail: Course): Course {
  if (search.id !== detail.id || identityName(search.name) !== identityName(detail.name)) throw new Error('Course detail identity does not match the selected search result. Please search again.');
  if (search.state && detail.state && stateName(search.state) !== stateName(detail.state)) throw new Error('Course detail state conflicts with the selected course. No location was substituted.');
  if (search.location && detail.location && distanceMeters(search.location, detail.location) > 5000) throw new Error('Course search and detail coordinates conflict. No location was silently chosen.');
  return { ...detail, city: detail.city || search.city, state: detail.state || search.state, address: detail.address || search.address, postalCode: detail.postalCode || search.postalCode, website: detail.website || search.website, phone: detail.phone || search.phone, location: detail.location ?? search.location, locationSource: detail.location ? detail.locationSource : search.locationSource, osmRef: detail.osmRef ?? search.osmRef, discoveryOrigin: search.discoveryOrigin, holeCount: detail.holeCount ?? search.holeCount };
}
// Reviewed licensed course-location evidence, never a green/hole coordinate or anonymous ZIP centroid.
export const CASPERKILL_LOCATION = { latitude: 41.6496454727, longitude: -73.9174133627 };
export const CASPERKILL_SOURCE = 'https://courses.opengolfapi.org/courses/ny/casperkill-golf-club';
const OTTERKILL_NAMES = new Set(['otterkillgolfcountryclub', 'otterkillgolfandcountryclub', 'otterkillcountryclub', 'thecountryclubatotterkill']);
export function reviewedOtterkill(course: Course): boolean {
  return !course.demo && OTTERKILL_NAMES.has(identityName(course.name)) && stateName(course.state) === 'ny' && (!course.postalCode || course.postalCode.slice(0, 5) === '10916') && (['campbellhall', 'townofhamptonburgh', 'hamptonburgh'].includes(identityName(course.city)) || course.postalCode?.slice(0, 5) === '10916');
}
export function courseNameMatches(course: Course, name: string, ref?: Course['osmRef']): boolean {
  if (identityName(course.name) === identityName(name)) return true;
  // A reviewed alias is scoped to the corroborated OSM identity and locality, never a fuzzy/proximity guess.
  return reviewedOtterkill(course) && OTTERKILL_NAMES.has(identityName(name)) && ref?.type === 'way' && ref.id === 296970960;
}
export function reviewedCourseLocation(course: Course): Course | null {
  if (reviewedOtterkill(course)) {
    if (course.osmRef && (course.osmRef.type !== 'way' || course.osmRef.id !== 296970960)) throw new Error('Otterkill provider identity conflicts with the reviewed OSM course identity. No match was assumed.');
    // Resolve course location from that live OSM object if absent. No unverified coordinates are embedded.
    return { ...course, osmRef: { type: 'way', id: 296970960 } };
  }
  if (course.demo || identityName(course.name) !== 'casperkillgolfclub') return null;
  const state = stateName(course.state);
  if (state && state !== 'ny') return null;
  if (course.postalCode && course.postalCode.slice(0, 5) !== '12601') return null;
  if (course.discoveryOrigin && validCoordinate(course.discoveryOrigin) && distanceMeters(course.discoveryOrigin, CASPERKILL_LOCATION) > 50000) return null;
  if (course.location && validCoordinate(course.location) && distanceMeters(course.location, CASPERKILL_LOCATION) > 5000) throw new Error('Casperkill location conflicts with reviewed Poughkeepsie evidence. Check course identity.');
  const locality = identityName(course.city).includes('poughkeepsie') && state === 'ny';
  const address = !!course.address && /golf\s+club\s+l(?:ane|n)\b/i.test(course.address) && (state === 'ny' || course.postalCode?.startsWith('12601'));
  const postcode = course.postalCode?.slice(0, 5) === '12601' && state === 'ny';
  if (!locality && !address && !postcode) return null;
  return { ...course, location: course.location ?? CASPERKILL_LOCATION, locationSource: course.location ? course.locationSource ?? 'OpenGolfAPI course record' : `Reviewed OpenGolfAPI course-location link · ${CASPERKILL_SOURCE}`, osmRef: course.osmRef ?? { type: 'way', id: 31191667 } };
}
export type LocationCandidate = { name: string; location: Coordinate; osmRef: NonNullable<Course['osmRef']>; city: string; state: string; postalCode: string; address: string; website: string };
function websiteHost(value: string): string { try { return new URL(value.includes('://') ? value : `https://${value}`).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } }
export function chooseCourseCandidate(course: Course, candidates: LocationCandidate[]): LocationCandidate {
  const matches = candidates.filter(candidate => {
    if (!['node', 'way', 'relation'].includes(candidate.osmRef.type) || !Number.isSafeInteger(candidate.osmRef.id) || candidate.osmRef.id <= 0) return false;
    if (!courseNameMatches(course, candidate.name, candidate.osmRef) || !validCoordinate(candidate.location)) return false;
    if (course.osmRef && (candidate.osmRef.type !== course.osmRef.type || candidate.osmRef.id !== course.osmRef.id)) return false;
    if (course.state && candidate.state && stateName(course.state) !== stateName(candidate.state)) return false;
    if (course.postalCode && candidate.postalCode && course.postalCode.slice(0, 5) !== candidate.postalCode.slice(0, 5)) return false;
    if (course.location && distanceMeters(course.location, candidate.location) > 3000) return false;
    if (course.discoveryOrigin && distanceMeters(course.discoveryOrigin, candidate.location) > 40234) return false;
    const website = course.website && candidate.website && websiteHost(course.website) === websiteHost(candidate.website);
    const address = course.address && candidate.address && identityName(course.address) === identityName(candidate.address);
    const postcode = course.postalCode && candidate.postalCode && course.postalCode.slice(0, 5) === candidate.postalCode.slice(0, 5);
    const locality = course.city && candidate.city && identityName(course.city) === identityName(candidate.city) && course.state && candidate.state && stateName(course.state) === stateName(candidate.state);
    return !!(course.osmRef || course.location || website || address || postcode || locality);
  });
  if (matches.length !== 1) throw new Error(matches.length ? 'Ambiguous course-name matches. No course was selected automatically.' : 'No course match could be verified by name and location/address. No coordinates were invented.');
  return matches[0];
}
