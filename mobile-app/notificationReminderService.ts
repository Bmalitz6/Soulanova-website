import { applyQuietHours, buildReminderCandidates, DEFAULT_REMINDER_PREFERENCES, isMealLoggedForLocalDay, isOwnedReminderPayload, localDateKey, MAX_REMINDERS_PER_LOCAL_DAY, normalizeReminderPreferences, reminderPreferencesStorageKey, type MealEntryForReminder, type ReminderPreferences } from './notificationRemindersCore.ts';
import { assignDailyInspirationQuotes, validDailyInspirationRotation, type DailyInspirationRotation } from './dailyInspirationQuotesCore.ts';
import { soulFuelDiaryStorageKey } from './foodScoreDiary.ts';

export type ReminderRequest = { identifier: string; content: { title?: string | null; body?: string | null; data?: Record<string, unknown> } };
export type ReminderInput = { identifier: string; content: { title: string; body: string; sound: 'default'; data: Record<string, unknown> }; date: Date };
export type ReminderPorts = {
  storage: { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; removeItem(key: string): Promise<void> };
  pending(): Promise<ReminderRequest[]>;
  presented(): Promise<ReminderRequest[]>;
  cancel(identifier: string): Promise<void>;
  dismiss(identifier: string): Promise<void>;
  schedule(input: ReminderInput): Promise<string>;
  permission(): Promise<'granted' | 'denied' | 'undetermined'>;
};
type Reservation = { day: string; at: number; achievement: boolean };
type Ledger = Record<string, Reservation>;
const ledgerKey = (member: string) => `soulanova-reminder-delivery-ledger-v1:${member}`;
const milestoneKey = (member: string, event: string) => `soulanova-notification-milestone-v1:${member}:${event}`;
const activeKey = 'soulanova-notification-active-member-v1';
const inspirationRotationKey = (member: string) => `soulanova-daily-inspiration-rotation-v1:${member}`;

/** One queue covers cancellation, replanning and achievements across ALL members.
 * Identity changes invalidate old jobs synchronously, including native calls
 * already in flight. Persisted identity is bookkeeping, never authentication. */
