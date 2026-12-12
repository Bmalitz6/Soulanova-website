import type { Club, Coordinate, Fix, Hole, Round, Score, Target, Unit } from './types.ts';
import { isPutter } from './bag.ts';
export function validCoordinate(p: unknown): p is Coordinate {
  if (!p || typeof p !== 'object') return false;
  const v = p as Coordinate;
  return Number.isFinite(v.latitude) && Math.abs(v.latitude) <= 90 && Number.isFinite(v.longitude) && Math.abs(v.longitude) <= 180;
}
export function distanceMeters(a: Coordinate, b: Coordinate): number {
  if (!validCoordinate(a) || !validCoordinate(b)) throw new Error('Invalid coordinates');
  const rad = (v: number) => v * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude), dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(Math.min(1, h)), Math.sqrt(Math.max(0, 1 - h)));
}
export const inUnit = (meters: number, unit: Unit) => unit === 'yd' ? meters / 0.9144 : meters;
export function fixIssue(fix: Fix | null, now = Date.now()): string | null {
  if (!Number.isFinite(now)) return 'GPS clock is invalid. Waiting for a valid device time.';
  if (!fix) return 'Start GPS to get a fresh location.';
  if (!validCoordinate(fix)) return 'Invalid GPS coordinates. Waiting for a new fix.';
  if (fix.mocked) return 'Simulated GPS detected. Distances withheld.';
  if (!Number.isFinite(fix.timestamp) || now - fix.timestamp > 15000 || fix.timestamp > now + 2000) return 'GPS location is stale. Waiting for a fresh fix.';
  if (fix.accuracy === null || !Number.isFinite(fix.accuracy) || fix.accuracy < 0 || fix.accuracy > 20) return 'GPS accuracy is too low. Move into open sky; distances withheld above ±20 m.';
  return null;
}
export function targetReliable(t?: Target): t is Target {
  return !!t && validCoordinate(t) && t.verified === true && !!t.source && !!t.license && Number.isFinite(t.accuracyM) && t.accuracyM >= 0 && t.accuracyM <= 10;
}
export function rangeTo(fix: Fix | null, target: Target | undefined, now = Date.now()): number | null {
  if (fixIssue(fix, now) || !fix || !targetReliable(target)) return null;
  const distance = distanceMeters(fix, target);
  return distance <= 2000 ? distance : null; // Wrong course/hole protection; never a course centroid.
}
export function holeRanges(fix: Fix | null, hole?: Hole, now = Date.now()) {
  return { front: rangeTo(fix, hole?.targets?.front, now), center: rangeTo(fix, hole?.targets?.center, now), back: rangeTo(fix, hole?.targets?.back, now) };
}
export function recommend(clubs: Club[], targetYards: number) {
  if (!Number.isFinite(targetYards) || targetYards <= 0) return null;
  const available = clubs.filter((c): c is Club & { carryYards: number } => !isPutter(c) && !!c.name.trim() && c.carryYards !== null && Number.isFinite(c.carryYards) && c.carryYards > 0 && c.carryYards <= 400);
  if (!available.length) return null;
  const club = [...available].sort((a, b) => Math.abs(a.carryYards - targetYards) - Math.abs(b.carryYards - targetYards) || a.carryYards - b.carryYards)[0];
  return { club, difference: club.carryYards - targetYards, beyondBag: targetYards > Math.max(...available.map(c => c.carryYards)) };
}
export function scoreIssue(score: Score): string | null {
  if (![undefined, null, 'yes', 'no'].includes(score.gir)) return 'GIR must be recorded as yes, no or unrecorded.';
  if (score.strokes !== null && (!Number.isInteger(score.strokes) || score.strokes < 1 || score.strokes > 30)) return 'Strokes must be 1–30.';
  if (score.putts !== null && (!Number.isInteger(score.putts) || score.putts < 0 || score.putts > 15)) return 'Putts must be 0–15.';
  if (score.putts !== null && (score.strokes === null || score.putts > score.strokes)) return 'Putts cannot exceed strokes.';
  return null;
}
export function roundSummary(scores: Score[]) {
  const played = scores.filter(s => s.strokes !== null && !scoreIssue(s));
  return { played: played.length, strokes: played.reduce((a, s) => a + s.strokes!, 0), putts: played.every(s => s.putts !== null) && played.length ? played.reduce((a, s) => a + s.putts!, 0) : null,
    relative: played.length && played.every(s => Number.isInteger(s.par) && s.par! >= 3 && s.par! <= 6) ? played.reduce((a, s) => a + s.strokes! - s.par!, 0) : null };
}
export function completeRound(round: Round, now = new Date()): Round {
  if (![9, 18].includes(round.scores.length) || new Set(round.scores.map(s => s.hole)).size !== round.scores.length || round.scores.some(s => !Number.isInteger(s.hole) || s.hole < 1 || s.hole > round.scores.length || s.strokes === null || scoreIssue(s))) throw new Error('Enter valid strokes on every hole before saving.');
  return { ...round, completedAt: now.toISOString() };
}
