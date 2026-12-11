import { SupabaseClient } from '@supabase/supabase-js';
import { ShoppingItem, ShoppingList } from '../../domain/entities/ShoppingList';
import {
  CreateShoppingItemInput,
  ShoppingRepository,
} from '../../domain/ports/ShoppingRepository';
import {
  mapShoppingItemRow,
  mapShoppingListRow,
  mapSupabaseError,
  ShoppingItemRow,
  ShoppingListRow,
} from './mappers';

export class SupabaseShoppingRepository implements ShoppingRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async getOrCreateDefaultList(householdId: string): Promise<ShoppingList> {
    const { data, error } = await this.supabase
      .from('shopping_lists')
      .select('*')
      .eq('household_id', householdId)
      .order('created_at', { ascending: true })
      .limit(1);

    if (error) {
      throw mapSupabaseError(error, 'getDefaultShoppingList');
    }

    const firstRow = (data as ShoppingListRow[] | null)?.[0];
    if (firstRow) {
      return mapShoppingListRow(firstRow);
    }

    const { data: created, error: createError } = await this.supabase
      .from('shopping_lists')
      .insert({ household_id: householdId, name: 'Lista principal' })
      .select('*')
      .single();

    if (createError) {
      throw mapSupabaseError(createError, 'createDefaultShoppingList');
    }

    return mapShoppingListRow(created as ShoppingListRow);
  }

  async findListById(listId: string, householdId: string): Promise<ShoppingList | null> {
    const { data, error } = await this.supabase
      .from('shopping_lists')
      .select('*')
      .eq('id', listId)
      .eq('household_id', householdId)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'findShoppingListById');
    }

    return data ? mapShoppingListRow(data as ShoppingListRow) : null;
  }

  async listItems(shoppingListId: string): Promise<readonly ShoppingItem[]> {
    const { data, error } = await this.supabase
      .from('shopping_items')
      .select('*')
      .eq('shopping_list_id', shoppingListId)
      .order('is_completed', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      throw mapSupabaseError(error, 'listShoppingItems');
    }

    return ((data ?? []) as ShoppingItemRow[]).map(mapShoppingItemRow);
  }

  async findItemById(itemId: string, shoppingListId: string): Promise<ShoppingItem | null> {
    const { data, error } = await this.supabase
      .from('shopping_items')
      .select('*')
      .eq('id', itemId)
      .eq('shopping_list_id', shoppingListId)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'findShoppingItemById');
    }

    return data ? mapShoppingItemRow(data as ShoppingItemRow) : null;
  }

  async createItem(input: CreateShoppingItemInput): Promise<ShoppingItem> {
    const { data, error } = await this.supabase
      .from('shopping_items')
      .insert({
        shopping_list_id: input.shoppingListId,
        name: input.name,
        quantity: input.quantity,
        unit: input.unit,
        is_completed: false,
        added_to_inventory: false,
        created_by: input.createdBy,
      })
      .select('*')
      .single();

    if (error) {
      throw mapSupabaseError(error, 'createShoppingItem');
    }

    return mapShoppingItemRow(data as ShoppingItemRow);
  }

  async saveItem(item: ShoppingItem): Promise<ShoppingItem> {
    const { data, error } = await this.supabase
      .from('shopping_items')
      .update({
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        is_completed: item.isCompleted,
        added_to_inventory: item.addedToInventory,
      })
      .eq('id', item.id)
      .eq('shopping_list_id', item.shoppingListId)
      .select('*')
      .single();

    if (error) {
      throw mapSupabaseError(error, 'saveShoppingItem');
    }

    return mapShoppingItemRow(data as ShoppingItemRow);
  }

  async deleteItem(itemId: string, shoppingListId: string): Promise<void> {
    const { error } = await this.supabase
      .from('shopping_items')
      .delete()
      .eq('id', itemId)
      .eq('shopping_list_id', shoppingListId);

    if (error) {
      throw mapSupabaseError(error, 'deleteShoppingItem');
    }
  }
}
