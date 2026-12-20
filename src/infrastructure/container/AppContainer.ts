import { HouseholdAccessGuard } from '../../application/services/HouseholdAccessGuard';
import { ManageSessionUseCase } from '../../application/use-cases/auth/ManageSessionUseCase';
import { ResetPasswordUseCase } from '../../application/use-cases/auth/ResetPasswordUseCase';
import { SignInUseCase } from '../../application/use-cases/auth/SignInUseCase';
import { SignUpAndCreateHouseholdUseCase } from '../../application/use-cases/auth/SignUpAndCreateHouseholdUseCase';
import { ManageHouseholdSharingUseCase } from '../../application/use-cases/households/ManageHouseholdSharingUseCase';
import { AddInventoryItemUseCase } from '../../application/use-cases/inventory/AddInventoryItemUseCase';
import { ConsumeInventoryItemUseCase } from '../../application/use-cases/inventory/ConsumeInventoryItemUseCase';
import { ListInventoryUseCase } from '../../application/use-cases/inventory/ListInventoryUseCase';
import { ManageEssentialItemsUseCase } from '../../application/use-cases/inventory/ManageEssentialItemsUseCase';
import { UpdateInventoryItemUseCase } from '../../application/use-cases/inventory/UpdateInventoryItemUseCase';
import { ManageExpirationRemindersUseCase } from '../../application/use-cases/notifications/ManageExpirationRemindersUseCase';
import { SyncExpirationRemindersUseCase } from '../../application/use-cases/notifications/SyncExpirationRemindersUseCase';
import { ConfirmReceiptUseCase } from '../../application/use-cases/receipts/ConfirmReceiptUseCase';
import { DiscardOrDeleteReceiptUseCase } from '../../application/use-cases/receipts/DiscardOrDeleteReceiptUseCase';
import { GetReceiptReviewUseCase } from '../../application/use-cases/receipts/GetReceiptReviewUseCase';
import { UploadAndProcessReceiptUseCase } from '../../application/use-cases/receipts/UploadAndProcessReceiptUseCase';
import { GetShoppingListUseCase } from '../../application/use-cases/shopping/GetShoppingListUseCase';
import { ManageShoppingItemUseCase } from '../../application/use-cases/shopping/ManageShoppingItemUseCase';
import { CheckAndApplyAppUpdateUseCase } from '../../application/use-cases/updates/CheckAndApplyAppUpdateUseCase';
import { AccountDataPort } from '../../domain/ports/AccountDataPort';
import { AppUpdatePort } from '../../domain/ports/AppUpdatePort';
import { AuthPort } from '../../domain/ports/AuthPort';
import { EssentialItemsRepository } from '../../domain/ports/EssentialItemsRepository';
import {
  ActiveHouseholdPreferencePort,
  HouseholdRepository,
} from '../../domain/ports/HouseholdRepository';
import { InventoryRepository } from '../../domain/ports/InventoryRepository';
import { LoggerPort } from '../../domain/ports/LoggerPort';
import {
  NotificationSchedulerPort,
  ReminderPreferencesRepository,
} from '../../domain/ports/NotificationPort';
import { ProductBarcodeCatalogPort } from '../../domain/ports/ProductBarcodeCatalogPort';
import { ReceiptParserPort } from '../../domain/ports/ReceiptParserPort';
import { ReceiptRepository } from '../../domain/ports/ReceiptRepository';
import { ReceiptStoragePort } from '../../domain/ports/ReceiptStoragePort';
import { ShoppingRepository } from '../../domain/ports/ShoppingRepository';
import { AppEnvConfig, createDemoEnvConfig, parseClientEnv } from '../config/env';
import {
  DemoAccountDataAdapter,
  DemoActiveHouseholdPreferenceAdapter,
  DemoAppUpdateAdapter,
  DemoAuthAdapter,
  DemoEssentialItemsRepository,
  DemoHouseholdRepository,
  DemoInventoryRepository,
  DemoNotificationSchedulerAdapter,
  DemoProductBarcodeCatalogAdapter,
  DemoReceiptParserAdapter,
  DemoReceiptRepository,
  DemoReceiptStorageAdapter,
  DemoReminderPreferencesRepository,
  DemoShoppingRepository,
  DemoStore,
} from '../demo/DemoAdapters';
import { LocalActiveHouseholdPreferenceAdapter } from '../households/LocalActiveHouseholdPreferenceAdapter';
import { StructuredLogger } from '../logging/StructuredLogger';
import { ExpoNotificationSchedulerAdapter } from '../notifications/ExpoNotificationSchedulerAdapter';
import { LocalReminderPreferencesRepository } from '../notifications/LocalReminderPreferencesRepository';
import { NativeMlKitOcrEngine } from '../ocr/NativeMlKitOcrEngine';
import { OnDeviceMlKitReceiptParserAdapter } from '../receipts/OnDeviceMlKitReceiptParserAdapter';
import { StubReceiptParserAdapter } from '../receipts/StubReceiptParserAdapter';
import { SupabaseProductBarcodeCatalogAdapter } from '../receipts/SupabaseProductBarcodeCatalogAdapter';
import { buildAuthRedirectUrls } from '../supabase/redirectUrls';
import { SupabaseAccountDataAdapter } from '../supabase/SupabaseAccountDataAdapter';
import { SupabaseAuthAdapter } from '../supabase/SupabaseAuthAdapter';
import { createSupabaseClient } from '../supabase/supabaseClient';
import { SupabaseEssentialItemsRepository } from '../supabase/SupabaseEssentialItemsRepository';
import { SupabaseHouseholdRepository } from '../supabase/SupabaseHouseholdRepository';
import { SupabaseInventoryRepository } from '../supabase/SupabaseInventoryRepository';
import { SupabaseReceiptRepository } from '../supabase/SupabaseReceiptRepository';
import { SupabaseReceiptStorageAdapter } from '../supabase/SupabaseReceiptStorageAdapter';
import { SupabaseShoppingRepository } from '../supabase/SupabaseShoppingRepository';
import { ExpoUpdatesAdapter } from '../updates/ExpoUpdatesAdapter';

