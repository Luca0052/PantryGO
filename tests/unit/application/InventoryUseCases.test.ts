import { HouseholdAccessGuard } from '../../../src/application/services/HouseholdAccessGuard';
import { AddInventoryItemUseCase } from '../../../src/application/use-cases/inventory/AddInventoryItemUseCase';
import { ConsumeInventoryItemUseCase } from '../../../src/application/use-cases/inventory/ConsumeInventoryItemUseCase';
import { ListInventoryUseCase } from '../../../src/application/use-cases/inventory/ListInventoryUseCase';
import { UpdateInventoryItemUseCase } from '../../../src/application/use-cases/inventory/UpdateInventoryItemUseCase';
import { ForbiddenError } from '../../../src/domain/errors/AppError';
import {
  FakeAuthPort,
  FakeLogger,
  InMemoryHouseholdRepository,
  InMemoryInventoryRepository,
} from '../../helpers/inMemoryAdapters';

describe('Inventory use cases', () => {
  function setup() {
    const authPort = new FakeAuthPort();
    authPort.currentSession = { userId: 'user-1', email: 'u@e.com', displayName: null };
    const householdRepo = new InMemoryHouseholdRepository();
    householdRepo.seedMembership('hh-1', 'user-1', 'owner');
    householdRepo.seedMembership('hh-other', 'user-2', 'owner');

    const inventoryRepo = new InMemoryInventoryRepository();
    const logger = new FakeLogger();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);

    return {
      addItem: new AddInventoryItemUseCase(inventoryRepo, guard, logger),
      updateItem: new UpdateInventoryItemUseCase(inventoryRepo, guard, logger),
      consumeItem: new ConsumeInventoryItemUseCase(inventoryRepo, guard, logger),
      listItems: new ListInventoryUseCase(inventoryRepo, guard),
    };
  }

  it('should_add_update_and_partially_consume_inventory_item', async () => {
    // Arrange
    const { addItem, updateItem, consumeItem, listItems } = setup();

    // Act
    const created = await addItem.execute({
      householdId: 'hh-1',
      name: 'Yogur firme',
      quantity: 3,
      unit: 'unidad',
      location: 'fridge',
      purchasedAt: '2026-12-09',
      expirationDate: '2026-12-12',
      notes: null,
    });
    const moved = await updateItem.execute({
      householdId: 'hh-1',
      itemId: created.id,
      patch: { location: 'freezer' },
    });
    const afterPartialConsume = await consumeItem.consume({
      householdId: 'hh-1',
      itemId: created.id,
      amountConsumed: 1,
    });
    const listed = await listItems.execute({
      householdId: 'hh-1',
      location: 'freezer',
      referenceDateIso: '2026-12-10',
    });

    // Assert
    expect(moved.location).toBe('freezer');
    expect(afterPartialConsume.quantity).toBe(2);
    expect(afterPartialConsume.status).toBe('active');
    expect(listed.items).toHaveLength(1);
    expect(listed.expiringSoonItems.map((i) => i.id)).toEqual([created.id]);
  });

  it('should_deduplicate_add_when_idempotency_key_repeats', async () => {
    // Arrange
    const { addItem, listItems } = setup();

    // Act
    const first = await addItem.execute({
      householdId: 'hh-1',
      name: 'Fideos',
      quantity: 2,
      unit: 'paquete',
      location: 'pantry',
      purchasedAt: null,
      expirationDate: null,
      notes: null,
      idempotencyKey: 'retry-key-1',
    });
    const second = await addItem.execute({
      householdId: 'hh-1',
      name: 'Fideos',
      quantity: 2,
      unit: 'paquete',
      location: 'pantry',
      purchasedAt: null,
      expirationDate: null,
      notes: null,
      idempotencyKey: 'retry-key-1',
    });
    const all = await listItems.execute({ householdId: 'hh-1' });

    // Assert
    expect(second.id).toBe(first.id);
    expect(all.totalActiveCount).toBe(1);
  });

  it('should_forbid_reading_or_modifying_inventory_from_another_household', async () => {
    // Arrange
    const { listItems, addItem } = setup();

    // Act & Assert
    await expect(listItems.execute({ householdId: 'hh-other' })).rejects.toThrow(ForbiddenError);
    await expect(
      addItem.execute({
        householdId: 'hh-other',
        name: 'Harina',
        quantity: 1,
        unit: 'kg',
        location: 'pantry',
        purchasedAt: null,
        expirationDate: null,
        notes: null,
      }),
    ).rejects.toThrow(ForbiddenError);
  });
});
