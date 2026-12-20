import {
  HouseholdRole,
  InventoryStatus,
  MeasurementUnit,
  ReceiptStatus,
  StorageLocation,
} from '../../domain/constants/pantryConstants';
import { Household, HouseholdMember } from '../../domain/entities/Household';
import { InventoryItem } from '../../domain/entities/InventoryItem';
import { Receipt, ReceiptItem } from '../../domain/entities/Receipt';
import { ShoppingItem, ShoppingList } from '../../domain/entities/ShoppingList';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  InfrastructureError,
  NotFoundError,
  UnauthorizedError,
} from '../../domain/errors/AppError';

export interface SupabaseErrorLike {
  readonly message: string;
  readonly code?: string;
  readonly status?: number;
}

export function mapSupabaseError(error: SupabaseErrorLike, action: string): AppError {
  if (error.status === 401 || error.code === 'PGRST301') {
    return new UnauthorizedError('Tu sesión expiró. Iniciá sesión nuevamente.', 'UNAUTHORIZED', {
      action,
    });
  }
  if (error.status === 403 || error.code === '42501') {
    return new ForbiddenError('No tenés permiso para realizar esta acción.', 'FORBIDDEN', {
      action,
    });
  }
  if (error.code === '23505') {
    return new ConflictError('El registro ya existe.', 'DUPLICATE_RECORD', { action });
  }
  if (error.code === 'PGRST116') {
    return new NotFoundError('No encontramos el recurso solicitado.', 'NOT_FOUND', { action });
  }
  return new InfrastructureError(
    `Error técnico al ejecutar ${action}.`,
    error.code ?? 'SUPABASE_ERROR',
    error,
    { action },
  );
}

export interface HouseholdRow {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
  readonly created_by: string;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface HouseholdMemberRow {
  readonly id: string;
  readonly household_id: string;
  readonly user_id: string;
  readonly role: HouseholdRole;
  readonly created_at: string;
  readonly access_expires_at?: string | null;
}

export interface InventoryItemRow {
  readonly id: string;
  readonly household_id: string;
  readonly product_id: string | null;
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
  readonly location: StorageLocation;
  readonly purchased_at: string | null;
  readonly expiration_date: string | null;
  readonly notes: string | null;
  readonly status: InventoryStatus;
  readonly idempotency_key: string | null;
  readonly created_by: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface ShoppingListRow {
  readonly id: string;
  readonly household_id: string;
  readonly name: string;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface ShoppingItemRow {
  readonly id: string;
  readonly shopping_list_id: string;
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
  readonly is_completed: boolean;
  readonly added_to_inventory: boolean;
  readonly created_by: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface ReceiptRow {
  readonly id: string;
  readonly household_id: string;
  readonly uploaded_by: string;
  readonly storage_path: string;
  readonly status: ReceiptStatus;
  readonly merchant: string | null;
  readonly purchase_date: string | null;
  readonly raw_text: string | null;
  readonly error_message: string | null;
  readonly idempotency_key: string | null;
  readonly expires_at: string;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface ReceiptItemRow {
  readonly id: string;
  readonly receipt_id: string;
  readonly raw_line: string;
  readonly detected_name: string | null;
  readonly barcode?: string | null;
  readonly quantity: number | null;
  readonly unit: MeasurementUnit | null;
  readonly price: number | null;
  readonly confidence: number | null;
  readonly needs_review: boolean;
  readonly is_selected: boolean;
  readonly confirmed_name: string | null;
  readonly confirmed_quantity: number | null;
  readonly confirmed_unit: MeasurementUnit | null;
  readonly confirmed_location: StorageLocation;
  readonly created_at: string;
}

export function mapHouseholdRow(row: HouseholdRow): Household {
  return {
    id: row.id,
    name: row.name,
    currency: row.currency,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapHouseholdMemberRow(row: HouseholdMemberRow): HouseholdMember {
  return {
    id: row.id,
    householdId: row.household_id,
    userId: row.user_id,
    role: row.role,
    createdAt: row.created_at,
    accessExpiresAt: row.access_expires_at ?? null,
  };
}

export function mapInventoryRow(row: InventoryItemRow): InventoryItem {
  return {
    id: row.id,
    householdId: row.household_id,
    productId: row.product_id,
    name: row.name,
    quantity: row.quantity !== null ? Number(row.quantity) : null,
    unit: row.unit,
    location: row.location,
    purchasedAt: row.purchased_at,
    expirationDate: row.expiration_date,
    notes: row.notes,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapShoppingListRow(row: ShoppingListRow): ShoppingList {
  return {
    id: row.id,
    householdId: row.household_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapShoppingItemRow(row: ShoppingItemRow): ShoppingItem {
  return {
    id: row.id,
    shoppingListId: row.shopping_list_id,
    name: row.name,
    quantity: row.quantity !== null ? Number(row.quantity) : null,
    unit: row.unit,
    isCompleted: row.is_completed,
    addedToInventory: row.added_to_inventory,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapReceiptRow(row: ReceiptRow): Receipt {
  return {
    id: row.id,
    householdId: row.household_id,
    uploadedBy: row.uploaded_by,
    storagePath: row.storage_path,
    status: row.status,
    merchant: row.merchant,
    purchaseDate: row.purchase_date,
    rawText: row.raw_text,
    errorMessage: row.error_message,
    idempotencyKey: row.idempotency_key,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapReceiptItemRow(row: ReceiptItemRow): ReceiptItem {
  return {
    id: row.id,
    receiptId: row.receipt_id,
    rawLine: row.raw_line,
    detectedName: row.detected_name,
    barcode: row.barcode ?? null,
    quantity: row.quantity !== null ? Number(row.quantity) : null,
    unit: row.unit,
    price: row.price !== null ? Number(row.price) : null,
    confidence: row.confidence !== null ? Number(row.confidence) : null,
    needsReview: row.needs_review,
    isSelected: row.is_selected,
    confirmedName: row.confirmed_name,
    confirmedQuantity: row.confirmed_quantity !== null ? Number(row.confirmed_quantity) : null,
    confirmedUnit: row.confirmed_unit,
    confirmedLocation: row.confirmed_location,
    createdAt: row.created_at,
  };
}
