import {
  InventoryStatus,
  StorageLocation,
} from '../../../domain/constants/pantryConstants';
import {
  filterAndSearchInventory,
  getExpiringSoonItems,
  InventoryItem,
} from '../../../domain/entities/InventoryItem';
import { InventoryRepository } from '../../../domain/ports/InventoryRepository';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface ListInventoryQuery {
  readonly householdId: string;
  readonly searchQuery?: string;
  readonly location?: StorageLocation | 'all';
  readonly status?: InventoryStatus;
  readonly referenceDateIso?: string;
}

export interface ListInventoryResult {
  readonly items: readonly InventoryItem[];
  readonly totalActiveCount: number;
  readonly expiringSoonItems: readonly InventoryItem[];
}

export class ListInventoryUseCase {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly guard: HouseholdAccessGuard,
  ) {}

  async execute(query: ListInventoryQuery): Promise<ListInventoryResult> {
    await this.guard.requireMembership(query.householdId);

    const allItems = await this.inventoryRepository.listByHousehold(query.householdId);
    const activeItems = allItems.filter((item) => item.status === 'active');
    const filtered = filterAndSearchInventory(
      allItems,
      query.searchQuery ?? '',
      query.location ?? 'all',
      query.status ?? 'active',
    );
    const todayIso = query.referenceDateIso ?? new Date().toISOString().slice(0, 10);
    const expiringSoonItems = getExpiringSoonItems(activeItems, todayIso);

    return {
      items: filtered,
      totalActiveCount: activeItems.length,
      expiringSoonItems,
    };
  }
}
