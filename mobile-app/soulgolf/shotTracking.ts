import { STANDARD_CLUBS } from './canonical/src/domain/bag';
import { distanceMeters, fixIssue } from './canonical/src/domain/golf';
import type { Club, Fix } from './canonical/src/domain/types';
import { newCourseRequestId } from './completeCourse/memberCourseDiscovery';

export type ShotClub = Pick<Club, 'id' | 'name'>;
export type ShotRecord = {
  id: string;
  roundId: string;
  hole: number;
  club: ShotClub;
  device: 'phone' | 'watch';
  recordedAt: number;
  distanceYards?: number;
  distanceSource?: 'gps' | 'simulator-total' | 'simulator-carry';
  accuracyYards?: number;
  measuredSpeedMph?: number;
  estimatedSpeedMph?: number;
  wristRate?: number;
};
export type ShotStart = {
  id: string;
  roundId: string;
  hole: number;
  club: ShotClub;
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
  wristRate?: number;
  estimatedSpeedMph?: number;
};
export type ShotLog = {
  schemaVersion: 1;
  memberScope: string;
  revision: number;
  records: ShotRecord[];
  pending: ShotStart[];
};
export type ShotLocation = Pick<ShotStart, 'latitude' | 'longitude' | 'accuracy' | 'timestamp'>;
export const shotTrackingEnabled = (channel = process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL) =>
  channel === 'v2-internal-testflight' || channel === 'v2-external-testflight';

export const defaultShotClubs: readonly ShotClub[] = STANDARD_CLUBS.map(([id, name]) => ({ id, name }));
export function shotClubs(bag: readonly Club[] = []): ShotClub[] {
  return (bag.length ? bag : defaultShotClubs).map(({ id, name }) => ({ id, name }));
}

export function startGpsShot(roundId: string, hole: number, club: ShotClub, fix: Fix, now = Date.now()): ShotStart {
  const issue = fixIssue(fix, now);
  if (issue || fix.accuracy === null) throw Error(issue ?? 'GPS accuracy is unavailable.');
  return { id: newCourseRequestId(), roundId, hole, club, latitude: fix.latitude,
    longitude: fix.longitude, accuracy: fix.accuracy, timestamp: Math.round(fix.timestamp) };
}

export function finishGpsShot(start: ShotStart, fix: Fix, measuredSpeedMph?: number, now = Date.now()): ShotRecord {
  const issue = fixIssue(fix, now);
  if (issue || fix.accuracy === null) throw Error(issue ?? 'GPS accuracy is unavailable.');
  if (fix.timestamp <= start.timestamp) throw Error('Wait for a fresh GPS fix at your ball.');
  if (fix.timestamp - start.timestamp > 2 * 60 * 60 * 1000) throw Error('This shot started over two hours ago. Discard it and mark a new shot.');
  const distanceYards = Math.round(distanceMeters(start, fix) / 0.9144 * 10) / 10;
  const accuracyYards = Math.ceil((start.accuracy + fix.accuracy) / 0.9144);
  if (distanceYards <= Math.max(accuracyYards, 0.1)) {
    throw Error('The points are too close for the current GPS accuracy. Retry at the ball.');
  }
  if (distanceYards > 800) throw Error('This distance is outside the shot tracking range. Check the marked location.');
  return { id: start.id, roundId: start.roundId, hole: start.hole, club: start.club, device: 'phone',
    recordedAt: now, distanceYards, distanceSource: 'gps', accuracyYards,
    ...(measuredSpeedMph === undefined ? {} : { measuredSpeedMph }) };
}

