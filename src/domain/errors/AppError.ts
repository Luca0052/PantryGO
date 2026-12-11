export type ErrorCategory = 'domain' | 'infrastructure';

export interface ErrorContext {
  readonly [key: string]: string | number | boolean | undefined;
}

export abstract class AppError extends Error {
  public readonly code: string;
  public readonly category: ErrorCategory;
  public readonly context?: ErrorContext;

  protected constructor(
    message: string,
    code: string,
    category: ErrorCategory,
    context?: ErrorContext,
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.category = category;
    this.context = context;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, code = 'VALIDATION_ERROR', context?: ErrorContext) {
    super(message, code, 'domain', context);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication is required', code = 'UNAUTHORIZED', context?: ErrorContext) {
    super(message, code, 'domain', context);
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = 'You do not have permission to perform this action',
    code = 'FORBIDDEN',
    context?: ErrorContext,
  ) {
    super(message, code, 'domain', context);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string, code = 'NOT_FOUND', context?: ErrorContext) {
    super(message, code, 'domain', context);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = 'CONFLICT', context?: ErrorContext) {
    super(message, code, 'domain', context);
  }
}

export class InvalidStateTransitionError extends AppError {
  constructor(message: string, code = 'INVALID_STATE_TRANSITION', context?: ErrorContext) {
    super(message, code, 'domain', context);
  }
}

export class InfrastructureError extends AppError {
  public readonly causeError?: unknown;

  constructor(
    message: string,
    code = 'INFRASTRUCTURE_ERROR',
    causeError?: unknown,
    context?: ErrorContext,
  ) {
    super(message, code, 'infrastructure', context);
    this.causeError = causeError;
  }
}

export class ExternalServiceError extends InfrastructureError {
  constructor(
    message: string,
    code = 'EXTERNAL_SERVICE_ERROR',
    causeError?: unknown,
    context?: ErrorContext,
  ) {
    super(message, code, causeError, context);
  }
}

export class ConfigurationError extends InfrastructureError {
  constructor(message: string, code = 'CONFIGURATION_ERROR', context?: ErrorContext) {
    super(message, code, undefined, context);
  }
}

export class TimeoutError extends InfrastructureError {
  constructor(
    message = 'Operation timed out',
    code = 'TIMEOUT_ERROR',
    causeError?: unknown,
    context?: ErrorContext,
  ) {
    super(message, code, causeError, context);
  }
}
