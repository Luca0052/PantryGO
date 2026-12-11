import { createDemoAppContainer } from '../../../src/infrastructure/container/AppContainer';
import { parseClientEnv } from '../../../src/infrastructure/config/env';

describe('Demo mode container integration', () => {
  it('should_parse_demo_mode_without_requiring_supabase_credentials', () => {
    // Arrange
    const rawEnv = { EXPO_PUBLIC_DEMO_MODE: 'true' };

    // Act
    const config = parseClientEnv(rawEnv);

    // Assert
    expect(config.demoMode).toBe(true);
    expect(config.ocrProviderMode).toBe('stub');
    expect(config.supabaseUrl).toBe('');
  });

  it('should_boot_preseeded_demo_household_inventory_shopping_and_receipt_pipeline', async () => {
    // Arrange
    const container = createDemoAppContainer();

    // Act
    const context = await container.manageSession.getCurrentContext();
    expect(context).not.toBeNull();
    const householdId = context!.household.id;

    const initialInventory = await container.listInventory.execute({ householdId });
    const shopping = await container.getShoppingList.execute(householdId);

    const receipt = await container.uploadAndProcessReceipt.execute({
      householdId,
      localUri: 'data:image/png;base64,iVBORw0KGgo=',
      mimeType: 'image/png',
      fileSizeBytes: 1024,
      idempotencyKey: 'demo-receipt-1',
    });

    const review = await container.getReceiptReview.getForReview(householdId, receipt.id);
    const confirmed = await container.confirmReceipt.execute({
      householdId,
      receiptId: receipt.id,
      items: review.items.map((item) => ({
        receiptItemId: item.id,
        isSelected: item.isSelected,
        name: item.confirmedName ?? item.detectedName ?? 'Producto',
        quantity: item.confirmedQuantity ?? item.quantity,
        unit: item.confirmedUnit ?? item.unit,
        location: item.confirmedLocation,
      })),
    });

    const updatedInventory = await container.listInventory.execute({ householdId });
    const reminderSettings = await container.manageExpirationReminders.getSettings(householdId);
    const preview = await container.manageExpirationReminders.sendPreviewNow(householdId);

    // Assert
    expect(initialInventory.totalActiveCount).toBe(4);
    expect(initialInventory.expiringSoonItems.length).toBeGreaterThanOrEqual(1);
    expect(shopping.items).toHaveLength(3);
    expect(receipt.status).toBe('needs_review');
    expect(confirmed.receipt.status).toBe('confirmed');
    expect(confirmed.addedItems).toHaveLength(2);
    expect(updatedInventory.totalActiveCount).toBe(6);
    expect(reminderSettings.preferences.enabled).toBe(true);
    expect(reminderSettings.upcomingDigestCount).toBeGreaterThan(0);
    expect(preview.isSampleFallback).toBe(false);
    expect(preview.digest.body).toContain('Yogur firme vainilla');

    // Shared household demo flow: join "Depto Belgrano (Compartido)" using CASA-2026
    const sharingBefore = await container.manageHouseholdSharing.getSharingOverview(householdId);
    expect(sharingBefore.members).toHaveLength(2);
    const joinedHousehold = await container.manageHouseholdSharing.joinByInviteCode('CASA-2026');
    expect(joinedHousehold.name).toBe('Depto Belgrano (Compartido)');
    const sharedInventory = await container.listInventory.execute({
      householdId: joinedHousehold.id,
    });
    expect(sharedInventory.totalActiveCount).toBe(2);
  });
});
