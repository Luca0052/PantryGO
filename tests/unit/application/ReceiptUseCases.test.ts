import { HouseholdAccessGuard } from '../../../src/application/services/HouseholdAccessGuard';
import { ConfirmReceiptUseCase } from '../../../src/application/use-cases/receipts/ConfirmReceiptUseCase';
import { DiscardOrDeleteReceiptUseCase } from '../../../src/application/use-cases/receipts/DiscardOrDeleteReceiptUseCase';
import { GetReceiptReviewUseCase } from '../../../src/application/use-cases/receipts/GetReceiptReviewUseCase';
import { UploadAndProcessReceiptUseCase } from '../../../src/application/use-cases/receipts/UploadAndProcessReceiptUseCase';
import { splitReceiptStoragePaths } from '../../../src/domain/entities/Receipt';
import { ForbiddenError } from '../../../src/domain/errors/AppError';
import {
  FakeAuthPort,
  FakeLogger,
  FakeReceiptParser,
  InMemoryHouseholdRepository,
  InMemoryInventoryRepository,
  InMemoryReceiptRepository,
  InMemoryReceiptStorage,
  InMemoryShoppingRepository,
} from '../../helpers/inMemoryAdapters';

describe('Receipt use cases', () => {
  function setup() {
    const authPort = new FakeAuthPort();
    authPort.currentSession = { userId: 'user-1', email: 'u@e.com', displayName: null };
    const householdRepo = new InMemoryHouseholdRepository();
    householdRepo.seedMembership('hh-1', 'user-1', 'owner');
    householdRepo.seedMembership('hh-other', 'user-2', 'owner');

    const receiptRepo = new InMemoryReceiptRepository();
    const receiptStorage = new InMemoryReceiptStorage();
    const receiptParser = new FakeReceiptParser(receiptRepo);
    const inventoryRepo = new InMemoryInventoryRepository();
    const shoppingRepo = new InMemoryShoppingRepository();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);
    const logger = new FakeLogger();

    return {
      receiptRepo,
      receiptStorage,
      receiptParser,
      inventoryRepo,
      shoppingRepo,
      uploadAndProcess: new UploadAndProcessReceiptUseCase(
        receiptRepo,
        receiptStorage,
        receiptParser,
        guard,
        logger,
      ),
      getReview: new GetReceiptReviewUseCase(receiptRepo, receiptStorage, guard),
      confirmReceipt: new ConfirmReceiptUseCase(
        receiptRepo,
        inventoryRepo,
        guard,
        logger,
        undefined,
        shoppingRepo,
      ),
      discardOrDelete: new DiscardOrDeleteReceiptUseCase(
        receiptRepo,
        receiptStorage,
        guard,
        logger,
      ),
    };
  }

  it('should_process_review_and_confirm_only_selected_items_idempotently', async () => {
    // Arrange
    const { uploadAndProcess, getReview, confirmReceipt, inventoryRepo } = setup();

    // Act
    const processed = await uploadAndProcess.execute({
      householdId: 'hh-1',
      localUri: 'file:///tmp/ticket.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 250_000,
      idempotencyKey: 'upload-1',
    });

    // Must NOT add to inventory before explicit confirmation
    expect(inventoryRepo.items).toHaveLength(0);

    const review = await getReview.getForReview('hh-1', processed.id);
    expect(review.signedImageUrl).toContain('ttl=300');
    expect(review.items).toHaveLength(2);

    // User edits line 1 and deselects line 2
    const confirmed = await confirmReceipt.execute({
      householdId: 'hh-1',
      receiptId: processed.id,
      items: [
        {
          receiptItemId: review.items[0]!.id,
          isSelected: true,
          name: 'Leche entera La Serenísima',
          quantity: 2,
          unit: 'L',
          location: 'fridge',
        },
        {
          receiptItemId: review.items[1]!.id,
          isSelected: false,
          name: 'Arroz largo fino',
          quantity: 1,
          unit: 'kg',
          location: 'pantry',
        },
      ],
    });

    // Retry confirmation must be idempotent
    const retriedConfirm = await confirmReceipt.execute({
      householdId: 'hh-1',
      receiptId: processed.id,
      items: [],
    });

    // Assert
    expect(confirmed.receipt.status).toBe('confirmed');
    expect(confirmed.addedItems).toHaveLength(1);
    expect(confirmed.addedItems[0]!.name).toBe('Leche entera La Serenísima');
    expect(confirmed.addedItems[0]!.expirationDate).toBeNull();
    expect(retriedConfirm.alreadyConfirmed).toBe(true);
    expect(inventoryRepo.items).toHaveLength(1);
  });

  it('should_mark_receipt_failed_on_ocr_error_and_allow_retry', async () => {
    // Arrange
    const { uploadAndProcess, receiptParser, receiptRepo } = setup();
    receiptParser.shouldFail = true;

    // Act: initial upload fails during OCR
    await expect(
      uploadAndProcess.execute({
        householdId: 'hh-1',
        localUri: 'file:///tmp/blurry.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 120_000,
      }),
    ).rejects.toThrow('OCR_UNREADABLE_RECEIPT');

    const failedReceipt = receiptRepo.receipts[0]!;
    expect(failedReceipt.status).toBe('failed');

    // Retry succeeds when parser recovers
    receiptParser.shouldFail = false;
    const retried = await uploadAndProcess.retryProcessing('hh-1', failedReceipt.id);

    // Assert
    expect(retried.status).toBe('needs_review');
  });

  it('should_delete_private_image_and_record_permanently', async () => {
    // Arrange
    const { uploadAndProcess, discardOrDelete, receiptRepo, receiptStorage } = setup();
    const receipt = await uploadAndProcess.execute({
      householdId: 'hh-1',
      localUri: 'file:///tmp/ticket.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 120_000,
    });
    expect(receiptStorage.storedPaths.has(receipt.storagePath)).toBe(true);

    // Act
    await discardOrDelete.deletePermanently('hh-1', receipt.id);

    // Assert
    expect(receiptStorage.storedPaths.has(receipt.storagePath)).toBe(false);
    expect(receiptRepo.receipts).toHaveLength(0);
  });

  it('should_forbid_accessing_receipt_from_another_household', async () => {
    // Arrange
    const { getReview } = setup();

    // Act & Assert
    await expect(getReview.getForReview('hh-other', 'rcpt-1')).rejects.toThrow(ForbiddenError);
  });

  it('should_allow_null_quantity_and_auto_complete_matching_shopping_list_items', async () => {
    // Arrange
    const { uploadAndProcess, getReview, confirmReceipt, inventoryRepo, shoppingRepo } = setup();
    const list = await shoppingRepo.getOrCreateDefaultList('hh-1');
    const lechePending = await shoppingRepo.createItem({
      shoppingListId: list.id,
      name: 'Leche entera',
      quantity: 1,
      unit: 'L',
      createdBy: 'user-1',
    });
    const yerbaPending = await shoppingRepo.createItem({
      shoppingListId: list.id,
      name: 'Yerba mate',
      quantity: 1,
      unit: 'kg',
      createdBy: 'user-1',
    });

    const processed = await uploadAndProcess.execute({
      householdId: 'hh-1',
      localUri: 'file:///tmp/ticket-null-qty.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 180_000,
    });
    const review = await getReview.getForReview('hh-1', processed.id);

    // Act
    const confirmed = await confirmReceipt.execute({
      householdId: 'hh-1',
      receiptId: processed.id,
      items: [
        {
          receiptItemId: review.items[0]!.id,
          isSelected: true,
          name: 'Leche entera',
          quantity: null,
          unit: null,
          location: 'fridge',
        },
        {
          receiptItemId: review.items[1]!.id,
          isSelected: false,
          name: 'Arroz largo fino',
          quantity: 1,
          unit: 'kg',
          location: 'pantry',
        },
      ],
    });

    // Assert
    expect(confirmed.addedItems).toHaveLength(1);
    expect(confirmed.addedItems[0]!.quantity).toBeNull();
    expect(confirmed.completedShoppingCount).toBe(1);
    expect(inventoryRepo.items).toHaveLength(1);

    const updatedLeche = await shoppingRepo.findItemById(lechePending.id, list.id);
    const updatedYerba = await shoppingRepo.findItemById(yerbaPending.id, list.id);
    expect(updatedLeche?.isCompleted).toBe(true);
    expect(updatedLeche?.addedToInventory).toBe(true);
    expect(updatedYerba?.isCompleted).toBe(false);
  });

  it('should_upload_ordered_multi_photo_receipt_sign_first_part_and_delete_all_parts', async () => {
    // Arrange
    const { uploadAndProcess, getReview, discardOrDelete, receiptStorage, receiptRepo } = setup();

    // Act
    const processed = await uploadAndProcess.execute({
      householdId: 'hh-1',
      images: [
        { localUri: 'file:///tmp/p1.jpg', mimeType: 'image/jpeg', fileSizeBytes: 150_000 },
        { localUri: 'file:///tmp/p2.jpg', mimeType: 'image/jpeg', fileSizeBytes: 160_000 },
        { localUri: 'file:///tmp/p3.jpg', mimeType: 'image/png', fileSizeBytes: 170_000 },
      ],
      idempotencyKey: 'multi-upload-1',
    });

    const storedParts = splitReceiptStoragePaths(processed.storagePath);
    const review = await getReview.getForReview('hh-1', processed.id);

    // Assert upload & signed view URL
    expect(storedParts).toHaveLength(3);
    expect(storedParts[0]).toContain('-p1.jpg');
    expect(storedParts[1]).toContain('-p2.jpg');
    expect(storedParts[2]).toContain('-p3.jpg');
    for (const partPath of storedParts) {
      expect(receiptStorage.storedPaths.has(partPath)).toBe(true);
    }
    expect(review.signedImageUrl).toContain('-p1.jpg');

    // Act: permanent delete must clean up all 3 parts
    await discardOrDelete.deletePermanently('hh-1', processed.id);

    // Assert cleanup
    for (const partPath of storedParts) {
      expect(receiptStorage.storedPaths.has(partPath)).toBe(false);
    }
    expect(receiptRepo.receipts).toHaveLength(0);
  });

  it('should_rollback_uploaded_parts_when_mid_batch_upload_fails', async () => {
    // Arrange
    const { uploadAndProcess, receiptStorage, receiptRepo } = setup();
    const originalUpload = receiptStorage.uploadPrivateImage.bind(receiptStorage);
    let uploadAttempt = 0;
    receiptStorage.uploadPrivateImage = async (input) => {
      uploadAttempt += 1;
      if (uploadAttempt === 2) {
        throw new Error('STORAGE_TEMP_FAILURE');
      }
      return originalUpload(input);
    };

    // Act & Assert
    await expect(
      uploadAndProcess.execute({
        householdId: 'hh-1',
        images: [
          { localUri: 'file:///tmp/p1.jpg', mimeType: 'image/jpeg', fileSizeBytes: 150_000 },
          { localUri: 'file:///tmp/p2.jpg', mimeType: 'image/jpeg', fileSizeBytes: 160_000 },
        ],
      }),
    ).rejects.toThrow('STORAGE_TEMP_FAILURE');

    expect(receiptStorage.storedPaths.size).toBe(0);
    expect(receiptRepo.receipts).toHaveLength(0);
  });
});
