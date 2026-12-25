export const MEASUREMENT_UNITS = ['unidad', 'kg', 'g', 'L', 'ml', 'paquete'] as const;
export type MeasurementUnit = (typeof MEASUREMENT_UNITS)[number];

export const STORAGE_LOCATIONS = ['fridge', 'freezer', 'pantry', 'other'] as const;
export type StorageLocation = (typeof STORAGE_LOCATIONS)[number];

export const INVENTORY_STATUSES = ['active', 'consumed', 'removed'] as const;
export type InventoryStatus = (typeof INVENTORY_STATUSES)[number];

export const RECEIPT_STATUSES = [
  'uploaded',
  'processing',
  'needs_review',
  'confirmed',
  'failed',
  'discarded',
] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const HOUSEHOLD_ROLES = ['owner', 'member'] as const;
export type HouseholdRole = (typeof HOUSEHOLD_ROLES)[number];

export const ALLOWED_RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type AllowedReceiptMimeType = (typeof ALLOWED_RECEIPT_MIME_TYPES)[number];

export const MAX_RECEIPT_FILE_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_RECEIPT_IMAGES_PER_SCAN = 6;
export const LOW_CONFIDENCE_THRESHOLD = 0.7;
export const EXPIRING_SOON_DAYS = 3;
export const SIGNED_URL_TTL_SECONDS = 300;
export const MS_PER_DAY = 86_400_000;
export const MAX_ITEM_NAME_LENGTH = 120;
export const MAX_HOUSEHOLD_NAME_LENGTH = 80;
export const MAX_NOTES_LENGTH = 500;

export const MIN_PASSWORD_LENGTH = 8;
export const DEFAULT_HOUSEHOLD_NAME = 'Mi hogar';

export const INVITE_ACCESS_DURATIONS = ['1_day', '1_month', 'unlimited'] as const;
export type InviteAccessDuration = (typeof INVITE_ACCESS_DURATIONS)[number];

export const INVITE_CODE_TTL_HOURS = 48;
export const INVITE_DURATION_ONE_DAY_MS = 24 * 3_600_000;
export const INVITE_DURATION_ONE_MONTH_MS = 30 * 24 * 3_600_000;
export const INVITE_CODE_LENGTH = 8;
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MIN_INVITE_CODE_LENGTH = 6;
export const MAX_INVITE_CODE_LENGTH = 16;

export const DEFAULT_REMINDER_DAYS_BEFORE = 3;
export const MIN_REMINDER_DAYS_BEFORE = 1;
export const MAX_REMINDER_DAYS_BEFORE = 7;
export const DEFAULT_REMINDER_HOUR = 10;
export const DEFAULT_REMINDER_MINUTE = 0;
export const REMINDER_SCHEDULE_HORIZON_DAYS = 14;

