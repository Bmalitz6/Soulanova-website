import { teeKey } from '../data/courseFacts.ts';
import type { Course, Round } from './types.ts';
export function holeNumbers(course: Course, count?: 9 | 18): number[] {
  const available = course.holeCount === 9 || (course.holeCount === undefined && course.holes.length === 9 && course.holes.every(h => h.number <= 9)) ? 9 : 18;
  return Array.from({ length: count === 9 ? 9 : available }, (_, i) => i + 1);
}
export function adjacentHole(course: Course, hole: number, step: -1 | 1, count?: 9 | 18): number {
  const numbers = holeNumbers(course, count), index = numbers.indexOf(hole);
  return index < 0 ? numbers[0] : numbers[Math.max(0, Math.min(numbers.length - 1, index + step))];
}
export function holeFacts(course: Course, hole: number, tee: string) {
  const h = course.holes.find(h => h.number === hole);
  const matching=Object.entries(h?.teeYardages??{}).filter(([name])=>teeKey(name)===teeKey(tee));
  const yards=matching.length===1&&!course.ambiguousTeeNames?.includes(teeKey(tee))&&course.tees.filter(t=>teeKey(t.name)===teeKey(tee)).length<=1?matching[0][1]:undefined;
  return { par: h?.par, strokeIndex: h?.strokeIndex, yardage: Number.isFinite(yards) && yards! > 0 ? yards : undefined };
}
export function roundMatchesCourse(round: Round | null, course: Course): round is Round {
  return !!round && round.courseId === course.id && round.demo === course.demo;
}
