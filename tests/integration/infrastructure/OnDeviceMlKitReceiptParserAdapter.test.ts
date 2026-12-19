import { SupabaseClient } from '@supabase/supabase-js';
import { ExternalServiceError } from '../../../src/domain/errors/AppError';
import { OcrReceiptObservation } from '../../../src/domain/services/ArgentineReceiptParser';
import { MlKitOcrEnginePort } from '../../../src/infrastructure/ocr/NativeMlKitOcrEngine';
import { OnDeviceMlKitReceiptParserAdapter } from '../../../src/infrastructure/receipts/OnDeviceMlKitReceiptParserAdapter';

function buildSupabaseMock(options: {
  receiptStatus?: string;
  storageDownloadBytes?: Uint8Array;
}) {
  const insertedRows: unknown[] = [];
  const receiptUpdates: Array<Record<string, unknown>> = [];
  const invokeSpy = jest.fn();

  const mockClient = {
    functions: {
      invoke: invokeSpy,
    },
    storage: {
      from: () => ({
        download: jest.fn(async () => ({
          data: {
            arrayBuffer: async () =>
              (options.storageDownloadBytes ?? new Uint8Array([1, 2, 3])).buffer,
          },
          error: null,
        })),
      }),
    },
    from: (table: string) => {
      if (table === 'receipts') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: 'rcpt-1',
                    household_id: 'hh-1',
                    storage_path: 'hh-1/rcpt-1.jpg',
                    status: options.receiptStatus ?? 'uploaded',
                  },
                  error: null,
                }),
              }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            receiptUpdates.push(payload);
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          },
        };
      }

      if (table === 'receipt_items') {
        return {
          delete: () => ({
            eq: async () => ({ error: null }),
          }),
          insert: async (rows: unknown[]) => {
            insertedRows.push(...rows);
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  } as unknown as SupabaseClient;

  return { mockClient, insertedRows, receiptUpdates, invokeSpy };
}

describe('OnDeviceMlKitReceiptParserAdapter', () => {
  it('should_recognize_from_local_uri_and_persist_parsed_items_without_edge_function', async () => {
    // Arrange
    const { mockClient, insertedRows, receiptUpdates, invokeSpy } = buildSupabaseMock({});
    const ocrObservation: OcrReceiptObservation = {
      fullText: 'CARREFOUR\nLECH ENT 1L   1.550,00\nTOM PERIT 1.25KG   2.100,00',
      lines: [
        { text: 'CARREFOUR', left: 40, top: 20, right: 200, bottom: 48, hasBox: true, confidence: null },
        { text: 'LECH ENT 1L', left: 20, top: 80, right: 200, bottom: 108, hasBox: true, confidence: null },
        { text: '1.550,00', left: 380, top: 82, right: 500, bottom: 110, hasBox: true, confidence: null },
        { text: 'TOM PERIT 1.25KG', left: 20, top: 120, right: 240, bottom: 148, hasBox: true, confidence: null },
        { text: '2.100,00', left: 380, top: 122, right: 500, bottom: 150, hasBox: true, confidence: null },
      ],
    };

    const ocrEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(async () => ocrObservation),
      recognizeFromBase64: jest.fn(),
    };
    const adapter = new OnDeviceMlKitReceiptParserAdapter(mockClient, ocrEngine);

    // Act
    const result = await adapter.processUploadedReceipt('rcpt-1', 'hh-1', {
      localUri: 'file:///storage/emulated/0/DCIM/ticket.jpg',
      base64Data: 'AAAA',
    });

    // Assert
    expect(result).toEqual({
      receiptId: 'rcpt-1',
      status: 'needs_review',
      itemCount: 2,
    });
    expect(ocrEngine.recognizeFromUri).toHaveBeenCalledWith(
      'file:///storage/emulated/0/DCIM/ticket.jpg',
    );
    expect(ocrEngine.recognizeFromBase64).not.toHaveBeenCalled();
    expect(invokeSpy).not.toHaveBeenCalled();
    expect(insertedRows).toHaveLength(2);
    expect(receiptUpdates[receiptUpdates.length - 1]).toMatchObject({
      status: 'needs_review',
      merchant: 'CARREFOUR',
    });
  });

  it('should_download_from_private_storage_and_recognize_base64_on_retry_without_local_uri', async () => {
    // Arrange
    const { mockClient, insertedRows } = buildSupabaseMock({
      receiptStatus: 'failed',
      storageDownloadBytes: new Uint8Array([80, 97, 110]), // 'Pan' -> 'UGFu'
    });
    const ocrEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(),
      recognizeFromBase64: jest.fn(async () => ({
        fullText: 'YERB PLAYADITO 1KG   4.200,00',
        lines: [],
      })),
    };
    const adapter = new OnDeviceMlKitReceiptParserAdapter(mockClient, ocrEngine);

    // Act
    const result = await adapter.processUploadedReceipt('rcpt-1', 'hh-1');

    // Assert
    expect(result.status).toBe('needs_review');
    expect(result.itemCount).toBe(1);
    expect(ocrEngine.recognizeFromUri).not.toHaveBeenCalled();
    expect(ocrEngine.recognizeFromBase64).toHaveBeenCalledWith('UGFu');
    expect(insertedRows).toHaveLength(1);
  });

  it('should_throw_actionable_spanish_error_when_no_products_are_detected', async () => {
    // Arrange
    const { mockClient } = buildSupabaseMock({});
    const ocrEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(async () => ({
        fullText: 'CUIT 30-11111111-1\nTOTAL 0,00\nGRACIAS POR SU COMPRA',
        lines: [],
      })),
      recognizeFromBase64: jest.fn(),
    };
    const adapter = new OnDeviceMlKitReceiptParserAdapter(mockClient, ocrEngine);

    // Act & Assert
    await expect(
      adapter.processUploadedReceipt('rcpt-1', 'hh-1', {
        localUri: 'file:///tmp/blank.jpg',
      }),
    ).rejects.toMatchObject({
      code: 'OCR_NO_ITEMS_DETECTED',
    });
    await expect(
      adapter.processUploadedReceipt('rcpt-1', 'hh-1', {
        localUri: 'file:///tmp/blank.jpg',
      }),
    ).rejects.toBeInstanceOf(ExternalServiceError);
  });

  it('should_reparse_when_retrying_a_needs_review_receipt_and_skip_confirmed_receipts', async () => {
    // Arrange
    const { mockClient, insertedRows } = buildSupabaseMock({
      receiptStatus: 'needs_review',
      storageDownloadBytes: new Uint8Array([80, 97, 110]),
    });
    const ocrEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(),
      recognizeFromBase64: jest.fn(async () => ({
        fullText:
          'GASEOSA COLA REGULAR COCA COLA LATA X 35\n1 x 1500,00 (21.00%)-[16.37%]  1500.00',
        lines: [],
      })),
    };
    const adapter = new OnDeviceMlKitReceiptParserAdapter(mockClient, ocrEngine);

    // Act: retry on needs_review should re-run ML Kit and replace items
    const retried = await adapter.processUploadedReceipt('rcpt-1', 'hh-1');

    // Assert
    expect(retried).toEqual({
      receiptId: 'rcpt-1',
      status: 'needs_review',
      itemCount: 1,
    });
    expect(ocrEngine.recognizeFromBase64).toHaveBeenCalledTimes(1);
    expect(insertedRows).toHaveLength(1);

    // Confirmed receipts remain strictly idempotent
    const { mockClient: confirmedClient } = buildSupabaseMock({ receiptStatus: 'confirmed' });
    const confirmedAdapter = new OnDeviceMlKitReceiptParserAdapter(confirmedClient, ocrEngine);
    const confirmedResult = await confirmedAdapter.processUploadedReceipt('rcpt-1', 'hh-1');
    expect(confirmedResult).toEqual({ receiptId: 'rcpt-1', status: 'confirmed' });
    expect(ocrEngine.recognizeFromBase64).toHaveBeenCalledTimes(1);
  });
});
