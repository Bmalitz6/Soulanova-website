import type { DailyInspirationQuote } from './dailyInspirationQuotesCore';

export type ReminderCategory = 'strength' | 'soulwalk' | 'meditation' | 'motivation' | 'achievements' | 'breakfast' | 'lunch' | 'dinner';
export type TimedReminder = { enabled: boolean; time: string; days: number[] };
export type ReminderPreferences = {
  version: 1;
  strength: TimedReminder;
  soulwalk: TimedReminder;
  meditation: TimedReminder;
  motivation: TimedReminder;
  achievements: { enabled: boolean };
  breakfast: TimedReminder;
  lunch: TimedReminder;
  dinner: TimedReminder;
  quietHours: { enabled: boolean; start: string; end: string };
};
export type MealEntryForReminder = { day?: unknown; meal?: unknown };
export type ReminderCandidate = { id: string; category: ReminderCategory; title: string; body: string; destination: 'strength' | 'walk' | 'meditation' | 'fuel'; meal?: 'Breakfast' | 'Lunch' | 'Dinner'; date: Date; dateKey: string; motivationQuoteId?: string };

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const timed = (time: string, days = EVERY_DAY): TimedReminder => ({ enabled: false, time, days });

export const DEFAULT_REMINDER_PREFERENCES: ReminderPreferences = {
  version: 1,
  strength: timed('18:00'),
  soulwalk: timed('08:00'),
  meditation: timed('21:00'),
  motivation: timed('09:00'),
  achievements: { enabled: false },
  breakfast: timed('08:30'),
  lunch: timed('13:00'),
  dinner: timed('19:00'),
  quietHours: { enabled: false, start: '22:00', end: '07:00' },
};

export const REMINDER_CATEGORIES: ReminderCategory[] = ['strength', 'soulwalk', 'meditation', 'motivation', 'achievements', 'breakfast', 'lunch', 'dinner'];
export const MAX_REMINDERS_PER_LOCAL_DAY = 5;
export const REMINDER_SCHEDULE_HORIZON_DAYS = 7;

export function reminderPreferencesStorageKey(memberId: string): string {
  return `soulanova-notification-reminders-v1:${memberId}`;
}

export function shouldRequestReminderPermission(enabled: boolean, permissionGranted: boolean): boolean {
  return enabled && !permissionGranted;
}

export function isOwnedReminderPayload(payload: unknown, memberId?: string): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const data = payload as Record<string, unknown>;
  return data.soulanovaReminder === true && (!memberId || data.memberId === memberId);
}

export function ownedReminderIdentifiers<T extends { identifier: string; content: { data?: unknown } }>(requests: T[], memberId?: string): string[] {
  return requests.filter(request => isOwnedReminderPayload(request.content.data, memberId)).map(request => request.identifier);
}

export function hasOwnedReminderEvent(items: { content: { data?: unknown } }[], memberId: string, reminderId: string): boolean {
  return items.some(item => {
    const data = item.content.data;
    return isOwnedReminderPayload(data, memberId) && (data as Record<string, unknown>).reminderId === reminderId;
  });
}

export function isValidReminderTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function normalizeReminderPreferences(value: unknown): ReminderPreferences {
  const defaults = DEFAULT_REMINDER_PREFERENCES;
  if (!value || typeof value !== 'object') return JSON.parse(JSON.stringify(defaults)) as ReminderPreferences;
  const input = value as Partial<ReminderPreferences>;
  const normalizeTimed = (candidate: unknown, fallback: TimedReminder): TimedReminder => {
    const item = candidate && typeof candidate === 'object' ? candidate as Partial<TimedReminder> : {};
    const days = Array.isArray(item.days) ? [...new Set(item.days.filter(day => Number.isInteger(day) && day >= 0 && day <= 6))] : fallback.days;
    return { enabled: item.enabled === true, time: typeof item.time === 'string' && isValidReminderTime(item.time) ? item.time : fallback.time, days };
  };
  const quiet = input.quietHours && typeof input.quietHours === 'object' ? input.quietHours : defaults.quietHours;
  return {
    version: 1,
    strength: normalizeTimed(input.strength, defaults.strength),
    soulwalk: normalizeTimed(input.soulwalk, defaults.soulwalk),
    meditation: normalizeTimed(input.meditation, defaults.meditation),
    motivation: normalizeTimed(input.motivation, defaults.motivation),
    achievements: { enabled: input.achievements?.enabled === true },
    breakfast: normalizeTimed(input.breakfast, defaults.breakfast),
    lunch: normalizeTimed(input.lunch, defaults.lunch),
    dinner: normalizeTimed(input.dinner, defaults.dinner),
    quietHours: {
      enabled: quiet.enabled === true,
      start: typeof quiet.start === 'string' && isValidReminderTime(quiet.start) ? quiet.start : defaults.quietHours.start,
      end: typeof quiet.end === 'string' && isValidReminderTime(quiet.end) ? quiet.end : defaults.quietHours.end,
    },
  };
}

export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function isMealLoggedForLocalDay(entries: MealEntryForReminder[], dateKey: string, meal: string): boolean {
  const normalizedMeal = meal.trim().toLocaleLowerCase();
  return entries.some(entry => entry.day === dateKey && typeof entry.meal === 'string' && entry.meal.trim().toLocaleLowerCase() === normalizedMeal);
}

