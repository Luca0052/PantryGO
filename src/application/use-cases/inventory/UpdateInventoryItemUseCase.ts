import {
  InventoryItem,
  InventoryItemDraft,
  validateInventoryItemDraft,
} from '../../../domain/entities/InventoryItem';
import { NotFoundError } from '../../../domain/errors/AppError';
import { InventoryRepository } from '../../../domain/ports/InventoryRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface UpdateInventoryItemCommand {
  readonly householdId: string;
  readonly itemId: string;
  readonly patch: Partial<InventoryItemDraft>;
}

export class UpdateInventoryItemUseCase {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
    private readonly onInventoryChanged?: (householdId: string) => Promise<void>,
  ) {}

  async execute(command: UpdateInventoryItemCommand): Promise<InventoryItem> {
    await this.guard.requireMembership(command.householdId);

    const existing = await this.inventoryRepository.findById(command.itemId, command.householdId);
    if (!existing) {
      throw new NotFoundError('No encontramos el alimento solicitado.', 'INVENTORY_ITEM_NOT_FOUND');
    }

    const mergedDraft = validateInventoryItemDraft({
      name: command.patch.name ?? existing.name,
      quantity: command.patch.quantity !== undefined ? command.patch.quantity : existing.quantity,
      unit: command.patch.unit !== undefined ? command.patch.unit : existing.unit,
      location: command.patch.location ?? existing.location,
      purchasedAt:
        command.patch.purchasedAt !== undefined ? command.patch.purchasedAt : existing.purchasedAt,
      expirationDate:
        command.patch.expirationDate !== undefined
          ? command.patch.expirationDate
          : existing.expirationDate,
      notes: command.patch.notes !== undefined ? command.patch.notes : existing.notes,
    });

    const updated = await this.inventoryRepository.save({
      ...existing,
      ...mergedDraft,
      updatedAt: new Date().toISOString(),
    });

    this.logger.info('Inventory item updated', {
      action: 'update_inventory_item',
      entity: 'inventory_item',
      entityId: updated.id,
    });

    if (this.onInventoryChanged) {
      await this.onInventoryChanged(command.householdId);
    }

    return updated;
  }
}
