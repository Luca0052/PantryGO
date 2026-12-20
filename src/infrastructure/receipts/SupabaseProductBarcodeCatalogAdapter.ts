import { SupabaseClient } from '@supabase/supabase-js';
import { normalizeProductName } from '../../domain/constants/commonProducts';
import { MeasurementUnit, StorageLocation } from '../../domain/constants/pantryConstants';
import { inferLikelyStorageLocation } from '../../domain/entities/Receipt';
import {
  ProductBarcodeCatalogEntry,
  ProductBarcodeCatalogPort,
  UpsertHouseholdBarcodeInput,
} from '../../domain/ports/ProductBarcodeCatalogPort';
import {
  isGlobalRetailGs1Barcode,
  normalizeReceiptBarcode,
} from '../../domain/services/BarcodeValidator';
import { mapSupabaseError } from '../supabase/mappers';

const OPEN_FOOD_FACTS_BASE_URL = 'https://world.openfoodfacts.org/api/v2/product';
const MAX_REMOTE_LOOKUPS_PER_RECEIPT = 6;
const DEFAULT_OFF_TIMEOUT_MS = 1800;

interface HouseholdCatalogRow {
  readonly barcode: string;
  readonly name: string;
  readonly location: StorageLocation;
  readonly unit: MeasurementUnit | null;
}

interface OpenFoodFactsApiResponse {
  readonly status?: number;
  readonly product?: {
    readonly product_name?: unknown;
    readonly product_name_es?: unknown;
    readonly brands?: unknown;
  };
}

