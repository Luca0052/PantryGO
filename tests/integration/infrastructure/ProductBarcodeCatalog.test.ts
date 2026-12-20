import { SupabaseClient } from '@supabase/supabase-js';
import { HouseholdAccessGuard } from '../../../src/application/services/HouseholdAccessGuard';
import { ConfirmReceiptUseCase } from '../../../src/application/use-cases/receipts/ConfirmReceiptUseCase';
import { StorageLocation } from '../../../src/domain/constants/pantryConstants';
import { ProductBarcodeCatalogEntry } from '../../../src/domain/ports/ProductBarcodeCatalogPort';
import { OcrReceiptObservation } from '../../../src/domain/services/ArgentineReceiptParser';
import { MlKitOcrEnginePort } from '../../../src/infrastructure/ocr/NativeMlKitOcrEngine';
import { OnDeviceMlKitReceiptParserAdapter } from '../../../src/infrastructure/receipts/OnDeviceMlKitReceiptParserAdapter';
import { SupabaseProductBarcodeCatalogAdapter } from '../../../src/infrastructure/receipts/SupabaseProductBarcodeCatalogAdapter';
import {
  FakeAuthPort,
  FakeLogger,
  InMemoryHouseholdRepository,
  InMemoryInventoryRepository,
  InMemoryReceiptRepository,
} from '../../helpers/inMemoryAdapters';

interface CatalogRow {
  household_id: string;
  barcode: string;
  name: string;
  normalized_name: string;
  location: StorageLocation;
  unit: string | null;
  updated_by: string | null;
}

function buildCatalogSupabaseMock(seedRows: readonly CatalogRow[] = []) {
  const catalogRows: CatalogRow[] = [...seedRows];

  const mockClient = {
    from: (table: string) => {
      if (table !== 'household_product_catalog') {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        select: () => ({
          eq: (_col: string, householdId: string) => ({
            in: async (_inCol: string, barcodes: readonly string[]) => ({
              data: catalogRows.filter(
                (row) => row.household_id === householdId && barcodes.includes(row.barcode),
              ),
              error: null,
            }),
          }),
        }),
        upsert: async (rows: readonly CatalogRow[]) => {
          for (const incoming of rows) {
            const idx = catalogRows.findIndex(
              (r) => r.household_id === incoming.household_id && r.barcode === incoming.barcode,
            );
            if (idx >= 0) {
              catalogRows[idx] = { ...incoming };
            } else {
              catalogRows.push({ ...incoming });
            }
          }
          return { error: null };
        },
      };
    },
  } as unknown as SupabaseClient;

  return { mockClient, catalogRows };
}

