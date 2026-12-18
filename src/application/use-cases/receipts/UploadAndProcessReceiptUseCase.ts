import {
  assertReceiptTransition,
  Receipt,
  validateReceiptFileUpload,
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
  readonly localUri: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly idempotencyKey?: string | null;
  readonly base64Data?: string | null;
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
    validateReceiptFileUpload(command.mimeType, command.fileSizeBytes);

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
    const storagePath = await this.receiptStoragePort.uploadPrivateImage({
      householdId: command.householdId,
      receiptKey,
      localUri: command.localUri,
      mimeType: command.mimeType,
      base64Data: command.base64Data ?? null,
    });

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
    });

    return this.runProcessing(receipt, {
      localUri: command.localUri,
      base64Data: command.base64Data ?? null,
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
