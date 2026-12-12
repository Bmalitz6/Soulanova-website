import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReminderCandidates,
  DEFAULT_REMINDER_PREFERENCES,
  getReminderRoute,
  hasOwnedReminderEvent,
  isMealLoggedForLocalDay,
  isValidReminderTime,
  normalizeReminderPreferences,
  ownedReminderIdentifiers,
  reminderPreferencesStorageKey,
  shouldRequestReminderPermission,
} from '../notificationRemindersCore.ts';

const copyDefaults = () => normalizeReminderPreferences(DEFAULT_REMINDER_PREFERENCES);

test('all reminder categories, including each SoulFuel meal, start opted out', () => {
  const prefs = copyDefaults();
  assert.equal(prefs.strength.enabled, false);
  assert.equal(prefs.soulwalk.enabled, false);
  assert.equal(prefs.meditation.enabled, false);
  assert.equal(prefs.motivation.enabled, false);
  assert.equal(prefs.achievements.enabled, false);
  assert.equal(prefs.breakfast.enabled, false);
  assert.equal(prefs.lunch.enabled, false);
  assert.equal(prefs.dinner.enabled, false);
  assert.deepEqual([prefs.breakfast.time, prefs.lunch.time, prefs.dinner.time], ['08:30', '13:00', '19:00']);
  assert.deepEqual(buildReminderCandidates(prefs, new Date('2026-11-09T06:00:00')) , []);
});

test('system permission is requested only for an explicit enable action when not already granted', () => {
  assert.equal(shouldRequestReminderPermission(false, false), false);
  assert.equal(shouldRequestReminderPermission(true, false), true);
  assert.equal(shouldRequestReminderPermission(true, true), false);
});

test('each member has a separate persisted preference key', () => {
  assert.notEqual(reminderPreferencesStorageKey('member-a'), reminderPreferencesStorageKey('member-b'));
  assert.match(reminderPreferencesStorageKey('member-a'), /member-a$/);
});

test('meal reminders use the existing local-day diary and suppress only the matching meal', () => {
  const prefs = copyDefaults();
  prefs.breakfast.enabled = true;
  prefs.lunch.enabled = true;
  prefs.dinner.enabled = true;
  const now = new Date(2026, 10, 9, 6, 0);
  const day = '2026-11-09';
  const entries = [{ day, meal: 'Breakfast' }, { day: '2026-11-08', meal: 'Lunch' }];
  assert.equal(isMealLoggedForLocalDay(entries, day, 'Breakfast'), true);
  const result = buildReminderCandidates(prefs, now, entries, 1);
  assert.deepEqual(result.map(item => item.meal), ['Lunch', 'Dinner']);
});

test('reminders honor selected days, local time, and quiet hours', () => {
  const prefs = copyDefaults();
  prefs.soulwalk.enabled = true;
  prefs.soulwalk.time = '23:00';
  prefs.soulwalk.days = [1]; // Monday
  prefs.quietHours.enabled = true;
  prefs.quietHours.start = '22:00';
  prefs.quietHours.end = '07:00';
  const mondayBefore = new Date(2026, 10, 9, 6, 0);
  const result = buildReminderCandidates(prefs, mondayBefore, [], 1);
  assert.equal(result.length, 1);
  assert.equal(result[0].date.getHours(), 7);
  assert.equal(result[0].date.getDate(), 10); // after overnight quiet hours
});

test('reminder times are interpreted in the device local time zone', () => {
  const previousTimezone = process.env.TZ;
  try {
    process.env.TZ = 'America/Los_Angeles';
    const prefs = copyDefaults();
    prefs.breakfast.enabled = true;
    const localNow = new Date(2026, 10, 9, 7, 0);
    const result = buildReminderCandidates(prefs, localNow, [], 1);
    assert.equal(result.length, 1);
    assert.equal(result[0].date.getHours(), 8);
    assert.equal(result[0].date.getMinutes(), 30);
    assert.equal(result[0].date.getDate(), localNow.getDate());
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test('schedule IDs are stable and daily frequency is capped at five per local day', () => {
  const prefs = copyDefaults();
  for (const key of ['breakfast', 'lunch', 'dinner', 'strength', 'soulwalk', 'meditation', 'motivation']) {
    prefs[key].enabled = true;
  }
  const now = new Date(2026, 10, 9, 6, 0);
  const first = buildReminderCandidates(prefs, now, [], 1);
  const second = buildReminderCandidates(prefs, now, [], 1);
  assert.equal(first.length, 5);
  assert.deepEqual(first.map(item => item.id), second.map(item => item.id));
  assert.equal(new Set(first.map(item => item.id)).size, first.length);
});

test('motivation reminders require a per-date assigned message rather than a repeated fallback', () => {
  const prefs = copyDefaults(); prefs.motivation.enabled = true;
  const now = new Date(2026, 10, 9, 6, 0);
  const missing = buildReminderCandidates(prefs, now, [], 1).find(item => item.category === 'motivation');
  assert.equal(missing.body, '');
  assert.equal(missing.motivationQuoteId, undefined);
  const assigned = buildReminderCandidates(prefs, now, [], 1, { '2026-11-09': { id: 'soulanova-original-001', text: 'A kind choice can matter today.', rights: 'original-soulanova' } }).find(item => item.category === 'motivation');
  assert.equal(assigned.body, 'A kind choice can matter today.');
  assert.equal(assigned.motivationQuoteId, 'soulanova-original-001');
});

test('time validation rejects malformed local times', () => {
  assert.equal(isValidReminderTime('08:30'), true);
  assert.equal(isValidReminderTime('24:00'), false);
  assert.equal(isValidReminderTime('8:30'), false);
  assert.equal(isValidReminderTime('12:60'), false);
});

test('cancellation only selects Soulanova reminders belonging to the target member', () => {
  const requests = [
    { identifier: 'a1', content: { data: { soulanovaReminder: true, memberId: 'a' } } },
    { identifier: 'b1', content: { data: { soulanovaReminder: true, memberId: 'b' } } },
    { identifier: 'other', content: { data: { memberId: 'a' } } },
  ];
  assert.deepEqual(ownedReminderIdentifiers(requests, 'a'), ['a1']);
  assert.deepEqual(ownedReminderIdentifiers(requests), ['a1', 'b1']);
});

test('achievement retries detect an already pending or presented event for the same member', () => {
  const notifications = [
    { content: { data: { soulanovaReminder: true, memberId: 'member-a', reminderId: 'walk-123' } } },
    { content: { data: { soulanovaReminder: true, memberId: 'member-b', reminderId: 'walk-123' } } },
  ];
  assert.equal(hasOwnedReminderEvent(notifications, 'member-a', 'walk-123'), true);
  assert.equal(hasOwnedReminderEvent(notifications, 'member-a', 'walk-456'), false);
});

test('notification taps route each meal reminder to its matching diary meal', () => {
  assert.deepEqual(getReminderRoute({ destination: 'fuel', meal: 'Dinner' }), { screen: 'fuel', meal: 'Dinner' });
  assert.deepEqual(getReminderRoute({ destination: 'walk' }), { screen: 'walk' });
});
