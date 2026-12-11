import { assertReceiptTransition, Receipt } from '../../../domain/entities/Receipt';
import { NotFoundError } from '../../../domain/errors/AppError';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { ReceiptRepository } from '../../../domain/ports/ReceiptRepository';
import { ReceiptStoragePort } from '../../../domain/ports/ReceiptStoragePort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export class DiscardOrDeleteReceiptUseCase {
  constructor(
    private readonly receiptRepository: ReceiptRepository,
    private readonly receiptStoragePort: ReceiptStoragePort,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
  ) {}

  async discard(householdId: string, receiptId: string): Promise<Receipt> {
    await this.guard.requireMembership(householdId);
    const receipt = await this.receiptRepository.findById(receiptId, householdId);
    if (!receipt) {
      throw new NotFoundError('No encontramos el ticket solicitado.', 'RECEIPT_NOT_FOUND');
    }

    assertReceiptTransition(receipt.status, 'discarded');
    const updated = await this.receiptRepository.updateStatus(
      receiptId,
      householdId,
      'discarded',
      null,
    );

    this.logger.info('Receipt discarded', {
      action: 'discard_receipt',
      entity: 'receipt',
      entityId: receiptId,
    });
    return updated;
  }

  async deletePermanently(householdId: string, receiptId: string): Promise<void> {
    await this.guard.requireMembership(householdId);
    const receipt = await this.receiptRepository.findById(receiptId, householdId);
    if (!receipt) {
      throw new NotFoundError('No encontramos el ticket solicitado.', 'RECEIPT_NOT_FOUND');
    }

    await this.receiptStoragePort.deleteImage(receipt.storagePath);
    await this.receiptRepository.delete(receiptId, householdId);

    this.logger.info('Receipt and private image deleted permanently', {
      action: 'delete_receipt',
      entity: 'receipt',
      entityId: receiptId,
    });
  }
}
