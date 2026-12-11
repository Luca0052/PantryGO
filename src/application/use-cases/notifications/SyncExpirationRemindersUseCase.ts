import { buildUpcomingDailyDigests } from '../../../domain/entities/ExpirationReminder';
import { InventoryRepository } from '../../../domain/ports/InventoryRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import {
  NotificationPermissionStatus,
  NotificationSchedulerPort,
  ReminderPreferencesRepository,
} from '../../../domain/ports/NotificationPort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface SyncRemindersResult {
  readonly enabled: boolean;
  readonly permissionStatus: NotificationPermissionStatus;
  readonly scheduledCount: number;
}

export class SyncExpirationRemindersUseCase {
  constructor(
    private readonly preferencesRepository: ReminderPreferencesRepository,
    private readonly inventoryRepository: InventoryRepository,
    private readonly notificationScheduler: NotificationSchedulerPort,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
  ) {}

  async execute(householdId: string, referenceDateIso?: string): Promise<SyncRemindersResult> {
    await this.guard.requireMembership(householdId);

    const preferences = await this.preferencesRepository.getPreferences(householdId);
    const permissionStatus = await this.notificationScheduler.getPermissionStatus();

    if (!preferences.enabled) {
      await this.notificationScheduler.cancelAllForHousehold(householdId);
      return {
        enabled: false,
        permissionStatus,
        scheduledCount: 0,
      };
    }

    if (permissionStatus === 'denied') {
      await this.notificationScheduler.cancelAllForHousehold(householdId);
      return {
        enabled: true,
        permissionStatus,
        scheduledCount: 0,
      };
    }

    const items = await this.inventoryRepository.listByHousehold(householdId);
    const todayIso = referenceDateIso ?? new Date().toISOString().slice(0, 10);
    const digests = buildUpcomingDailyDigests(items, todayIso, preferences);

    const scheduledCount = await this.notificationScheduler.replaceScheduledDigests(
      householdId,
      digests,
    );

    this.logger.info('Synchronized local expiration reminders', {
      action: 'sync_expiration_reminders',
      entity: 'household',
      entityId: householdId,
      scheduledCount,
    });

    return {
      enabled: true,
      permissionStatus,
      scheduledCount,
    };
  }

  async syncSilently(householdId: string): Promise<void> {
    try {
      await this.execute(householdId);
    } catch (error) {
      this.logger.warn('Non-blocking reminder sync failed', {
        action: 'sync_expiration_reminders_silent',
        entity: 'household',
        entityId: householdId,
        errorMessage: error instanceof Error ? error.message : 'UNKNOWN_ERROR',
      });
    }
  }
}
