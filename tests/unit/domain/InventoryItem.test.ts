import {
  applyConsumption,
  calculateExpirationUrgency,
  filterAndSearchInventory,
  getExpiringSoonItems,
  InventoryItem,
  validateInventoryItemDraft,
} from '../../../src/domain/entities/InventoryItem';
import {
  InvalidStateTransitionError,
  ValidationError,
} from '../../../src/domain/errors/AppError';

function buildItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'item-1',
    householdId: 'hh-1',
    productId: null,
    name: 'Leche entera',
    quantity: 2,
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

describe('InventoryItem domain rules', () => {
  it('should_preserve_null_expiration_date_when_only_purchase_date_is_provided', () => {
    // Arrange
    const draft = {
      name: '  Leche entera  ',
      quantity: 1,
      unit: 'L' as const,
      location: 'fridge' as const,
      purchasedAt: '2026-12-10',
      expirationDate: null,
      notes: '  ',
    };

    // Act
    const validated = validateInventoryItemDraft(draft);

    // Assert
    expect(validated.name).toBe('Leche entera');
    expect(validated.expirationDate).toBeNull();
    expect(validated.notes).toBeNull();
  });

  it('should_throw_validation_error_when_quantity_is_negative', () => {
    // Arrange
    const draft = {
      name: 'Arroz',
      quantity: -1,
      unit: 'kg' as const,
      location: 'pantry' as const,
      purchasedAt: null,
      expirationDate: null,
      notes: null,
    };

    // Act & Assert
    expect(() => validateInventoryItemDraft(draft)).toThrow(ValidationError);
  });

  it('should_reduce_quantity_on_partial_consumption_and_keep_item_active', () => {
    // Arrange
    const item = buildItem({ quantity: 2.5, unit: 'L' });

    // Act
    const updated = applyConsumption(item, 1, '2026-12-10T12:00:00.000Z');

    // Assert
    expect(updated.quantity).toBe(1.5);
    expect(updated.status).toBe('active');
    expect(item.quantity).toBe(2.5);
  });

  it('should_mark_item_consumed_when_remaining_quantity_reaches_zero', () => {
    // Arrange
    const item = buildItem({ quantity: 1 });

    // Act
    const updated = applyConsumption(item, 1, '2026-12-10T12:00:00.000Z');

    // Assert
    expect(updated.quantity).toBe(0);
    expect(updated.status).toBe('consumed');
  });

  it('should_throw_invalid_state_transition_when_consuming_already_consumed_item', () => {
    // Arrange
    const item = buildItem({ status: 'consumed', quantity: 0 });

    // Act & Assert
    expect(() => applyConsumption(item, 1, '2026-12-10T12:00:00.000Z')).toThrow(
      InvalidStateTransitionError,
    );
  });

  it('should_identify_expiring_soon_and_expired_items_sorted_by_date', () => {
    // Arrange
    const items: InventoryItem[] = [
      buildItem({ id: 'a', name: 'Sin fecha', expirationDate: null }),
      buildItem({ id: 'b', name: 'Fresco', expirationDate: '2026-12-25' }),
      buildItem({ id: 'c', name: 'Por vencer', expirationDate: '2026-12-12' }),
      buildItem({ id: 'd', name: 'Vencido', expirationDate: '2026-12-09' }),
    ];

    // Act
    const soon = getExpiringSoonItems(items, '2026-12-10', 3);

    // Assert
    expect(soon.map((i) => i.id)).toEqual(['d', 'c']);
    expect(calculateExpirationUrgency('2026-12-12', '2026-12-10')).toBe('expiring_soon');
    expect(calculateExpirationUrgency('2026-12-09', '2026-12-10')).toBe('expired');
    expect(calculateExpirationUrgency(null, '2026-12-10')).toBe('none');
  });

  it('should_filter_inventory_by_location_and_search_query', () => {
    // Arrange
    const items: InventoryItem[] = [
      buildItem({ id: '1', name: 'Leche descremada', location: 'fridge' }),
      buildItem({ id: '2', name: 'Arroz integral', location: 'pantry' }),
      buildItem({ id: '3', name: 'Leche en polvo', location: 'pantry' }),
    ];

    // Act
    const pantryMilk = filterAndSearchInventory(items, 'leche', 'pantry');

    // Assert
    expect(pantryMilk.map((i) => i.id)).toEqual(['3']);
  });
});
