import { ExternalServiceError } from '../../domain/errors/AppError';
import {
  OcrDetectedLine,
  OcrReceiptObservation,
} from '../../domain/services/ArgentineReceiptParser';

interface RawNativeOcrLine {
  readonly text?: unknown;
  readonly left?: unknown;
  readonly top?: unknown;
  readonly right?: unknown;
  readonly bottom?: unknown;
  readonly hasBox?: unknown;
  readonly confidence?: unknown;
  readonly blockIndex?: unknown;
  readonly lineIndex?: unknown;
}

interface RawNativeOcrResult {
  readonly fullText?: unknown;
  readonly lines?: unknown;
}

interface NativePantryGoOcrModule {
  recognizeFromUriAsync(uriString: string): Promise<RawNativeOcrResult>;
  recognizeFromBase64Async(rawBase64: string): Promise<RawNativeOcrResult>;
}

export interface MlKitOcrEnginePort {
  isAvailable(): boolean;
  recognizeFromUri(localUri: string): Promise<OcrReceiptObservation>;
  recognizeFromBase64(base64Data: string): Promise<OcrReceiptObservation>;
}

interface ExpoModulesCoreLike {
  requireOptionalNativeModule?<T>(name: string): T | null;
}

function loadNativePantryGoOcrModule(): NativePantryGoOcrModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require('expo-modules-core') as ExpoModulesCoreLike;
    if (typeof core.requireOptionalNativeModule === 'function') {
      return core.requireOptionalNativeModule<NativePantryGoOcrModule>('PantryGoOcr');
    }
    return null;
  } catch {
    return null;
  }
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeNativeObservation(raw: RawNativeOcrResult | null | undefined): OcrReceiptObservation {
  const fullText = typeof raw?.fullText === 'string' ? raw.fullText : '';
  const rawLines = Array.isArray(raw?.lines) ? (raw.lines as RawNativeOcrLine[]) : [];

  const lines: OcrDetectedLine[] = [];
  for (const item of rawLines) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const text = typeof item.text === 'string' ? item.text : '';
    if (!text.trim()) {
      continue;
    }
    const rawConf = item.confidence;
    const confidence =
      typeof rawConf === 'number' && Number.isFinite(rawConf) && rawConf > 0 && rawConf <= 1
        ? rawConf
        : null;

    lines.push({
      text,
      left: toFiniteNumber(item.left),
      top: toFiniteNumber(item.top),
      right: toFiniteNumber(item.right),
      bottom: toFiniteNumber(item.bottom),
      hasBox: Boolean(item.hasBox),
      confidence,
      blockIndex: toFiniteNumber(item.blockIndex),
      lineIndex: toFiniteNumber(item.lineIndex),
    });
  }

  return {
    fullText,
    lines,
  };
}

export class NativeMlKitOcrEngine implements MlKitOcrEnginePort {
  isAvailable(): boolean {
    return loadNativePantryGoOcrModule() !== null;
  }

  async recognizeFromUri(localUri: string): Promise<OcrReceiptObservation> {
    const nativeModule = this.requireModule();
    try {
      const raw = await nativeModule.recognizeFromUriAsync(localUri);
      return normalizeNativeObservation(raw);
    } catch (error) {
      throw new ExternalServiceError(
        'No pudimos leer el texto de la imagen en este dispositivo.',
        'MLKIT_OCR_FAILED',
        error,
      );
    }
  }

  async recognizeFromBase64(base64Data: string): Promise<OcrReceiptObservation> {
    const nativeModule = this.requireModule();
    try {
      const raw = await nativeModule.recognizeFromBase64Async(base64Data);
      return normalizeNativeObservation(raw);
    } catch (error) {
      throw new ExternalServiceError(
        'No pudimos decodificar la imagen del ticket en este dispositivo.',
        'MLKIT_OCR_FAILED',
        error,
      );
    }
  }

  private requireModule(): NativePantryGoOcrModule {
    const nativeModule = loadNativePantryGoOcrModule();
    if (!nativeModule) {
      throw new ExternalServiceError(
        'El lector local con Google ML Kit funciona en la app instalada en Android. En navegador podés usar el Modo Demo.',
        'MLKIT_UNAVAILABLE_ON_PLATFORM',
      );
    }
    return nativeModule;
  }
}
