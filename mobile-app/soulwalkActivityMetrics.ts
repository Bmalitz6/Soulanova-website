export const METERS_PER_MILE = 1609.344;

export type SoulWalkActivity = 'outdoor-walk' | 'outdoor-run' | 'indoor-run';
export type WorkoutInterval = {start: number; end: number};
export type RouteCoordinate = {latitude: number; longitude: number};
export type GpsFix = RouteCoordinate & {timestamp: number; accuracy: number | null; altitude: number | null; altitudeAccuracy: number | null};
export type MileSplit = {miles: number; seconds: number};
type SplitProgress = {meters: number; seconds: number; splits: MileSplit[]; splitBoundarySeconds: number};

export type SoulWalkRoute = SplitProgress & {
  legs: RouteCoordinate[][];
  lastFix: GpsFix | null;
  elevationGainMeters: number | null;
  elevationAnchor: number | null;
};

export const emptySplits = (): SplitProgress => ({meters: 0, seconds: 0, splits: [], splitBoundarySeconds: 0});
export const emptyRoute = (): SoulWalkRoute => ({...emptySplits(), legs: [], lastFix: null, elevationGainMeters: null, elevationAnchor: null});

export function workoutLabel(activity: SoulWalkActivity) {
  return activity === 'outdoor-walk' ? 'Outdoor Walk' : activity === 'outdoor-run' ? 'Outdoor Run' : 'Indoor Run';
}

export function isSoulWalkActivity(value: unknown): value is SoulWalkActivity {
  return value === 'outdoor-walk' || value === 'outdoor-run' || value === 'indoor-run';
}

// Interpolate the exact mile boundary between measurements, including devices
// whose cumulative distance updates are less frequent than the timer.
export function addSplitProgress(track: SplitProgress, meters: number, seconds: number): SplitProgress {
  if (!Number.isFinite(meters) || !Number.isFinite(seconds) || meters < track.meters || seconds < track.seconds) return track;
  let splits = track.splits;
  let splitBoundarySeconds = track.splitBoundarySeconds;
  for (let boundary = (splits.length + 1) * METERS_PER_MILE; boundary <= meters; boundary += METERS_PER_MILE) {
    const fraction = (boundary - track.meters) / (meters - track.meters);
    const crossedAt = track.seconds + fraction * (seconds - track.seconds);
    splits = [...splits, {miles: 1, seconds: crossedAt - splitBoundarySeconds}];
    splitBoundarySeconds = crossedAt;
  }
  return {meters, seconds, splits, splitBoundarySeconds};
}

export function completedSplits(track: SplitProgress, includePartial: boolean): MileSplit[] {
  const partialMiles = track.meters / METERS_PER_MILE - track.splits.length;
  return includePartial && partialMiles >= 0.01
    ? [...track.splits, {miles: partialMiles, seconds: track.seconds - track.splitBoundarySeconds}]
    : track.splits;
}

const radians = (degrees: number) => degrees * Math.PI / 180;
export function routeDistanceMeters(a: RouteCoordinate, b: RouteCoordinate) {
  const delta = Math.sin(radians(b.latitude - a.latitude) / 2) ** 2
    + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, delta)));
}

export function appendRouteFixes(track: SoulWalkRoute, fixes: readonly GpsFix[], activeSince = 0): SoulWalkRoute {
  const next = {...track, legs: track.legs.map(leg => [...leg])};
  for (const fix of fixes) {
    if (!Number.isFinite(fix.timestamp) || fix.timestamp <= 0 || fix.timestamp < activeSince
      || !Number.isFinite(fix.latitude) || Math.abs(fix.latitude) > 90
      || !Number.isFinite(fix.longitude) || Math.abs(fix.longitude) > 180 || fix.accuracy === null
      || !Number.isFinite(fix.accuracy) || fix.accuracy < 0 || fix.accuracy > 50) continue;

    const previous = next.lastFix;
    const elapsed = previous ? (fix.timestamp - previous.timestamp) / 1000 : 0;
    if (previous && elapsed <= 0) continue;
    const meters = previous ? routeDistanceMeters(previous, fix) : 0;
    const newLeg = !previous || elapsed > 120;
    if (!newLeg && meters / elapsed > 12) continue;
    if (!newLeg && meters < 3) continue;

    const point = {latitude: fix.latitude, longitude: fix.longitude};
    if (newLeg) {
      next.legs.push([point]);
      next.elevationAnchor = null;
    } else {
      Object.assign(next, addSplitProgress(next, next.meters + meters, next.seconds + elapsed));
      next.legs[next.legs.length - 1].push(point);
    }
    next.lastFix = fix;

    const altitude = fix.altitude;
    if (altitude !== null && Number.isFinite(altitude) && (fix.altitudeAccuracy === null || fix.altitudeAccuracy <= 20)) {
      if (next.elevationAnchor === null) next.elevationAnchor = altitude;
      else if (Math.abs(altitude - next.elevationAnchor) >= 4) {
        next.elevationGainMeters = (next.elevationGainMeters ?? 0) + Math.max(0, altitude - next.elevationAnchor);
        next.elevationAnchor = altitude;
      } else next.elevationGainMeters ??= 0;
    }
  }
  // Keep the whole workout visible while bounding point count during long sessions.
  if (next.legs.reduce((count, leg) => count + leg.length, 0) > 5000) {
    next.legs = next.legs.map(leg => leg.filter((_, index) => index % 2 === 0 || index === leg.length - 1));
  }
  return next;
}

export type HeartReading = {at: number; bpm: number};

export function heartRateSummary(readings: readonly HeartReading[], intervals: readonly WorkoutInterval[], maxBpm: number | null) {
  const unique = new Map(readings.filter(({bpm, at}) => Number.isFinite(at) && Number.isFinite(bpm) && bpm > 0).map(sample => [sample.at, sample]));
  const ordered = [...unique.values()].sort((a, b) => a.at - b.at);
  const zoneSeconds = [0, 0, 0, 0, 0];
  let totalBpm = 0;
  let sampleCount = 0;
  let maxHeartRate: number | null = null;
  for (const {start, end} of intervals) {
    const samples = ordered.filter(sample => sample.at >= start && sample.at < end);
    for (let index = 0; index < samples.length; index++) {
      const {at, bpm} = samples[index];
      sampleCount++;
      totalBpm += bpm;
      maxHeartRate = Math.max(maxHeartRate ?? bpm, bpm);
      if (maxBpm !== null && maxBpm > 0 && samples[index + 1]) {
        const gap = (samples[index + 1].at - at) / 1000;
        if (gap <= 30) {
          const zone = [0.60, 0.70, 0.80, 0.90].filter(limit => bpm >= maxBpm * limit).length;
          zoneSeconds[zone] += gap;
        }
      }
    }
  }
  return {averageBpm: sampleCount ? Math.round(totalBpm / sampleCount) : null, maxHeartRate, zoneSeconds};
}