export interface AppContainer {
  readonly env: AppEnvConfig;
  readonly logger: LoggerPort;
  readonly signUpAndCreateHousehold: SignUpAndCreateHouseholdUseCase;
  readonly signIn: SignInUseCase;
  readonly manageSession: ManageSessionUseCase;
  readonly resetPassword: ResetPasswordUseCase;
  readonly manageHouseholdSharing: ManageHouseholdSharingUseCase;
  readonly listInventory: ListInventoryUseCase;
  readonly addInventoryItem: AddInventoryItemUseCase;
  readonly updateInventoryItem: UpdateInventoryItemUseCase;
  readonly consumeInventoryItem: ConsumeInventoryItemUseCase;
  readonly manageEssentialItems: ManageEssentialItemsUseCase;
  readonly getShoppingList: GetShoppingListUseCase;
  readonly manageShoppingItem: ManageShoppingItemUseCase;
  readonly uploadAndProcessReceipt: UploadAndProcessReceiptUseCase;
  readonly getReceiptReview: GetReceiptReviewUseCase;
  readonly confirmReceipt: ConfirmReceiptUseCase;
  readonly discardOrDeleteReceipt: DiscardOrDeleteReceiptUseCase;
  readonly syncExpirationReminders: SyncExpirationRemindersUseCase;
  readonly manageExpirationReminders: ManageExpirationRemindersUseCase;
  readonly appUpdates: CheckAndApplyAppUpdateUseCase;
}

