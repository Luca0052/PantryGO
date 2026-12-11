import { SIGNED_URL_TTL_SECONDS } from '../../../domain/constants/pantryConstants';
import { Receipt, ReceiptItem } from '../../../domain/entities/Receipt';
import { NotFoundError } from '../../../domain/errors/AppError';
import { ReceiptRepository } from '../../../domain/ports/ReceiptRepository';
import { ReceiptStoragePort } from '../../../domain/ports/ReceiptStoragePort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface ReceiptReviewData {
  readonly receipt: Receipt;
  readonly items: readonly ReceiptItem[];
  readonly signedImageUrl: string;
}

export class GetReceiptReviewUseCase {
  constructor(
    private readonly receiptRepository: ReceiptRepository,
    private readonly receiptStoragePort: ReceiptStoragePort,
    private readonly guard: HouseholdAccessGuard,
  ) {}

  async listRecent(householdId: string): Promise<readonly Receipt[]> {
    await this.guard.requireMembership(householdId);
    return this.receiptRepository.listByHousehold(householdId);
  }

  async getForReview(householdId: string, receiptId: string): Promise<ReceiptReviewData> {
    await this.guard.requireMembership(householdId);

    const receipt = await this.receiptRepository.findById(receiptId, householdId);
    if (!receipt) {
      throw new NotFoundError('No encontramos el ticket solicitado.', 'RECEIPT_NOT_FOUND');
    }

    const [items, signedImageUrl] = await Promise.all([
      this.receiptRepository.listItems(receiptId),
      this.receiptStoragePort.createSignedViewUrl(receipt.storagePath, SIGNED_URL_TTL_SECONDS),
    ]);

    return {
      receipt,
      items,
      signedImageUrl,
    };
  }
}
