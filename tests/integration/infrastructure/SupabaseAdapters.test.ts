import { SupabaseClient } from '@supabase/supabase-js';
import {
  ConfigurationError,
  ExternalServiceError,
  ForbiddenError,
  TimeoutError,
} from '../../../src/domain/errors/AppError';
import { parseClientEnv } from '../../../src/infrastructure/config/env';
import { StructuredLogger } from '../../../src/infrastructure/logging/StructuredLogger';
import { EdgeFunctionReceiptParserAdapter } from '../../../src/infrastructure/receipts/EdgeFunctionReceiptParserAdapter';
import { SupabaseInventoryRepository } from '../../../src/infrastructure/supabase/SupabaseInventoryRepository';
import { SupabaseReceiptStorageAdapter } from '../../../src/infrastructure/supabase/SupabaseReceiptStorageAdapter';

describe('Infrastructure adapters integration', () => {
  describe('parseClientEnv', () => {
    it('should_fail_fast_when_required_supabase_env_vars_are_missing', () => {
      // Arrange
      const rawEnv = { EXPO_PUBLIC_SUPABASE_URL: '' };

      // Act & Assert
      expect(() => parseClientEnv(rawEnv)).toThrow(ConfigurationError);
    });

    it('should_parse_valid_client_configuration', () => {
      // Arrange
      const rawEnv = {
        EXPO_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co/',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-123',
        EXPO_PUBLIC_OCR_PROVIDER_MODE: 'stub',
      };

      // Act
      const config = parseClientEnv(rawEnv);

      // Assert
      expect(config.supabaseUrl).toBe('https://demo.supabase.co');
      expect(config.ocrProviderMode).toBe('stub');
      expect(config.defaultLocale).toBe('es-AR');
    });
  });

  describe('StructuredLogger', () => {
    it('should_redact_sensitive_keys_from_structured_log_output', () => {
      // Arrange
      const outputs: string[] = [];
      const logger = new StructuredLogger((_level, payload) => {
        outputs.push(payload);
      });

      // Act
      logger.info('Auth attempt', {
        correlationId: 'corr-1',
        email: 'user@example.com',
        token: 'secret-jwt-value',
        action: 'sign_in',
      });

      // Assert
      expect(outputs).toHaveLength(1);
      const parsed = JSON.parse(outputs[0]!) as {
        level: string;
        metadata: Record<string, string>;
      };
      expect(parsed.level).toBe('INFO');
      expect(parsed.metadata.correlationId).toBe('corr-1');
      expect(parsed.metadata.email).toBe('[REDACTED]');
      expect(parsed.metadata.token).toBe('[REDACTED]');
    });
  });

  describe('SupabaseInventoryRepository', () => {
    it('should_map_supabase_rls_42501_error_to_forbidden_domain_error', async () => {
      // Arrange
      const mockClient = {
        from: () => ({
          select: () => ({
            eq: () => ({
              order: async () => ({
                data: null,
                error: { message: 'permission denied', code: '42501', status: 403 },
              }),
            }),
          }),
        }),
      } as unknown as SupabaseClient;
      const repo = new SupabaseInventoryRepository(mockClient);

      // Act & Assert
      await expect(repo.listByHousehold('hh-foreign')).rejects.toThrow(ForbiddenError);
    });

    it('should_map_created_row_to_domain_inventory_item', async () => {
      // Arrange
      const row = {
        id: 'inv-100',
        household_id: 'hh-1',
        product_id: null,
        name: 'Aceite de oliva',
        quantity: 500,
        unit: 'ml',
        location: 'pantry',
        purchased_at: '2026-12-10',
        expiration_date: null,
        notes: null,
        status: 'active',
        idempotency_key: 'idem-1',
        created_by: 'user-1',
        created_at: '2026-12-10T10:00:00Z',
        updated_at: '2026-12-10T10:00:00Z',
      };
      const mockClient = {
        from: () => ({
          insert: () => ({
            select: () => ({
              single: async () => ({ data: row, error: null }),
            }),
          }),
        }),
      } as unknown as SupabaseClient;
      const repo = new SupabaseInventoryRepository(mockClient);

      // Act
      const created = await repo.create({
        householdId: 'hh-1',
        name: 'Aceite de oliva',
        quantity: 500,
        unit: 'ml',
        location: 'pantry',
        purchasedAt: '2026-12-10',
        expirationDate: null,
        notes: null,
        createdBy: 'user-1',
        idempotencyKey: 'idem-1',
      });

      // Assert
      expect(created.id).toBe('inv-100');
      expect(created.quantity).toBe(500);
      expect(created.expirationDate).toBeNull();
    });
  });

  describe('SupabaseReceiptStorageAdapter & EdgeFunctionReceiptParserAdapter', () => {
    it('should_create_short_lived_signed_url_for_private_receipt', async () => {
      // Arrange
      const createSignedUrl = jest.fn(async () => ({
        data: { signedUrl: 'https://storage.local/signed?token=abc' },
        error: null,
      }));
      const mockClient = {
        storage: {
          from: () => ({ createSignedUrl }),
        },
      } as unknown as SupabaseClient;
      const adapter = new SupabaseReceiptStorageAdapter(mockClient);

      // Act
      const url = await adapter.createSignedViewUrl('hh-1/rcpt-1.jpg', 300);

      // Assert
      expect(url).toBe('https://storage.local/signed?token=abc');
      expect(createSignedUrl).toHaveBeenCalledWith('hh-1/rcpt-1.jpg', 300);
    });

    it('should_throw_external_service_error_when_edge_function_fails', async () => {
      // Arrange
      const mockClient = {
        functions: {
          invoke: async () => ({ data: null, error: { message: 'OCR upstream 500' } }),
        },
      } as unknown as SupabaseClient;
      const adapter = new EdgeFunctionReceiptParserAdapter(mockClient, 5000);

      // Act & Assert
      await expect(adapter.processUploadedReceipt('rcpt-1', 'hh-1')).rejects.toThrow(
        ExternalServiceError,
      );
    });

    it('should_throw_timeout_error_when_edge_function_exceeds_timeout', async () => {
      // Arrange
      const mockClient = {
        functions: {
          invoke: () =>
            new Promise((resolve) => {
              setTimeout(() => resolve({ data: null, error: null }), 200);
            }),
        },
      } as unknown as SupabaseClient;
      const adapter = new EdgeFunctionReceiptParserAdapter(mockClient, 20);

      // Act & Assert
      await expect(adapter.processUploadedReceipt('rcpt-1', 'hh-1')).rejects.toThrow(TimeoutError);
    });

    it('should_upload_decoded_base64_image_without_calling_fetch', async () => {
      // Arrange
      const originalFetch = global.fetch;
      const fetchSpy = jest.fn();
      global.fetch = fetchSpy as unknown as typeof fetch;

      const upload = jest.fn(async () => ({ data: { path: 'hh-1/key-1.jpg' }, error: null }));
      const mockClient = {
        storage: {
          from: () => ({ upload }),
        },
      } as unknown as SupabaseClient;
      const adapter = new SupabaseReceiptStorageAdapter(mockClient);

      try {
        // Act ('PantryGO' -> 8 bytes in UTF-8)
        const storagePath = await adapter.uploadPrivateImage({
          householdId: 'hh-1',
          receiptKey: 'key-1',
          localUri: 'file:///storage/emulated/0/DCIM/ticket.jpg',
          mimeType: 'image/jpeg',
          base64Data: 'UGFudHJ5R08=',
        });

        // Assert
        expect(storagePath).toBe('hh-1/key-1.jpg');
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(upload).toHaveBeenCalledTimes(1);
        const [uploadedPath, uploadedBody] = upload.mock.calls[0] as unknown as [
          string,
          ArrayBuffer,
        ];
        expect(uploadedPath).toBe('hh-1/key-1.jpg');
        expect(uploadedBody).toBeInstanceOf(ArrayBuffer);
        expect(uploadedBody.byteLength).toBe(8);
      } finally {
        global.fetch = originalFetch;
      }
    });

    it('should_map_ocr_no_items_detected_error_from_edge_function_context', async () => {
      // Arrange
      const mockClient = {
        functions: {
          invoke: async () => ({
            data: null,
            error: {
              message: 'Edge Function returned a non-2xx status code',
              context: {
                json: async () => ({ error: 'OCR_NO_ITEMS_DETECTED' }),
              },
            },
          }),
        },
      } as unknown as SupabaseClient;
      const adapter = new EdgeFunctionReceiptParserAdapter(mockClient, 5000);

      // Act & Assert
      await expect(adapter.processUploadedReceipt('rcpt-1', 'hh-1')).rejects.toMatchObject({
        code: 'OCR_NO_ITEMS_DETECTED',
        message: expect.stringContaining('No detectamos productos legibles'),
      });
    });

    it('should_map_missing_gemini_api_key_error_from_edge_function_context', async () => {
      // Arrange
      const mockClient = {
        functions: {
          invoke: async () => ({
            data: null,
            error: {
              message: 'Edge Function returned a non-2xx status code',
              context: {
                json: async () => ({ error: 'OCR_API_KEY_NOT_CONFIGURED' }),
              },
            },
          }),
        },
      } as unknown as SupabaseClient;
      const adapter = new EdgeFunctionReceiptParserAdapter(mockClient, 5000);

      // Act & Assert
      await expect(adapter.processUploadedReceipt('rcpt-1', 'hh-1')).rejects.toMatchObject({
        code: 'OCR_API_KEY_NOT_CONFIGURED',
        message: expect.stringContaining('GEMINI_API_KEY'),
      });
    });
  });
});
