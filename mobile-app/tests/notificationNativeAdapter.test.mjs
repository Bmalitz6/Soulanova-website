import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DEFAULT_REMINDER_PREFERENCES, reminderPreferencesStorageKey } from '../notificationRemindersCore.ts';

// Load the actual adapter against in-memory Development doubles. This test never
// imports a native scheduler or delivers an OS/Production notification.
const memory = new Map(), pending = new Map();
let status = 'undetermined', prompts = 0, releasePrompt, handler, lastOptions;
const fixture = {
  storage: { async getItem(k) { return memory.get(k) ?? null; }, async setItem(k, v) { memory.set(k, v); }, async removeItem(k) { memory.delete(k); } },
  setNotificationHandler(value) { handler = value; },
  async getPermissionsAsync() { return { granted: status === 'granted', status }; },
  async requestPermissionsAsync(options) { prompts++; lastOptions = options; await new Promise(resolve => { releasePrompt = resolve; }); status = 'granted'; return { granted: true }; },
  async getAllScheduledNotificationsAsync() { return [...pending.values()]; }, async getPresentedNotificationsAsync() { return []; },
  async cancelScheduledNotificationAsync(id) { pending.delete(id); }, async dismissNotificationAsync() {},
  async scheduleNotificationAsync(input) { pending.set(input.identifier, input); return input.identifier; },
};
globalThis.__notificationAdapterFixture = fixture;
const sources = {
  '@react-native-async-storage/async-storage': 'export default globalThis.__notificationAdapterFixture.storage;',
  'react-native': 'export const Platform={OS:"ios"}; export const AppState={addEventListener(){return {remove(){}}}};',
  'expo-notifications': `const f=globalThis.__notificationAdapterFixture;
    export const AndroidImportance={DEFAULT:3}; export const SchedulableTriggerInputTypes={DATE:"date"};
    ${Object.keys(fixture).filter(k => k !== 'storage').map(k => `export const ${k}=f.${k};`).join('\n')}`,
};
registerHooks({ resolve(specifier, context, next) {
  if (sources[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(sources[specifier]), shortCircuit: true };
  if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return next(specifier + '.ts', context);
  return next(specifier, context);
} });
const adapter = await import('../notificationReminders.ts');

test('native permission requests are single-flight, opt-in, and do not reprompt denial', async () => {
  assert.equal(prompts, 0);
  const first = adapter.requestReminderPermission(), second = adapter.requestReminderPermission();
  assert.equal(first, second);
  await new Promise(resolve => setImmediate(resolve)); assert.equal(prompts, 1);
  releasePrompt(); assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.deepEqual(lastOptions, { ios: { allowAlert: true, allowBadge: false, allowSound: true } });
  status = 'denied'; assert.equal(await adapter.requestReminderPermission(), false); assert.equal(prompts, 1);
  status = 'granted'; assert.equal(await adapter.requestReminderPermission(), true); assert.equal(prompts, 1);
});

test('actual native adapter uses deterministic DATE requests and suppresses old-member delivery', async () => {
  const prefs = structuredClone(DEFAULT_REMINDER_PREFERENCES); prefs.achievements.enabled = true;
  memory.set(reminderPreferencesStorageKey('development-A'), JSON.stringify(prefs));
  await adapter.setActiveReminderMember('development-A');
  assert.equal(await adapter.scheduleAchievementNotification('development-A', 'event-1', 't', 'b'), true);
  const request = [...pending.values()][0]; assert.equal(request.trigger.type, 'date'); assert.ok(request.trigger.date instanceof Date);
  assert.ok(request.identifier.startsWith('soulanova:development-A:'));
  assert.equal((await handler.handleNotification({ request })).shouldShowBanner, true);
  const logout = adapter.setActiveReminderMember(null);
  const hidden = await handler.handleNotification({ request });
  assert.equal(hidden.shouldShowBanner, false); assert.equal(hidden.shouldShowList, false); assert.equal(hidden.shouldPlaySound, false);
  await logout; assert.equal(pending.size, 0);
});
