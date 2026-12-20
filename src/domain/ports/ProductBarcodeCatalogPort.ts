import { MeasurementUnit, StorageLocation } from '../constants/pantryConstants';

export type BarcodeCatalogSource = 'household' | 'open_food_facts';

export interface ProductBarcodeCatalogEntry {
  readonly barcode: string;
  readonly name: string;
  readonly location: StorageLocation;
  readonly unit: MeasurementUnit | null;
  readonly source: BarcodeCatalogSource;
}

export interface UpsertHouseholdBarcodeInput {
  readonly householdId: string;
  readonly barcode: string;
  readonly name: string;
  readonly location: StorageLocation;
  readonly unit: MeasurementUnit | null;
  readonly updatedBy: string;
}

export interface ProductBarcodeCatalogPort {
  resolveBarcodes(
    householdId: string,
    barcodes: readonly string[],
  ): Promise<ReadonlyMap<string, ProductBarcodeCatalogEntry>>;

  rememberConfirmedProducts(entries: readonly UpsertHouseholdBarcodeInput[]): Promise<void>;
}
