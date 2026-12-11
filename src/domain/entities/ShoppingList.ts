import { MEASUREMENT_UNITS, MeasurementUnit } from '../constants/pantryConstants';
import { ValidationError } from '../errors/AppError';
import { validateItemName } from './InventoryItem';

export interface ShoppingList {
  readonly id: string;
  readonly householdId: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ShoppingItem {
  readonly id: string;
  readonly shoppingListId: string;
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
  readonly isCompleted: boolean;
  readonly addedToInventory: boolean;
  readonly createdBy: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ShoppingItemDraft {
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
}

export function validateShoppingItemDraft(draft: ShoppingItemDraft): ShoppingItemDraft {
  const name = validateItemName(draft.name);

  if (draft.quantity !== null && (!Number.isFinite(draft.quantity) || draft.quantity < 0)) {
    throw new ValidationError('La cantidad no puede ser negativa.', 'NEGATIVE_QUANTITY');
  }

  if (draft.unit !== null && !MEASUREMENT_UNITS.includes(draft.unit)) {
    throw new ValidationError('La unidad seleccionada no es válida.', 'INVALID_UNIT');
  }

  return {
    name,
    quantity: draft.quantity,
    unit: draft.unit,
  };
}
