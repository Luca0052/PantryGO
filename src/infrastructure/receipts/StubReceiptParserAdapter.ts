import { SupabaseClient } from '@supabase/supabase-js';
import {
  doesReceiptItemNeedReview,
  inferLikelyStorageLocation,
} from '../../domain/entities/Receipt';
import { ProcessReceiptResult, ReceiptParserPort } from '../../domain/ports/ReceiptParserPort';
import { mapSupabaseError } from '../supabase/mappers';

export class StubReceiptParserAdapter implements ReceiptParserPort {
  constructor(private readonly supabase: SupabaseClient) {}

  async processUploadedReceipt(
    receiptId: string,
    householdId: string,
  ): Promise<ProcessReceiptResult> {
    await this.supabase
      .from('receipt_items')
      .delete()
      .eq('receipt_id', receiptId);

    const sampleLines = [
      {
        raw_line: 'LECHE ENTERA 1L',
        detected_name: 'Leche entera',
        quantity: 1,
        unit: 'L',
        price: 1500,
        confidence: 0.94,
      },
      {
        raw_line: 'PAN LACTAL X1',
        detected_name: 'Pan lactal',
        quantity: 1,
        unit: 'paquete',
        price: 2100,
        confidence: 0.88,
      },
      {
        raw_line: 'TOMATE PERITA 1.2KG',
        detected_name: 'Tomate perita',
        quantity: 1.2,
        unit: 'kg',
        price: 1800,
        confidence: 0.62,
      },
    ] as const;

    const rows = sampleLines.map((line) => ({
      receipt_id: receiptId,
      raw_line: line.raw_line,
      detected_name: line.detected_name,
      quantity: line.quantity,
      unit: line.unit,
      price: line.price,
      confidence: line.confidence,
      needs_review: doesReceiptItemNeedReview(
        line.detected_name,
        line.quantity,
        line.confidence,
      ),
      is_selected: true,
      confirmed_name: line.detected_name,
      confirmed_quantity: line.quantity,
      confirmed_unit: line.unit,
      confirmed_location: inferLikelyStorageLocation(line.detected_name),
    }));

    const { error: insertError } = await this.supabase.from('receipt_items').insert(rows);
    if (insertError) {
      throw mapSupabaseError(insertError, 'stubInsertReceiptItems');
    }

    const { error: updateError } = await this.supabase
      .from('receipts')
      .update({
        status: 'needs_review',
        merchant: 'Supermercado Demo AR',
        purchase_date: new Date().toISOString().slice(0, 10),
        raw_text: sampleLines.map((line) => line.raw_line).join('\n'),
        error_message: null,
      })
      .eq('id', receiptId)
      .eq('household_id', householdId);

    if (updateError) {
      throw mapSupabaseError(updateError, 'stubUpdateReceipt');
    }

    return {
      receiptId,
      status: 'needs_review',
      itemCount: rows.length,
    };
  }
}
