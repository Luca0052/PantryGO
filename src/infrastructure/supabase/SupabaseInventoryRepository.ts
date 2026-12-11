import { SupabaseClient } from '@supabase/supabase-js';
import { InventoryItem } from '../../domain/entities/InventoryItem';
import {
  CreateInventoryItemInput,
  InventoryRepository,
} from '../../domain/ports/InventoryRepository';
import { InventoryItemRow, mapInventoryRow, mapSupabaseError } from './mappers';

export class SupabaseInventoryRepository implements InventoryRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async listByHousehold(householdId: string): Promise<readonly InventoryItem[]> {
    const { data, error } = await this.supabase
      .from('inventory_items')
      .select('*')
      .eq('household_id', householdId)
      .order('updated_at', { ascending: false });

    if (error) {
      throw mapSupabaseError(error, 'listInventoryByHousehold');
    }

    return ((data ?? []) as InventoryItemRow[]).map(mapInventoryRow);
  }

  async findById(itemId: string, householdId: string): Promise<InventoryItem | null> {
    const { data, error } = await this.supabase
      .from('inventory_items')
      .select('*')
      .eq('id', itemId)
      .eq('household_id', householdId)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'findInventoryItemById');
    }

    return data ? mapInventoryRow(data as InventoryItemRow) : null;
  }

  async findByIdempotencyKey(
    householdId: string,
    idempotencyKey: string,
  ): Promise<InventoryItem | null> {
    const { data, error } = await this.supabase
      .from('inventory_items')
      .select('*')
      .eq('household_id', householdId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'findInventoryByIdempotencyKey');
    }

    return data ? mapInventoryRow(data as InventoryItemRow) : null;
  }

  async create(input: CreateInventoryItemInput): Promise<InventoryItem> {
    const { data, error } = await this.supabase
      .from('inventory_items')
      .insert(this.toInsertRow(input))
      .select('*')
      .single();

    if (error) {
      throw mapSupabaseError(error, 'createInventoryItem');
    }

    return mapInventoryRow(data as InventoryItemRow);
  }

  async createMany(inputs: readonly CreateInventoryItemInput[]): Promise<readonly InventoryItem[]> {
    if (inputs.length === 0) {
      return [];
    }

    const { data, error } = await this.supabase
      .from('inventory_items')
      .insert(inputs.map((item) => this.toInsertRow(item)))
      .select('*');

    if (error) {
      throw mapSupabaseError(error, 'createManyInventoryItems');
    }

    return ((data ?? []) as InventoryItemRow[]).map(mapInventoryRow);
  }

  async save(item: InventoryItem): Promise<InventoryItem> {
    const { data, error } = await this.supabase
      .from('inventory_items')
      .update({
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        location: item.location,
        purchased_at: item.purchasedAt,
        expiration_date: item.expirationDate,
        notes: item.notes,
        status: item.status,
      })
      .eq('id', item.id)
      .eq('household_id', item.householdId)
      .select('*')
      .single();

    if (error) {
      throw mapSupabaseError(error, 'saveInventoryItem');
    }

    return mapInventoryRow(data as InventoryItemRow);
  }

  async delete(itemId: string, householdId: string): Promise<void> {
    const { error } = await this.supabase
      .from('inventory_items')
      .delete()
      .eq('id', itemId)
      .eq('household_id', householdId);

    if (error) {
      throw mapSupabaseError(error, 'deleteInventoryItem');
    }
  }

  private toInsertRow(input: CreateInventoryItemInput): Record<string, unknown> {
    return {
      household_id: input.householdId,
      name: input.name,
      quantity: input.quantity,
      unit: input.unit,
      location: input.location,
      purchased_at: input.purchasedAt,
      expiration_date: input.expirationDate,
      notes: input.notes,
      status: 'active',
      created_by: input.createdBy,
      idempotency_key: input.idempotencyKey,
    };
  }
}