function countLetters(text: string): number {
  const matches = text.match(/[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/g);
  return matches ? matches.length : 0;
}

function formatOpenFoodFactsName(
  rawProductNameEs: unknown,
  rawProductName: unknown,
  rawBrands: unknown,
): string | null {
  const primaryCandidate =
    typeof rawProductNameEs === 'string' && rawProductNameEs.trim().length > 0
      ? rawProductNameEs.trim()
      : typeof rawProductName === 'string'
        ? rawProductName.trim()
        : '';

  if (countLetters(primaryCandidate) < 3) {
    return null;
  }

  const firstBrand =
    typeof rawBrands === 'string'
      ? (rawBrands
          .split(',')
          .map((part) => part.trim())
          .find((part) => countLetters(part) >= 2) ?? '')
      : '';

  let combined = primaryCandidate;
  if (firstBrand) {
    const normalizedName = normalizeProductName(primaryCandidate);
    const normalizedBrand = normalizeProductName(firstBrand);
    if (normalizedBrand && !normalizedName.includes(normalizedBrand)) {
      combined = `${primaryCandidate} ${firstBrand}`;
    }
  }

  const compact = combined.replace(/\s+/g, ' ').trim();
  if (compact.length > 80) {
    return compact.slice(0, 80).trim();
  }
  return compact.charAt(0).toUpperCase() + compact.slice(1);
}

export class SupabaseProductBarcodeCatalogAdapter implements ProductBarcodeCatalogPort {
  private readonly offCache = new Map<string, ProductBarcodeCatalogEntry | null>();

  constructor(
    private readonly supabase: SupabaseClient,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs: number = DEFAULT_OFF_TIMEOUT_MS,
  ) {}

  async resolveBarcodes(
    householdId: string,
    barcodes: readonly string[],
  ): Promise<ReadonlyMap<string, ProductBarcodeCatalogEntry>> {
    const uniqueBarcodes = Array.from(
      new Set(
        barcodes
          .map((raw) => normalizeReceiptBarcode(raw))
          .filter((code): code is string => code !== null),
      ),
    );

    const resolved = new Map<string, ProductBarcodeCatalogEntry>();
    if (uniqueBarcodes.length === 0) {
      return resolved;
    }

    // 1) Household-learned catalog always takes precedence (supports both 779... & in-store SKUs)
    try {
      const { data, error } = await this.supabase
        .from('household_product_catalog')
        .select('barcode, name, location, unit')
        .eq('household_id', householdId)
        .in('barcode', uniqueBarcodes);

      if (!error && Array.isArray(data)) {
        for (const row of data as HouseholdCatalogRow[]) {
          const cleanName = typeof row.name === 'string' ? row.name.trim() : '';
          if (row.barcode && cleanName.length > 0) {
            resolved.set(row.barcode, {
              barcode: row.barcode,
              name: cleanName,
              location: row.location,
              unit: row.unit,
              source: 'household',
            });
          }
        }
      }
    } catch {
      // Non-fatal: continue with Open Food Facts / local parser fallback
    }

    // 2) Parallel Open Food Facts enrichment for unknown global retail GS1 EANs
    const missingRetailCodes = uniqueBarcodes
      .filter((code) => !resolved.has(code) && isGlobalRetailGs1Barcode(code))
      .slice(0, MAX_REMOTE_LOOKUPS_PER_RECEIPT);

    if (missingRetailCodes.length > 0) {
      const lookups = await Promise.allSettled(
        missingRetailCodes.map((code) => this.lookupOpenFoodFacts(code)),
      );

      for (const outcome of lookups) {
        if (outcome.status === 'fulfilled' && outcome.value !== null) {
          resolved.set(outcome.value.barcode, outcome.value);
        }
      }
    }

    return resolved;
  }

  async rememberConfirmedProducts(entries: readonly UpsertHouseholdBarcodeInput[]): Promise<void> {
    const deduped = new Map<string, UpsertHouseholdBarcodeInput>();

    for (const entry of entries) {
      const normalizedBarcode = normalizeReceiptBarcode(entry.barcode);
      const trimmedName = entry.name.trim();
      if (!normalizedBarcode || trimmedName.length === 0) {
        continue;
      }
      deduped.set(`${entry.householdId}:${normalizedBarcode}`, {
        ...entry,
        barcode: normalizedBarcode,
        name: trimmedName.slice(0, 120),
      });
    }

    if (deduped.size === 0) {
      return;
    }

    const rows = Array.from(deduped.values()).map((entry) => ({
      household_id: entry.householdId,
      barcode: entry.barcode,
      name: entry.name,
      normalized_name: normalizeProductName(entry.name) || entry.name.toLowerCase(),
      location: entry.location,
      unit: entry.unit,
      updated_by: entry.updatedBy,
    }));

    const { error } = await this.supabase
      .from('household_product_catalog')
      .upsert(rows, { onConflict: 'household_id,barcode' });

    if (error) {
      throw mapSupabaseError(error, 'rememberConfirmedProducts');
    }
  }

  private async lookupOpenFoodFacts(barcode: string): Promise<ProductBarcodeCatalogEntry | null> {
    if (this.offCache.has(barcode)) {
      return this.offCache.get(barcode) ?? null;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutHandle =
      controller !== null
        ? setTimeout(() => {
            controller.abort();
          }, this.timeoutMs)
        : null;

    try {
      const url = `${OPEN_FOOD_FACTS_BASE_URL}/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_es,brands`;
      const response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'PantryGO/1.0 (Android)',
        },
        signal: controller?.signal,
      });

      if (!response.ok) {
        this.offCache.set(barcode, null);
        return null;
      }

      const payload = (await response.json()) as OpenFoodFactsApiResponse;
      if (payload.status !== 1 || !payload.product) {
        this.offCache.set(barcode, null);
        return null;
      }

      const cleanName = formatOpenFoodFactsName(
        payload.product.product_name_es,
        payload.product.product_name,
        payload.product.brands,
      );

      if (!cleanName) {
        this.offCache.set(barcode, null);
        return null;
      }

      const entry: ProductBarcodeCatalogEntry = {
        barcode,
        name: cleanName,
        location: inferLikelyStorageLocation(cleanName),
        unit: null,
        source: 'open_food_facts',
      };
      this.offCache.set(barcode, entry);
      return entry;
    } catch {
      return null;
    } finally {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
    }
  }
}
