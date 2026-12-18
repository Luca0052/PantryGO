import { normalizeProductName } from '../../../domain/constants/commonProducts';
import { InventoryItem } from '../../../domain/entities/InventoryItem';
import {
  assertReceiptTransition,
  ConfirmedReceiptItemInput,
  Receipt,
  ReceiptItem,
  validateConfirmedReceiptItems,
} from '../../../domain/entities/Receipt';
import { NotFoundError } from '../../../domain/errors/AppError';
import { InventoryRepository } from '../../../domain/ports/InventoryRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { ReceiptRepository } from '../../../domain/ports/ReceiptRepository';
import { ShoppingRepository } from '../../../domain/ports/ShoppingRepository';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface ConfirmReceiptCommand {
  readonly householdId: string;
  readonly receiptId: string;
  readonly items: readonly ConfirmedReceiptItemInput[];
}

export interface ConfirmReceiptResult {
  readonly receipt: Receipt;
  readonly addedItems: readonly InventoryItem[];
  readonly alreadyConfirmed: boolean;
  readonly completedShoppingCount?: number;
}

export class ConfirmReceiptUseCase {
  constructor(
    private readonly receiptRepository: ReceiptRepository,
    private readonly inventoryRepository: InventoryRepository,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
    private readonly onInventoryChanged?: (householdId: string) => Promise<void>,
    private readonly shoppingRepository?: ShoppingRepository,
  ) {}

  async execute(command: ConfirmReceiptCommand): Promise<ConfirmReceiptResult> {
    const { session } = await this.guard.requireMembership(command.householdId);

    const receipt = await this.receiptRepository.findById(command.receiptId, command.householdId);
    if (!receipt) {
      throw new NotFoundError('No encontramos el ticket solicitado.', 'RECEIPT_NOT_FOUND');
    }

    if (receipt.status === 'confirmed') {
      return {
        receipt,
        addedItems: [],
        alreadyConfirmed: true,
        completedShoppingCount: 0,
      };
    }

    assertReceiptTransition(receipt.status, 'confirmed');
    const validatedSelected = validateConfirmedReceiptItems(command.items);
    const existingReceiptItems = await this.receiptRepository.listItems(receipt.id);
    const byId = new Map(command.items.map((item) => [item.receiptItemId, item]));

    const updatedReceiptItems: ReceiptItem[] = existingReceiptItems.map((existing) => {
      const edited = byId.get(existing.id);
      if (!edited) {
        return existing;
      }
      return {
        ...existing,
        isSelected: edited.isSelected,
        confirmedName: edited.name.trim() || existing.confirmedName,
        confirmedQuantity: edited.quantity,
        confirmedUnit: edited.unit,
        confirmedLocation: edited.location,
      };
    });

    await this.receiptRepository.updateItemsSelectionAndEdits(receipt.id, updatedReceiptItems);

    const pendingCreations = [];
    const existingCreated: InventoryItem[] = [];

    for (const item of validatedSelected) {
      const idempotencyKey = `receipt:${receipt.id}:${item.receiptItemId}`;
      const existingInv = await this.inventoryRepository.findByIdempotencyKey(
        command.householdId,
        idempotencyKey,
      );
      if (existingInv) {
        existingCreated.push(existingInv);
        continue;
      }

      pendingCreations.push({
        householdId: command.householdId,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        location: item.location,
        purchasedAt: receipt.purchaseDate,
        expirationDate: null,
        notes: receipt.merchant ? `Ticket: ${receipt.merchant}` : null,
        createdBy: session.userId,
        idempotencyKey,
      });
    }

    const newlyCreated =
      pendingCreations.length > 0
        ? await this.inventoryRepository.createMany(pendingCreations)
        : [];

    const confirmedReceipt = await this.receiptRepository.updateStatus(
      receipt.id,
      command.householdId,
      'confirmed',
      null,
    );

    let completedShoppingCount = 0;
    if (this.shoppingRepository && validatedSelected.length > 0) {
      try {
        const confirmedNames = new Set(
          validatedSelected
            .map((item) => normalizeProductName(item.name))
            .filter((name) => name.length > 0),
        );
        if (confirmedNames.size > 0) {
          const defaultList = await this.shoppingRepository.getOrCreateDefaultList(
            command.householdId,
          );
          const shoppingItems = await this.shoppingRepository.listItems(defaultList.id);
          const nowIso = new Date().toISOString();

          for (const shopItem of shoppingItems) {
            if (!shopItem.isCompleted && confirmedNames.has(normalizeProductName(shopItem.name))) {
              await this.shoppingRepository.saveItem({
                ...shopItem,
                isCompleted: true,
                addedToInventory: true,
                updatedAt: nowIso,
              });
              completedShoppingCount += 1;
            }
          }
        }
      } catch {
        this.logger.warn('Failed to sync shopping list after receipt confirmation', {
          action: 'confirm_receipt_shopping_sync_failed',
          entity: 'receipt',
          entityId: receipt.id,
        });
      }
    }

    this.logger.info('Receipt confirmed and items incorporated to inventory', {
      action: 'confirm_receipt',
      entity: 'receipt',
      entityId: receipt.id,
      addedCount: newlyCreated.length,
      completedShoppingCount,
    });

    if (this.onInventoryChanged) {
      await this.onInventoryChanged(command.householdId);
    }

    return {
      receipt: confirmedReceipt,
      addedItems: [...existingCreated, ...newlyCreated],
      alreadyConfirmed: false,
      completedShoppingCount,
    };
  }
}
