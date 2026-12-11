import { AppError } from '../../domain/errors/AppError';

export function presentErrorMessage(error: unknown): string {
  if (error instanceof AppError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return 'Ocurrió un error inesperado. Intentá nuevamente.';
}
