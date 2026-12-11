export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface LogMetadata {
  readonly correlationId?: string;
  readonly entity?: string;
  readonly entityId?: string;
  readonly action?: string;
  readonly [key: string]: string | number | boolean | undefined;
}

export interface LoggerPort {
  debug(message: string, metadata?: LogMetadata): void;
  info(message: string, metadata?: LogMetadata): void;
  warn(message: string, metadata?: LogMetadata): void;
  error(message: string, metadata?: LogMetadata): void;
}
