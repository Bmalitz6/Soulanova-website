import test from 'node:test';
import assert from 'node:assert/strict';
import { createReminderService } from '../notificationReminderService.ts';
import { DEFAULT_REMINDER_PREFERENCES, reminderPreferencesStorageKey } from '../notificationRemindersCore.ts';
import { soulFuelDiaryStorageKey } from '../foodScoreDiary.ts';

const now = () => new Date(2026, 10, 9, 6, 0);
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
function harness() {
  const data = new Map(), pending = new Map(), presented = new Map(), scheduled = [];
  let permission = 'granted', hold = null, failSchedule = false;
  const port = {
    storage: { async getItem(key) { return data.get(key) ?? null; }, async setItem(key, value) { data.set(key, value); }, async removeItem(key) { data.delete(key); } },
    async pending() { return [...pending.values()]; }, async presented() { return [...presented.values()]; },
    async cancel(id) { pending.delete(id); }, async dismiss(id) { presented.delete(id); },
    async permission() { return permission; },
    async schedule(input) {
      if (failSchedule) throw new Error('Native schedule failed');
      const gate = hold; if (gate) { gate.started.resolve(); await gate.release.promise; }
      pending.set(input.identifier, input); scheduled.push(input); return input.identifier;
    },
  };
  const service = createReminderService(port);
  const prefs = (member, modify = () => {}) => {
    const value = structuredClone(DEFAULT_REMINDER_PREFERENCES); modify(value);
    data.set(reminderPreferencesStorageKey(member), JSON.stringify(value)); return value;
  };
  return { data, pending, presented, scheduled, service, port, prefs,
    permission(value) { permission = value; }, fail(value) { failSchedule = value; },
    hold() { hold = { started: deferred(), release: deferred() }; return hold; },
    unhold() { hold = null; } };
}

test('signed-out/startup never schedules from persisted identity or another member', async () => {
  const h = harness(); h.prefs('A', p => { p.strength.enabled = true; });
  h.data.set('soulanova-notification-active-member-v1', 'A');
  assert.equal(await h.service.reconcileMemberReminders('A', now()), 0);
  assert.equal(await h.service.scheduleAchievementNotification('A', 'x', 't', 'b', 'walk', now()), false);
  await h.service.setActiveReminderMember(null, now());
  assert.equal(h.pending.size, 0);
});

test('sign-out during an in-flight native schedule removes its late result', async () => {
  const h = harness(); h.prefs('A', p => { p.strength.enabled = true; });
  const gate = h.hold(), first = h.service.setActiveReminderMember('A', now());
  await gate.started.promise;
  const logout = h.service.setActiveReminderMember(null, now());
  assert.equal(await h.service.shouldPresent({ soulanovaReminder: true, memberId: 'A', category: 'strength' }, now()), false);
  gate.release.resolve(); h.unhold(); await Promise.all([first, logout]);
  assert.equal(h.pending.size, 0);
  assert.equal(h.data.has('soulanova-notification-active-member-v1'), false);
});

test('rapid A to B to sign-out discards queued old-member replans and preserves unrelated notifications', async () => {
  const h = harness(); h.prefs('A', p => { p.strength.enabled = true; }); h.prefs('B');
  h.pending.set('other', { identifier: 'other', content: { data: { anotherApp: true } } });
  const gate = h.hold(), first = h.service.setActiveReminderMember('A', now()); await gate.started.promise;
  const stale = h.service.reconcileMemberReminders('A', now());
  const second = h.service.setActiveReminderMember('B', now());
  const logout = h.service.setActiveReminderMember(null, now());
  gate.release.resolve(); h.unhold(); await Promise.all([first, stale, second, logout]);
  assert.deepEqual([...h.pending.keys()], ['other']);
});

test('concurrent reconciles reuse deterministic identifiers without duplicate pending reminders', async () => {
  const h = harness(); h.prefs('A', p => { p.strength.enabled = true; });
  await h.service.setActiveReminderMember('A', now()); const ids = [...h.pending.keys()].sort();
  await Promise.all(Array.from({ length: 4 }, () => h.service.reconcileMemberReminders('A', now())));
  assert.deepEqual([...h.pending.keys()].sort(), ids); assert.equal(ids.length, 7);
});

test('concurrent achievements schedule one event and reconciliation preserves it', async () => {
  const h = harness(); h.prefs('A', p => { p.achievements.enabled = true; }); await h.service.setActiveReminderMember('A', now());
  const results = await Promise.all(Array.from({ length: 5 }, () => h.service.scheduleAchievementNotification('A', 'walk-1', 't', 'b', 'walk', now())));
  assert.equal(results.filter(Boolean).length, 1); assert.equal(h.pending.size, 1);
  await h.service.reconcileMemberReminders('A', now()); assert.equal(h.pending.size, 1);
});

