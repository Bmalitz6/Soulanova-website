import { supabase } from '../../supabase';
import type { LocalCourseCard } from '../fieldRound';
import type { MapPoint } from './model';

export const golfbertPreviewCourses = [
  { id: 13491, label: 'Blue Hill · Pines/Woodland', tees: ['White'] },
  { id: 13422, label: 'Stony Ford', tees: ['White'] },
  { id: 14267, label: "Scott's Corners", tees: ['Black', 'Blue'] },
] as const;

export function golfbertPreviewCourse(courseId: string | number) {
  return golfbertPreviewCourses.find(course => courseId === `golfbert-preview-${course.id}`);
}

async function readPreview<T>(courseId: number, teeName?: string, hole?: number): Promise<T> {
  if (!supabase) throw new Error('Golfbert preview is unavailable.');
  const { data, error } = await supabase.functions.invoke<T>('soulgolf-golfbert-preview', {
    body: { courseId, teeName, hole },
  });
  if (error || !data) throw new Error('Golfbert preview is unavailable for this account.');
  return data;
}

export async function readGolfbertPreviewCard(courseId: number, teeName?: string) {
  const card = await readPreview<LocalCourseCard & { holes: readonly { number: number; strokeIndex?: number }[] }>(courseId, teeName);
  if (teeName && card.teeName !== teeName) throw new Error('The selected tee is unavailable.');
  return card;
}

const fills = { Green: '#64C85077', Fairway: '#A2D67B55', Sand: '#F5D389A0' };
export async function readGolfbertPreviewHole(courseId: string | number, hole: number, teeName: string) {
  const course = golfbertPreviewCourse(courseId);
  if (!course) throw new Error('Golfbert course is unavailable.');
  const { tee, green, surfaces, teeName: deliveredTee } = await readPreview<{
    teeName: string;
    tee: MapPoint;
    green: MapPoint;
    surfaces: { kind: keyof typeof fills | 'Water'; points: MapPoint[] }[];
  }>(course.id, teeName, hole);
  if (deliveredTee !== teeName) throw new Error('The selected tee is unavailable.');
  return {
    label: `${course.label} · Hole ${hole}`,
    tee,
    green,
    slope: undefined,
    strokeIndex: undefined,
    polygons: surfaces.flatMap(({ kind, points }, index) =>
      kind === 'Water' ? [] : [{ key: kind + index, points, fill: fills[kind] }]),
  };
}
