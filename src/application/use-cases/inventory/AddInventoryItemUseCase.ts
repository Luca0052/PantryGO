import {
  InventoryItem,
  InventoryItemDraft,
  validateInventoryItemDraft,
} from '../../../domain/entities/InventoryItem';
import { InventoryRepository } from '../../../domain/ports/InventoryRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface AddInventoryItemCommand extends InventoryItemDraft {
  readonly householdId: string;
  readonly idempotencyKey?: string | null;
}

export class AddInventoryItemUseCase {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
    private readonly onInventoryChanged?: (householdId: string) => Promise<void>,
  ) {}

  async execute(command: AddInventoryItemCommand): Promise<InventoryItem> {
    const { session } = await this.guard.requireMembership(command.householdId);
    const validatedDraft = validateInventoryItemDraft(command);

    const idempotencyKey = command.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existing = await this.inventoryRepository.findByIdempotencyKey(
        command.householdId,
        idempotencyKey,
      );
      if (existing) {
        return existing;
      }
    }

    const created = await this.inventoryRepository.create({
      ...validatedDraft,
      householdId: command.householdId,
      createdBy: session.userId,
      idempotencyKey,
    });

    this.logger.info('Inventory item added', {
      action: 'add_inventory_item',
      entity: 'inventory_item',
      entityId: created.id,
    });

    if (this.onInventoryChanged) {
      await this.onInventoryChanged(command.householdId);
    }

    return created;
  }
}