test('achievement quiet hours defer across midnight using the delivery day, while all-day quiet suppresses', async () => {
  const h = harness(); h.prefs('A', p => { p.achievements.enabled = true; p.quietHours = { enabled: true, start: '22:00', end: '07:00' }; });
  const late = new Date(2026, 10, 9, 23, 30); await h.service.setActiveReminderMember('A', late);
  assert.equal(await h.service.scheduleAchievementNotification('A', 'event', 't', 'b', 'walk', late), true);
  const request = [...h.pending.values()][0]; assert.equal(request.date.getHours(), 7); assert.equal(request.date.getDate(), 10);
  assert.equal(request.content.data.localDate, '2026-11-10');
  h.prefs('A', p => { p.achievements.enabled = true; p.quietHours = { enabled: true, start: '00:00', end: '00:00' }; });
  assert.equal(await h.service.scheduleAchievementNotification('A', 'other', 't', 'b', 'walk', late), false);
});

test('daily cap includes delivered/dismissed achievements after refresh and service restart', async () => {
  const h = harness(); h.prefs('A', p => { p.achievements.enabled = true; }); await h.service.setActiveReminderMember('A', now());
  for (let i = 0; i < 5; i++) {
    assert.equal(await h.service.scheduleAchievementNotification('A', `e${i}`, 't', 'b', 'walk', now()), true);
    h.pending.clear(); // OS delivered and user dismissed the banner.
  }
  await h.service.reconcileMemberReminders('A', new Date(2026, 10, 9, 12));
  const restarted = createReminderService(h.port); await restarted.setActiveReminderMember('A', now());
  assert.equal(await restarted.scheduleAchievementNotification('A', 'sixth', 't', 'b', 'walk', now()), false);
});

test('planned reservations and achievements share one five-per-day cap', async () => {
  const h = harness(); h.prefs('A', p => { for (const key of ['strength', 'soulwalk', 'meditation', 'breakfast', 'lunch']) p[key].enabled = true; p.achievements.enabled = true; });
  await h.service.setActiveReminderMember('A', now());
  assert.equal(await h.service.scheduleAchievementNotification('A', 'extra', 't', 'b', 'walk', now()), false);
});

test('revoked/denied permission cancels pending and presented owned reminders without prompting', async () => {
  const h = harness(); h.prefs('A', p => { p.strength.enabled = true; }); await h.service.setActiveReminderMember('A', now());
  const first = [...h.pending.values()][0]; h.presented.set(first.identifier, first);
  h.permission('denied'); await h.service.reconcileMemberReminders('A', now());
  assert.equal(h.pending.size, 0); assert.equal(h.presented.size, 0);
  assert.equal(await h.service.shouldPresent(first.content.data, now()), false);
});

test('foreground delivery checks current member, opt-in and quiet hours after asynchronous reads', async () => {
  const h = harness(); h.prefs('A', p => { p.achievements.enabled = true; p.quietHours = { enabled: true, start: '22:00', end: '07:00' }; });
  await h.service.setActiveReminderMember('A', now());
  const data = { soulanovaReminder: true, memberId: 'A', category: 'achievements' };
  assert.equal(await h.service.shouldPresent(data, new Date(2026, 10, 9, 12)), true);
  assert.equal(await h.service.shouldPresent(data, new Date(2026, 10, 9, 23)), false);
  const gate = deferred(), started = deferred(), original = h.port.storage.getItem;
  h.port.storage.getItem = async key => { started.resolve(); await gate.promise; return original(key); };
  const delivery = h.service.shouldPresent(data, now()); await started.promise;
  const logout = h.service.setActiveReminderMember(null, now()); gate.resolve();
  assert.equal(await delivery, false); await logout;
});

test('meal update suppresses only exact member/day/meal, dismisses presented meal and is repeatable', async () => {
  const h = harness(); h.prefs('A', p => { p.breakfast.enabled = true; p.lunch.enabled = true; }); await h.service.setActiveReminderMember('A', now());
  const breakfast = [...h.pending.values()].find(x => x.content.data.meal === 'Breakfast'); h.presented.set(breakfast.identifier, breakfast);
  h.data.set(soulFuelDiaryStorageKey('A'), JSON.stringify([{ day: '2026-11-09', meal: 'Breakfast' }]));
  await h.service.reconcileMemberReminders('A', now());
  assert.equal([...h.pending.values()].some(x => x.content.data.meal === 'Breakfast' && x.content.data.localDate === '2026-11-09'), false);
  assert.equal([...h.pending.values()].some(x => x.content.data.meal === 'Lunch'), true);
  assert.equal(h.presented.size, 0);
});

