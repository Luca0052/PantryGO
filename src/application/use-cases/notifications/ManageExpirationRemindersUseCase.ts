import {
  buildExpirationDigestForDate,
  buildUpcomingDailyDigests,
  DailyExpirationDigest,
  ReminderPreferences,
  validateReminderPreferences,
} from '../../../domain/entities/ExpirationReminder';
import { ForbiddenError } from '../../../domain/errors/AppError';
import { InventoryRepository } from '../../../domain/ports/InventoryRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import {
  NotificationPermissionStatus,
  NotificationSchedulerPort,
  ReminderPreferencesRepository,
} from '../../../domain/ports/NotificationPort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';
import { SyncExpirationRemindersUseCase } from './SyncExpirationRemindersUseCase';

export interface ExpirationReminderSettingsSnapshot {
  readonly preferences: ReminderPreferences;
  readonly permissionStatus: NotificationPermissionStatus;
  readonly todayDigest: DailyExpirationDigest | null;
  readonly upcomingDigestCount: number;
}

export interface SendPreviewResult {
  readonly digest: DailyExpirationDigest;
  readonly isSampleFallback: boolean;
}

export class ManageExpirationRemindersUseCase {
  constructor(
    private readonly preferencesRepository: ReminderPreferencesRepository,
    private readonly inventoryRepository: InventoryRepository,
    private readonly notificationScheduler: NotificationSchedulerPort,
    private readonly syncReminders: SyncExpirationRemindersUseCase,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
  ) {}

  async getSettings(
    householdId: string,
    referenceDateIso?: string,
  ): Promise<ExpirationReminderSettingsSnapshot> {
    await this.guard.requireMembership(householdId);

    const [preferences, permissionStatus, items] = await Promise.all([
      this.preferencesRepository.getPreferences(householdId),
      this.notificationScheduler.getPermissionStatus(),
      this.inventoryRepository.listByHousehold(householdId),
    ]);

    const todayIso = referenceDateIso ?? new Date().toISOString().slice(0, 10);
    const todayDigest = buildExpirationDigestForDate(items, todayIso, preferences, true);
    const upcomingDigestCount = buildUpcomingDailyDigests(items, todayIso, preferences).length;

    return {
      preferences,
      permissionStatus,
      todayDigest,
      upcomingDigestCount,
    };
  }

  async updateSettings(
    householdId: string,
    nextPreferences: ReminderPreferences,
    referenceDateIso?: string,
  ): Promise<ExpirationReminderSettingsSnapshot> {
    await this.guard.requireMembership(householdId);

    const validated = validateReminderPreferences(nextPreferences);
    let permissionStatus = await this.notificationScheduler.getPermissionStatus();

    if (validated.enabled && permissionStatus === 'undetermined') {
      permissionStatus = await this.notificationScheduler.requestPermission();
    }

    await this.preferencesRepository.savePreferences(householdId, validated);
    await this.syncReminders.execute(householdId, referenceDateIso);

    this.logger.info('Updated expiration reminder settings', {
      action: 'update_reminder_settings',
      entity: 'household',
      entityId: householdId,
      enabled: validated.enabled,
      daysBefore: validated.daysBefore,
    });

    return this.getSettings(householdId, referenceDateIso);
  }

  async sendPreviewNow(
    householdId: string,
    referenceDateIso?: string,
  ): Promise<SendPreviewResult> {
    await this.guard.requireMembership(householdId);

    let permissionStatus = await this.notificationScheduler.getPermissionStatus();
    if (permissionStatus === 'undetermined') {
      permissionStatus = await this.notificationScheduler.requestPermission();
    }
    if (permissionStatus === 'denied') {
      throw new ForbiddenError(
        'Activá los permisos de notificaciones en tu dispositivo o navegador para recibir avisos.',
        'NOTIFICATIONS_PERMISSION_DENIED',
      );
    }

    const [preferences, items] = await Promise.all([
      this.preferencesRepository.getPreferences(householdId),
      this.inventoryRepository.listByHousehold(householdId),
    ]);

    const todayIso = referenceDateIso ?? new Date().toISOString().slice(0, 10);
    const realDigest = buildExpirationDigestForDate(items, todayIso, preferences, true);

    const digest: DailyExpirationDigest = realDigest ?? {
      triggerDateIso: todayIso,
      notifyHour: preferences.notifyHour,
      notifyMinute: preferences.notifyMinute,
      title: 'Sin alimentos próximos a vencer',
      body: 'Prueba de aviso: cuando un alimento con fecha confirmada esté por vencer, te avisaremos acá.',
      itemIds: [],
    };

    await this.notificationScheduler.sendImmediatePreview(householdId, digest);

    this.logger.info('Sent immediate expiration reminder preview', {
      action: 'send_reminder_preview',
      entity: 'household',
      entityId: householdId,
      isSampleFallback: realDigest === null,
    });

    return {
      digest,
      isSampleFallback: realDigest === null,
    };
  }
}
