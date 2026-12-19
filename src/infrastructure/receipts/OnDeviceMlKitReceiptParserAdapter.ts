import { SupabaseClient } from '@supabase/supabase-js';
import { doesReceiptItemNeedReview } from '../../domain/entities/Receipt';
import { ExternalServiceError, NotFoundError } from '../../domain/errors/AppError';
import {
  ProcessReceiptResult,
  ProcessUploadedReceiptOptions,
  ReceiptParserPort,
} from '../../domain/ports/ReceiptParserPort';
import {
  OcrReceiptObservation,
  parseArgentineReceiptFromOcr,
} from '../../domain/services/ArgentineReceiptParser';
import { MlKitOcrEnginePort, NativeMlKitOcrEngine } from '../ocr/NativeMlKitOcrEngine';
import { mapSupabaseError } from '../supabase/mappers';

const RECEIPT_BUCKET_NAME = 'receipt-images';
const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const MAX_DB_PRICE = 99_999_999.99;
const MAX_DB_QUANTITY = 99_999.999;

function sanitizeDbPrice(value: number | null): number | null {
  if (value === null || !Number.isFinite(value) || value < 0 || value > MAX_DB_PRICE) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

function sanitizeDbQuantity(value: number | null): number {
  if (value === null || !Number.isFinite(value) || value < 0 || value > MAX_DB_QUANTITY) {
    return 1;
  }
  return Math.round(value * 1000) / 1000;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? (bytes[i + 1] ?? 0) : 0;
    const b2 = hasB2 ? (bytes[i + 2] ?? 0) : 0;

    const c0 = BASE64_CHARS[b0 >> 2] ?? 'A';
    const c1 = BASE64_CHARS[((b0 & 0x03) << 4) | (b1 >> 4)] ?? 'A';
    const c2 = hasB1 ? (BASE64_CHARS[((b1 & 0x0f) << 2) | (b2 >> 6)] ?? 'A') : '=';
    const c3 = hasB2 ? (BASE64_CHARS[b2 & 0x3f] ?? 'A') : '=';

    chunks.push(c0 + c1 + c2 + c3);
  }
  return chunks.join('');
}

interface ReceiptLookupRow {
  readonly id: string;
  readonly household_id: string;
  readonly storage_path: string;
  readonly status: string;
}

export class OnDeviceMlKitReceiptParserAdapter implements ReceiptParserPort {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly ocrEngine: MlKitOcrEnginePort = new NativeMlKitOcrEngine(),
  ) {}

  async processUploadedReceipt(
    receiptId: string,
    householdId: string,
    options?: ProcessUploadedReceiptOptions,
  ): Promise<ProcessReceiptResult> {
    const { data: receiptData, error: findError } = await this.supabase
      .from('receipts')
      .select('id, household_id, storage_path, status')
      .eq('id', receiptId)
      .eq('household_id', householdId)
      .maybeSingle();

    if (findError) {
      throw mapSupabaseError(findError, 'mlkitFindReceipt');
    }

    const receipt = receiptData as ReceiptLookupRow | null;
    if (!receipt) {
      throw new NotFoundError('No encontramos el ticket solicitado.', 'RECEIPT_NOT_FOUND');
    }

    if (receipt.status === 'confirmed') {
      return {
        receiptId,
        status: 'confirmed',
      };
    }

    await this.supabase
      .from('receipts')
      .update({ status: 'processing', error_message: null })
      .eq('id', receiptId)
      .eq('household_id', householdId);

    const observation = await this.extractObservation(receipt.storage_path, options);
    const parsed = parseArgentineReceiptFromOcr(observation);

    if (parsed.items.length === 0) {
      throw new ExternalServiceError(
        'No detectamos productos legibles en la foto. Probá sacarla de frente, estirando el ticket y con buena luz.',
        'OCR_NO_ITEMS_DETECTED',
      );
    }

    const { error: deleteError } = await this.supabase
      .from('receipt_items')
      .delete()
      .eq('receipt_id', receiptId);

    if (deleteError) {
      throw mapSupabaseError(deleteError, 'mlkitDeletePreviousReceiptItems');
    }

    const rows = parsed.items.map((item) => {
      const safeQuantity = sanitizeDbQuantity(item.quantity);
      const safePrice = sanitizeDbPrice(item.price);
      const safeConfidence =
        Number.isFinite(item.confidence) && item.confidence >= 0 && item.confidence <= 1
          ? Math.round(item.confidence * 1000) / 1000
          : null;
      return {
        receipt_id: receiptId,
        raw_line: item.rawLine,
        detected_name: item.name,
        quantity: safeQuantity,
        unit: item.unit,
        price: safePrice,
        confidence: safeConfidence,
        needs_review: doesReceiptItemNeedReview(item.name, safeQuantity, safeConfidence),
        is_selected: item.isSelectedByDefault,
        confirmed_name: item.name,
        confirmed_quantity: safeQuantity,
        confirmed_unit: item.unit,
        confirmed_location: item.location,
      };
    });

    const { error: insertError } = await this.supabase.from('receipt_items').insert(rows);
    if (insertError) {
      throw mapSupabaseError(insertError, 'mlkitInsertReceiptItems');
    }

    const { error: updateError } = await this.supabase
      .from('receipts')
      .update({
        status: 'needs_review',
        merchant: parsed.merchant,
        purchase_date: parsed.purchaseDate,
        raw_text: parsed.rawText,
        error_message: null,
      })
      .eq('id', receiptId)
      .eq('household_id', householdId);

    if (updateError) {
      throw mapSupabaseError(updateError, 'mlkitUpdateReceipt');
    }

    return {
      receiptId,
      status: 'needs_review',
      itemCount: rows.length,
    };
  }

  private async extractObservation(
    storagePath: string,
    options?: ProcessUploadedReceiptOptions,
  ): Promise<OcrReceiptObservation> {
    const localUri = options?.localUri?.trim() || null;
    const base64Data = options?.base64Data?.trim() || null;

    if (localUri && !localUri.startsWith('data:')) {
      try {
        return await this.ocrEngine.recognizeFromUri(localUri);
      } catch (error) {
        if (base64Data) {
          return this.ocrEngine.recognizeFromBase64(base64Data);
        }
        throw error;
      }
    }

    if (base64Data) {
      return this.ocrEngine.recognizeFromBase64(base64Data);
    }

    if (localUri && localUri.startsWith('data:')) {
      return this.ocrEngine.recognizeFromBase64(localUri);
    }

    // Retry flow from review screen: fetch image bytes from private household storage
    const { data: fileBlob, error: downloadError } = await this.supabase.storage
      .from(RECEIPT_BUCKET_NAME)
      .download(storagePath);

    if (downloadError || !fileBlob) {
      throw new ExternalServiceError(
        'No pudimos recuperar la imagen del ticket para reintentar la lectura.',
        'STORAGE_DOWNLOAD_FAILED',
        downloadError,
      );
    }

    const buffer = await fileBlob.arrayBuffer();
    return this.ocrEngine.recognizeFromBase64(arrayBufferToBase64(buffer));
  }
}
