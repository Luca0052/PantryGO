import {
  EXPIRING_SOON_DAYS,
  InventoryStatus,
  MAX_ITEM_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MEASUREMENT_UNITS,
  MeasurementUnit,
  MS_PER_DAY,
  STORAGE_LOCATIONS,
  StorageLocation,
} from '../constants/pantryConstants';
import { InvalidStateTransitionError, ValidationError } from '../errors/AppError';

export interface InventoryItem {
  readonly id: string;
  readonly householdId: string;
  readonly productId: string | null;
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
  readonly location: StorageLocation;
  readonly purchasedAt: string | null;
  readonly expirationDate: string | null;
  readonly notes: string | null;
  readonly status: InventoryStatus;
  readonly idempotencyKey: string | null;
  readonly createdBy: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface InventoryItemDraft {
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
  readonly location: StorageLocation;
  readonly purchasedAt: string | null;
  readonly expirationDate: string | null;
  readonly notes: string | null;
}

export type ExpirationUrgency = 'none' | 'expired' | 'expiring_soon' | 'fresh';

export function isIsoDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function validateItemName(rawName: string): string {
  const trimmed = rawName.trim();
  if (trimmed.length === 0) {
    throw new ValidationError('El nombre del alimento es obligatorio.', 'INVALID_ITEM_NAME');
  }
  if (trimmed.length > MAX_ITEM_NAME_LENGTH) {
    throw new ValidationError(
      `El nombre no puede superar los ${MAX_ITEM_NAME_LENGTH} caracteres.`,
      'ITEM_NAME_TOO_LONG',
    );
  }
  return trimmed;
}

export function validateInventoryItemDraft(draft: InventoryItemDraft): InventoryItemDraft {
  const name = validateItemName(draft.name);

  if (draft.quantity !== null && (!Number.isFinite(draft.quantity) || draft.quantity < 0)) {
    throw new ValidationError('La cantidad no puede ser negativa.', 'NEGATIVE_QUANTITY');
  }

  if (draft.unit !== null && !MEASUREMENT_UNITS.includes(draft.unit)) {
    throw new ValidationError('La unidad seleccionada no es válida.', 'INVALID_UNIT');
  }

  if (!STORAGE_LOCATIONS.includes(draft.location)) {
    throw new ValidationError('La ubicación seleccionada no es válida.', 'INVALID_LOCATION');
  }

  if (draft.purchasedAt !== null && !isIsoDateString(draft.purchasedAt)) {
    throw new ValidationError('La fecha de compra debe tener formato AAAA-MM-DD.', 'INVALID_DATE');
  }

  if (draft.expirationDate !== null && !isIsoDateString(draft.expirationDate)) {
    throw new ValidationError(
      'La fecha de vencimiento debe tener formato AAAA-MM-DD.',
      'INVALID_DATE',
    );
  }

  const trimmedNotes = draft.notes !== null ? draft.notes.trim() : null;
  if (trimmedNotes !== null && trimmedNotes.length > MAX_NOTES_LENGTH) {
    throw new ValidationError(
      `Las notas no pueden superar los ${MAX_NOTES_LENGTH} caracteres.`,
      'NOTES_TOO_LONG',
    );
  }

  // Business rule 7.1: Never infer expirationDate from purchasedAt or category.
  return {
    name,
    quantity: draft.quantity,
    unit: draft.unit,
    location: draft.location,
    purchasedAt: draft.purchasedAt,
    expirationDate: draft.expirationDate,
    notes: trimmedNotes && trimmedNotes.length > 0 ? trimmedNotes : null,
  };
}

export function applyConsumption(
  item: InventoryItem,
  consumedAmount: number | null,
  updatedAtIso: string,
): InventoryItem {
  if (item.status !== 'active') {
    throw new InvalidStateTransitionError(
      'Solo se pueden consumir alimentos activos.',
      'ITEM_NOT_ACTIVE',
    );
  }

  if (consumedAmount === null || item.quantity === null) {
    return {
      ...item,
      quantity: item.quantity === null ? null : 0,
      status: 'consumed',
      updatedAt: updatedAtIso,
    };
  }

  if (!Number.isFinite(consumedAmount) || consumedAmount <= 0) {
    throw new ValidationError(
      'La cantidad consumida debe ser mayor a cero.',
      'INVALID_CONSUMPTION_AMOUNT',
    );
  }

  const remaining = Number((item.quantity - consumedAmount).toFixed(3));
  if (remaining <= 0) {
    return {
      ...item,
      quantity: 0,
      status: 'consumed',
      updatedAt: updatedAtIso,
    };
  }

  return {
    ...item,
    quantity: remaining,
    status: 'active',
    updatedAt: updatedAtIso,
  };
}

export function applyQuantityIncrement(
  item: InventoryItem,
  addedAmount: number,
  updatedAtIso: string,
): InventoryItem {
  if (item.status !== 'active') {
    throw new InvalidStateTransitionError(
      'Solo se puede incrementar la cantidad de alimentos activos.',
      'ITEM_NOT_ACTIVE',
    );
  }
  if (!Number.isFinite(addedAmount) || addedAmount <= 0) {
    throw new ValidationError(
      'La cantidad a sumar debe ser mayor a cero.',
      'INVALID_INCREMENT_AMOUNT',
    );
  }

  const base = item.quantity ?? 0;
  return {
    ...item,
    quantity: Number((base + addedAmount).toFixed(3)),
    updatedAt: updatedAtIso,
  };
}

export function calculateExpirationUrgency(
  expirationDate: string | null,
  referenceDateIso: string,
  withinDays = EXPIRING_SOON_DAYS,
): ExpirationUrgency {
  if (!expirationDate || !isIsoDateString(expirationDate)) {
    return 'none';
  }
  const expMs = Date.parse(`${expirationDate}T00:00:00Z`);
  const refMs = Date.parse(`${referenceDateIso}T00:00:00Z`);
  const diffDays = Math.floor((expMs - refMs) / MS_PER_DAY);

  if (diffDays < 0) {
    return 'expired';
  }
  if (diffDays <= withinDays) {
    return 'expiring_soon';
  }
  return 'fresh';
}

export function filterAndSearchInventory(
  items: readonly InventoryItem[],
  query: string,
  location: StorageLocation | 'all',
  status: InventoryStatus = 'active',
): readonly InventoryItem[] {
  const normalizedQuery = query.trim().toLowerCase();

  return items.filter((item) => {
    if (item.status !== status) {
      return false;
    }
    if (location !== 'all' && item.location !== location) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return item.name.toLowerCase().includes(normalizedQuery);
  });
}

export function getExpiringSoonItems(
  items: readonly InventoryItem[],
  referenceDateIso: string,
  withinDays = EXPIRING_SOON_DAYS,
): readonly InventoryItem[] {
  return items
    .filter((item) => {
      if (item.status !== 'active' || !item.expirationDate) {
        return false;
      }
      const urgency = calculateExpirationUrgency(
        item.expirationDate,
        referenceDateIso,
        withinDays,
      );
      return urgency === 'expired' || urgency === 'expiring_soon';
    })
    .sort((a, b) => (a.expirationDate ?? '').localeCompare(b.expirationDate ?? ''));
}