describe('ProductBarcodeCatalog integration', () => {
  it('should_prefer_household_catalog_then_fallback_to_open_food_facts_and_skip_instore_codes', async () => {
    // Arrange
    const { mockClient } = buildCatalogSupabaseMock([
      {
        household_id: 'hh-1',
        barcode: '7790520009494',
        name: 'Off! Family Aerosol 165ml (Hogar)',
        normalized_name: 'off family aerosol 165ml hogar',
        location: 'other',
        unit: 'unidad',
        updated_by: 'user-1',
      },
    ]);

    const fetchSpy = jest.fn(async (url: string) => {
      if (url.includes('7790895000997')) {
        return {
          ok: true,
          json: async () => ({
            status: 1,
            product: {
              product_name_es: 'Gaseosa Sabor Original 1.5L',
              brands: 'Coca-Cola, The Coca-Cola Company',
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ status: 0 }),
      };
    });

    const adapter = new SupabaseProductBarcodeCatalogAdapter(
      mockClient,
      fetchSpy as unknown as typeof fetch,
      500,
    );

    // Act
    const resolved = await adapter.resolveBarcodes('hh-1', [
      '7790520009494', // In household catalog -> should NOT hit Open Food Facts
      '7790895000997', // Unknown global retail EAN -> hits Open Food Facts
      '2082004201414', // In-store 2xx SKU -> must skip Open Food Facts
    ]);

    // Assert
    expect(resolved.get('7790520009494')).toEqual<ProductBarcodeCatalogEntry>({
      barcode: '7790520009494',
      name: 'Off! Family Aerosol 165ml (Hogar)',
      location: 'other',
      unit: 'unidad',
      source: 'household',
    });
    expect(resolved.get('7790895000997')).toEqual<ProductBarcodeCatalogEntry>({
      barcode: '7790895000997',
      name: 'Gaseosa Sabor Original 1.5L Coca-Cola',
      location: 'pantry',
      unit: null,
      source: 'open_food_facts',
    });
    expect(resolved.has('2082004201414')).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toContain('7790895000997');
  });

  it('should_survive_open_food_facts_network_failures_without_throwing', async () => {
    // Arrange
    const { mockClient } = buildCatalogSupabaseMock([]);
    const failingFetch = jest.fn(async () => {
      throw new Error('Network offline');
    });
    const adapter = new SupabaseProductBarcodeCatalogAdapter(
      mockClient,
      failingFetch as unknown as typeof fetch,
      200,
    );

    // Act
    const resolved = await adapter.resolveBarcodes('hh-1', ['7790895000997']);

    // Assert
    expect(resolved.size).toBe(0);
    expect(failingFetch).toHaveBeenCalledTimes(1);
  });

  it('should_learn_confirmed_ean_name_and_location_and_apply_on_next_scan', async () => {
    // Arrange: shared catalog backing both ConfirmReceiptUseCase and OnDeviceMlKitReceiptParserAdapter
    const { mockClient: catalogSupabase, catalogRows } = buildCatalogSupabaseMock([]);
    const silentFetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ status: 0 }),
    }));
    const barcodeCatalog = new SupabaseProductBarcodeCatalogAdapter(
      catalogSupabase,
      silentFetch as unknown as typeof fetch,
      300,
    );

    const authPort = new FakeAuthPort();
    authPort.currentSession = { userId: 'user-1', email: 'u@e.com', displayName: null };
    const householdRepo = new InMemoryHouseholdRepository();
    householdRepo.seedMembership('hh-1', 'user-1', 'owner');
    const receiptRepo = new InMemoryReceiptRepository();
    const inventoryRepo = new InMemoryInventoryRepository();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);
    const logger = new FakeLogger();

    const createdReceipt = await receiptRepo.create({
      householdId: 'hh-1',
      uploadedBy: 'user-1',
      storagePath: 'hh-1/rcpt-1.jpg',
      idempotencyKey: 'key-1',
    });
    await receiptRepo.updateStatus(createdReceipt.id, 'hh-1', 'needs_review', null);
    receiptRepo.items.push({
      id: 'ri-1',
      receiptId: createdReceipt.id,
      rawLine: 'OFF! FAMILY AEROSOL 165ML (21,00) 12.990,00 | 2x6.495,00 7790520009494',
      detectedName: 'Off! family aerosol 165ml',
      barcode: '7790520009494',
      quantity: 2,
      unit: 'unidad',
      price: 12990,
      confidence: 0.72,
      needsReview: true,
      isSelected: true,
      confirmedName: 'Off! family aerosol 165ml',
      confirmedQuantity: 2,
      confirmedUnit: 'unidad',
      confirmedLocation: 'other',
      createdAt: '2026-12-20T10:00:00.000Z',
    });

    const confirmUseCase = new ConfirmReceiptUseCase(
      receiptRepo,
      inventoryRepo,
      guard,
      logger,
      undefined,
      undefined,
      barcodeCatalog,
    );

    // Act 1: user confirms receipt with their clean preferred name
    await confirmUseCase.execute({
      householdId: 'hh-1',
      receiptId: createdReceipt.id,
      items: [
        {
          receiptItemId: 'ri-1',
          isSelected: true,
          name: 'Repelente Off! Family 165ml',
          quantity: 2,
          unit: 'unidad',
          location: 'other',
        },
      ],
    });

    expect(catalogRows).toHaveLength(1);
    expect(catalogRows[0]).toMatchObject({
      household_id: 'hh-1',
      barcode: '7790520009494',
      name: 'Repelente Off! Family 165ml',
      location: 'other',
    });

    // Act 2: next scan with same EAN resolves learned household name and skips needs_review
    const insertedRows: Array<Record<string, unknown>> = [];
    const receiptSupabaseMock = {
      from: (table: string) => {
        if (table === 'receipts') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: 'rcpt-2',
                      household_id: 'hh-1',
                      storage_path: 'hh-1/rcpt-2.jpg',
                      status: 'uploaded',
                    },
                    error: null,
                  }),
                }),
              }),
            }),
            update: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }),
          };
        }
        if (table === 'receipt_items') {
          return {
            delete: () => ({ eq: async () => ({ error: null }) }),
            insert: async (rows: Array<Record<string, unknown>>) => {
              insertedRows.push(...rows);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as SupabaseClient;

    const ocrObservation: OcrReceiptObservation = {
      fullText: [
        'EASY PALERMO',
        'OFF! FAMILY AEROSOL 165ML (21,00)  12.990,00',
        '2x6.495,00 7790520009494',
        'TOTAL  12.990,00',
      ].join('\n'),
      lines: [],
    };
    const ocrEngine: MlKitOcrEnginePort = {
      isAvailable: () => true,
      recognizeFromUri: jest.fn(async () => ocrObservation),
      recognizeFromBase64: jest.fn(),
    };

    const parserAdapter = new OnDeviceMlKitReceiptParserAdapter(
      receiptSupabaseMock,
      ocrEngine,
      barcodeCatalog,
    );

    await parserAdapter.processUploadedReceipt('rcpt-2', 'hh-1', {
      localUri: 'file:///tmp/easy-next.jpg',
    });

    // Assert: learned household entry applied automatically with high confidence
    expect(insertedRows).toHaveLength(1);
    expect(insertedRows[0]).toMatchObject({
      detected_name: 'Repelente Off! Family 165ml',
      confirmed_name: 'Repelente Off! Family 165ml',
      confirmed_location: 'other',
      barcode: '7790520009494',
      quantity: 2,
      price: 12990,
      needs_review: false,
    });
    expect(Number(insertedRows[0]?.confidence)).toBeGreaterThanOrEqual(0.97);
  });
});
