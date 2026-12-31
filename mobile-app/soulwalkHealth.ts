import * as Health from '@appeeky/expo-healthkit';
import {Platform} from 'react-native';
import {METERS_PER_MILE, type HeartReading, type WorkoutInterval} from './soulwalkActivityMetrics';

export const activityHealthSource = Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect';
const healthTypes = [Health.QuantityType.stepCount, Health.QuantityType.distanceWalkingRunning,
  Health.QuantityType.heartRate, Health.QuantityType.vo2Max];
const VO2_UNIT = 'mL/kg/min';

export type ActivityHealth = {
  steps: number | null;
  miles: number | null;
  heartRate: HeartReading[];
  vo2Max: {value: number; at: number} | null;
};

export async function authorizeActivityHealth() {
  if (!Health.isAvailable()) throw new Error(`${activityHealthSource} is unavailable on this device.`);
  const supported = new Set(Health.getSupportedTypes());
  await Health.requestAuthorization({toRead: healthTypes.filter(type => supported.has(type)), toShare: []});
}

export async function readStepTotal(from: Date, to: Date, authorize = false) {
  if (!Health.isAvailable()) throw new Error(`${activityHealthSource} is unavailable on this device.`);
  const type = Health.QuantityType.stepCount;
  if (authorize) await Health.requestAuthorization({toRead: [type], toShare: []});
  const {sum} = await Health.queryStatistics({type, unit: Health.Unit.count, from, to, options: Health.StatisticsOption.cumulativeSum});
  return typeof sum === 'number' && Number.isFinite(sum) && sum >= 0 ? Math.round(sum) : null;
}

export async function readActivityHealth(intervals: readonly WorkoutInterval[]): Promise<ActivityHealth> {
  const result: ActivityHealth = {steps: null, miles: null, heartRate: [], vo2Max: null};
  const supported = new Set(Health.getSupportedTypes());
  for (const span of intervals) {
    if (span.end <= span.start) continue;
    const from = new Date(span.start), to = new Date(span.end);
    const distance = Health.QuantityType.distanceWalkingRunning;
    const heartRate = Health.QuantityType.heartRate;
    const [steps, miles, heart] = await Promise.allSettled([
      readStepTotal(from, to),
      supported.has(distance) ? Health.queryStatistics({type: distance, unit: Health.Unit.meter, from, to, options: Health.StatisticsOption.cumulativeSum}) : null,
      supported.has(heartRate) ? Health.queryQuantitySamples({type: heartRate, from, to, unit: Health.Unit.countPerMinute, limit: 5000}) : [],
    ]);
    if (steps.status === 'fulfilled' && steps.value !== null) result.steps = (result.steps ?? 0) + steps.value;
    if (miles.status === 'fulfilled' && typeof miles.value?.sum === 'number' && Number.isFinite(miles.value.sum)) {
      result.miles = (result.miles ?? 0) + miles.value.sum / METERS_PER_MILE;
    }
    if (heart.status === 'fulfilled') {
      for (const sample of heart.value) {
        const at = sample.startDate.getTime();
        if (at >= span.start && at < span.end && Number.isFinite(sample.value) && sample.value > 0) {
          result.heartRate.push({at, bpm: sample.value});
        }
      }
    }
  }
  const vo2Max = Health.QuantityType.vo2Max;
  if (supported.has(vo2Max)) {
    const newest = (await Health.queryQuantitySamples({type: vo2Max, unit: VO2_UNIT, limit: 1, ascending: false}).catch(()=>[]))[0];
    if (newest && Number.isFinite(newest.value) && newest.value > 0) result.vo2Max = {value: newest.value, at: newest.startDate.getTime()};
  }
  return result;
}