interface PortDependencies {
  readonly env: AppEnvConfig;
  readonly logger: LoggerPort;
  readonly authPort: AuthPort;
  readonly householdRepository: HouseholdRepository;
  readonly activeHouseholdPreferencePort: ActiveHouseholdPreferencePort;
  readonly inventoryRepository: InventoryRepository;
  readonly essentialItemsRepository: EssentialItemsRepository;
  readonly shoppingRepository: ShoppingRepository;
  readonly receiptRepository: ReceiptRepository;
  readonly receiptStoragePort: ReceiptStoragePort;
  readonly receiptParserPort: ReceiptParserPort;
  readonly productBarcodeCatalogPort: ProductBarcodeCatalogPort;
  readonly accountDataPort: AccountDataPort;
  readonly reminderPreferencesRepository: ReminderPreferencesRepository;
  readonly notificationSchedulerPort: NotificationSchedulerPort;
  readonly appUpdatePort: AppUpdatePort;
}

function wireUseCases(deps: PortDependencies): AppContainer {
  const guard = new HouseholdAccessGuard(deps.authPort, deps.householdRepository);

  const syncExpirationReminders = new SyncExpirationRemindersUseCase(
    deps.reminderPreferencesRepository,
    deps.inventoryRepository,
    deps.notificationSchedulerPort,
    guard,
    deps.logger,
  );

  const manageExpirationReminders = new ManageExpirationRemindersUseCase(
    deps.reminderPreferencesRepository,
    deps.inventoryRepository,
    deps.notificationSchedulerPort,
    syncExpirationReminders,
    guard,
    deps.logger,
  );

  const onInventoryChanged = async (householdId: string): Promise<void> => {
    await syncExpirationReminders.syncSilently(householdId);
  };

  return {
    env: deps.env,
    logger: deps.logger,
    signUpAndCreateHousehold: new SignUpAndCreateHouseholdUseCase(
      deps.authPort,
      deps.householdRepository,
      deps.logger,
      deps.activeHouseholdPreferencePort,
    ),
    signIn: new SignInUseCase(
      deps.authPort,
      deps.householdRepository,
      deps.logger,
      deps.activeHouseholdPreferencePort,
    ),
    manageSession: new ManageSessionUseCase(
      deps.authPort,
      deps.householdRepository,
      deps.accountDataPort,
      guard,
      deps.logger,
      deps.activeHouseholdPreferencePort,
    ),
    resetPassword: new ResetPasswordUseCase(deps.authPort, deps.logger),
    manageHouseholdSharing: new ManageHouseholdSharingUseCase(
      deps.householdRepository,
      guard,
      deps.logger,
      deps.activeHouseholdPreferencePort,
    ),
    listInventory: new ListInventoryUseCase(deps.inventoryRepository, guard),
    addInventoryItem: new AddInventoryItemUseCase(
      deps.inventoryRepository,
      guard,
      deps.logger,
      onInventoryChanged,
    ),
    updateInventoryItem: new UpdateInventoryItemUseCase(
      deps.inventoryRepository,
      guard,
      deps.logger,
      onInventoryChanged,
    ),
    consumeInventoryItem: new ConsumeInventoryItemUseCase(
      deps.inventoryRepository,
      guard,
      deps.logger,
      onInventoryChanged,
      deps.essentialItemsRepository,
      deps.shoppingRepository,
    ),
    manageEssentialItems: new ManageEssentialItemsUseCase(
      deps.essentialItemsRepository,
      guard,
      deps.logger,
    ),
    getShoppingList: new GetShoppingListUseCase(deps.shoppingRepository, guard),
    manageShoppingItem: new ManageShoppingItemUseCase(
      deps.shoppingRepository,
      deps.inventoryRepository,
      guard,
      deps.logger,
    ),
    uploadAndProcessReceipt: new UploadAndProcessReceiptUseCase(
      deps.receiptRepository,
      deps.receiptStoragePort,
      deps.receiptParserPort,
      guard,
      deps.logger,
    ),
    getReceiptReview: new GetReceiptReviewUseCase(
      deps.receiptRepository,
      deps.receiptStoragePort,
      guard,
    ),
    confirmReceipt: new ConfirmReceiptUseCase(
      deps.receiptRepository,
      deps.inventoryRepository,
      guard,
      deps.logger,
      onInventoryChanged,
      deps.shoppingRepository,
      deps.productBarcodeCatalogPort,
    ),
    discardOrDeleteReceipt: new DiscardOrDeleteReceiptUseCase(
      deps.receiptRepository,
      deps.receiptStoragePort,
      guard,
      deps.logger,
    ),
    syncExpirationReminders,
    manageExpirationReminders,
    appUpdates: new CheckAndApplyAppUpdateUseCase(deps.appUpdatePort, deps.logger),
  };
}

