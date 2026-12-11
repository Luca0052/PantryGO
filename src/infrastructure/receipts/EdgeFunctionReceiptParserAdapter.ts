import { SupabaseClient } from '@supabase/supabase-js';
import { ExternalServiceError, TimeoutError } from '../../domain/errors/AppError';
import { ProcessReceiptResult, ReceiptParserPort } from '../../domain/ports/ReceiptParserPort';

const DEFAULT_EDGE_TIMEOUT_MS = 20_000;

export class EdgeFunctionReceiptParserAdapter implements ReceiptParserPort {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly timeoutMs: number = DEFAULT_EDGE_TIMEOUT_MS,
  ) {}

  async processUploadedReceipt(
    receiptId: string,
    householdId: string,
  ): Promise<ProcessReceiptResult> {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(
          new TimeoutError(
            'El procesamiento del ticket tardó demasiado. Podés reintentar.',
            'OCR_TIMEOUT',
          ),
        );
      }, this.timeoutMs);
    });

    try {
      const invokePromise = this.supabase.functions.invoke<ProcessReceiptResult>('process-receipt', {
        body: { receiptId, householdId },
      });

      const { data, error } = await Promise.race([invokePromise, timeoutPromise]);

      if (error) {
        throw new ExternalServiceError(
          'No pudimos interpretar el ticket en este momento.',
          'OCR_EDGE_FUNCTION_ERROR',
          error,
        );
      }

      if (!data || !data.receiptId) {
        throw new ExternalServiceError(
          'El servicio de tickets devolvió una respuesta incompleta.',
          'OCR_INVALID_RESPONSE',
        );
      }

      return data;
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
    }
  }
}
