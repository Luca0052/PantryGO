import { normalizeProductName } from '../../../domain/constants/commonProducts';
import { MeasurementUnit } from '../../../domain/constants/pantryConstants';
import {
  applyConsumption,
  applyQuantityIncrement,
  InventoryItem,
} from '../../../domain/entities/InventoryItem';
import { ShoppingItem } from '../../../domain/entities/ShoppingList';
import { NotFoundError } from '../../../domain/errors/AppError';
import { EssentialItemsRepository } from '../../../domain/ports/EssentialItemsRepository';
import { InventoryRepository } from '../../../domain/ports/InventoryRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { ShoppingRepository } from '../../../domain/ports/ShoppingRepository';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface ConsumeInventoryItemCommand {
  readonly householdId: string;
  readonly itemId: string;
  readonly amountConsumed: number | null;
}

export interface ConsumeWithRestockResult {
  readonly item: InventoryItem;
  readonly reachedZero: boolean;
  readonly isEssential: boolean;
  readonly autoAddedShoppingItem: ShoppingItem | null;
  readonly autoAddedListId: string | null;
}

function resolveRestockUnit(unit: MeasurementUnit | null): MeasurementUnit {
  if (!unit || unit === 'g' || unit === 'ml') {
    return 'unidad';
  }
  return unit;
}

export class ConsumeInventoryItemUseCase {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
    private readonly onInventoryChanged?: (householdId: string) => Promise<void>,
    private readonly essentialItemsRepository?: EssentialItemsRepository,
    private readonly shoppingRepository?: ShoppingRepository,
  ) {}

  async consume(command: ConsumeInventoryItemCommand): Promise<InventoryItem> {
    const result = await this.consumeWithRestockCheck(command);
    return result.item;
  }

  async consumeWithRestockCheck(
    command: ConsumeInventoryItemCommand,
  ): Promise<ConsumeWithRestockResult> {
    const { session } = await this.guard.requireMembership(command.householdId);

    const existing = await this.inventoryRepository.findById(command.itemId, command.householdId);
    if (!existing) {
      throw new NotFoundError('No encontramos el alimento solicitado.', 'INVENTORY_ITEM_NOT_FOUND');
    }

    const updatedItem = applyConsumption(
      existing,
      command.amountConsumed,
      new Date().toISOString(),
    );
    const saved = await this.inventoryRepository.save(updatedItem);

    this.logger.info('Inventory item consumed', {
      action: 'consume_inventory_item',
      entity: 'inventory_item',
      entityId: saved.id,
    });

    if (this.onInventoryChanged) {
      await this.onInventoryChanged(command.householdId);
    }

    const reachedZero = saved.status === 'consumed';
    if (!reachedZero || !this.essentialItemsRepository || !this.shoppingRepository) {
      return {
        item: saved,
        reachedZero,
        isEssential: false,
        autoAddedShoppingItem: null,
        autoAddedListId: null,
      };
    }

    const normalizedName = normalizeProductName(saved.name);
    const isEssential = await this.essentialItemsRepository.isEssential(
      command.householdId,
      normalizedName,
    );

    if (!isEssential) {
      return {
        item: saved,
        reachedZero: true,
        isEssential: false,
        autoAddedShoppingItem: null,
        autoAddedListId: null,
      };
    }

    const autoAdded = await this.tryAutoRestockEssential(
      command.householdId,
      saved,
      normalizedName,
      session.userId,
    );

    return {
      item: saved,
      reachedZero: true,
      isEssential: true,
      autoAddedShoppingItem: autoAdded?.shoppingItem ?? null,
      autoAddedListId: autoAdded?.shoppingListId ?? null,
    };
  }

  async incrementQuantity(
    householdId: string,
    itemId: string,
    addedAmount: number,
  ): Promise<InventoryItem> {
    await this.guard.requireMembership(householdId);

    const existing = await this.inventoryRepository.findById(itemId, householdId);
    if (!existing) {
      throw new NotFoundError('No encontramos el alimento solicitado.', 'INVENTORY_ITEM_NOT_FOUND');
    }

    const incremented = applyQuantityIncrement(
      existing,
      addedAmount,
      new Date().toISOString(),
    );
    const saved = await this.inventoryRepository.save(incremented);

    if (this.onInventoryChanged) {
      await this.onInventoryChanged(householdId);
    }

    return saved;
  }

  async remove(householdId: string, itemId: string): Promise<void> {
    await this.guard.requireMembership(householdId);

    const existing = await this.inventoryRepository.findById(itemId, householdId);
    if (!existing) {
      throw new NotFoundError('No encontramos el alimento solicitado.', 'INVENTORY_ITEM_NOT_FOUND');
    }

    await this.inventoryRepository.delete(itemId, householdId);
    this.logger.info('Inventory item removed', {
      action: 'remove_inventory_item',
      entity: 'inventory_item',
      entityId: itemId,
    });

    if (this.onInventoryChanged) {
      await this.onInventoryChanged(householdId);
    }
  }

  private async tryAutoRestockEssential(
    householdId: string,
    consumedItem: InventoryItem,
    normalizedName: string,
    userId: string,
  ): Promise<{ shoppingItem: ShoppingItem; shoppingListId: string } | null> {
    if (!this.shoppingRepository) {
      return null;
    }

    const allInventory = await this.inventoryRepository.listByHousehold(householdId);
    const hasRemainingActiveStock = allInventory.some(
      (candidate) =>
        candidate.status === 'active' &&
        candidate.id !== consumedItem.id &&
        normalizeProductName(candidate.name) === normalizedName,
    );
    if (hasRemainingActiveStock) {
      return null;
    }

    const defaultList = await this.shoppingRepository.getOrCreateDefaultList(householdId);
    const currentListItems = await this.shoppingRepository.listItems(defaultList.id);
    const alreadyPendingOnList = currentListItems.some(
      (si) => !si.isCompleted && normalizeProductName(si.name) === normalizedName,
    );
    if (alreadyPendingOnList) {
      return null;
    }

    const createdShoppingItem = await this.shoppingRepository.createItem({
      shoppingListId: defaultList.id,
      name: consumedItem.name,
      quantity: 1,
      unit: resolveRestockUnit(consumedItem.unit),
      createdBy: userId,
    });

    this.logger.info('Auto-restocked essential item into shopping list', {
      action: 'auto_restock_essential',
      entity: 'shopping_item',
      entityId: createdShoppingItem.id,
    });

    return {
      shoppingItem: createdShoppingItem,
      shoppingListId: defaultList.id,
    };
  }
}
