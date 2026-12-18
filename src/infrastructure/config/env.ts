import { ConfigurationError } from '../../domain/errors/AppError';

export type OcrProviderMode = 'mlkit' | 'edge' | 'stub';

export interface AppEnvConfig {
  readonly demoMode: boolean;
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly ocrProviderMode: OcrProviderMode;
  readonly appEnv: string;
  readonly defaultLocale: string;
  readonly defaultCurrency: string;
}

function readRequiredString(source: Record<string, string | undefined>, key: string): string {
  const value = source[key]?.trim();
  if (!value) {
    throw new ConfigurationError(
      `Missing required environment variable: ${key}`,
      'MISSING_ENV_VAR',
      { variable: key },
    );
  }
  return value;
}

function validateHttpsOrLocalUrl(url: string, key: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new ConfigurationError(`Invalid URL protocol for ${key}`, 'INVALID_ENV_URL', {
        variable: key,
      });
    }
    return parsed.toString().replace(/\/$/, '');
  } catch (error) {
    if (error instanceof ConfigurationError) {
      throw error;
    }
    throw new ConfigurationError(`Invalid URL format for ${key}`, 'INVALID_ENV_URL', {
      variable: key,
    });
  }
}

export function readStaticExpoPublicEnv(
  runtimeEnv: Record<string, string | undefined> = process.env,
): Record<string, string | undefined> {
  return {
    EXPO_PUBLIC_DEMO_MODE:
      process.env.EXPO_PUBLIC_DEMO_MODE ?? runtimeEnv['EXPO_PUBLIC_DEMO_MODE'],
    EXPO_PUBLIC_SUPABASE_URL:
      process.env.EXPO_PUBLIC_SUPABASE_URL ?? runtimeEnv['EXPO_PUBLIC_SUPABASE_URL'],
    EXPO_PUBLIC_SUPABASE_ANON_KEY:
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? runtimeEnv['EXPO_PUBLIC_SUPABASE_ANON_KEY'],
    EXPO_PUBLIC_OCR_PROVIDER_MODE:
      process.env.EXPO_PUBLIC_OCR_PROVIDER_MODE ?? runtimeEnv['EXPO_PUBLIC_OCR_PROVIDER_MODE'],
    EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV ?? runtimeEnv['EXPO_PUBLIC_APP_ENV'],
    EXPO_PUBLIC_DEFAULT_LOCALE:
      process.env.EXPO_PUBLIC_DEFAULT_LOCALE ?? runtimeEnv['EXPO_PUBLIC_DEFAULT_LOCALE'],
    EXPO_PUBLIC_DEFAULT_CURRENCY:
      process.env.EXPO_PUBLIC_DEFAULT_CURRENCY ?? runtimeEnv['EXPO_PUBLIC_DEFAULT_CURRENCY'],
  };
}

export function createDemoEnvConfig(
  rawEnv: Record<string, string | undefined> = readStaticExpoPublicEnv(),
): AppEnvConfig {
  return {
    demoMode: true,
    supabaseUrl: '',
    supabaseAnonKey: '',
    ocrProviderMode: 'stub',
    appEnv: rawEnv.EXPO_PUBLIC_APP_ENV?.trim() || 'development',
    defaultLocale: rawEnv.EXPO_PUBLIC_DEFAULT_LOCALE?.trim() || 'es-AR',
    defaultCurrency: rawEnv.EXPO_PUBLIC_DEFAULT_CURRENCY?.trim() || 'ARS',
  };
}

export function parseClientEnv(
  rawEnv: Record<string, string | undefined> = readStaticExpoPublicEnv(),
): AppEnvConfig {
  if (rawEnv.EXPO_PUBLIC_DEMO_MODE?.trim().toLowerCase() === 'true') {
    return createDemoEnvConfig(rawEnv);
  }

  const supabaseUrl = validateHttpsOrLocalUrl(
    readRequiredString(rawEnv, 'EXPO_PUBLIC_SUPABASE_URL'),
    'EXPO_PUBLIC_SUPABASE_URL',
  );
  const supabaseAnonKey = readRequiredString(rawEnv, 'EXPO_PUBLIC_SUPABASE_ANON_KEY');

  const rawMode = (rawEnv.EXPO_PUBLIC_OCR_PROVIDER_MODE ?? 'mlkit').trim().toLowerCase();
  if (rawMode !== 'mlkit' && rawMode !== 'edge' && rawMode !== 'stub') {
    throw new ConfigurationError(
      'EXPO_PUBLIC_OCR_PROVIDER_MODE must be "mlkit", "edge", or "stub"',
      'INVALID_OCR_MODE',
    );
  }

  return {
    demoMode: false,
    supabaseUrl,
    supabaseAnonKey,
    ocrProviderMode: rawMode,
    appEnv: rawEnv.EXPO_PUBLIC_APP_ENV?.trim() || 'development',
    defaultLocale: rawEnv.EXPO_PUBLIC_DEFAULT_LOCALE?.trim() || 'es-AR',
    defaultCurrency: rawEnv.EXPO_PUBLIC_DEFAULT_CURRENCY?.trim() || 'ARS',
  };
}
