import { HouseholdAccessGuard } from '../../../src/application/services/HouseholdAccessGuard';
import { AddInventoryItemUseCase } from '../../../src/application/use-cases/inventory/AddInventoryItemUseCase';
import { ConsumeInventoryItemUseCase } from '../../../src/application/use-cases/inventory/ConsumeInventoryItemUseCase';
import { ManageExpirationRemindersUseCase } from '../../../src/application/use-cases/notifications/ManageExpirationRemindersUseCase';
import { SyncExpirationRemindersUseCase } from '../../../src/application/use-cases/notifications/SyncExpirationRemindersUseCase';
import { ForbiddenError } from '../../../src/domain/errors/AppError';
import {
  FakeAuthPort,
  FakeLogger,
  FakeNotificationScheduler,
  InMemoryHouseholdRepository,
  InMemoryInventoryRepository,
  InMemoryReminderPreferencesRepository,
} from '../../helpers/inMemoryAdapters';

describe('Expiration reminder use cases', () => {
  function setup() {
    const authPort = new FakeAuthPort();
    authPort.currentSession = { userId: 'user-1', email: 'u@e.com', displayName: null };
    const householdRepo = new InMemoryHouseholdRepository();
    householdRepo.seedMembership('hh-1', 'user-1', 'owner');
    householdRepo.seedMembership('hh-other', 'user-2', 'owner');

    const inventoryRepo = new InMemoryInventoryRepository();
    const prefsRepo = new InMemoryReminderPreferencesRepository();
    const scheduler = new FakeNotificationScheduler();
    const logger = new FakeLogger();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);

    const syncReminders = new SyncExpirationRemindersUseCase(
      prefsRepo,
      inventoryRepo,
      scheduler,
      guard,
      logger,
    );
    const manageReminders = new ManageExpirationRemindersUseCase(
      prefsRepo,
      inventoryRepo,
      scheduler,
      syncReminders,
      guard,
      logger,
    );

    const onInventoryChanged = async (hhId: string) => {
      await syncReminders.syncSilently(hhId);
    };

    const addItem = new AddInventoryItemUseCase(
      inventoryRepo,
      guard,
      logger,
      onInventoryChanged,
    );
    const consumeItem = new ConsumeInventoryItemUseCase(
      inventoryRepo,
      guard,
      logger,
      onInventoryChanged,
    );

    return {
      scheduler,
      syncReminders,
      manageReminders,
      addItem,
      consumeItem,
    };
  }

  it('should_automatically_schedule_and_clear_reminders_when_item_is_added_and_consumed', async () => {
    // Arrange
    const { addItem, consumeItem, scheduler } = setup();
    const tomorrowIso = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

    // Act: add an item expiring tomorrow
    const created = await addItem.execute({
      householdId: 'hh-1',
      name: 'Queso blanco',
      quantity: 1,
      unit: 'unidad',
      location: 'fridge',
      purchasedAt: null,
      expirationDate: tomorrowIso,
      notes: null,
    });

    const scheduledAfterAdd = scheduler.scheduledByHousehold.get('hh-1') ?? [];
    expect(scheduledAfterAdd.length).toBeGreaterThan(0);
    expect(scheduledAfterAdd[0]!.body).toContain('Queso blanco');

    // Now consume the item — reminders must clear automatically!
    await consumeItem.consume({
      householdId: 'hh-1',
      itemId: created.id,
      amountConsumed: null,
    });

    const scheduledAfterConsume = scheduler.scheduledByHousehold.get('hh-1') ?? [];
    expect(scheduledAfterConsume).toHaveLength(0);
  });

  it('should_cancel_scheduled_notifications_when_user_disables_reminders', async () => {
    // Arrange
    const { addItem, manageReminders, scheduler } = setup();
    const tomorrowIso = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    await addItem.execute({
      householdId: 'hh-1',
      name: 'Leche',
      quantity: 1,
      unit: 'L',
      location: 'fridge',
      purchasedAt: null,
      expirationDate: tomorrowIso,
      notes: null,
    });
    expect((scheduler.scheduledByHousehold.get('hh-1') ?? []).length).toBeGreaterThan(0);

    // Act
    const snapshot = await manageReminders.updateSettings('hh-1', {
      enabled: false,
      daysBefore: 3,
      notifyHour: 10,
      notifyMinute: 0,
    });

    // Assert
    expect(snapshot.preferences.enabled).toBe(false);
    expect(scheduler.scheduledByHousehold.has('hh-1')).toBe(false);
  });

  it('should_send_immediate_grouped_preview_and_reject_if_permission_denied', async () => {
    // Arrange
    const { addItem, manageReminders, scheduler } = setup();
    await addItem.execute({
      householdId: 'hh-1',
      name: 'Yogur firme',
      quantity: 1,
      unit: 'unidad',
      location: 'fridge',
      purchasedAt: null,
      expirationDate: '2026-12-12',
      notes: null,
    });

    // Act
    const preview = await manageReminders.sendPreviewNow('hh-1', '2026-12-11');

    // Assert
    expect(preview.isSampleFallback).toBe(false);
    expect(preview.digest.body).toContain('Yogur firme (vence mañana)');
    expect(scheduler.sentPreviews).toHaveLength(1);

    // Permission denied case
    scheduler.permissionStatus = 'denied';
    await expect(manageReminders.sendPreviewNow('hh-1', '2026-12-11')).rejects.toThrow(
      ForbiddenError,
    );
  });

  it('should_forbid_managing_reminders_for_another_household', async () => {
    // Arrange
    const { manageReminders } = setup();

    // Act & Assert
    await expect(manageReminders.getSettings('hh-other')).rejects.toThrow(ForbiddenError);
  });
});
