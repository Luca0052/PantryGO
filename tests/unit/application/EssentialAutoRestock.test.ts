import { HouseholdAccessGuard } from '../../../src/application/services/HouseholdAccessGuard';
import { AddInventoryItemUseCase } from '../../../src/application/use-cases/inventory/AddInventoryItemUseCase';
import { ConsumeInventoryItemUseCase } from '../../../src/application/use-cases/inventory/ConsumeInventoryItemUseCase';
import { ManageEssentialItemsUseCase } from '../../../src/application/use-cases/inventory/ManageEssentialItemsUseCase';
import { GetShoppingListUseCase } from '../../../src/application/use-cases/shopping/GetShoppingListUseCase';
import { ManageShoppingItemUseCase } from '../../../src/application/use-cases/shopping/ManageShoppingItemUseCase';
import {
  FakeAuthPort,
  FakeLogger,
  InMemoryEssentialItemsRepository,
  InMemoryHouseholdRepository,
  InMemoryInventoryRepository,
  InMemoryShoppingRepository,
} from '../../helpers/inMemoryAdapters';

describe('Essential items smart auto-restock and +/- quantity adjustments', () => {
  function setup() {
    const authPort = new FakeAuthPort();
    authPort.currentSession = { userId: 'user-1', email: 'u@e.com', displayName: null };
    const householdRepo = new InMemoryHouseholdRepository();
    householdRepo.seedMembership('hh-1', 'user-1', 'owner');

    const inventoryRepo = new InMemoryInventoryRepository();
    const essentialsRepo = new InMemoryEssentialItemsRepository();
    const shoppingRepo = new InMemoryShoppingRepository();
    const logger = new FakeLogger();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);

    return {
      shoppingRepo,
      addItem: new AddInventoryItemUseCase(inventoryRepo, guard, logger),
      manageEssentials: new ManageEssentialItemsUseCase(essentialsRepo, guard, logger),
      getShopping: new GetShoppingListUseCase(shoppingRepo, guard),
      manageShopping: new ManageShoppingItemUseCase(shoppingRepo, inventoryRepo, guard, logger),
      consumeItem: new ConsumeInventoryItemUseCase(
        inventoryRepo,
        guard,
        logger,
        undefined,
        essentialsRepo,
        shoppingRepo,
      ),
    };
  }

  it('should_auto_add_essential_item_to_shopping_list_when_last_unit_reaches_zero', async () => {
    // Arrange
    const { addItem, manageEssentials, consumeItem, shoppingRepo } = setup();
    const milk = await addItem.execute({
      householdId: 'hh-1',
      name: 'Leche entera',
      quantity: 1,
      unit: 'L',
      location: 'fridge',
      purchasedAt: null,
      expirationDate: null,
      notes: null,
    });
    await manageEssentials.toggleEssential('hh-1', 'Leche entera', 'L');

    // Act
    const outcome = await consumeItem.consumeWithRestockCheck({
      householdId: 'hh-1',
      itemId: milk.id,
      amountConsumed: 1,
    });

    // Assert
    expect(outcome.reachedZero).toBe(true);
    expect(outcome.isEssential).toBe(true);
    expect(outcome.autoAddedShoppingItem).not.toBeNull();
    expect(outcome.autoAddedShoppingItem?.name).toBe('Leche entera');
    expect(shoppingRepo.items).toHaveLength(1);
  });

  it('should_not_auto_add_essential_item_when_another_active_pack_remains_in_household', async () => {
    // Arrange
    const { addItem, manageEssentials, consumeItem, shoppingRepo } = setup();
    const openMilk = await addItem.execute({
      householdId: 'hh-1',
      name: 'Leche entera',
      quantity: 1,
      unit: 'L',
      location: 'fridge',
      purchasedAt: null,
      expirationDate: null,
      notes: null,
    });
    await addItem.execute({
      householdId: 'hh-1',
      name: '  leche   entera ',
      quantity: 1,
      unit: 'L',
      location: 'pantry',
      purchasedAt: null,
      expirationDate: null,
      notes: null,
    });
    await manageEssentials.toggleEssential('hh-1', 'Leche entera', 'L');

    // Act
    const outcome = await consumeItem.consumeWithRestockCheck({
      householdId: 'hh-1',
      itemId: openMilk.id,
      amountConsumed: null,
    });

    // Assert
    expect(outcome.reachedZero).toBe(true);
    expect(outcome.isEssential).toBe(true);
    expect(outcome.autoAddedShoppingItem).toBeNull();
    expect(shoppingRepo.items).toHaveLength(0);
  });

  it('should_not_duplicate_essential_item_when_already_pending_on_shopping_list', async () => {
    // Arrange
    const { addItem, manageEssentials, getShopping, manageShopping, consumeItem, shoppingRepo } =
      setup();
    const yerba = await addItem.execute({
      householdId: 'hh-1',
      name: 'Yerba mate',
      quantity: 1,
      unit: 'kg',
      location: 'pantry',
      purchasedAt: null,
      expirationDate: null,
      notes: null,
    });
    await manageEssentials.toggleEssential('hh-1', 'Yerba mate', 'kg');

    const listSnap = await getShopping.execute('hh-1');
    await manageShopping.addItem({
      householdId: 'hh-1',
      shoppingListId: listSnap.list.id,
      name: 'yerba mate',
      quantity: 1,
      unit: 'kg',
    });

    // Act
    const outcome = await consumeItem.consumeWithRestockCheck({
      householdId: 'hh-1',
      itemId: yerba.id,
      amountConsumed: null,
    });

    // Assert
    expect(outcome.autoAddedShoppingItem).toBeNull();
    expect(shoppingRepo.items).toHaveLength(1);
  });

  it('should_increment_item_quantity_with_quick_plus_action', async () => {
    // Arrange
    const { addItem, consumeItem } = setup();
    const eggs = await addItem.execute({
      householdId: 'hh-1',
      name: 'Huevos',
      quantity: 6,
      unit: 'unidad',
      location: 'fridge',
      purchasedAt: null,
      expirationDate: null,
      notes: null,
    });

    // Act
    const incremented = await consumeItem.incrementQuantity('hh-1', eggs.id, 1);

    // Assert
    expect(incremented.quantity).toBe(7);
  });
});
