import { SupabaseClient } from '@supabase/supabase-js';
import { AccountDataPort } from '../../domain/ports/AccountDataPort';
import { ReceiptRepository } from '../../domain/ports/ReceiptRepository';
import { ReceiptStoragePort } from '../../domain/ports/ReceiptStoragePort';
import { mapSupabaseError } from './mappers';

export class SupabaseAccountDataAdapter implements AccountDataPort {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly receiptRepository: ReceiptRepository,
    private readonly receiptStoragePort: ReceiptStoragePort,
  ) {}

  async deleteOwnedHouseholdData(_userId: string, householdId: string): Promise<void> {
    const receipts = await this.receiptRepository.listByHousehold(householdId);
    for (const receipt of receipts) {
      await this.receiptStoragePort.deleteImage(receipt.storagePath);
    }

    const { error } = await this.supabase.from('households').delete().eq('id', householdId);
    if (error) {
      throw mapSupabaseError(error, 'deleteOwnedHouseholdData');
    }
  }
}
