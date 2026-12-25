import {
  MAX_RECEIPT_FILE_SIZE_BYTES,
  MAX_RECEIPT_IMAGES_PER_SCAN,
} from '../../../src/domain/constants/pantryConstants';
import { ValidationError } from '../../../src/domain/errors/AppError';
import { presentErrorMessage } from '../../../src/presentation/errors/presentError';
import {
  inventoryFormSchema,
  multiReceiptCaptureSchema,
  parsePresentationInput,
  receiptCaptureSchema,
  signUpInputSchema,
} from '../../../src/presentation/validation/inputSchemas';

describe('Presentation input validation schemas', () => {
  it('should_sanitize_control_chars_and_normalize_decimal_commas', () => {
    // Arrange
    const raw = {
      name: '  Tomate perita\u0000  ',
      quantity: '1,5',
      unit: 'kg',
      location: 'fridge',
      purchasedAt: '',
      expirationDate: '2026-12-15',
      notes: '  Frescos ',
    };

    // Act
    const parsed = parsePresentationInput(inventoryFormSchema, raw);

    // Assert
    expect(parsed.name).toBe('Tomate perita');
    expect(parsed.quantity).toBe(1.5);
    expect(parsed.purchasedAt).toBeNull();
    expect(parsed.expirationDate).toBe('2026-12-15');
    expect(parsed.notes).toBe('Frescos');
  });

  it('should_reject_invalid_receipt_mime_or_oversized_image', () => {
    // Arrange & Act & Assert
    expect(() =>
      parsePresentationInput(receiptCaptureSchema, {
        localUri: 'file:///receipt.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 5000,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      parsePresentationInput(receiptCaptureSchema, {
        localUri: 'file:///receipt.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: MAX_RECEIPT_FILE_SIZE_BYTES + 100,
      }),
    ).toThrow(ValidationError);
  });

  it('should_normalize_email_and_validate_household_name_on_signup', () => {
    // Arrange & Act
    const parsed = parsePresentationInput(signUpInputSchema, {
      email: 'USER@Example.COM ',
      password: 'Password123',
      displayName: '   ',
      householdName: ' Mi hogar ',
    });

    // Assert
    expect(parsed.email).toBe('user@example.com');
    expect(parsed.displayName).toBeNull();
    expect(parsed.householdName).toBe('Mi hogar');
  });

  it('should_validate_multi_receipt_capture_batch_limits', () => {
    // Arrange
    const validPhoto = {
      localUri: 'file:///receipt-part.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 50_000,
    };

    // Act & Assert
    expect(parsePresentationInput(multiReceiptCaptureSchema, [validPhoto])).toHaveLength(1);
    expect(
      parsePresentationInput(
        multiReceiptCaptureSchema,
        Array.from({ length: MAX_RECEIPT_IMAGES_PER_SCAN }, () => validPhoto),
      ),
    ).toHaveLength(MAX_RECEIPT_IMAGES_PER_SCAN);

    expect(() => parsePresentationInput(multiReceiptCaptureSchema, [])).toThrow(ValidationError);
    expect(() =>
      parsePresentationInput(
        multiReceiptCaptureSchema,
        Array.from({ length: MAX_RECEIPT_IMAGES_PER_SCAN + 1 }, () => validPhoto),
      ),
    ).toThrow(ValidationError);
  });

  it('should_mask_raw_js_runtime_errors_with_friendly_spanish_message', () => {
    // Arrange & Act & Assert
    expect(presentErrorMessage(new TypeError('undefined is not a function'))).toBe(
      'Ocurrió un error técnico inesperado. Intentá nuevamente.',
    );
    expect(presentErrorMessage(new ValidationError('Imagen inválida.'))).toBe('Imagen inválida.');
  });
});