function timeParts(value: string): [number, number] {
  const [hour, minute] = value.split(':').map(Number);
  return [hour, minute];
}

export function applyQuietHours(date: Date, quietHours: ReminderPreferences['quietHours']): Date {
  const output = new Date(date);
  if (!quietHours.enabled) return output;
  const [startHour, startMinute] = timeParts(quietHours.start);
  const [endHour, endMinute] = timeParts(quietHours.end);
  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  const at = output.getHours() * 60 + output.getMinutes();
  const inside = start === end || (start < end ? at >= start && at < end : at >= start || at < end);
  if (!inside) return output;
  const crossesMidnight = start > end && at >= start;
  if (start === end || crossesMidnight) output.setDate(output.getDate() + 1);
  output.setHours(endHour, endMinute, 0, 0);
  return output;
}

type TimedDefinition = { category: ReminderCategory; label: string; destination: ReminderCandidate['destination']; meal?: ReminderCandidate['meal']; body: string; priority: number };
const DEFINITIONS: TimedDefinition[] = [
  { category: 'breakfast', label: 'Breakfast', destination: 'fuel', meal: 'Breakfast', body: 'Whenever it feels right, SoulFuel is ready for your breakfast notes.', priority: 0 },
  { category: 'lunch', label: 'Lunch', destination: 'fuel', meal: 'Lunch', body: 'Take a moment for lunch, if it works for you. Log it in SoulFuel.', priority: 0 },
  { category: 'dinner', label: 'Dinner', destination: 'fuel', meal: 'Dinner', body: 'A gentle dinner reminder from SoulFuel, whenever you’re ready.', priority: 0 },
  { category: 'strength', label: 'SoulStrength', destination: 'strength', body: 'A little movement can fit your day. Your SoulStrength plan is here when you are.', priority: 1 },
  { category: 'soulwalk', label: 'SoulWalk', destination: 'walk', body: 'Ready for a refreshing walk? SoulWalk is here whenever it suits you.', priority: 1 },
  { category: 'meditation', label: 'Meditation', destination: 'meditation', body: 'Take a quiet moment with a meditation session, whenever you’re ready.', priority: 1 },
  { category: 'motivation', label: 'Soulanova', destination: 'strength', body: 'Small moments of care add up. Choose what feels good for you today.', priority: 2 },
];

export function buildReminderCandidates(
  preferencesInput: ReminderPreferences | unknown,
  now = new Date(),
  mealEntries: MealEntryForReminder[] = [],
  horizonDays = REMINDER_SCHEDULE_HORIZON_DAYS,
  motivationQuotes: Readonly<Record<string, DailyInspirationQuote>> = {},
): ReminderCandidate[] {
  const preferences = normalizeReminderPreferences(preferencesInput);
  const candidates: ReminderCandidate[] = [];
  for (let offset = 0; offset < horizonDays; offset += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const weekday = day.getDay();
    const dateKey = localDateKey(day);
    for (const definition of DEFINITIONS) {
      const setting = preferences[definition.category] as TimedReminder;
      if (!setting.enabled || !setting.days.includes(weekday)) continue;
      if (definition.meal && isMealLoggedForLocalDay(mealEntries, dateKey, definition.meal)) continue;
      const [hour, minute] = timeParts(setting.time);
      const at = new Date(day);
      at.setHours(hour, minute, 0, 0);
      const scheduled = applyQuietHours(at, preferences.quietHours);
      if (scheduled <= now) continue;
      const scheduledKey = localDateKey(scheduled);
      const motivationQuote = definition.category === 'motivation' ? motivationQuotes[scheduledKey] : undefined;
      candidates.push({
        id: `soul-reminder:${definition.category}:${dateKey}`,
        category: definition.category,
        title: definition.meal ? `${definition.label} with SoulFuel` : definition.category === 'motivation' ? 'A moment for you' : definition.category === 'strength' ? 'SoulStrength' : definition.category === 'soulwalk' ? 'SoulWalk' : 'Meditation',
        body: definition.category === 'motivation' ? (motivationQuote?.text ?? '') : definition.body,
        destination: definition.destination,
        ...(motivationQuote ? { motivationQuoteId: motivationQuote.id } : {}),
        ...(definition.meal ? { meal: definition.meal } : {}),
        date: scheduled,
        dateKey: scheduledKey,
      });
    }
  }
  candidates.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || (DEFINITIONS.find(x => x.category === a.category)?.priority ?? 9) - (DEFINITIONS.find(x => x.category === b.category)?.priority ?? 9) || a.date.getTime() - b.date.getTime());
  const perDay = new Map<string, number>();
  const capped = candidates.filter(item => {
    const count = perDay.get(item.dateKey) ?? 0;
    if (count >= MAX_REMINDERS_PER_LOCAL_DAY) return false;
    perDay.set(item.dateKey, count + 1);
    return true;
  });
  return capped.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function getReminderRoute(candidate: Pick<ReminderCandidate, 'destination' | 'meal'>): { screen: string; meal?: 'Breakfast' | 'Lunch' | 'Dinner' } {
  return candidate.destination === 'fuel' ? { screen: 'fuel', meal: candidate.meal ?? 'Lunch' } : { screen: candidate.destination };
}
