import { LoggerPort, LogLevel, LogMetadata } from '../../domain/ports/LoggerPort';

const SENSITIVE_KEYS = new Set([
  'password',
  'token',
  'accesstoken',
  'refreshtoken',
  'apikey',
  'secret',
  'authorization',
  'email',
  'rawline',
  'rawtext',
]);

export type LogSink = (level: LogLevel, serializedPayload: string) => void;

function redactMetadata(metadata?: LogMetadata): Record<string, unknown> | undefined {
  if (!metadata) {
    return undefined;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

const defaultSink: LogSink = (level, serializedPayload) => {
  switch (level) {
    case 'DEBUG':
      console.debug(serializedPayload);
      break;
    case 'INFO':
      console.info(serializedPayload);
      break;
    case 'WARN':
      console.warn(serializedPayload);
      break;
    case 'ERROR':
      console.error(serializedPayload);
      break;
  }
};

export class StructuredLogger implements LoggerPort {
  constructor(private readonly sink: LogSink = defaultSink) {}

  debug(message: string, metadata?: LogMetadata): void {
    this.emit('DEBUG', message, metadata);
  }

  info(message: string, metadata?: LogMetadata): void {
    this.emit('INFO', message, metadata);
  }

  warn(message: string, metadata?: LogMetadata): void {
    this.emit('WARN', message, metadata);
  }

  error(message: string, metadata?: LogMetadata): void {
    this.emit('ERROR', message, metadata);
  }

  private emit(level: LogLevel, message: string, metadata?: LogMetadata): void {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      metadata: redactMetadata(metadata),
    };
    this.sink(level, JSON.stringify(entry));
  }
}
