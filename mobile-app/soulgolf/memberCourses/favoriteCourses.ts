import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import { bookingLinks } from '../canonical/src/data/teeTimes/bookingLinks';

export const FAVORITE_COURSE_LIMIT = 20;

export type FavoriteCourse = Pick<DiscoveryCourse, 'key' | 'name' | 'city' | 'state' | 'zip' | 'countryCode' | 'source'> & {
  bookingKey?: string;
  publicId?: string;
};

const validPublicId = (value: unknown): value is string =>
  typeof value === 'string' && /^[-A-Za-z0-9_:]{1,150}$/.test(value);

export function favoriteCourse(course: DiscoveryCourse, publicId?: string): FavoriteCourse {
  return {
    key: course.key,
    name: course.name,
    city: course.city,
    state: course.state,
    zip: course.zip ?? course.course?.postalCode,
    countryCode: course.countryCode ?? course.course?.countryCode ?? course.discoveryCountryCode,
    source: course.source,
    bookingKey: course.booking?.key,
    publicId: validPublicId(publicId) ? publicId : undefined,
  };
}

export function discoveryCourseForFavorite(favorite: FavoriteCourse): DiscoveryCourse {
  const { key, name, city, state, zip, countryCode, source, bookingKey, publicId } = favorite;
  return {
    key, name, city, state, zip, countryCode, source,
    booking: bookingLinks.find(link => link.key === bookingKey),
    // This ID is a lookup hint. The normal gateway verifies cache identity or
    // resolves fresh signed discovery before acquiring any course data.
    course: source === 'course-api' && validPublicId(publicId)
      ? { id: publicId, name, city, state, postalCode: zip, countryCode,
          source: 'STRACKA-free-discovery', demo: false, holes: [], tees: [] }
      : undefined,
  };
}

export function readFavoriteCourses(raw: string | null): FavoriteCourse[] {
  const saved: unknown = JSON.parse(raw ?? '[]');
  if (!Array.isArray(saved)) throw new Error('Invalid favorites.');
  const byKey = new Map<string, FavoriteCourse>();
  for (const row of saved) {
    if (!row || typeof row.key !== 'string' || !row.key || byKey.has(row.key) ||
        typeof row.name !== 'string' || !row.name.trim() || typeof row.city !== 'string' ||
        typeof row.state !== 'string' || !['course-api', 'verified-directory'].includes(row.source)) continue;
    const optional = (value: unknown) => typeof value === 'string' ? value : undefined;
    const { key, name, city, state, source } = row;
    byKey.set(key, { key, name, city, state, source, zip: optional(row.zip), countryCode: optional(row.countryCode),
      bookingKey: optional(row.bookingKey), publicId: validPublicId(row.publicId) ? row.publicId : undefined });
    if (byKey.size === FAVORITE_COURSE_LIMIT) break;
  }
  return [...byKey.values()];
}

export function toggleFavoriteCourse(favorites: FavoriteCourse[], course: FavoriteCourse) {
  if (favorites.some(item => item.key === course.key)) return favorites.filter(item => item.key !== course.key);
  if (favorites.length >= FAVORITE_COURSE_LIMIT) return null;
  return [...favorites, course];
}
