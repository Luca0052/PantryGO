import {
  ALLOWED_RECEIPT_MIME_TYPES,
  LOW_CONFIDENCE_THRESHOLD,
  MAX_RECEIPT_FILE_SIZE_BYTES,
  MAX_RECEIPT_IMAGES_PER_SCAN,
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
  readonly barcode?: string | null;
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

export interface ReceiptUploadImageInput {
  readonly localUri: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly base64Data?: string | null;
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
  readonly barcode?: string | null;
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

export function validateReceiptImagesUpload(images: readonly ReceiptUploadImageInput[]): void {
  if (images.length === 0) {
    throw new ValidationError('Seleccioná al menos una foto del ticket.', 'EMPTY_RECEIPT_IMAGES');
  }
  if (images.length > MAX_RECEIPT_IMAGES_PER_SCAN) {
    throw new ValidationError(
      `Podés escanear hasta ${MAX_RECEIPT_IMAGES_PER_SCAN} fotos por ticket.`,
      'TOO_MANY_RECEIPT_IMAGES',
    );
  }

  for (const image of images) {
    if (!image.localUri || image.localUri.trim().length === 0) {
      throw new ValidationError('Seleccioná una foto válida del ticket.', 'EMPTY_RECEIPT_URI');
    }
    validateReceiptFileUpload(image.mimeType, image.fileSizeBytes);
  }
}

export function serializeReceiptStoragePaths(paths: readonly string[]): string {
  const cleaned = paths.map((entry) => entry.trim()).filter((entry) => entry.length > 0);
  if (cleaned.length === 0) {
    throw new ValidationError('No hay rutas de imágenes para guardar.', 'EMPTY_STORAGE_PATHS');
  }
  return cleaned.join('\n');
}

export function splitReceiptStoragePaths(storagePath: string): readonly string[] {
  return storagePath
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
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
  'nugget',
  'hielo',
  'frigor',
  'chomp',
  'palito',
];

const FRIDGE_KEYWORDS = [
  'leche',
  'serenisima',
  'senisima',
  'sancor',
  'ilolay',
  'tregar',
  'milkaut',
  'yogur',
  'yog',
  'queso',
  'manteca',
  'crema',
  'dulce de leche',
  'ricota',
  'jamon',
  'salame',
  'mortadela',
  'paleta',
  'panceta',
  'fiambre',
  'fiambreria',
  'fiamblelia',
  'salchicha',
  'chorizo',
  'morcilla',
  'chinchulin',
  'molleja',
  'pollo',
  'suprema',
  'carne',
  'bife',
  'asado',
  'milanesa',
  'picada',
  'cerdo',
  'cuadril',
  'novillito',
  'novillo',
  'chuleta',
  'tortuguita',
  'roast beef',
  'bola de lomo',
  'lomo',
  'osobuco',
  'garron',
  'nalga',
  'peceto',
  'colita',
  'vacio',
  'matambre',
  'entrana',
  'falda',
  'aguja',
  'bondiola',
  'pechito',
  'costilla',
  'hueso con carne',
  'pescado',
  'huevo',
  'tapa',
  'ravioles',
  'noquis',
  'tomat',
  'lechuga',
  'espinaca',
  'rucula',
  'zanahoria',
  'manzana',
  'banana',
  'naranja',
  'mandarina',
  'palta',
  'frutilla',
];

const DISPOSABLE_BAG_KEYWORDS = [
  'bolsa camiseta',
  'bolsa plastica',
  'bolsa ecologica',
  'bolsa eco',
  'bolsa supermercado',
  'bolsa caja',
  'bolsa de compra',
  'bolsa residuos',
  'bolsa consorcio',
];

const NON_FOOD_OR_OTHER_KEYWORDS = [
  'detergente',
  'lavandina',
  'jabon',
  'shampoo',
  'desodorante',
  'servilleta',
  'papel higienico',
  'higienico',
  'rollo cocina',
  'esponja',
  'limpiador',
  'suavizante',
  'aerosol',
  'repelente',
  'insecticida',
  'caja plastica',
  'zapatos',
  'colgador',
  'percha',
  'carbon',
  'encendid',
  'encencid',
  'pastilla encendido',
  'after shave',
  'aftr',
  'gillette',
  'sensor',
];

export function isDisposableBagName(nameOrRawLine: string | null): boolean {
  if (!nameOrRawLine) {
    return false;
  }
  const normalized = normalizeProductName(nameOrRawLine);
  if (normalized === 'bolsa' || normalized === 'bolsas') {
    return true;
  }
  return DISPOSABLE_BAG_KEYWORDS.some((kw) => normalized.includes(kw));
}

export function inferLikelyStorageLocation(nameOrRawLine: string | null): StorageLocation {
  if (!nameOrRawLine) {
    return 'pantry';
  }
  const normalized = normalizeProductName(nameOrRawLine);

  if (
    isDisposableBagName(normalized) ||
    NON_FOOD_OR_OTHER_KEYWORDS.some((kw) => normalized.includes(kw))
  ) {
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
