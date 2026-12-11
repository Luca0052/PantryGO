import { ShoppingItem, ShoppingItemDraft, ShoppingList } from '../entities/ShoppingList';

export interface CreateShoppingItemInput extends ShoppingItemDraft {
  readonly shoppingListId: string;
  readonly createdBy: string;
}

export interface ShoppingRepository {
  getOrCreateDefaultList(householdId: string): Promise<ShoppingList>;
  findListById(listId: string, householdId: string): Promise<ShoppingList | null>;
  listItems(shoppingListId: string): Promise<readonly ShoppingItem[]>;
  findItemById(itemId: string, shoppingListId: string): Promise<ShoppingItem | null>;
  createItem(input: CreateShoppingItemInput): Promise<ShoppingItem>;
  saveItem(item: ShoppingItem): Promise<ShoppingItem>;
  deleteItem(itemId: string, shoppingListId: string): Promise<void>;
}
