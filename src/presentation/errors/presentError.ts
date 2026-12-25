import { AppError } from '../../domain/errors/AppError';

const RAW_RUNTIME_ERROR_REGEX =
  /undefined is not a function|cannot read propert|is not a function|is not an object|null is not an object/i;

export function presentErrorMessage(error: unknown): string {
  if (error instanceof AppError) {
    return error.message;
  }
  if (
    error instanceof TypeError ||
    error instanceof ReferenceError ||
    error instanceof SyntaxError
  ) {
    return 'Ocurrió un error técnico inesperado. Intentá nuevamente.';
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    if (RAW_RUNTIME_ERROR_REGEX.test(error.message)) {
      return 'Ocurrió un error técnico inesperado. Intentá nuevamente.';
    }
    return error.message;
  }
  return 'Ocurrió un error inesperado. Intentá nuevamente.';
}
