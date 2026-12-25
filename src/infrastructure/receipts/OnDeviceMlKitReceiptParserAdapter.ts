import { SupabaseClient } from '@supabase/supabase-js';
import {
  doesReceiptItemNeedReview,
  parseReceiptStorageEntries,
} from '../../domain/entities/Receipt';
import { ExternalServiceError, NotFoundError } from '../../domain/errors/AppError';
import {
  ProductBarcodeCatalogEntry,
  ProductBarcodeCatalogPort,
} from '../../domain/ports/ProductBarcodeCatalogPort';
import {
  ProcessReceiptResult,
  ProcessUploadedReceiptOptions,
  ReceiptParserPort,
} from '../../domain/ports/ReceiptParserPort';
import {
  applyCropToOcrObservation,
  OcrReceiptObservation,
  parseArgentineReceiptFromMultiOcr,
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

interface ReactNativeCompatibleBlob {
  readonly arrayBuffer?: () => Promise<ArrayBuffer>;
  readonly close?: () => void;
}

interface MinimalFileReaderInstance {
  result: string | ArrayBuffer | null;
  error: unknown;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  readAsDataURL(blob: Blob): void;
}

interface MinimalFileReaderConstructor {
  new (): MinimalFileReaderInstance;
}

interface MinimalResponseConstructor {
  new (body: Blob): { arrayBuffer(): Promise<ArrayBuffer> };
}

export async function blobToBase64(fileBlob: Blob): Promise<string> {
  const compatBlob = fileBlob as unknown as ReactNativeCompatibleBlob;
  try {
    if (typeof compatBlob.arrayBuffer === 'function') {
      const buffer = await compatBlob.arrayBuffer.call(fileBlob);
      return arrayBufferToBase64(buffer);
    }

    const globalObj = globalThis as unknown as {
      readonly FileReader?: MinimalFileReaderConstructor;
      readonly Response?: MinimalResponseConstructor;
    };

    if (typeof globalObj.FileReader === 'function') {
      const FileReaderCtor = globalObj.FileReader;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReaderCtor();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('EMPTY_FILEREADER_RESULT'));
          }
        };
        reader.onerror = () => {
          reject(reader.error ?? new Error('FILEREADER_READ_ERROR'));
        };
        reader.readAsDataURL(fileBlob);
      });
      const commaIdx = dataUrl.indexOf(',');
      const rawBase64 = (commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl).trim();
      if (rawBase64.length > 0) {
        return rawBase64;
      }
    }

    if (typeof globalObj.Response === 'function') {
      const buffer = await new globalObj.Response(fileBlob).arrayBuffer();
      return arrayBufferToBase64(buffer);
    }

    throw new Error('UNSUPPORTED_BLOB_READER');
  } finally {
    if (typeof compatBlob.close === 'function') {
      try {
        compatBlob.close();
      } catch {
        // Ignore cleanup errors on already-closed blobs
      }
    }
  }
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
    private readonly barcodeCatalog?: ProductBarcodeCatalogPort,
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

    const observations = await this.extractObservations(receipt.storage_path, options);
    const parsed = parseArgentineReceiptFromMultiOcr(observations);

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

    let catalogByBarcode: ReadonlyMap<string, ProductBarcodeCatalogEntry> = new Map();
    const detectedBarcodes = parsed.items
      .map((item) => item.barcode)
      .filter((code): code is string => typeof code === 'string' && code.length > 0);

    if (this.barcodeCatalog && detectedBarcodes.length > 0) {
      try {
        catalogByBarcode = await this.barcodeCatalog.resolveBarcodes(
          householdId,
          detectedBarcodes,
        );
      } catch {
        catalogByBarcode = new Map();
      }
    }

    const baseCreatedAtMs = Date.now();
    const rows = parsed.items.map((item, index) => {
      const catalogMatch = item.barcode ? (catalogByBarcode.get(item.barcode) ?? null) : null;
      const resolvedName = catalogMatch ? catalogMatch.name : item.name;
      const resolvedLocation = catalogMatch ? catalogMatch.location : item.location;
      const resolvedUnit =
        catalogMatch?.source === 'household' && catalogMatch.unit !== null && item.unit === 'unidad'
          ? catalogMatch.unit
          : item.unit;
      const boostedConfidence = catalogMatch
        ? Math.max(item.confidence, catalogMatch.source === 'household' ? 0.97 : 0.92)
        : item.confidence;

      const safeQuantity = sanitizeDbQuantity(item.quantity);
      const safePrice = sanitizeDbPrice(item.price);
      const safeConfidence =
        Number.isFinite(boostedConfidence) && boostedConfidence >= 0 && boostedConfidence <= 1
          ? Math.round(boostedConfidence * 1000) / 1000
          : null;
      return {
        receipt_id: receiptId,
        raw_line: item.rawLine,
        detected_name: resolvedName,
        barcode: item.barcode ?? null,
        quantity: safeQuantity,
        unit: resolvedUnit,
        price: safePrice,
        confidence: safeConfidence,
        needs_review: doesReceiptItemNeedReview(resolvedName, safeQuantity, safeConfidence),
        is_selected: item.isSelectedByDefault,
        confirmed_name: resolvedName,
        confirmed_quantity: safeQuantity,
        confirmed_unit: resolvedUnit,
        confirmed_location: resolvedLocation,
        created_at: new Date(baseCreatedAtMs + index).toISOString(),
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

  private async extractObservations(
    storagePath: string,
    options?: ProcessUploadedReceiptOptions,
  ): Promise<readonly OcrReceiptObservation[]> {
    const storedEntries = parseReceiptStorageEntries(storagePath);

    if (options?.images && options.images.length > 0) {
      const observations: OcrReceiptObservation[] = [];
      for (let idx = 0; idx < options.images.length; idx += 1) {
        const source = options.images[idx]!;
        const storedEntry = storedEntries[idx] ?? storedEntries[0];
        const fallbackPath = storedEntry?.path ?? storagePath;
        const rawObs = await this.recognizeSingleImage(
          fallbackPath,
          source.localUri,
          source.base64Data,
        );
        observations.push(applyCropToOcrObservation(rawObs, source.crop ?? storedEntry?.crop ?? null));
      }
      return observations;
    }

    if (options?.localUri?.trim() || options?.base64Data?.trim()) {
      const primaryEntry = storedEntries[0];
      const rawObs = await this.recognizeSingleImage(
        primaryEntry?.path ?? storagePath,
        options.localUri,
        options.base64Data,
      );
      return [applyCropToOcrObservation(rawObs, options.crop ?? primaryEntry?.crop ?? null)];
    }

    // Retry flow from review screen: download and read all stored receipt parts in exact 1..N order
    const entriesToRead =
      storedEntries.length > 0 ? storedEntries : [{ path: storagePath, crop: null }];
    const observations: OcrReceiptObservation[] = [];
    for (const entry of entriesToRead) {
      const rawObs = await this.recognizeFromStoragePath(entry.path);
      observations.push(applyCropToOcrObservation(rawObs, entry.crop));
    }
    return observations;
  }

  private async recognizeSingleImage(
    storagePath: string,
    rawLocalUri?: string | null,
    rawBase64Data?: string | null,
  ): Promise<OcrReceiptObservation> {
    const localUri = rawLocalUri?.trim() || null;
    const base64Data = rawBase64Data?.trim() || null;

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

    return this.recognizeFromStoragePath(storagePath);
  }

  private async recognizeFromStoragePath(storagePath: string): Promise<OcrReceiptObservation> {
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

    let base64Payload: string;
    try {
      base64Payload = await blobToBase64(fileBlob);
    } catch (decodeError) {
      throw new ExternalServiceError(
        'No pudimos decodificar la imagen guardada del ticket.',
        'STORAGE_BLOB_DECODE_FAILED',
        decodeError,
      );
    }
    return this.ocrEngine.recognizeFromBase64(base64Payload);
  }
}
