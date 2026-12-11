import { MeasurementUnit, StorageLocation } from '../../../domain/constants/pantryConstants';
import { InventoryItem } from '../../../domain/entities/InventoryItem';
import {
  ShoppingItem,
  ShoppingItemDraft,
  validateShoppingItemDraft,
} from '../../../domain/entities/ShoppingList';
import { ConflictError, NotFoundError } from '../../../domain/errors/AppError';
import { InventoryRepository } from '../../../domain/ports/InventoryRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { ShoppingRepository } from '../../../domain/ports/ShoppingRepository';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface AddShoppingItemCommand extends ShoppingItemDraft {
  readonly householdId: string;
  readonly shoppingListId: string;
}

export interface UpdateShoppingItemCommand {
  readonly householdId: string;
  readonly shoppingListId: string;
  readonly itemId: string;
  readonly patch: {
    readonly name?: string;
    readonly quantity?: number | null;
    readonly unit?: MeasurementUnit | null;
  };
}

export interface MoveShoppingItemToInventoryCommand {
  readonly householdId: string;
  readonly shoppingListId: string;
  readonly itemId: string;
  readonly location: StorageLocation;
}

export class ManageShoppingItemUseCase {
  constructor(
    private readonly shoppingRepository: ShoppingRepository,
    private readonly inventoryRepository: InventoryRepository,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
  ) {}

  async addItem(command: AddShoppingItemCommand): Promise<ShoppingItem> {
    const { session } = await this.guard.requireMembership(command.householdId);
    await this.requireOwnedList(command.shoppingListId, command.householdId);

    const validated = validateShoppingItemDraft(command);
    const created = await this.shoppingRepository.createItem({
      ...validated,
      shoppingListId: command.shoppingListId,
      createdBy: session.userId,
    });

    this.logger.info('Shopping item added', {
      action: 'add_shopping_item',
      entity: 'shopping_item',
      entityId: created.id,
    });
    return created;
  }

  async updateItem(command: UpdateShoppingItemCommand): Promise<ShoppingItem> {
    await this.guard.requireMembership(command.householdId);
    await this.requireOwnedList(command.shoppingListId, command.householdId);

    const existing = await this.requireItem(command.itemId, command.shoppingListId);
    const validated = validateShoppingItemDraft({
      name: command.patch.name ?? existing.name,
      quantity: command.patch.quantity !== undefined ? command.patch.quantity : existing.quantity,
      unit: command.patch.unit !== undefined ? command.patch.unit : existing.unit,
    });

    return this.shoppingRepository.saveItem({
      ...existing,
      ...validated,
      updatedAt: new Date().toISOString(),
    });
  }

  async toggleCompleted(
    householdId: string,
    shoppingListId: string,
    itemId: string,
    isCompleted: boolean,
  ): Promise<ShoppingItem> {
    await this.guard.requireMembership(householdId);
    await this.requireOwnedList(shoppingListId, householdId);

    const existing = await this.requireItem(itemId, shoppingListId);
    return this.shoppingRepository.saveItem({
      ...existing,
      isCompleted,
      updatedAt: new Date().toISOString(),
    });
  }

  async deleteItem(householdId: string, shoppingListId: string, itemId: string): Promise<void> {
    await this.guard.requireMembership(householdId);
    await this.requireOwnedList(shoppingListId, householdId);
    await this.requireItem(itemId, shoppingListId);
    await this.shoppingRepository.deleteItem(itemId, shoppingListId);
  }

  async confirmAddCompletedToInventory(
    command: MoveShoppingItemToInventoryCommand,
  ): Promise<InventoryItem> {
    const { session } = await this.guard.requireMembership(command.householdId);
    await this.requireOwnedList(command.shoppingListId, command.householdId);

    const shoppingItem = await this.requireItem(command.itemId, command.shoppingListId);
    const idempotencyKey = `shopping:${shoppingItem.id}`;

    const alreadyCreated = await this.inventoryRepository.findByIdempotencyKey(
      command.householdId,
      idempotencyKey,
    );
    if (alreadyCreated) {
      return alreadyCreated;
    }

    if (shoppingItem.addedToInventory) {
      throw new ConflictError(
        'Este artículo ya fue incorporado al inventario.',
        'SHOPPING_ITEM_ALREADY_ADDED',
      );
    }

    const createdInventoryItem = await this.inventoryRepository.create({
      householdId: command.householdId,
      name: shoppingItem.name,
      quantity: shoppingItem.quantity,
      unit: shoppingItem.unit,
      location: command.location,
      purchasedAt: new Date().toISOString().slice(0, 10),
      expirationDate: null,
      notes: null,
      createdBy: session.userId,
      idempotencyKey,
    });

    await this.shoppingRepository.saveItem({
      ...shoppingItem,
      isCompleted: true,
      addedToInventory: true,
      updatedAt: new Date().toISOString(),
    });

    this.logger.info('Completed shopping item added to inventory', {
      action: 'shopping_to_inventory',
      entity: 'inventory_item',
      entityId: createdInventoryItem.id,
    });

    return createdInventoryItem;
  }

  private async requireOwnedList(listId: string, householdId: string): Promise<void> {
    const list = await this.shoppingRepository.findListById(listId, householdId);
    if (!list) {
      throw new NotFoundError('No encontramos la lista de compras.', 'SHOPPING_LIST_NOT_FOUND');
    }
  }

  private async requireItem(itemId: string, listId: string): Promise<ShoppingItem> {
    const item = await this.shoppingRepository.findItemById(itemId, listId);
    if (!item) {
      throw new NotFoundError('No encontramos el artículo solicitado.', 'SHOPPING_ITEM_NOT_FOUND');
    }
    return item;
  }
}
