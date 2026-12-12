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
  if (!ownerFieldTestEnabled || courseId !== riverbendGolfbertCourseId) return null;
  const map = sample().maps[String(hole) as keyof ReturnType<typeof sample>['maps']];
  if (!map) return null;
  const { tee, green, surfaces } = map;
  return {
    label: 'Riverbend · Hole ' + hole,
    strokeIndex: sample().holes.find(card => card.number === hole)?.strokeIndex,
    // Published men's slope for the 6,328-yard White layout used by the sandbox.
    // https://greenskeeper.org/washington/Seattle_Tacoma_Bremerton/riverbend_golf_complex_18_washington/scorecard.cfm
    slope: 120,
    tee,
    green,
    polygons: surfaces.flatMap(({ kind, points }, index) => surfaceFill[kind] ? [{
      key: kind + index,
      points: points.map(([latitude, longitude]) => ({ latitude, longitude })),
      fill: surfaceFill[kind],
    }] : []),
  };
}

const surfaceFill: Readonly<Partial<Record<string, string>>> = {
  Green: '#64C85077',
  Fairway: '#A2D67B55',
  Sand: '#F5D389A0',
};
