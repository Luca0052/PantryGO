import { SupabaseClient } from '@supabase/supabase-js';
import { ExternalServiceError, TimeoutError } from '../../domain/errors/AppError';
import { ProcessReceiptResult, ReceiptParserPort } from '../../domain/ports/ReceiptParserPort';

const DEFAULT_EDGE_TIMEOUT_MS = 40_000;
const ERROR_CODE_REGEX = /^[A-Z0-9_:-]+$/;

interface EdgeFunctionErrorLike {
  readonly message?: unknown;
  readonly context?: {
    json?: () => Promise<unknown>;
  };
}

async function extractEdgeErrorCode(error: unknown): Promise<string | null> {
  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const candidate = error as EdgeFunctionErrorLike;
  if (candidate.context && typeof candidate.context.json === 'function') {
    try {
      const payload = await candidate.context.json();
      if (typeof payload === 'object' && payload !== null) {
        const code = (payload as { error?: unknown }).error;
        if (typeof code === 'string' && code.trim().length > 0) {
          return code.trim();
        }
      }
    } catch {
      // Fall through to message inspection when body is not JSON.
    }
  }

  if (typeof candidate.message === 'string') {
    const trimmed = candidate.message.trim();
    if (ERROR_CODE_REGEX.test(trimmed)) {
      return trimmed;
    }
  }

  return null;
}

function mapEdgeErrorToDomain(code: string | null, originalError: unknown): ExternalServiceError {
  switch (code) {
    case 'OCR_API_KEY_NOT_CONFIGURED':
      return new ExternalServiceError(
        'Falta configurar la clave GEMINI_API_KEY en Supabase para escanear fotos reales de tickets.',
        'OCR_API_KEY_NOT_CONFIGURED',
        originalError,
      );
    case 'OCR_NO_ITEMS_DETECTED':
      return new ExternalServiceError(
        'No detectamos productos legibles en la foto. Probá sacarla de frente, estirando el ticket y con buena luz.',
        'OCR_NO_ITEMS_DETECTED',
        originalError,
      );
    case 'OCR_PROVIDER_HTTP_429':
      return new ExternalServiceError(
        'El servicio de lectura recibió muchas consultas seguidas. Esperá unos segundos y tocá Reintentar.',
        'OCR_PROVIDER_HTTP_429',
        originalError,
      );
    case 'OCR_PROVIDER_HTTP_401':
    case 'OCR_PROVIDER_HTTP_403':
      return new ExternalServiceError(
        'La clave GEMINI_API_KEY configurada en Supabase no es válida o venció.',
        code,
        originalError,
      );
    case 'FILE_TOO_LARGE':
      return new ExternalServiceError(
        'La imagen supera los 10 MB permitidos. Probá tomar la foto nuevamente.',
        'FILE_TOO_LARGE',
        originalError,
      );
    default:
      return new ExternalServiceError(
        'No pudimos interpretar el ticket en este momento.',
        'OCR_EDGE_FUNCTION_ERROR',
        originalError,
      );
  }
}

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
        const extractedCode = await extractEdgeErrorCode(error);
        throw mapEdgeErrorToDomain(extractedCode, error);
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
