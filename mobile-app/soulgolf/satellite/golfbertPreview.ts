import { identityName } from '../canonical/src/data/courseIdentity';
import { normalizeUSStateCode } from '../canonical/src/data/courseDirectory';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import { supabase } from '../../supabase';
import type { LocalCourseCard } from '../fieldRound';
import type { MapPoint } from './model';

export const golfbertPreviewCourses = [
  { id: 13491, label: 'Blue Hill · Pines/Woodland', tees: ['White'] },
  { id: 13422, label: 'Stony Ford', tees: ['White'] },
  { id: 14267, label: "Scott's Corners", tees: ['Black', 'Blue'] },
] as const;

export function golfbertPreviewCourse(courseId: string | number) {
  const match = typeof courseId === 'string' ? /^golfbert-preview-([1-9][0-9]{0,9})$/.exec(courseId) : null;
  if (!match || Number(match[1]) > 2147483647) return;
  const id = Number(match[1]);
  return { id, label: golfbertPreviewCourses.find(course => course.id === id)?.label };
}

async function readPreview<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  if (!supabase) throw new Error('Golfbert preview is unavailable.');
  const { data, error } = await supabase.functions.invoke<T>('soulgolf-golfbert-preview', {
    body, signal,
  });
  if (error || !data) throw new Error('Golfbert preview is unavailable for this account.');
  return data;
}

export async function readGolfbertPreviewCard(courseId: number, teeName?: string) {
  const card = await readPreview<LocalCourseCard & { holes: readonly { number: number; strokeIndex?: number }[] }>({ courseId, teeName });
  if (teeName && card.teeName !== teeName) throw new Error('The selected tee is unavailable.');
  return card;
}

export type GolfbertSearchCourse = { id: number; label: string; city: string; state: string; zip: string };

export async function searchGolfbertCourses(name: string, signal?: AbortSignal) {
  const result = await readPreview<{ courses: GolfbertSearchCourse[] }>({ action: 'search', name }, signal);
  return result.courses;
}

export function matchingGolfbertCourses(course: DiscoveryCourse, candidates: GolfbertSearchCourse[]) {
  const name = (text: string) => text.toLowerCase().replace(/['’]/g, '')
    .match(/[a-z0-9]+/g)?.filter(word => word !== 'the').sort().join(' ') ?? '';
  const state = normalizeUSStateCode(course.state);
  const city = identityName(course.city);
  if (!state || !city || !name(course.name)) return [];
  const zip = course.zip ?? course.course?.postalCode;
  return candidates.filter(row => name(course.name) === name(row.label) &&
    city === identityName(row.city) && state === normalizeUSStateCode(row.state) &&
    (!zip || !row.zip || zip.slice(0, 5) === row.zip.slice(0, 5)));
}

export function matchGolfbertCourse(course: DiscoveryCourse, candidates: GolfbertSearchCourse[]) {
  const matches = matchingGolfbertCourses(course, candidates);
  return matches.length === 1 ? matches[0] : undefined;
}

export async function readGolfbertTeeCards(courseId: number, signal?: AbortSignal) {
  const result = await readPreview<{ courseId: string; cards: LocalCourseCard[] }>({ action: 'tees', courseId }, signal);
  if (result.courseId !== `golfbert-preview-${courseId}`) throw new Error('Course identity changed.');
  return result.cards.filter(card => card.courseId === result.courseId);
}

const fills = { Green: '#64C85077', Fairway: '#A2D67B55', Sand: '#F5D389A0' };
export async function readGolfbertPreviewHole(courseId: string | number, hole: number, teeName: string, courseName: string) {
  const course = golfbertPreviewCourse(courseId);
  if (!course) throw new Error('Golfbert course is unavailable.');
  const { tee, green, surfaces, teeName: deliveredTee } = await readPreview<{
    teeName: string;
    tee: MapPoint;
    green: MapPoint;
    surfaces: { kind: keyof typeof fills | 'Water'; points: MapPoint[] }[];
  }>({ courseId: course.id, teeName, hole });
  if (deliveredTee !== teeName) throw new Error('The selected tee is unavailable.');
  return {
    label: `${course.label ?? courseName} · Hole ${hole}`,
    tee,
    green,
    slope: undefined,
    strokeIndex: undefined,
    polygons: surfaces.flatMap(({ kind, points }, index) =>
      kind === 'Water' ? [] : [{ key: kind + index, points, fill: fills[kind] }]),
  };
}
