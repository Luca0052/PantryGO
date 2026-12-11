import { InventoryItem, InventoryItemDraft } from '../entities/InventoryItem';

export interface CreateInventoryItemInput extends InventoryItemDraft {
  readonly householdId: string;
  readonly createdBy: string;
  readonly idempotencyKey: string | null;
}

export interface UpdateInventoryItemInput {
  readonly itemId: string;
  readonly householdId: string;
  readonly patch: Partial<InventoryItemDraft>;
}

export interface InventoryRepository {
  listByHousehold(householdId: string): Promise<readonly InventoryItem[]>;
  findById(itemId: string, householdId: string): Promise<InventoryItem | null>;
  findByIdempotencyKey(householdId: string, idempotencyKey: string): Promise<InventoryItem | null>;
  create(input: CreateInventoryItemInput): Promise<InventoryItem>;
  createMany(inputs: readonly CreateInventoryItemInput[]): Promise<readonly InventoryItem[]>;
  save(item: InventoryItem): Promise<InventoryItem>;
  delete(itemId: string, householdId: string): Promise<void>;
}
