import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { normalizeReminderPreferences, reminderPreferencesStorageKey, type MealEntryForReminder, type ReminderPreferences } from './notificationRemindersCore';
import { createReminderService } from './notificationReminderService';

export type PermissionState = 'granted' | 'denied' | 'undetermined';
export async function getReminderPermissionState(): Promise<PermissionState> {
  const result = await Notifications.getPermissionsAsync();
  return result.granted ? 'granted' : result.status === 'undetermined' ? 'undetermined' : 'denied';
}
async function ensureChannel() {
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('soulanova-reminders', { name: 'Soulanova reminders', importance: AndroidImportance.DEFAULT, sound: 'default' });
}
const reminders = createReminderService({
  storage: AsyncStorage,
  pending: () => Notifications.getAllScheduledNotificationsAsync(),
  presented: async () => (await Notifications.getPresentedNotificationsAsync()).map(note => note.request),
  cancel: id => Notifications.cancelScheduledNotificationAsync(id),
  dismiss: id => Notifications.dismissNotificationAsync(id),
  permission: getReminderPermissionState,
  schedule: async ({ identifier, content, date }) => {
    await ensureChannel();
    return Notifications.scheduleNotificationAsync({ identifier, content, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...(Platform.OS === 'android' ? { channelId: 'soulanova-reminders' } : {}) } });
  },
});
Notifications.setNotificationHandler({
  handleNotification: async notification => {
    const allowed = await reminders.shouldPresent(notification.request.content.data);
    return { shouldPlaySound: allowed, shouldSetBadge: false, shouldShowBanner: allowed, shouldShowList: allowed };
  },
});
let permissionRequest: Promise<boolean> | null = null;
export function requestReminderPermission(): Promise<boolean> {
  if (permissionRequest) return permissionRequest;
  const request = (async () => {
    const current = await getReminderPermissionState();
    if (current === 'granted') return true;
    if (current === 'denied') return false;
    await ensureChannel();
    const response = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } });
    return response.granted;
  })();
  permissionRequest = request;
  const clear = () => { if (permissionRequest === request) permissionRequest = null; };
  void request.then(clear, clear);
  return request;
}
export const getReminderPreferences = reminders.preferences;
export async function saveReminderPreferences(memberId: string, preferences: ReminderPreferences): Promise<void> {
  await AsyncStorage.setItem(reminderPreferencesStorageKey(memberId), JSON.stringify(normalizeReminderPreferences(preferences)));
}
export const setActiveReminderMember = reminders.setActiveReminderMember;
export const cancelMemberReminders = reminders.cancelMemberReminders;
export const cancelAllOwnedReminders = reminders.cancelAllOwnedReminders;
export const reconcileMemberReminders = reminders.reconcileMemberReminders;
export const scheduleAchievementNotification = reminders.scheduleAchievementNotification;
export function refreshMealReminderSuppression(memberId: string, entries: MealEntryForReminder[]): Promise<number> {
  return reminders.reconcileMemberReminders(memberId, new Date(), entries);
}
export function addReminderForegroundRefresh(memberIdProvider: () => string | null) {
  let wasBackground = false;
  const subscription = AppState.addEventListener('change', state => {
    if (state !== 'active') { wasBackground = true; return; }
    if (!wasBackground) return;
    wasBackground = false;
    const memberId = memberIdProvider();
    if (memberId) void reconcileMemberReminders(memberId).catch(() => undefined);
  });
  return () => subscription.remove();
}
