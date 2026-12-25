import { z } from 'zod';
import {
  ALLOWED_RECEIPT_MIME_TYPES,
  DEFAULT_HOUSEHOLD_NAME,
  MAX_HOUSEHOLD_NAME_LENGTH,
  MAX_INVITE_CODE_LENGTH,
  MAX_ITEM_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_RECEIPT_FILE_SIZE_BYTES,
  MAX_RECEIPT_IMAGES_PER_SCAN,
  MAX_REMINDER_DAYS_BEFORE,
  MEASUREMENT_UNITS,
  MIN_INVITE_CODE_LENGTH,
  MIN_PASSWORD_LENGTH,
  MIN_REMINDER_DAYS_BEFORE,
  STORAGE_LOCATIONS,
} from '../../domain/constants/pantryConstants';
import { ValidationError } from '../../domain/errors/AppError';

function sanitizeText(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

const optionalDateSchema = z
  .string()
  .trim()
  .transform((val) => (val === '' ? null : val))
  .nullable()
  .refine((val) => val === null || /^\d{4}-\d{2}-\d{2}$/.test(val), {
    message: 'Usá el formato AAAA-MM-DD.',
  });

const optionalQuantitySchema = z
  .union([z.number(), z.string(), z.null()])
  .transform((val) => {
    if (val === null || val === undefined) return null;
    if (typeof val === 'number') return val;
    const normalized = val.trim().replace(',', '.');
    if (normalized === '') return null;
    const parsed = Number(normalized);
    return Number.isNaN(parsed) ? Number.NaN : parsed;
  })
  .refine((val) => val === null || (Number.isFinite(val) && val >= 0), {
    message: 'Ingresá una cantidad válida mayor o igual a cero.',
  });

export const signInInputSchema = z.object({
  email: z.string().trim().toLowerCase().email('Ingresá un correo válido.'),
  password: z.string().min(1, 'Ingresá tu contraseña.'),
});

export const forgotPasswordInputSchema = z.object({
  email: z.string().trim().toLowerCase().email('Ingresá un correo válido.'),
});

export const resetPasswordInputSchema = z
  .object({
    newPassword: z
      .string()
      .min(
        MIN_PASSWORD_LENGTH,
        `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      ),
    confirmation: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmation, {
    message: 'Las contraseñas no coinciden.',
    path: ['confirmation'],
  });

export const inviteCodeInputSchema = z
  .string()
  .transform((val) => sanitizeText(val).toUpperCase().replace(/[\s-]/g, ''))
  .refine(
    (val) =>
      val.length >= MIN_INVITE_CODE_LENGTH &&
      val.length <= MAX_INVITE_CODE_LENGTH &&
      /^[A-Z0-9]+$/.test(val),
    {
      message: 'Ingresá un código de invitación válido (ej. K7M9-P4X2).',
    },
  );

export const signUpInputSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Ingresá un correo válido.'),
    password: z
      .string()
      .min(
        MIN_PASSWORD_LENGTH,
        `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      ),
    displayName: z
      .string()
      .transform(sanitizeText)
      .transform((v) => (v.length === 0 ? null : v))
      .nullable(),
    householdName: z.string().transform(sanitizeText),
    inviteCode: z
      .string()
      .optional()
      .nullable()
      .transform((val) => {
        if (!val) return null;
        const cleaned = sanitizeText(val).toUpperCase().replace(/[\s-]/g, '');
        return cleaned.length === 0 ? null : cleaned;
      }),
  })
  .superRefine((data, ctx) => {
    if (data.inviteCode !== null) {
      if (
        data.inviteCode.length < MIN_INVITE_CODE_LENGTH ||
        data.inviteCode.length > MAX_INVITE_CODE_LENGTH ||
        !/^[A-Z0-9]+$/.test(data.inviteCode)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['inviteCode'],
          message: 'Ingresá un código de invitación válido (ej. K7M9-P4X2).',
        });
      }
      return;
    }

    if (
      data.householdName.length < 1 ||
      data.householdName.length > MAX_HOUSEHOLD_NAME_LENGTH
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['householdName'],
        message: `El nombre del hogar debe tener entre 1 y ${MAX_HOUSEHOLD_NAME_LENGTH} caracteres.`,
      });
    }
  })
  .transform((data) => ({
    ...data,
    householdName: data.householdName || DEFAULT_HOUSEHOLD_NAME,
  }));

export const inventoryFormSchema = z.object({
  name: z
    .string()
    .transform(sanitizeText)
    .refine((v) => v.length >= 1 && v.length <= MAX_ITEM_NAME_LENGTH, {
      message: `El nombre debe tener entre 1 y ${MAX_ITEM_NAME_LENGTH} caracteres.`,
    }),
  quantity: optionalQuantitySchema,
  unit: z.enum(MEASUREMENT_UNITS).nullable(),
  location: z.enum(STORAGE_LOCATIONS),
  purchasedAt: optionalDateSchema,
  expirationDate: optionalDateSchema,
  notes: z
    .string()
    .transform(sanitizeText)
    .transform((v) => (v.length === 0 ? null : v))
    .nullable()
    .refine((v) => v === null || v.length <= MAX_NOTES_LENGTH, {
      message: `Las notas no pueden superar los ${MAX_NOTES_LENGTH} caracteres.`,
    }),
});

export const shoppingItemFormSchema = z.object({
  name: z
    .string()
    .transform(sanitizeText)
    .refine((v) => v.length >= 1 && v.length <= MAX_ITEM_NAME_LENGTH, {
      message: `El nombre debe tener entre 1 y ${MAX_ITEM_NAME_LENGTH} caracteres.`,
    }),
  quantity: optionalQuantitySchema,
  unit: z.enum(MEASUREMENT_UNITS).nullable(),
});

export const receiptCaptureSchema = z.object({
  localUri: z.string().trim().min(1, 'Seleccioná o tomá una foto del ticket.'),
  mimeType: z
    .string()
    .trim()
    .toLowerCase()
    .refine(
      (v) =>
        ALLOWED_RECEIPT_MIME_TYPES.includes(
          v as (typeof ALLOWED_RECEIPT_MIME_TYPES)[number],
        ),
      { message: 'Formato no soportado. Usá JPG, PNG o WebP.' },
    ),
  fileSizeBytes: z
    .number()
    .int()
    .positive('El archivo está vacío.')
    .max(MAX_RECEIPT_FILE_SIZE_BYTES, 'La imagen supera el máximo de 10 MB.'),
});

export const multiReceiptCaptureSchema = z
  .array(receiptCaptureSchema)
  .min(1, 'Seleccioná o tomá al menos una foto del ticket.')
  .max(
    MAX_RECEIPT_IMAGES_PER_SCAN,
    `Podés cargar hasta ${MAX_RECEIPT_IMAGES_PER_SCAN} fotos por ticket.`,
  );

export const reminderPreferencesFormSchema = z.object({
  enabled: z.boolean(),
  daysBefore: z
    .number()
    .int()
    .min(MIN_REMINDER_DAYS_BEFORE)
    .max(MAX_REMINDER_DAYS_BEFORE),
  notifyHour: z.number().int().min(0).max(23),
  notifyMinute: z.number().int().min(0).max(59),
});

export function parsePresentationInput<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const firstMessage = result.error.issues[0]?.message ?? 'Los datos ingresados no son válidos.';
    throw new ValidationError(firstMessage, 'PRESENTATION_VALIDATION_ERROR');
  }
  return result.data;
}
