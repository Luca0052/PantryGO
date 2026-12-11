import { SupabaseClient } from '@supabase/supabase-js';
import { InfrastructureError } from '../../domain/errors/AppError';
import {
  ReceiptStoragePort,
  UploadReceiptImageInput,
} from '../../domain/ports/ReceiptStoragePort';

const RECEIPT_BUCKET_NAME = 'receipt-images';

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

export class SupabaseReceiptStorageAdapter implements ReceiptStoragePort {
  constructor(private readonly supabase: SupabaseClient) {}

  async uploadPrivateImage(input: UploadReceiptImageInput): Promise<string> {
    const ext = resolveExtension(input.mimeType);
    const storagePath = `${input.householdId}/${input.receiptKey}.${ext}`;

    let arrayBuffer: ArrayBuffer;
    try {
      const response = await fetch(input.localUri);
      arrayBuffer = await response.arrayBuffer();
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
    const { data, error } = await this.supabase.storage
      .from(RECEIPT_BUCKET_NAME)
      .createSignedUrl(storagePath, expiresInSeconds);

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
    const { error } = await this.supabase.storage
      .from(RECEIPT_BUCKET_NAME)
      .remove([storagePath]);

    if (error) {
      throw new InfrastructureError(
        'No pudimos eliminar la imagen del ticket.',
        'RECEIPT_STORAGE_DELETE_ERROR',
        error,
      );
    }
  }
}
