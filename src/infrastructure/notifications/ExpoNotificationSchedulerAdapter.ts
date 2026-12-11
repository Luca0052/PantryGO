import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { DailyExpirationDigest } from '../../domain/entities/ExpirationReminder';
import {
  NotificationPermissionStatus,
  NotificationSchedulerPort,
} from '../../domain/ports/NotificationPort';
import { emitInAppNotification } from './InAppNotificationBus';

let handlerConfigured = false;

function ensureNativeNotificationHandler(): void {
  if (handlerConfigured || Platform.OS === 'web') {
    return;
  }
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  handlerConfigured = true;
}

function toTriggerDate(digest: DailyExpirationDigest): Date {
  const parts = digest.triggerDateIso.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  return new Date(year, month, day, digest.notifyHour, digest.notifyMinute, 0, 0);
}

export class ExpoNotificationSchedulerAdapter implements NotificationSchedulerPort {
  private readonly webScheduledByHousehold = new Map<string, readonly DailyExpirationDigest[]>();

  constructor() {
    ensureNativeNotificationHandler();
  }

  async getPermissionStatus(): Promise<NotificationPermissionStatus> {
    if (Platform.OS === 'web') {
      return 'granted';
    }

    const settings = await Notifications.getPermissionsAsync();
    if (settings.granted) {
      return 'granted';
    }
    return settings.canAskAgain ? 'undetermined' : 'denied';
  }

  async requestPermission(): Promise<NotificationPermissionStatus> {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        if (window.Notification.permission === 'default') {
          void window.Notification.requestPermission();
        }
      }
      return 'granted';
    }

    const result = await Notifications.requestPermissionsAsync();
    return result.granted ? 'granted' : 'denied';
  }

  async replaceScheduledDigests(
    householdId: string,
    digests: readonly DailyExpirationDigest[],
  ): Promise<number> {
    if (Platform.OS === 'web') {
      this.webScheduledByHousehold.set(householdId, digests);
      return digests.length;
    }

    await this.cancelAllForHousehold(householdId);

    const nowMs = Date.now();
    let scheduledCount = 0;

    for (const digest of digests) {
      const triggerDate = toTriggerDate(digest);
      if (triggerDate.getTime() <= nowMs) {
        continue;
      }

      await Notifications.scheduleNotificationAsync({
        content: {
          title: digest.title,
          body: digest.body,
          data: {
            householdId,
            route: '/(tabs)/kitchen',
            itemIds: digest.itemIds,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
        },
      });
      scheduledCount += 1;
    }

    return scheduledCount;
  }

  async cancelAllForHousehold(householdId: string): Promise<void> {
    if (Platform.OS === 'web') {
      this.webScheduledByHousehold.delete(householdId);
      return;
    }

    const allScheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const req of allScheduled) {
      const data = req.content.data as Record<string, unknown> | undefined;
      if (data?.householdId === householdId) {
        await Notifications.cancelScheduledNotificationAsync(req.identifier);
      }
    }
  }

  async sendImmediatePreview(householdId: string, digest: DailyExpirationDigest): Promise<void> {
    emitInAppNotification({
      id: `notif-${Date.now()}`,
      householdId,
      digest,
    });

    if (Platform.OS === 'web') {
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        new window.Notification(digest.title, { body: digest.body });
      }
      return;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: digest.title,
        body: digest.body,
        data: {
          householdId,
          route: '/(tabs)/kitchen',
          itemIds: digest.itemIds,
        },
      },
      trigger: null,
    });
  }
}
