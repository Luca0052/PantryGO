import { SupabaseClient } from '@supabase/supabase-js';
import { splitReceiptStoragePaths } from '../../domain/entities/Receipt';
import { InfrastructureError } from '../../domain/errors/AppError';
import {
  ReceiptStoragePort,
  UploadReceiptImageInput,
} from '../../domain/ports/ReceiptStoragePort';

const RECEIPT_BUCKET_NAME = 'receipt-images';
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Int16Array(128).fill(-1);
for (let idx = 0; idx < BASE64_ALPHABET.length; idx += 1) {
  BASE64_LOOKUP[BASE64_ALPHABET.charCodeAt(idx)] = idx;
}

function decodeBase64CharCode(code: number): number {
  if (code < 0 || code >= BASE64_LOOKUP.length) {
    return -1;
  }
  return BASE64_LOOKUP[code] ?? -1;
}

export function base64ToArrayBuffer(rawBase64: string): ArrayBuffer {
  const normalized = rawBase64
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/=+$/, '');

  if (normalized.length === 0 || normalized.length % 4 === 1) {
    throw new Error('INVALID_BASE64');
  }

  const byteLength = Math.floor((normalized.length * 3) / 4);
  const bytes = new Uint8Array(byteLength);
  let writeOffset = 0;

  for (let i = 0; i < normalized.length; i += 4) {
    const c0 = decodeBase64CharCode(normalized.charCodeAt(i));
    const c1 = decodeBase64CharCode(normalized.charCodeAt(i + 1));
    const hasC2 = i + 2 < normalized.length;
    const hasC3 = i + 3 < normalized.length;
    const c2 = hasC2 ? decodeBase64CharCode(normalized.charCodeAt(i + 2)) : 0;
    const c3 = hasC3 ? decodeBase64CharCode(normalized.charCodeAt(i + 3)) : 0;

    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      throw new Error('INVALID_BASE64');
    }

    bytes[writeOffset] = (c0 << 2) | (c1 >> 4);
    writeOffset += 1;

    if (hasC2 && writeOffset < byteLength) {
      bytes[writeOffset] = ((c1 & 0x0f) << 4) | (c2 >> 2);
      writeOffset += 1;
    }

    if (hasC3 && writeOffset < byteLength) {
      bytes[writeOffset] = ((c2 & 0x03) << 6) | c3;
      writeOffset += 1;
    }
  }

  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function extractDataUriBase64(uri: string): string | null {
  if (!uri.startsWith('data:')) {
    return null;
  }
  const marker = ';base64,';
  const markerIndex = uri.indexOf(marker);
  if (markerIndex === -1) {
    return null;
  }
  const encoded = uri.slice(markerIndex + marker.length).trim();
  return encoded.length > 0 ? encoded : null;
}

function resolveExtension(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return 'jpg';
  }
}

interface MinimalExpoFileSystem {
  readonly readAsStringAsync?: (
    uri: string,
    options?: { readonly encoding?: string },
  ) => Promise<string>;
  readonly EncodingType?: { readonly Base64?: string };
}

async function readLocalUriAsArrayBuffer(localUri: string): Promise<ArrayBuffer> {
  if (localUri.startsWith('file://') || localUri.startsWith('content://')) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('expo-file-system') as MinimalExpoFileSystem | null;
      if (fs && typeof fs.readAsStringAsync === 'function') {
        const encoded = await fs.readAsStringAsync(localUri, {
          encoding: fs.EncodingType?.Base64 ?? 'base64',
        });
        if (typeof encoded === 'string' && encoded.trim().length > 0) {
          return base64ToArrayBuffer(encoded);
        }
      }
    } catch {
      // Fall back to fetch(localUri) when expo-file-system is unavailable or fails
    }
  }

  const response = await fetch(localUri);
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new Error('EMPTY_FILE_BUFFER');
  }
  return buffer;
}

export class SupabaseReceiptStorageAdapter implements ReceiptStoragePort {
  constructor(private readonly supabase: SupabaseClient) {}

  async uploadPrivateImage(input: UploadReceiptImageInput): Promise<string> {
    const ext = resolveExtension(input.mimeType);
    const storagePath = `${input.householdId}/${input.receiptKey}.${ext}`;

    let arrayBuffer: ArrayBuffer;
    try {
      const inlineBase64 = input.base64Data?.trim() || extractDataUriBase64(input.localUri);
      if (inlineBase64) {
        arrayBuffer = base64ToArrayBuffer(inlineBase64);
      } else {
        arrayBuffer = await readLocalUriAsArrayBuffer(input.localUri);
      }
    } catch (error) {
      throw new InfrastructureError(
        'No pudimos leer la imagen seleccionada desde el dispositivo.',
        'RECEIPT_IMAGE_READ_ERROR',
        error,
      );
    }

    const { error } = await this.supabase.storage
      .from(RECEIPT_BUCKET_NAME)
      .upload(storagePath, arrayBuffer, {
        contentType: input.mimeType,
        upsert: false,
      });

    if (error) {
      throw new InfrastructureError(
        'No pudimos subir la imagen del ticket de forma segura.',
        'RECEIPT_STORAGE_UPLOAD_ERROR',
        error,
      );
    }

    return storagePath;
  }

  async createSignedViewUrl(storagePath: string, expiresInSeconds: number): Promise<string> {
    const primaryPath = splitReceiptStoragePaths(storagePath)[0] ?? storagePath;
    const { data, error } = await this.supabase.storage
      .from(RECEIPT_BUCKET_NAME)
      .createSignedUrl(primaryPath, expiresInSeconds);

    if (error || !data?.signedUrl) {
      throw new InfrastructureError(
        'No pudimos obtener acceso temporal a la imagen del ticket.',
        'RECEIPT_SIGNED_URL_ERROR',
        error,
      );
    }

    return data.signedUrl;
  }

  async deleteImage(storagePath: string): Promise<void> {
    const paths = splitReceiptStoragePaths(storagePath);
    if (paths.length === 0) {
      return;
    }

    const { error } = await this.supabase.storage
      .from(RECEIPT_BUCKET_NAME)
      .remove([...paths]);

    if (error) {
      throw new InfrastructureError(
        'No pudimos eliminar la imagen del ticket.',
        'RECEIPT_STORAGE_DELETE_ERROR',
        error,
      );
    }
  }
}
