import { applyConsumption, InventoryItem } from '../../../domain/entities/InventoryItem';
import { NotFoundError } from '../../../domain/errors/AppError';
import { InventoryRepository } from '../../../domain/ports/InventoryRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface ConsumeInventoryItemCommand {
  readonly householdId: string;
  readonly itemId: string;
  readonly amountConsumed: number | null;
}

export class ConsumeInventoryItemUseCase {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
    private readonly onInventoryChanged?: (householdId: string) => Promise<void>,
  ) {}

  async consume(command: ConsumeInventoryItemCommand): Promise<InventoryItem> {
    await this.guard.requireMembership(command.householdId);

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
}