export function createReminderService(port: ReminderPorts) {
  let activeMember: string | null = null;
  let initialized = false;
  let generation = 0;
  let queue = Promise.resolve();
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const result = queue.then(job);
    queue = result.then(() => undefined, () => undefined);
    return result;
  };
  const tokenFor = (member: string) => ({ member, generation });
  const valid = (token: ReturnType<typeof tokenFor>) => initialized && token.member === activeMember && token.generation === generation;
  const owned = (item: ReminderRequest, member?: string) => isOwnedReminderPayload(item.content.data, member);
  const reminderId = (item: ReminderRequest) => String(item.content.data?.reminderId ?? item.identifier);
  const identifier = (member: string, id: string) => `soulanova:${encodeURIComponent(member)}:${encodeURIComponent(id)}`;

  async function preferences(member: string): Promise<ReminderPreferences> {
    const raw = await port.storage.getItem(reminderPreferencesStorageKey(member));
    return normalizeReminderPreferences(raw ? JSON.parse(raw) : DEFAULT_REMINDER_PREFERENCES);
  }
  async function readLedger(member: string): Promise<Ledger> {
    const raw = await port.storage.getItem(ledgerKey(member));
    if (!raw) return {};
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Reminder delivery history is unreadable.');
    for (const item of Object.values(value)) {
      if (!item || typeof item !== 'object' || typeof item.day !== 'string' || !Number.isFinite(item.at) || typeof item.achievement !== 'boolean') throw new Error('Reminder delivery history is unreadable.');
    }
    return value as Ledger;
  }
  async function saveLedger(member: string, ledger: Ledger, now: Date) {
    const oldest = now.getTime() - 14 * 86400000;
    await port.storage.setItem(ledgerKey(member), JSON.stringify(Object.fromEntries(Object.entries(ledger).filter(([, item]) => item.at >= oldest))));
  }
  async function cancelUnlocked(member?: string, preserveMember?: string) {
    for (const request of await port.pending()) if (owned(request, member) && (preserveMember === undefined || request.content.data?.memberId !== preserveMember)) await port.cancel(request.identifier);
    for (const request of await port.presented()) if (owned(request, member) && (preserveMember === undefined || request.content.data?.memberId !== preserveMember)) await port.dismiss(request.identifier);
  }
  async function scheduleOwned(input: ReminderInput, token: ReturnType<typeof tokenFor>) {
    if (!valid(token)) return false;
    const id = await port.schedule(input);
    if (valid(token)) return true;
    // A sign-out can occur while the native scheduler is awaiting its result.
    await port.cancel(id);
    await port.dismiss(id);
    return false;
  }
  function addExisting(ledger: Ledger, requests: ReminderRequest[], now: Date) {
    for (const request of requests) {
      const data = request.content.data;
      if (typeof data?.localDate !== 'string') continue;
      const parsed = typeof data.scheduledAt === 'string' ? Date.parse(data.scheduledAt) : now.getTime();
      ledger[reminderId(request)] ??= { day: data.localDate, at: Number.isFinite(parsed) ? parsed : now.getTime(), achievement: data.category === 'achievements' };
    }
  }
  const countOnDay = (ledger: Ledger, day: string) => Object.values(ledger).filter(item => item.day === day).length;

  async function reconcileUnlocked(member: string, token: ReturnType<typeof tokenFor>, now: Date, suppliedMeals?: MealEntryForReminder[]) {
    if (!valid(token)) return 0;
    const prefs = await preferences(member);
    const ledger = await readLedger(member);
    const pending = (await port.pending()).filter(item => owned(item, member));
    const presented = (await port.presented()).filter(item => owned(item, member));
    if (!valid(token)) return 0;
    addExisting(ledger, [...pending, ...presented], now);
    // Keep delivered reservations after OS banners are dismissed, so refreshing
    // or editing preferences cannot reset the daily cap or repeat a delivery.
    for (const [id, entry] of Object.entries(ledger)) if (!entry.achievement && entry.at > now.getTime()) delete ledger[id];
    for (const item of pending) {
      if (item.content.data?.category === 'achievements' && prefs.achievements.enabled) continue;
      await port.cancel(item.identifier);
      if (!presented.some(other => reminderId(other) === reminderId(item))) delete ledger[reminderId(item)];
    }
    if ((await port.permission()) !== 'granted' || !valid(token)) {
      await cancelUnlocked(member);
      return 0;
    }
    let meals: MealEntryForReminder[] = [];
    let mealsReadable = true;
    try {
      if (suppliedMeals) meals = suppliedMeals;
      else {
        const raw = await port.storage.getItem(soulFuelDiaryStorageKey(member));
        const value: unknown = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(value)) throw new Error('Unreadable meal diary');
        meals = value;
      }
    } catch { mealsReadable = false; }
    if (!valid(token)) return 0;
    // Preference/time-zone changes must also adjust achievements already in the
    // OS scheduler; a foreground handler cannot silence background delivery.
    const seenAchievements = new Set<string>();
    const achievements = pending.filter(request => request.content.data?.category === 'achievements' && prefs.achievements.enabled)
      .sort((a, b) => Number(b.identifier === identifier(member, reminderId(b))) - Number(a.identifier === identifier(member, reminderId(a))));
    for (const item of achievements) {
      const id = reminderId(item), entry = ledger[id];
      if (seenAchievements.has(id)) { await port.cancel(item.identifier); continue; }
      seenAchievements.add(id);
      const allDayQuiet = prefs.quietHours.enabled && prefs.quietHours.start === prefs.quietHours.end;
      const date = applyQuietHours(new Date(Math.max(entry?.at ?? now.getTime(), now.getTime() + 1000)), prefs.quietHours);
      if (!allDayQuiet && entry?.at === date.getTime() && item.identifier === identifier(member, id)) continue;
      await port.cancel(item.identifier);
      delete ledger[id];
      const day = localDateKey(date);
      if (allDayQuiet || countOnDay(ledger, day) >= MAX_REMINDERS_PER_LOCAL_DAY || !valid(token)) continue;
      const data = { ...item.content.data, localDate: day, scheduledAt: date.toISOString() };
      if (await scheduleOwned({ identifier: identifier(member, id), content: { title: item.content.title ?? 'Soulanova', body: item.content.body ?? '', sound: 'default', data }, date }, token)) ledger[id] = { day, at: date.getTime(), achievement: true };
    }
    const today = localDateKey(now);
    for (const item of presented) {
      const data = item.content.data;
      const category = data?.category as keyof ReminderPreferences;
      const setting = prefs[category];
      const disabled = setting && typeof setting === 'object' && 'enabled' in setting && !setting.enabled;
      if (disabled || (mealsReadable && data?.localDate === today && typeof data.meal === 'string' && isMealLoggedForLocalDay(meals, today, data.meal))) await port.dismiss(item.identifier);
    }
    let scheduled = 0;
    const baseCandidates = prefs.quietHours.enabled && prefs.quietHours.start === prefs.quietHours.end ? [] : buildReminderCandidates(prefs, now, meals);
    const projectedByDay = new Map<string, number>();
    const toSchedule = baseCandidates.filter(candidate => {
      if ((candidate.meal && !mealsReadable) || ledger[candidate.id]) return false;
      const alreadyProjected = projectedByDay.get(candidate.dateKey) ?? 0;
      if (countOnDay(ledger, candidate.dateKey) + alreadyProjected >= MAX_REMINDERS_PER_LOCAL_DAY) return false;
      projectedByDay.set(candidate.dateKey, alreadyProjected + 1);
      return true;
    });
    const motivationDates = toSchedule.filter(candidate => candidate.category === 'motivation').map(candidate => candidate.dateKey);
    const quoteByDate: Record<string, import('./dailyInspirationQuotesCore').DailyInspirationQuote> = {};
    if (motivationDates.length) {
      const rawRotation = await port.storage.getItem(inspirationRotationKey(member));
      let previous: DailyInspirationRotation | null = null;
      let rotationReadable = !rawRotation;
      if (rawRotation) {
        try {
          const decoded: unknown = JSON.parse(rawRotation);
          if (validDailyInspirationRotation(decoded)) { previous = decoded; rotationReadable = true; }
        } catch { /* Keep the inspiration schedule fail-closed if its history is unreadable. */ }
      }
      if (rotationReadable) {
        const plan = assignDailyInspirationQuotes(previous, motivationDates, localDateKey(now));
        Object.assign(quoteByDate, plan.quotesByDate);
        // Persist assignments before scheduling. A repeated reconciliation or
        // an interrupted OS schedule reuses the same quote for each date.
        await port.storage.setItem(inspirationRotationKey(member), JSON.stringify(plan.state));
      }
    }
    const candidates = prefs.quietHours.enabled && prefs.quietHours.start === prefs.quietHours.end ? [] : buildReminderCandidates(prefs, now, meals, undefined, quoteByDate);
    for (const candidate of candidates) {
      if (!valid(token)) break;
      if (candidate.meal && !mealsReadable) continue;
      if (candidate.category === 'motivation' && !candidate.motivationQuoteId) continue;
      if (ledger[candidate.id] || countOnDay(ledger, candidate.dateKey) >= MAX_REMINDERS_PER_LOCAL_DAY) continue;
      const data = { soulanovaReminder: true, memberId: member, reminderId: candidate.id, category: candidate.category, destination: candidate.destination, meal: candidate.meal, ...(candidate.motivationQuoteId ? { motivationQuoteId: candidate.motivationQuoteId } : {}), localDate: candidate.dateKey, scheduledAt: candidate.date.toISOString() };
      if (!await scheduleOwned({ identifier: identifier(member, candidate.id), content: { title: candidate.title, body: candidate.body, sound: 'default', data }, date: candidate.date }, token)) break;
      ledger[candidate.id] = { day: candidate.dateKey, at: candidate.date.getTime(), achievement: false };
      await saveLedger(member, ledger, now);
      scheduled++;
    }
    await saveLedger(member, ledger, now);
    return scheduled;
  }

  function reconcileMemberReminders(member: string, now = new Date(), meals?: MealEntryForReminder[]) {
    const token = tokenFor(member);
    return enqueue(async () => {
      try { return await reconcileUnlocked(member, token, now, meals); }
      catch (error) { await cancelUnlocked(member); throw error; }
    });
  }
  function setActiveReminderMember(member: string | null, now = new Date()): Promise<void> {
    if (initialized && member === activeMember) return member ? reconcileMemberReminders(member, now).then(() => undefined) : enqueue(() => cancelUnlocked());
    initialized = true;
    activeMember = member;
    generation++;
    const token = member ? tokenFor(member) : null;
    return enqueue(async () => {
      // On cold start, keep this authenticated member's deferred achievements.
      // Other members and signed-out orphan schedules are always removed.
      await cancelUnlocked(undefined, token && valid(token) ? token.member : undefined);
      if (!token || !valid(token)) {
        if (activeMember === null) await port.storage.removeItem(activeKey);
        return;
      }
      await port.storage.setItem(activeKey, member!);
      await reconcileUnlocked(member!, token, now);
    });
  }
  function cancelMemberReminders(member: string) {
    if (member === activeMember) generation++;
    return enqueue(() => cancelUnlocked(member));
  }
  function cancelAllOwnedReminders() {
    generation++;
    return enqueue(() => cancelUnlocked());
  }
  function scheduleAchievementNotification(member: string, event: string, title: string, body: string, destination: 'strength' | 'walk' | 'meditation' = 'strength', now = new Date()) {
    const token = tokenFor(member);
    return enqueue(async () => {
      if (!event.trim() || !valid(token)) return false;
      const prefs = await preferences(member);
      if (!prefs.achievements.enabled || (prefs.quietHours.enabled && prefs.quietHours.start === prefs.quietHours.end)) return false;
      if (await port.storage.getItem(milestoneKey(member, event))) return false;
      if ((await port.permission()) !== 'granted') return false;
      const ledger = await readLedger(member);
      const existing = [...await port.pending(), ...await port.presented()].filter(item => owned(item, member));
      addExisting(ledger, existing, now);
      if (ledger[event] || existing.some(item => reminderId(item) === event)) return false;
      const date = applyQuietHours(new Date(now.getTime() + 1000), prefs.quietHours);
      const day = localDateKey(date);
      if (!valid(token) || countOnDay(ledger, day) >= MAX_REMINDERS_PER_LOCAL_DAY) return false;
      if (!await scheduleOwned({ identifier: identifier(member, event), content: { title, body, sound: 'default', data: { soulanovaReminder: true, memberId: member, reminderId: event, category: 'achievements', destination, localDate: day, scheduledAt: date.toISOString() } }, date }, token)) return false;
      ledger[event] = { day, at: date.getTime(), achievement: true };
      await saveLedger(member, ledger, now);
      await port.storage.setItem(milestoneKey(member, event), 'scheduled');
      return true;
    });
  }
  async function shouldPresent(data: unknown, now = new Date()) {
    if (!activeMember || !isOwnedReminderPayload(data, activeMember)) return false;
    const token = tokenFor(activeMember);
    try {
      const prefs = await preferences(token.member);
      const permission = await port.permission();
      const category = (data as Record<string, unknown>).category as keyof ReminderPreferences;
      const setting = prefs[category];
      return valid(token) && permission === 'granted' && !!setting && typeof setting === 'object' && 'enabled' in setting && setting.enabled === true && applyQuietHours(now, prefs.quietHours).getTime() === now.getTime();
    } catch { return false; }
  }
  return { preferences, reconcileMemberReminders, setActiveReminderMember, cancelMemberReminders, cancelAllOwnedReminders, scheduleAchievementNotification, shouldPresent };
}
