import { ShoppingItem, ShoppingList } from '../../../domain/entities/ShoppingList';
import { ShoppingRepository } from '../../../domain/ports/ShoppingRepository';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface ShoppingListSnapshot {
  readonly list: ShoppingList;
  readonly items: readonly ShoppingItem[];
}

export class GetShoppingListUseCase {
  constructor(
    private readonly shoppingRepository: ShoppingRepository,
    private readonly guard: HouseholdAccessGuard,
  ) {}

  async execute(householdId: string): Promise<ShoppingListSnapshot> {
    await this.guard.requireMembership(householdId);
    const list = await this.shoppingRepository.getOrCreateDefaultList(householdId);
    const items = await this.shoppingRepository.listItems(list.id);

    return { list, items };
  }
}
