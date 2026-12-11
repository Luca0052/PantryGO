import {
  DailyExpirationDigest,
  ReminderPreferences,
} from '../entities/ExpirationReminder';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface ReminderPreferencesRepository {
  getPreferences(householdId: string): Promise<ReminderPreferences>;
  savePreferences(
    householdId: string,
    preferences: ReminderPreferences,
  ): Promise<ReminderPreferences>;
}

export interface NotificationSchedulerPort {
  getPermissionStatus(): Promise<NotificationPermissionStatus>;
  requestPermission(): Promise<NotificationPermissionStatus>;
  replaceScheduledDigests(
    householdId: string,
    digests: readonly DailyExpirationDigest[],
  ): Promise<number>;
  cancelAllForHousehold(householdId: string): Promise<void>;
  sendImmediatePreview(householdId: string, digest: DailyExpirationDigest): Promise<void>;
}
