import {
  buildExpirationDigestForDate,
  buildUpcomingDailyDigests,
  DEFAULT_REMINDER_PREFERENCES,
  validateReminderPreferences,
} from '../../../src/domain/entities/ExpirationReminder';
import { InventoryItem } from '../../../src/domain/entities/InventoryItem';
import { ValidationError } from '../../../src/domain/errors/AppError';

function buildItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'item-1',
    householdId: 'hh-1',
    productId: null,
    name: 'Leche entera',
    quantity: 1,
    unit: 'L',
    location: 'fridge',
    purchasedAt: '2026-12-08',
    expirationDate: null,
    notes: null,
    status: 'active',
    idempotencyKey: null,
    createdBy: 'user-1',
    createdAt: '2026-12-08T10:00:00.000Z',
    updatedAt: '2026-12-08T10:00:00.000Z',
    ...overrides,
  };
}

describe('ExpirationReminder domain rules', () => {
  it('should_ignore_items_without_confirmed_expiration_date_or_already_consumed', () => {
    // Arrange
    const items: InventoryItem[] = [
      buildItem({ id: '1', name: 'Arroz sin fecha', expirationDate: null }),
      buildItem({
        id: '2',
        name: 'Yogur consumido',
        expirationDate: '2026-12-12',
        status: 'consumed',
      }),
      buildItem({ id: '3', name: 'Fideos lejanos', expirationDate: '2027-02-01' }),
    ];

    // Act
    const digest = buildExpirationDigestForDate(
      items,
      '2026-12-11',
      DEFAULT_REMINDER_PREFERENCES,
    );

    // Assert
    expect(digest).toBeNull();
  });

  it('should_group_multiple_expiring_items_into_one_single_daily_notification', () => {
    // Arrange
    const items: InventoryItem[] = [
      buildItem({ id: 'a', name: 'Leche entera', expirationDate: '2026-12-13' }),
      buildItem({ id: 'b', name: 'Yogur firme', expirationDate: '2026-12-12' }),
      buildItem({ id: 'c', name: 'Tapas de empanada', expirationDate: '2026-12-14' }),
    ];

    // Act
    const digest = buildExpirationDigestForDate(
      items,
      '2026-12-11',
      DEFAULT_REMINDER_PREFERENCES,
    );

    // Assert
    expect(digest).not.toBeNull();
    expect(digest!.title).toBe('Tenés 3 alimentos para usar pronto');
    expect(digest!.body).toBe(
      'Yogur firme (vence mañana), Leche entera (vence en 2 días) y 1 más.',
    );
    expect(digest!.itemIds).toEqual(['b', 'a', 'c']);
  });

  it('should_return_empty_schedule_when_reminders_are_disabled', () => {
    // Arrange
    const items: InventoryItem[] = [
      buildItem({ id: 'a', name: 'Leche entera', expirationDate: '2026-12-12' }),
    ];

    // Act
    const digests = buildUpcomingDailyDigests(items, '2026-12-11', {
      ...DEFAULT_REMINDER_PREFERENCES,
      enabled: false,
    });

    // Assert
    expect(digests).toEqual([]);
  });

  it('should_reject_out_of_range_reminder_preferences', () => {
    // Arrange & Act & Assert
    expect(() =>
      validateReminderPreferences({
        enabled: true,
        daysBefore: 0,
        notifyHour: 10,
        notifyMinute: 0,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateReminderPreferences({
        enabled: true,
        daysBefore: 3,
        notifyHour: 25,
        notifyMinute: 0,
      }),
    ).toThrow(ValidationError);
  });
});
