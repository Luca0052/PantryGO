import { HouseholdAccessGuard } from '../../../src/application/services/HouseholdAccessGuard';
import { GetShoppingListUseCase } from '../../../src/application/use-cases/shopping/GetShoppingListUseCase';
import { ManageShoppingItemUseCase } from '../../../src/application/use-cases/shopping/ManageShoppingItemUseCase';
import { ForbiddenError } from '../../../src/domain/errors/AppError';
import {
  FakeAuthPort,
  FakeLogger,
  InMemoryHouseholdRepository,
  InMemoryInventoryRepository,
  InMemoryShoppingRepository,
} from '../../helpers/inMemoryAdapters';

describe('Shopping use cases', () => {
  function setup() {
    const authPort = new FakeAuthPort();
    authPort.currentSession = { userId: 'user-1', email: 'u@e.com', displayName: null };
    const householdRepo = new InMemoryHouseholdRepository();
    householdRepo.seedMembership('hh-1', 'user-1', 'owner');
    householdRepo.seedMembership('hh-other', 'user-2', 'owner');

    const shoppingRepo = new InMemoryShoppingRepository();
    const inventoryRepo = new InMemoryInventoryRepository();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);
    const logger = new FakeLogger();

    return {
      inventoryRepo,
      getList: new GetShoppingListUseCase(shoppingRepo, guard),
      manageItem: new ManageShoppingItemUseCase(shoppingRepo, inventoryRepo, guard, logger),
    };
  }

  it('should_require_explicit_confirmation_before_adding_completed_item_to_inventory', async () => {
    // Arrange
    const { getList, manageItem, inventoryRepo } = setup();
    const snapshot = await getList.execute('hh-1');
    const item = await manageItem.addItem({
      householdId: 'hh-1',
      shoppingListId: snapshot.list.id,
      name: 'Yerba mate',
      quantity: 1,
      unit: 'kg',
    });

    // Act: mark completed first — inventory must still be empty!
    await manageItem.toggleCompleted('hh-1', snapshot.list.id, item.id, true);
    expect(inventoryRepo.items).toHaveLength(0);

    // Explicit user confirmation to add to inventory
    const createdInv = await manageItem.confirmAddCompletedToInventory({
      householdId: 'hh-1',
      shoppingListId: snapshot.list.id,
      itemId: item.id,
      location: 'pantry',
    });

    // Retry must be idempotent
    const retriedInv = await manageItem.confirmAddCompletedToInventory({
      householdId: 'hh-1',
      shoppingListId: snapshot.list.id,
      itemId: item.id,
      location: 'pantry',
    });

    // Assert
    expect(createdInv.name).toBe('Yerba mate');
    expect(createdInv.location).toBe('pantry');
    expect(retriedInv.id).toBe(createdInv.id);
    expect(inventoryRepo.items).toHaveLength(1);
  });

  it('should_forbid_accessing_shopping_list_of_another_household', async () => {
    // Arrange
    const { getList } = setup();

    // Act & Assert
    await expect(getList.execute('hh-other')).rejects.toThrow(ForbiddenError);
  });
});