test('failed native scheduling does not poison the shared queue; unreadable ledger fails closed', async () => {
  const h = harness(); h.prefs('A', p => { p.achievements.enabled = true; }); await h.service.setActiveReminderMember('A', now());
  h.fail(true); await assert.rejects(h.service.scheduleAchievementNotification('A', 'x', 't', 'b', 'walk', now()));
  h.fail(false); assert.equal(await h.service.scheduleAchievementNotification('A', 'x', 't', 'b', 'walk', now()), true);
  h.data.set('soulanova-reminder-delivery-ledger-v1:A', 'invalid');
  await assert.rejects(h.service.scheduleAchievementNotification('A', 'y', 't', 'b', 'walk', now()));
  assert.equal(h.pending.size, 1);
});

test('editing quiet hours adjusts pending achievements and all-day quiet removes all pending reminders', async () => {
  const h = harness(); h.prefs('A', p => { p.achievements.enabled = true; });
  const late = new Date(2026, 10, 9, 23, 0); await h.service.setActiveReminderMember('A', late);
  await h.service.scheduleAchievementNotification('A', 'event', 't', 'b', 'walk', late);
  h.prefs('A', p => { p.achievements.enabled = true; p.quietHours = { enabled: true, start: '22:00', end: '07:00' }; });
  await h.service.reconcileMemberReminders('A', late);
  assert.equal(h.pending.size, 1); assert.equal([...h.pending.values()][0].date.getHours(), 7);
  h.prefs('A', p => { p.achievements.enabled = true; p.strength.enabled = true; p.quietHours = { enabled: true, start: '00:00', end: '00:00' }; });
  await h.service.reconcileMemberReminders('A', late); assert.equal(h.pending.size, 0);
});

test('upgrade replans old pending reminders without scheduledAt instead of treating them as delivered', async () => {
  const h = harness(); h.prefs('A', p => { p.strength.enabled = true; }); await h.service.setActiveReminderMember('A', now());
  for (const request of h.pending.values()) delete request.content.data.scheduledAt;
  h.data.delete('soulanova-reminder-delivery-ledger-v1:A');
  await h.service.reconcileMemberReminders('A', now()); assert.equal(h.pending.size, 7);
});

test('cold-start auth restoration preserves a deferred achievement and removes legacy duplicates', async () => {
  const h = harness(); h.prefs('A', p => { p.achievements.enabled = true; p.quietHours = { enabled: true, start: '22:00', end: '07:00' }; });
  const late = new Date(2026, 10, 9, 23); await h.service.setActiveReminderMember('A', late);
  await h.service.scheduleAchievementNotification('A', 'event', 't', 'b', 'walk', late);
  const first = [...h.pending.values()][0];
  h.pending.clear();
  h.pending.set('legacy-duplicate', { ...first, identifier: 'legacy-duplicate' });
  h.pending.set(first.identifier, first);
  const restarted = createReminderService(h.port); await restarted.setActiveReminderMember('A', late);
  assert.equal(h.pending.size, 1); assert.equal([...h.pending.values()][0].date.getHours(), 7);
});

test('daily inspiration uses a persisted no-repeat quote rotation and preserves the selected notification time', async () => {
  const h = harness();
  h.prefs('A', p => { p.motivation.enabled = true; p.motivation.time = '09:37'; });
  await h.service.setActiveReminderMember('A', now());
  const first = [...h.pending.values()].filter(item => item.content.data.category === 'motivation');
  assert.equal(first.length, 7);
  assert.equal(new Set(first.map(item => item.content.data.motivationQuoteId)).size, 7);
  assert.equal(new Set(first.map(item => item.content.body)).size, 7);
  assert.ok(first.every(item => item.date.getHours() === 9 && item.date.getMinutes() === 37));
  const firstQuotes = new Map(first.map(item => [item.content.data.localDate, item.content.data.motivationQuoteId]));
  await h.service.reconcileMemberReminders('A', now());
  const second = [...h.pending.values()].filter(item => item.content.data.category === 'motivation');
  assert.equal(second.length, 7);
  assert.equal(new Set(second.map(item => item.content.data.localDate)).size, 7);
  for (const item of second) assert.equal(item.content.data.motivationQuoteId, firstQuotes.get(item.content.data.localDate));
});

test('unreadable inspiration rotation fails closed for quotes without blocking other reminders', async () => {
  const h = harness();
  h.prefs('A', p => { p.motivation.enabled = true; p.strength.enabled = true; });
  h.data.set('soulanova-daily-inspiration-rotation-v1:A', '{invalid');
  await h.service.setActiveReminderMember('A', now());
  assert.equal([...h.pending.values()].some(item => item.content.data.category === 'motivation'), false);
  assert.equal([...h.pending.values()].some(item => item.content.data.category === 'strength'), true);
});
