import { DailyExpirationDigest } from '../../domain/entities/ExpirationReminder';

export interface InAppNotificationPayload {
  readonly id: string;
  readonly householdId: string;
  readonly digest: DailyExpirationDigest;
}

type NotificationListener = (payload: InAppNotificationPayload) => void;

const listeners = new Set<NotificationListener>();

export function emitInAppNotification(payload: InAppNotificationPayload): void {
  for (const listener of listeners) {
    listener(payload);
  }
}

export function subscribeToInAppNotifications(listener: NotificationListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