export function simulatorShot(roundId: string, hole: number, club: ShotClub,
  distanceSource: 'simulator-total' | 'simulator-carry', distanceYards: number | undefined,
  measuredSpeedMph: number | undefined, now = Date.now()): ShotRecord {
  if (distanceYards === undefined && measuredSpeedMph === undefined) throw Error('Enter a distance, club speed, or both.');
  if (distanceYards !== undefined && (!Number.isFinite(distanceYards) || distanceYards < 0.1 || distanceYards > 800)) {
    throw Error('Enter a simulator distance between 0.1 and 800 yards.');
  }
  if (measuredSpeedMph !== undefined && (!Number.isFinite(measuredSpeedMph) || measuredSpeedMph < 1 || measuredSpeedMph > 200)) {
    throw Error('Enter a recorded club speed between 1 and 200 mph.');
  }
  return { id: newCourseRequestId(), roundId, hole, club, device: 'phone', recordedAt: now,
    ...(distanceYards === undefined ? {} : { distanceYards, distanceSource }),
    ...(measuredSpeedMph === undefined ? {} : { measuredSpeedMph }) };
}

export function parseShotValue(value: string, label: string, min: number, max: number): number | undefined {
  const text = value.trim();
  if (!text) return undefined;
  if (!/^\d+(?:\.\d{1,2})?$/.test(text) || Number(text) < min || Number(text) > max) {
    throw Error(`Enter ${label} between ${min} and ${max}.`);
  }
  return Number(text);
}

export function completeTrackedShot(log: ShotLog, record: ShotRecord): ShotLog {
  if (log.records.some(value => value.id === record.id)) return log;
  return { ...log, records: [...log.records, record],
    pending: log.pending.filter(value => value.id !== record.id) };
}

type ShotMetric = { count: number; average: number | null };
type ClubStats = {
  club: ShotClub;
  gps: ShotMetric;
  simulatorTotal: ShotMetric;
  simulatorCarry: ShotMetric;
  measuredSpeed: ShotMetric;
  estimatedSpeed: ShotMetric;
  calibrationSamples: number;
};
export function clubShotStatistics(records: readonly ShotRecord[]): ClubStats[] {
  const byClub = new Map<string, ShotRecord[]>();
  for (const record of records) {
    const prior = byClub.get(record.club.id) ?? [];
    prior.push(record);
    byClub.set(record.club.id, prior);
  }
  const metric = (values: (number | undefined)[]): ShotMetric => {
    const numbers = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    return { count: numbers.length,
      average: numbers.length ? Math.round(numbers.reduce((total, value) => total + value, 0) / numbers.length * 10) / 10 : null };
  };
  return [...byClub.values()].map(shots => ({
    club: shots.at(-1)!.club,
    gps: metric(shots.filter(row => row.distanceSource === 'gps').map(row => row.distanceYards)),
    simulatorTotal: metric(shots.filter(row => row.distanceSource === 'simulator-total').map(row => row.distanceYards)),
    simulatorCarry: metric(shots.filter(row => row.distanceSource === 'simulator-carry').map(row => row.distanceYards)),
    measuredSpeed: metric(shots.map(row => row.measuredSpeedMph)),
    estimatedSpeed: metric(shots.map(row => row.estimatedSpeedMph)),
    calibrationSamples: shots.filter(row => row.wristRate !== undefined && row.measuredSpeedMph !== undefined).length,
  })).sort((a, b) => a.club.name.localeCompare(b.club.name, undefined, { numeric: true }));
}

export function shotDescription(record: ShotRecord): string {
  const values: string[] = [];
  if (record.distanceYards !== undefined) {
    const source = record.distanceSource === 'gps' ? 'GPS' : record.distanceSource === 'simulator-carry' ? 'carry' : 'simulator total';
    values.push(`${Math.round(record.distanceYards)} yd ${source}${record.accuracyYards === undefined ? '' : ` (±${record.accuracyYards} yd)`}`);
  }
  if (record.measuredSpeedMph !== undefined) values.push(`${record.measuredSpeedMph} mph recorded`);
  if (record.estimatedSpeedMph !== undefined) values.push(`${record.estimatedSpeedMph} mph experimental estimate`);
  if (record.wristRate !== undefined && record.measuredSpeedMph === undefined && record.estimatedSpeedMph === undefined) {
    values.push('Watch swing sample recorded');
  }
  return values.join(' · ');
}
