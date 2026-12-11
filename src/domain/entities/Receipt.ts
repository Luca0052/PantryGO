import {
  ALLOWED_RECEIPT_MIME_TYPES,
  LOW_CONFIDENCE_THRESHOLD,
  MAX_RECEIPT_FILE_SIZE_BYTES,
  MEASUREMENT_UNITS,
  MeasurementUnit,
  ReceiptStatus,
  STORAGE_LOCATIONS,
  StorageLocation,
} from '../constants/pantryConstants';
import { normalizeProductName } from '../constants/commonProducts';
import { InvalidStateTransitionError, ValidationError } from '../errors/AppError';
import { validateItemName } from './InventoryItem';

export interface Receipt {
  readonly id: string;
  readonly householdId: string;
  readonly uploadedBy: string;
  readonly storagePath: string;
  readonly status: ReceiptStatus;
  readonly merchant: string | null;
  readonly purchaseDate: string | null;
  readonly rawText: string | null;
  readonly errorMessage: string | null;
  readonly idempotencyKey: string | null;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ReceiptItem {
  readonly id: string;
  readonly receiptId: string;
  readonly rawLine: string;
  readonly detectedName: string | null;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
  readonly price: number | null;
  readonly confidence: number | null;
  readonly needsReview: boolean;
  readonly isSelected: boolean;
  readonly confirmedName: string | null;
  readonly confirmedQuantity: number | null;
  readonly confirmedUnit: MeasurementUnit | null;
  readonly confirmedLocation: StorageLocation;
  readonly createdAt: string;
}

export interface ConfirmedReceiptItemInput {
  readonly receiptItemId: string;
  readonly isSelected: boolean;
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
  readonly location: StorageLocation;
}

export interface ParsedReceiptLine {
  readonly rawLine: string;
  readonly name: string | null;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
  readonly price: number | null;
  readonly confidence: number | null;
}

export interface ParsedReceiptPayload {
  readonly merchant: string | null;
  readonly purchaseDate: string | null;
  readonly rawText: string;
  readonly items: readonly ParsedReceiptLine[];
}

const VALID_RECEIPT_TRANSITIONS: Readonly<Record<ReceiptStatus, readonly ReceiptStatus[]>> = {
  uploaded: ['processing', 'discarded', 'failed'],
  processing: ['needs_review', 'failed', 'discarded'],
  needs_review: ['confirmed', 'discarded', 'processing'],
  failed: ['processing', 'discarded'],
  confirmed: [],
  discarded: [],
};

const UNIT_ALIASES: Readonly<Record<string, MeasurementUnit>> = {
  u: 'unidad',
  un: 'unidad',
  ud: 'unidad',
  unidad: 'unidad',
  unidades: 'unidad',
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  g: 'g',
  gr: 'g',
  gramo: 'g',
  gramos: 'g',
  l: 'L',
  lt: 'L',
  lts: 'L',
  litro: 'L',
  litros: 'L',
  ml: 'ml',
  cc: 'ml',
  paq: 'paquete',
  paquete: 'paquete',
  paquetes: 'paquete',
};

export function canTransitionReceiptStatus(from: ReceiptStatus, to: ReceiptStatus): boolean {
  return VALID_RECEIPT_TRANSITIONS[from].includes(to);
}

export function assertReceiptTransition(from: ReceiptStatus, to: ReceiptStatus): void {
  if (!canTransitionReceiptStatus(from, to)) {
    throw new InvalidStateTransitionError(
      `Transición de estado de ticket inválida: ${from} -> ${to}`,
      'INVALID_RECEIPT_TRANSITION',
    );
  }
}

export function validateReceiptFileUpload(mimeType: string, fileSizeBytes: number): void {
  const normalizedMime = mimeType.trim().toLowerCase();
  if (
    !ALLOWED_RECEIPT_MIME_TYPES.includes(
      normalizedMime as (typeof ALLOWED_RECEIPT_MIME_TYPES)[number],
    )
  ) {
    throw new ValidationError(
      'Formato de imagen no soportado. Usá JPG, PNG o WebP.',
      'UNSUPPORTED_IMAGE_FORMAT',
    );
  }
  if (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
    throw new ValidationError('El archivo seleccionado está vacío.', 'EMPTY_RECEIPT_FILE');
  }
  if (fileSizeBytes > MAX_RECEIPT_FILE_SIZE_BYTES) {
    throw new ValidationError(
      'La imagen supera el tamaño máximo permitido de 10 MB.',
      'RECEIPT_FILE_TOO_LARGE',
    );
  }
}

export function normalizeMeasurementUnit(rawUnit: string | null): MeasurementUnit | null {
  if (!rawUnit) {
    return null;
  }
  return UNIT_ALIASES[rawUnit.trim().toLowerCase()] ?? null;
}

const FREEZER_KEYWORDS = [
  'congelad',
  'helado',
  'freezer',
  'medallon',
  'patitas',
  'hielo',
];

const FRIDGE_KEYWORDS = [
  'leche',
  'yogur',
  'queso',
  'manteca',
  'crema',
  'jamon',
  'salame',
  'fiambre',
  'salchicha',
  'pollo',
  'carne',
  'bife',
  'asado',
  'huevo',
  'tapa',
  'tomate',
  'lechuga',
  'espinaca',
  'rucula',
  'zanahoria',
];

const NON_FOOD_OR_OTHER_KEYWORDS = [
  'bolsa',
  'detergente',
  'lavandina',
  'jabon',
  'servilleta',
  'papel higienico',
  'rollo cocina',
  'esponja',
];

export function inferLikelyStorageLocation(nameOrRawLine: string | null): StorageLocation {
  if (!nameOrRawLine) {
    return 'pantry';
  }
  const normalized = normalizeProductName(nameOrRawLine);

  if (NON_FOOD_OR_OTHER_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return 'other';
  }
  if (FREEZER_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return 'freezer';
  }
  if (FRIDGE_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return 'fridge';
  }
  return 'pantry';
}

export function doesReceiptItemNeedReview(
  name: string | null,
  quantity: number | null,
  confidence: number | null,
): boolean {
  if (!name || name.trim().length === 0 || quantity === null) {
    return true;
  }
  if (confidence === null || confidence < LOW_CONFIDENCE_THRESHOLD) {
    return true;
  }
  return false;
}

export function validateConfirmedReceiptItems(
  items: readonly ConfirmedReceiptItemInput[],
): readonly ConfirmedReceiptItemInput[] {
  const selected = items.filter((item) => item.isSelected);
  if (selected.length === 0) {
    throw new ValidationError(
      'Seleccioná al menos un producto para incorporar al inventario.',
      'NO_RECEIPT_ITEMS_SELECTED',
    );
  }

  return selected.map((item) => {
    const validatedName = validateItemName(item.name);
    if (item.quantity !== null && (!Number.isFinite(item.quantity) || item.quantity < 0)) {
      throw new ValidationError(
        `Cantidad inválida para "${validatedName}".`,
        'NEGATIVE_QUANTITY',
      );
    }
    if (item.unit !== null && !MEASUREMENT_UNITS.includes(item.unit)) {
      throw new ValidationError(`Unidad inválida para "${validatedName}".`, 'INVALID_UNIT');
    }
    if (!STORAGE_LOCATIONS.includes(item.location)) {
      throw new ValidationError(
        `Ubicación inválida para "${validatedName}".`,
        'INVALID_LOCATION',
      );
    }
    return {
      ...item,
      name: validatedName,
    };
  });
}