export function createDemoAppContainer(
  env: AppEnvConfig = createDemoEnvConfig(),
): AppContainer {
  const logger = new StructuredLogger();
  const store = new DemoStore();
  logger.info('Initialized local in-memory demo container', { action: 'init_demo_container' });

  return wireUseCases({
    env,
    logger,
    authPort: new DemoAuthAdapter(store),
    householdRepository: new DemoHouseholdRepository(store),
    activeHouseholdPreferencePort: new DemoActiveHouseholdPreferenceAdapter(store),
    inventoryRepository: new DemoInventoryRepository(store),
    essentialItemsRepository: new DemoEssentialItemsRepository(store),
    shoppingRepository: new DemoShoppingRepository(store),
    receiptRepository: new DemoReceiptRepository(store),
    receiptStoragePort: new DemoReceiptStorageAdapter(),
    receiptParserPort: new DemoReceiptParserAdapter(store),
    productBarcodeCatalogPort: new DemoProductBarcodeCatalogAdapter(store),
    accountDataPort: new DemoAccountDataAdapter(store),
    reminderPreferencesRepository: new DemoReminderPreferencesRepository(store),
    notificationSchedulerPort: new DemoNotificationSchedulerAdapter(store),
    appUpdatePort: new DemoAppUpdateAdapter(),
  });
}

export function createAppContainer(env: AppEnvConfig = parseClientEnv()): AppContainer {
  if (env.demoMode) {
    return createDemoAppContainer(env);
  }

  const logger = new StructuredLogger();
  const supabase = createSupabaseClient(env);

  const receiptRepository = new SupabaseReceiptRepository(supabase);
  const receiptStoragePort = new SupabaseReceiptStorageAdapter(supabase);
  const productBarcodeCatalogPort = new SupabaseProductBarcodeCatalogAdapter(supabase);

  return wireUseCases({
    env,
    logger,
    authPort: new SupabaseAuthAdapter(supabase, buildAuthRedirectUrls()),
    householdRepository: new SupabaseHouseholdRepository(supabase),
    activeHouseholdPreferencePort: new LocalActiveHouseholdPreferenceAdapter(),
    inventoryRepository: new SupabaseInventoryRepository(supabase),
    essentialItemsRepository: new SupabaseEssentialItemsRepository(supabase),
    shoppingRepository: new SupabaseShoppingRepository(supabase),
    receiptRepository,
    receiptStoragePort,
    receiptParserPort:
      env.ocrProviderMode === 'stub'
        ? new StubReceiptParserAdapter(supabase)
        : new OnDeviceMlKitReceiptParserAdapter(
            supabase,
            new NativeMlKitOcrEngine(),
            productBarcodeCatalogPort,
          ),
    productBarcodeCatalogPort,
    accountDataPort: new SupabaseAccountDataAdapter(
      supabase,
      receiptRepository,
      receiptStoragePort,
    ),
    reminderPreferencesRepository: new LocalReminderPreferencesRepository(),
    notificationSchedulerPort: new ExpoNotificationSchedulerAdapter(),
    appUpdatePort: new ExpoUpdatesAdapter(),
  });
}
