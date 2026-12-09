import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from '../fieldRound';
import { ownerFieldTestEnabled } from '../ownerFieldTest';

export const riverbendGolfbertCourseId = 'golfbert-sandbox-4803';

const sample = () => require('./riverbendGolfbertSandbox.json') as typeof import('./riverbendGolfbertSandbox.json');

export function riverbendGolfbertCard(memberId: string | undefined): LocalCourseCard | undefined {
  if (!ownerFieldTestEnabled || !memberId || memberId !== process.env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID) return;
  return {
    courseId: riverbendGolfbertCourseId,
    courseName: 'Riverbend Golf Complex',
    teeName: 'White',
    holes: sample().holes,
  };
}

export function isRiverbendSandboxCourse(course: Pick<DiscoveryCourse,'name'|'city'|'state'>): boolean {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return normalize(course.city) === 'kent' &&
    ['wa', 'washington'].includes(normalize(course.state)) &&
    ['riverbend 18 hole golf course', 'eighteen hole at riverbend golf complex'].includes(normalize(course.name));
}

export function riverbendGolfbertAerial(courseId: string | number, hole: number) {
  if (!ownerFieldTestEnabled || courseId !== riverbendGolfbertCourseId || (hole !== 1 && hole !== 10)) return null;
  const { tee, green, surfaces } = sample().maps[hole];
  return {
    label: 'Riverbend · Hole ' + hole,
    tee,
    green,
    polygons: surfaces.map(({ kind, points }, index) => ({
      key: kind + index,
      points: points.map(([latitude, longitude]) => ({ latitude, longitude })),
      fill: surfaceFill[kind] ?? '#DCE4D559',
    })),
  };
}

const surfaceFill: Readonly<Record<string, string>> = {
  Green: '#64C85077',
  Fairway: '#A2D67B55',
  Sand: '#F5D389A0',
  Woods: '#41764A69',
  Stone: '#D4D0CA88',
};
