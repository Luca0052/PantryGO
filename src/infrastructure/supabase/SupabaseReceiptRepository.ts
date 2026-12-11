import { SupabaseClient } from '@supabase/supabase-js';
import { ReceiptStatus } from '../../domain/constants/pantryConstants';
import { Receipt, ReceiptItem } from '../../domain/entities/Receipt';
import { CreateReceiptInput, ReceiptRepository } from '../../domain/ports/ReceiptRepository';
import {
  mapReceiptItemRow,
  mapReceiptRow,
  mapSupabaseError,
  ReceiptItemRow,
  ReceiptRow,
} from './mappers';

export class SupabaseReceiptRepository implements ReceiptRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async listByHousehold(householdId: string): Promise<readonly Receipt[]> {
    const { data, error } = await this.supabase
      .from('receipts')
      .select('*')
      .eq('household_id', householdId)
      .order('created_at', { ascending: false });

    if (error) {
      throw mapSupabaseError(error, 'listReceiptsByHousehold');
    }

    return ((data ?? []) as ReceiptRow[]).map(mapReceiptRow);
  }

  async findById(receiptId: string, householdId: string): Promise<Receipt | null> {
    const { data, error } = await this.supabase
      .from('receipts')
      .select('*')
      .eq('id', receiptId)
      .eq('household_id', householdId)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'findReceiptById');
    }

    return data ? mapReceiptRow(data as ReceiptRow) : null;
  }

  async findByIdempotencyKey(
    householdId: string,
    idempotencyKey: string,
  ): Promise<Receipt | null> {
    const { data, error } = await this.supabase
      .from('receipts')
      .select('*')
      .eq('household_id', householdId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'findReceiptByIdempotencyKey');
    }

    return data ? mapReceiptRow(data as ReceiptRow) : null;
  }

  async create(input: CreateReceiptInput): Promise<Receipt> {
    const { data, error } = await this.supabase
      .from('receipts')
      .insert({
        household_id: input.householdId,
        uploaded_by: input.uploadedBy,
        storage_path: input.storagePath,
        status: 'uploaded',
        idempotency_key: input.idempotencyKey,
      })
      .select('*')
      .single();

    if (error) {
      throw mapSupabaseError(error, 'createReceipt');
    }

    return mapReceiptRow(data as ReceiptRow);
  }

  async updateStatus(
    receiptId: string,
    householdId: string,
    status: ReceiptStatus,
    errorMessage: string | null = null,
  ): Promise<Receipt> {
    const { data, error } = await this.supabase
      .from('receipts')
      .update({
        status,
        error_message: errorMessage,
      })
      .eq('id', receiptId)
      .eq('household_id', householdId)
      .select('*')
      .single();

    if (error) {
      throw mapSupabaseError(error, 'updateReceiptStatus');
    }

    return mapReceiptRow(data as ReceiptRow);
  }

  async listItems(receiptId: string): Promise<readonly ReceiptItem[]> {
    const { data, error } = await this.supabase
      .from('receipt_items')
      .select('*')
      .eq('receipt_id', receiptId)
      .order('created_at', { ascending: true });

    if (error) {
      throw mapSupabaseError(error, 'listReceiptItems');
    }

    return ((data ?? []) as ReceiptItemRow[]).map(mapReceiptItemRow);
  }

  async updateItemsSelectionAndEdits(
    receiptId: string,
    items: readonly ReceiptItem[],
  ): Promise<void> {
    for (const item of items) {
      const { error } = await this.supabase
        .from('receipt_items')
        .update({
          is_selected: item.isSelected,
          confirmed_name: item.confirmedName,
          confirmed_quantity: item.confirmedQuantity,
          confirmed_unit: item.confirmedUnit,
          confirmed_location: item.confirmedLocation,
        })
        .eq('id', item.id)
        .eq('receipt_id', receiptId);

      if (error) {
        throw mapSupabaseError(error, 'updateReceiptItemSelection');
      }
    }
  }

  async delete(receiptId: string, householdId: string): Promise<void> {
    const { error } = await this.supabase
      .from('receipts')
      .delete()
      .eq('id', receiptId)
      .eq('household_id', householdId);

    if (error) {
      throw mapSupabaseError(error, 'deleteReceipt');
    }
  }
}
