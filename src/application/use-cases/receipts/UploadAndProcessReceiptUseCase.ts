import {
  assertReceiptTransition,
  formatReceiptStorageEntry,
  Receipt,
  ReceiptNormalizedCrop,
  ReceiptUploadImageInput,
  serializeReceiptStoragePaths,
  validateReceiptImagesUpload,
} from '../../../domain/entities/Receipt';
import { NotFoundError } from '../../../domain/errors/AppError';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import {
  ProcessUploadedReceiptOptions,
  ReceiptParserPort,
} from '../../../domain/ports/ReceiptParserPort';
import { ReceiptRepository } from '../../../domain/ports/ReceiptRepository';
import { ReceiptStoragePort } from '../../../domain/ports/ReceiptStoragePort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface UploadReceiptCommand {
  readonly householdId: string;
  readonly localUri?: string;
  readonly mimeType?: string;
  readonly fileSizeBytes?: number;
  readonly idempotencyKey?: string | null;
  readonly base64Data?: string | null;
  readonly crop?: ReceiptNormalizedCrop | null;
  readonly images?: readonly ReceiptUploadImageInput[];
}

function resolveOrderedUploadImages(
  command: UploadReceiptCommand,
): readonly ReceiptUploadImageInput[] {
  if (command.images && command.images.length > 0) {
    return command.images;
  }
  return [
    {
      localUri: command.localUri ?? '',
      mimeType: command.mimeType ?? '',
      fileSizeBytes: command.fileSizeBytes ?? 0,
      base64Data: command.base64Data ?? null,
      crop: command.crop ?? null,
    },
  ];
}

export class UploadAndProcessReceiptUseCase {
  constructor(
    private readonly receiptRepository: ReceiptRepository,
    private readonly receiptStoragePort: ReceiptStoragePort,
    private readonly receiptParserPort: ReceiptParserPort,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
  ) {}

  async execute(command: UploadReceiptCommand): Promise<Receipt> {
    const { session } = await this.guard.requireMembership(command.householdId);
    const orderedImages = resolveOrderedUploadImages(command);
    validateReceiptImagesUpload(orderedImages);

    const idempotencyKey = command.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existing = await this.receiptRepository.findByIdempotencyKey(
        command.householdId,
        idempotencyKey,
      );
      if (existing) {
        return existing;
      }
    }

    const receiptKey = idempotencyKey ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const uploadedPaths: string[] = [];

    try {
      for (let index = 0; index < orderedImages.length; index += 1) {
        const image = orderedImages[index]!;
        const partKey = orderedImages.length === 1 ? receiptKey : `${receiptKey}-p${index + 1}`;
        const path = await this.receiptStoragePort.uploadPrivateImage({
          householdId: command.householdId,
          receiptKey: partKey,
          localUri: image.localUri,
          mimeType: image.mimeType,
          base64Data: image.base64Data ?? null,
        });
        uploadedPaths.push(formatReceiptStorageEntry(path, image.crop));
      }
    } catch (uploadError) {
      if (uploadedPaths.length > 0) {
        await this.receiptStoragePort
          .deleteImage(serializeReceiptStoragePaths(uploadedPaths))
          .catch(() => undefined);
      }
      throw uploadError;
    }

    const storagePath = serializeReceiptStoragePaths(uploadedPaths);
    const receipt = await this.receiptRepository.create({
      householdId: command.householdId,
      uploadedBy: session.userId,
      storagePath,
      idempotencyKey,
    });

    this.logger.info('Receipt uploaded, starting processing', {
      action: 'upload_receipt',
      entity: 'receipt',
      entityId: receipt.id,
      photoCount: orderedImages.length,
    });

    return this.runProcessing(receipt, {
      localUri: orderedImages[0]!.localUri,
      base64Data: orderedImages[0]!.base64Data ?? null,
      crop: orderedImages[0]!.crop ?? null,
      images: orderedImages.map((image) => ({
        localUri: image.localUri,
        base64Data: image.base64Data ?? null,
        crop: image.crop ?? null,
      })),
    });
  }

  async retryProcessing(householdId: string, receiptId: string): Promise<Receipt> {
    await this.guard.requireMembership(householdId);
    const receipt = await this.receiptRepository.findById(receiptId, householdId);
    if (!receipt) {
      throw new NotFoundError('No encontramos el ticket solicitado.', 'RECEIPT_NOT_FOUND');
    }

    assertReceiptTransition(receipt.status, 'processing');
    return this.runProcessing(receipt);
  }

  private async runProcessing(
    receipt: Receipt,
    options?: ProcessUploadedReceiptOptions,
  ): Promise<Receipt> {
    try {
      await this.receiptParserPort.processUploadedReceipt(receipt.id, receipt.householdId, options);
      const updated = await this.receiptRepository.findById(receipt.id, receipt.householdId);
      if (!updated) {
        throw new NotFoundError('No encontramos el ticket procesado.', 'RECEIPT_NOT_FOUND');
      }
      return updated;
    } catch (error) {
      const safeMessage =
        error instanceof Error ? error.message : 'No pudimos procesar el ticket.';
      this.logger.warn('Receipt processing failed', {
        action: 'process_receipt_failed',
        entity: 'receipt',
        entityId: receipt.id,
        errorCode: safeMessage,
      });
      await this.receiptRepository.updateStatus(
        receipt.id,
        receipt.householdId,
        'failed',
        safeMessage,
      );
      throw error;
    }
  }
}
