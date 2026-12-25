import { SupabaseClient } from '@supabase/supabase-js';
import { ExternalServiceError } from '../../../src/domain/errors/AppError';
import { OcrReceiptObservation } from '../../../src/domain/services/ArgentineReceiptParser';
import { MlKitOcrEnginePort } from '../../../src/infrastructure/ocr/NativeMlKitOcrEngine';
import { OnDeviceMlKitReceiptParserAdapter } from '../../../src/infrastructure/receipts/OnDeviceMlKitReceiptParserAdapter';

function buildSupabaseMock(options: {
  receiptStatus?: string;
  storagePath?: string;
  storageDownloadBytes?: Uint8Array;
  storageDownloadByPath?: Record<string, Uint8Array>;
}) {
  const insertedRows: unknown[] = [];
  const receiptUpdates: Array<Record<string, unknown>> = [];
  const downloadCalls: string[] = [];
  const invokeSpy = jest.fn();

  const mockClient = {
    functions: {
      invoke: invokeSpy,
    },
    storage: {
      from: () => ({
        download: jest.fn(async (path: string) => {
          downloadCalls.push(path);
          const bytes =
            options.storageDownloadByPath?.[path] ??
            options.storageDownloadBytes ??
            new Uint8Array([1, 2, 3]);
          return {
            data: {
              arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
            },
            error: null,
          };
        }),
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
                    storage_path: options.storagePath ?? 'hh-1/rcpt-1.jpg',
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

  return { mockClient, insertedRows, receiptUpdates, downloadCalls, invokeSpy };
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

  it('should_process_multiple_ordered_images_sequentially_and_deduplicate_overlap', async () => {
    // Arrange
    const { mockClient, insertedRows, receiptUpdates } = buildSupabaseMock({
      storagePath: 'hh-1/rcpt-1-p1.jpg\nhh-1/rcpt-1-p2.jpg\nhh-1/rcpt-1-p3.jpg',
    });
    const uriCallOrder: string[] = [];
    const observationsByUri: Record<string, OcrReceiptObservation> = {
      'file:///p1.jpg': {
        fullText: 'CARREFOUR\nFecha 20/07/2025\nLECHE ENT 1L   1.550,00\nARROZ GALLO 1KG   2.100,00',
        lines: [],
      },
      'file:///p2.jpg': {
        fullText: 'ARROZ GALLO 1KG   2.100,00\nACEITE NATURA 900ML   2.900,00',
        lines: [],
      },
      'file:///p3.jpg': {
        fullText: 'YERBA PLAYADITO 1KG   4.200,00\nTOTAL   10.750,00',
        lines: [],
      },
    };
    const ocrEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(async (uri: string) => {
        uriCallOrder.push(uri);
        return observationsByUri[uri]!;
      }),
      recognizeFromBase64: jest.fn(),
    };
    const adapter = new OnDeviceMlKitReceiptParserAdapter(mockClient, ocrEngine);

    // Act
    const result = await adapter.processUploadedReceipt('rcpt-1', 'hh-1', {
      images: [
        { localUri: 'file:///p1.jpg' },
        { localUri: 'file:///p2.jpg' },
        { localUri: 'file:///p3.jpg' },
      ],
    });

    // Assert
    expect(uriCallOrder).toEqual(['file:///p1.jpg', 'file:///p2.jpg', 'file:///p3.jpg']);
    expect(result).toEqual({
      receiptId: 'rcpt-1',
      status: 'needs_review',
      itemCount: 4,
    });
    expect(insertedRows).toHaveLength(4);
    expect(receiptUpdates[receiptUpdates.length - 1]).toMatchObject({
      status: 'needs_review',
      merchant: 'CARREFOUR',
      purchase_date: '2025-07-20',
    });
  });

  it('should_download_all_parts_in_order_when_retrying_multi_photo_receipt', async () => {
    // Arrange
    const { mockClient, insertedRows, downloadCalls } = buildSupabaseMock({
      receiptStatus: 'failed',
      storagePath: 'hh-1/rcpt-1-p1.jpg\nhh-1/rcpt-1-p2.jpg',
      storageDownloadByPath: {
        'hh-1/rcpt-1-p1.jpg': new Uint8Array([80, 49]), // 'P1' -> 'UDE='
        'hh-1/rcpt-1-p2.jpg': new Uint8Array([80, 50]), // 'P2' -> 'UDI='
      },
    });
    const base64Order: string[] = [];
    const ocrEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(),
      recognizeFromBase64: jest.fn(async (b64: string) => {
        base64Order.push(b64);
        if (b64 === 'UDE=') {
          return { fullText: 'COTO\nLECHE ENT 1L   1.500,00', lines: [] };
        }
        return { fullText: 'YERBA PLAYADITO 1KG   4.200,00\nTOTAL   5.700,00', lines: [] };
      }),
    };
    const adapter = new OnDeviceMlKitReceiptParserAdapter(mockClient, ocrEngine);

    // Act
    const result = await adapter.processUploadedReceipt('rcpt-1', 'hh-1');

    // Assert
    expect(downloadCalls).toEqual(['hh-1/rcpt-1-p1.jpg', 'hh-1/rcpt-1-p2.jpg']);
    expect(base64Order).toEqual(['UDE=', 'UDI=']);
    expect(result).toEqual({
      receiptId: 'rcpt-1',
      status: 'needs_review',
      itemCount: 2,
    });
    expect(insertedRows).toHaveLength(2);
  });

  it('should_retry_multi_photo_receipt_using_filereader_when_react_native_blob_lacks_arrayBuffer', async () => {
    // Arrange: Simulate React Native Blob (NO .arrayBuffer method, WITH .close()) + FileReader.readAsDataURL
    const closeSpy1 = jest.fn();
    const closeSpy2 = jest.fn();
    const rnBlob1 = { size: 4, type: 'image/jpeg', close: closeSpy1, __fakeBase64: 'UDE=' };
    const rnBlob2 = { size: 4, type: 'image/jpeg', close: closeSpy2, __fakeBase64: 'UDI=' };

    const downloadCalls: string[] = [];
    const insertedRows: unknown[] = [];
    const mockClient = {
      functions: { invoke: jest.fn() },
      storage: {
        from: () => ({
          download: jest.fn(async (path: string) => {
            downloadCalls.push(path);
            return {
              data: path.endsWith('-p1.jpg') ? rnBlob1 : rnBlob2,
              error: null,
            };
          }),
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
                      id: 'rcpt-rn',
                      household_id: 'hh-1',
                      storage_path: 'hh-1/rcpt-rn-p1.jpg\nhh-1/rcpt-rn-p2.jpg',
                      status: 'failed',
                    },
                    error: null,
                  }),
                }),
              }),
            }),
            update: () => ({
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            }),
          };
        }
        if (table === 'receipt_items') {
          return {
            delete: () => ({ eq: async () => ({ error: null }) }),
            insert: async (rows: unknown[]) => {
              insertedRows.push(...rows);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as SupabaseClient;

    const globalAny = globalThis as unknown as { FileReader?: unknown };
    const originalFileReader = globalAny.FileReader;
    class MockReactNativeFileReader {
      result: string | null = null;
      error: Error | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      readAsDataURL(blob: { __fakeBase64?: string }): void {
        setTimeout(() => {
          this.result = `data:image/jpeg;base64,${blob.__fakeBase64 ?? ''}`;
          this.onload?.();
        }, 0);
      }
    }
    globalAny.FileReader = MockReactNativeFileReader;

    const base64Order: string[] = [];
    const ocrEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(),
      recognizeFromBase64: jest.fn(async (b64: string) => {
        base64Order.push(b64);
        if (b64 === 'UDE=') {
          return {
            fullText:
              'CARREFOUR\nGASEOSA COLA REGULAR COCA COLA LATA X 35\n1x 1500,00 (21.00%)  1500.00\nTOTAL  1500.00',
            lines: [],
          };
        }
        return {
          fullText:
            'EASY PALERMO\nOFF! FAMILY AEROSOL 165ML (21,00)  12.990,00\n2x6,495,00 / 7790520009494\nTOTAL  12.990,00',
          lines: [],
        };
      }),
    };

    try {
      const adapter = new OnDeviceMlKitReceiptParserAdapter(mockClient, ocrEngine);

      // Act
      const result = await adapter.processUploadedReceipt('rcpt-rn', 'hh-1');

      // Assert
      expect(downloadCalls).toEqual(['hh-1/rcpt-rn-p1.jpg', 'hh-1/rcpt-rn-p2.jpg']);
      expect(base64Order).toEqual(['UDE=', 'UDI=']);
      expect(closeSpy1).toHaveBeenCalledTimes(1);
      expect(closeSpy2).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        receiptId: 'rcpt-rn',
        status: 'needs_review',
        itemCount: 2,
      });
      expect(insertedRows).toHaveLength(2);
    } finally {
      globalAny.FileReader = originalFileReader;
    }
  });

  it('should_apply_crop_boxes_on_initial_scan_and_retry_using_clean_storage_paths', async () => {
    // Arrange
    const crop = {
      left: 0.1,
      top: 0.2,
      right: 0.9,
      bottom: 0.7,
      imageWidth: 1000,
      imageHeight: 1000,
    };
    const observationWithNoise: OcrReceiptObservation = {
      fullText: 'HEADER ITEM  999,00\nLECHE ENT 1L  1.550,00\nFOOTER THUMB  8.888,00',
      lines: [
        { text: 'HEADER ITEM  999,00', left: 150, top: 40, right: 850, bottom: 80, hasBox: true, confidence: 0.9 },
        { text: 'LECHE ENT 1L  1.550,00', left: 150, top: 420, right: 850, bottom: 460, hasBox: true, confidence: 0.95 },
        { text: 'FOOTER THUMB  8.888,00', left: 150, top: 820, right: 850, bottom: 860, hasBox: true, confidence: 0.9 },
      ],
    };

    // Case 1: Initial scan with options.images[0].crop
    const { mockClient: scanClient, insertedRows: scanRows } = buildSupabaseMock({
      storagePath: 'hh-1/rcpt-crop-p1.jpg#crop=0.1000,0.2000,0.9000,0.7000,1000,1000',
    });
    const scanEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(async () => observationWithNoise),
      recognizeFromBase64: jest.fn(),
    };
    const scanAdapter = new OnDeviceMlKitReceiptParserAdapter(scanClient, scanEngine);
    const scanResult = await scanAdapter.processUploadedReceipt('rcpt-1', 'hh-1', {
      images: [{ localUri: 'file:///p1.jpg', crop }],
    });

    expect(scanResult.itemCount).toBe(1);
    expect(scanRows).toHaveLength(1);
    expect(scanRows[0]).toMatchObject({ detected_name: 'Leche entera 1L', price: 1550 });

    // Case 2: Retry from review screen downloads clean path (without #crop=...) and re-applies stored crop
    const { mockClient: retryClient, insertedRows: retryRows, downloadCalls } = buildSupabaseMock({
      receiptStatus: 'failed',
      storagePath: 'hh-1/rcpt-crop-p1.jpg#crop=0.1000,0.2000,0.9000,0.7000,1000,1000',
      storageDownloadBytes: new Uint8Array([80, 49]),
    });
    const retryEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(),
      recognizeFromBase64: jest.fn(async () => observationWithNoise),
    };
    const retryAdapter = new OnDeviceMlKitReceiptParserAdapter(retryClient, retryEngine);
    const retryResult = await retryAdapter.processUploadedReceipt('rcpt-1', 'hh-1');

    expect(downloadCalls).toEqual(['hh-1/rcpt-crop-p1.jpg']);
    expect(retryResult.itemCount).toBe(1);
    expect(retryRows).toHaveLength(1);
    expect(retryRows[0]).toMatchObject({ detected_name: 'Leche entera 1L', price: 1550 });
  });
});
