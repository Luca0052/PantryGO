import { ReceiptStatus } from '../constants/pantryConstants';
import { Receipt, ReceiptItem } from '../entities/Receipt';

export interface CreateReceiptInput {
  readonly householdId: string;
  readonly uploadedBy: string;
  readonly storagePath: string;
  readonly idempotencyKey: string | null;
}

export interface ReceiptRepository {
  listByHousehold(householdId: string): Promise<readonly Receipt[]>;
  findById(receiptId: string, householdId: string): Promise<Receipt | null>;
  findByIdempotencyKey(householdId: string, idempotencyKey: string): Promise<Receipt | null>;
  create(input: CreateReceiptInput): Promise<Receipt>;
  updateStatus(
    receiptId: string,
    householdId: string,
    status: ReceiptStatus,
    errorMessage?: string | null,
  ): Promise<Receipt>;
  listItems(receiptId: string): Promise<readonly ReceiptItem[]>;
  updateItemsSelectionAndEdits(
    receiptId: string,
    items: readonly ReceiptItem[],
  ): Promise<void>;
  delete(receiptId: string, householdId: string): Promise<void>;
}
