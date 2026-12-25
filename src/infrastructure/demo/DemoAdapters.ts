import {
  InviteAccessDuration,
  MeasurementUnit,
  MS_PER_DAY,
  ReceiptStatus,
} from '../../domain/constants/pantryConstants';
import { normalizeProductName } from '../../domain/constants/commonProducts';
import {
  DailyExpirationDigest,
  DEFAULT_REMINDER_PREFERENCES,
  ReminderPreferences,
  validateReminderPreferences,
} from '../../domain/entities/ExpirationReminder';
import {
  computeInviteExpirationIso,
  Household,
  HouseholdInvite,
  HouseholdMember,
  HouseholdMemberSummary,
  isInviteActive,
  isMembershipActive,
} from '../../domain/entities/Household';
import { InventoryItem } from '../../domain/entities/InventoryItem';
import {
  doesReceiptItemNeedReview,
  Receipt,
  ReceiptItem,
} from '../../domain/entities/Receipt';
import { ShoppingItem, ShoppingList } from '../../domain/entities/ShoppingList';
import { UserSession } from '../../domain/entities/User';
import { UnauthorizedError, ValidationError } from '../../domain/errors/AppError';
import { AccountDataPort } from '../../domain/ports/AccountDataPort';
import {
  AppUpdateActionOutcome,
  AppUpdatePort,
  AppUpdateStatusInfo,
} from '../../domain/ports/AppUpdatePort';
import { AuthCredentials, AuthPort, SignUpInput, SignUpOutcome } from '../../domain/ports/AuthPort';
import {
  EssentialItemsRepository,
  EssentialProductRule,
} from '../../domain/ports/EssentialItemsRepository';
import {
  ActiveHouseholdPreferencePort,
  HouseholdRepository,
} from '../../domain/ports/HouseholdRepository';
import {
  CreateInventoryItemInput,
  InventoryRepository,
} from '../../domain/ports/InventoryRepository';
import {
  NotificationPermissionStatus,
  NotificationSchedulerPort,
  ReminderPreferencesRepository,
} from '../../domain/ports/NotificationPort';
import {
  ProductBarcodeCatalogEntry,
  ProductBarcodeCatalogPort,
  UpsertHouseholdBarcodeInput,
} from '../../domain/ports/ProductBarcodeCatalogPort';
import { ProcessReceiptResult, ReceiptParserPort } from '../../domain/ports/ReceiptParserPort';
import { CreateReceiptInput, ReceiptRepository } from '../../domain/ports/ReceiptRepository';
import {
  ReceiptStoragePort,
  UploadReceiptImageInput,
} from '../../domain/ports/ReceiptStoragePort';
import {
  CreateShoppingItemInput,
  ShoppingRepository,
} from '../../domain/ports/ShoppingRepository';
import { emitInAppNotification } from '../notifications/InAppNotificationBus';

function isoDaysFromToday(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * MS_PER_DAY).toISOString().slice(0, 10);
}

const DEMO_USER_ID = 'demo-user-1';
const DEMO_ROOMMATE_USER_ID = 'demo-user-2';
const DEMO_NEIGHBOR_USER_ID = 'demo-user-3';
const DEMO_HOUSEHOLD_ID = 'demo-household-1';
const DEMO_SHARED_HOUSEHOLD_ID = 'demo-household-2';
const DEMO_SHOPPING_LIST_ID = 'demo-list-1';
export const DEMO_RECOVERY_URL = 'demo://recovery';
export const DEMO_SAMPLE_INVITE_CODE = 'CASA-2026';

export class DemoStore {
  public session: UserSession | null;
  public households: Household[];
  public members: HouseholdMember[];
  public invites: HouseholdInvite[];
  public displayNamesByUserId = new Map<string, string | null>();
  public preferredHouseholdByUserId = new Map<string, string>();
  public inventory: InventoryItem[];
  public shoppingLists: ShoppingList[];
  public shoppingItems: ShoppingItem[];
  public receipts: Receipt[];
  public receiptItems: ReceiptItem[];
  public essentials: EssentialProductRule[];
  public productCatalog = new Map<string, ProductBarcodeCatalogEntry>();
  public reminderPreferences = new Map<string, ReminderPreferences>();
  public scheduledDigests = new Map<string, readonly DailyExpirationDigest[]>();
  private sequence = 100;

  constructor() {
    const nowIso = new Date().toISOString();
    const todayIso = isoDaysFromToday(0);

    this.session = {
      userId: DEMO_USER_ID,
      email: 'sofia@pantrygo.demo',
      displayName: 'Sofía (Demo)',
    };

    this.displayNamesByUserId.set(DEMO_USER_ID, 'Sofía (Demo)');
    this.displayNamesByUserId.set(DEMO_ROOMMATE_USER_ID, 'Martín (Conviviente)');
    this.displayNamesByUserId.set(DEMO_NEIGHBOR_USER_ID, 'Lucas');

    this.households = [
      {
        id: DEMO_HOUSEHOLD_ID,
        name: 'Casa Palermo (Demo)',
        currency: 'ARS',
        createdBy: DEMO_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: DEMO_SHARED_HOUSEHOLD_ID,
        name: 'Depto Belgrano (Compartido)',
        currency: 'ARS',
        createdBy: DEMO_NEIGHBOR_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    this.members = [
      {
        id: 'demo-member-1',
        householdId: DEMO_HOUSEHOLD_ID,
        userId: DEMO_USER_ID,
        role: 'owner',
        createdAt: nowIso,
      },
      {
        id: 'demo-member-2',
        householdId: DEMO_HOUSEHOLD_ID,
        userId: DEMO_ROOMMATE_USER_ID,
        role: 'member',
        createdAt: nowIso,
      },
      {
        id: 'demo-member-3',
        householdId: DEMO_SHARED_HOUSEHOLD_ID,
        userId: DEMO_NEIGHBOR_USER_ID,
        role: 'owner',
        createdAt: nowIso,
      },
    ];

    this.invites = [
      {
        id: 'demo-invite-1',
        householdId: DEMO_SHARED_HOUSEHOLD_ID,
        code: 'CASA2026',
        createdBy: DEMO_NEIGHBOR_USER_ID,
        expiresAt: null,
        accessDuration: 'unlimited',
        revokedAt: null,
        createdAt: nowIso,
      },
    ];

    this.inventory = [
      {
        id: 'demo-inv-1',
        householdId: DEMO_HOUSEHOLD_ID,
        productId: null,
        name: 'Leche entera',
        quantity: 2,
        unit: 'L',
        location: 'fridge',
        purchasedAt: isoDaysFromToday(-3),
        expirationDate: isoDaysFromToday(2),
        notes: 'Abierta en heladera',
        status: 'active',
        idempotencyKey: null,
        createdBy: DEMO_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'demo-inv-2',
        householdId: DEMO_HOUSEHOLD_ID,
        productId: null,
        name: 'Yogur firme vainilla',
        quantity: 3,
        unit: 'unidad',
        location: 'fridge',
        purchasedAt: isoDaysFromToday(-4),
        expirationDate: isoDaysFromToday(1),
        notes: null,
        status: 'active',
        idempotencyKey: null,
        createdBy: DEMO_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'demo-inv-3',
        householdId: DEMO_HOUSEHOLD_ID,
        productId: null,
        name: 'Milanesas de pollo',
        quantity: 1,
        unit: 'kg',
        location: 'freezer',
        purchasedAt: isoDaysFromToday(-7),
        expirationDate: null,
        notes: null,
        status: 'active',
        idempotencyKey: null,
        createdBy: DEMO_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'demo-inv-4',
        householdId: DEMO_HOUSEHOLD_ID,
        productId: null,
        name: 'Yerba mate',
        quantity: 1,
        unit: 'kg',
        location: 'pantry',
        purchasedAt: todayIso,
        expirationDate: null,
        notes: null,
        status: 'active',
        idempotencyKey: null,
        createdBy: DEMO_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'demo-inv-shared-1',
        householdId: DEMO_SHARED_HOUSEHOLD_ID,
        productId: null,
        name: 'Helado dulce de leche',
        quantity: 1,
        unit: 'kg',
        location: 'freezer',
        purchasedAt: todayIso,
        expirationDate: null,
        notes: 'Cargado por Lucas',
        status: 'active',
        idempotencyKey: null,
        createdBy: DEMO_NEIGHBOR_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'demo-inv-shared-2',
        householdId: DEMO_SHARED_HOUSEHOLD_ID,
        productId: null,
        name: 'Café molido',
        quantity: 500,
        unit: 'g',
        location: 'pantry',
        purchasedAt: todayIso,
        expirationDate: null,
        notes: null,
        status: 'active',
        idempotencyKey: null,
        createdBy: DEMO_NEIGHBOR_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    this.shoppingLists = [
      {
        id: DEMO_SHOPPING_LIST_ID,
        householdId: DEMO_HOUSEHOLD_ID,
        name: 'Lista principal',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    this.shoppingItems = [
      {
        id: 'demo-shop-1',
        shoppingListId: DEMO_SHOPPING_LIST_ID,
        name: 'Pan lactal integral',
        quantity: 1,
        unit: 'paquete',
        isCompleted: false,
        addedToInventory: false,
        createdBy: DEMO_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'demo-shop-2',
        shoppingListId: DEMO_SHOPPING_LIST_ID,
        name: 'Tomate perita',
        quantity: 1,
        unit: 'kg',
        isCompleted: false,
        addedToInventory: false,
        createdBy: DEMO_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'demo-shop-3',
        shoppingListId: DEMO_SHOPPING_LIST_ID,
        name: 'Queso rallado',
        quantity: 1,
        unit: 'paquete',
        isCompleted: true,
        addedToInventory: false,
        createdBy: DEMO_USER_ID,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    this.receipts = [];
    this.receiptItems = [];
    this.essentials = [
      {
        id: 'demo-ess-1',
        householdId: DEMO_HOUSEHOLD_ID,
        name: 'Leche entera',
        normalizedName: normalizeProductName('Leche entera'),
        preferredUnit: 'L',
        createdAt: nowIso,
      },
      {
        id: 'demo-ess-2',
        householdId: DEMO_HOUSEHOLD_ID,
        name: 'Yerba mate',
        normalizedName: normalizeProductName('Yerba mate'),
        preferredUnit: 'kg',
        createdAt: nowIso,
      },
    ];
  }

  nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence}`;
  }
}

export class DemoAuthAdapter implements AuthPort {
  constructor(private readonly store: DemoStore) {}

  async getCurrentSession(): Promise<UserSession | null> {
    return this.store.session;
  }

  async signUp(input: SignUpInput): Promise<SignUpOutcome> {
    const newUserId = this.store.nextId('demo-user');
    this.store.displayNamesByUserId.set(newUserId, input.displayName ?? input.email);
    this.store.session = {
      userId: newUserId,
      email: input.email,
      displayName: input.displayName,
      pendingHouseholdName: input.householdName,
      pendingInviteCode: input.inviteCode ?? null,
    };
    return { status: 'signed_in', session: this.store.session };
  }

  async signIn(credentials: AuthCredentials): Promise<UserSession> {
    this.store.session = {
      userId: DEMO_USER_ID,
      email: credentials.email,
      displayName: 'Sofía (Demo)',
    };
    return this.store.session;
  }

  async signOut(): Promise<void> {
    this.store.session = null;
  }

  async requestPasswordReset(_email: string): Promise<void> {
    return;
  }

  async startPasswordRecovery(recoveryUrl: string): Promise<void> {
    if (recoveryUrl !== DEMO_RECOVERY_URL) {
      throw new ValidationError(
        'El enlace venció o no es válido. Pedí uno nuevo desde "Olvidé mi contraseña".',
        'RECOVERY_LINK_INVALID',
      );
    }
    this.store.session = {
      userId: DEMO_USER_ID,
      email: 'sofia@pantrygo.demo',
      displayName: 'Sofía (Demo)',
    };
  }

  async updatePassword(_newPassword: string): Promise<void> {
    if (!this.store.session) {
      throw new UnauthorizedError(
        'La sesión de recuperación venció. Pedí un nuevo enlace.',
        'RECOVERY_SESSION_EXPIRED',
      );
    }
  }

  async clearPendingOnboardingMetadata(): Promise<void> {
    if (this.store.session) {
      this.store.session = {
        ...this.store.session,
        pendingHouseholdName: null,
        pendingInviteCode: null,
      };
    }
  }
}

export class DemoHouseholdRepository implements HouseholdRepository {
  constructor(private readonly store: DemoStore) {}

  async getPrimaryHouseholdForUser(userId: string): Promise<Household | null> {
    const list = await this.listHouseholdsForUser(userId);
    return list[0] ?? null;
  }

  async listHouseholdsForUser(userId: string): Promise<readonly Household[]> {
    const nowIso = new Date().toISOString();
    const ids = new Set(
      this.store.members
        .filter((m) => m.userId === userId && isMembershipActive(m, nowIso))
        .map((m) => m.householdId),
    );
    return this.store.households.filter((h) => ids.has(h.id));
  }

  async getMembership(householdId: string, userId: string): Promise<HouseholdMember | null> {
    const nowIso = new Date().toISOString();
    const found =
      this.store.members.find((m) => m.householdId === householdId && m.userId === userId) ?? null;
    if (!found || !isMembershipActive(found, nowIso)) {
      return null;
    }
    return found;
  }

  async createHouseholdWithOwner(name: string, ownerUserId: string): Promise<Household> {
    const nowIso = new Date().toISOString();
    const household: Household = {
      id: this.store.nextId('demo-hh'),
      name,
      currency: 'ARS',
      createdBy: ownerUserId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.store.households.push(household);
    this.store.members.push({
      id: this.store.nextId('demo-hm'),
      householdId: household.id,
      userId: ownerUserId,
      role: 'owner',
      createdAt: nowIso,
    });
    return household;
  }

  async listMembers(householdId: string): Promise<readonly HouseholdMemberSummary[]> {
    const nowIso = new Date().toISOString();
    return this.store.members
      .filter((m) => m.householdId === householdId && isMembershipActive(m, nowIso))
      .map((m) => ({
        userId: m.userId,
        displayName: this.store.displayNamesByUserId.get(m.userId) ?? null,
        role: m.role,
        joinedAt: m.createdAt,
        accessExpiresAt: m.accessExpiresAt ?? null,
      }));
  }

  async removeMember(householdId: string, targetUserId: string): Promise<void> {
    this.store.members = this.store.members.filter(
      (m) => !(m.householdId === householdId && m.userId === targetUserId),
    );
  }

  async getActiveInvite(householdId: string): Promise<HouseholdInvite | null> {
    const nowIso = new Date().toISOString();
    return (
      this.store.invites.find(
        (inv) => inv.householdId === householdId && isInviteActive(inv, nowIso),
      ) ?? null
    );
  }

  async createInvite(
    householdId: string,
    createdBy: string,
    code: string,
    expiresAtIso: string | null,
    accessDuration: InviteAccessDuration = 'unlimited',
  ): Promise<HouseholdInvite> {
    const created: HouseholdInvite = {
      id: this.store.nextId('demo-inv-code'),
      householdId,
      code,
      createdBy,
      expiresAt: expiresAtIso,
      accessDuration,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.store.invites = [created, ...this.store.invites];
    return created;
  }

  async revokeInvite(householdId: string, inviteId: string): Promise<void> {
    const nowIso = new Date().toISOString();
    this.store.invites = this.store.invites.map((inv) =>
      inv.id === inviteId && inv.householdId === householdId
        ? { ...inv, revokedAt: nowIso }
        : inv,
    );
  }

  async redeemInviteCode(normalizedCode: string, userId: string): Promise<Household> {
    const nowIso = new Date().toISOString();
    const invite = this.store.invites.find(
      (inv) => inv.code === normalizedCode && isInviteActive(inv, nowIso),
    );
    if (!invite) {
      throw new ValidationError(
        'El código de invitación venció, fue revocado o no existe.',
        'INVALID_OR_EXPIRED_INVITE',
      );
    }

    const household = this.store.households.find((h) => h.id === invite.householdId);
    if (!household) {
      throw new ValidationError('No encontramos el hogar asociado al código.', 'HOUSEHOLD_NOT_FOUND');
    }

    const memberExpiresAt = computeInviteExpirationIso(invite.accessDuration ?? 'unlimited');
    const existingMember = this.store.members.find(
      (m) => m.householdId === household.id && m.userId === userId,
    );
    if (!existingMember) {
      this.store.members.push({
        id: this.store.nextId('demo-hm'),
        householdId: household.id,
        userId,
        role: 'member',
        createdAt: nowIso,
        accessExpiresAt: memberExpiresAt,
      });
    } else if (existingMember.role !== 'owner') {
      this.store.members = this.store.members.map((m) =>
        m.id === existingMember.id ? { ...m, accessExpiresAt: memberExpiresAt } : m,
      );
    }

    return household;
  }
}

export class DemoActiveHouseholdPreferenceAdapter implements ActiveHouseholdPreferencePort {
  constructor(private readonly store: DemoStore) {}

  async getPreferredHouseholdId(userId: string): Promise<string | null> {
    return this.store.preferredHouseholdByUserId.get(userId) ?? null;
  }

  async setPreferredHouseholdId(userId: string, householdId: string): Promise<void> {
    this.store.preferredHouseholdByUserId.set(userId, householdId);
  }

  async clearPreferredHouseholdId(userId: string): Promise<void> {
    this.store.preferredHouseholdByUserId.delete(userId);
  }
}

export class DemoInventoryRepository implements InventoryRepository {
  constructor(private readonly store: DemoStore) {}

  async listByHousehold(householdId: string): Promise<readonly InventoryItem[]> {
    return this.store.inventory.filter((i) => i.householdId === householdId);
  }

  async findById(itemId: string, householdId: string): Promise<InventoryItem | null> {
    return this.store.inventory.find((i) => i.id === itemId && i.householdId === householdId) ?? null;
  }

  async findByIdempotencyKey(
    householdId: string,
    idempotencyKey: string,
  ): Promise<InventoryItem | null> {
    return (
      this.store.inventory.find(
        (i) => i.householdId === householdId && i.idempotencyKey === idempotencyKey,
      ) ?? null
    );
  }

  async create(input: CreateInventoryItemInput): Promise<InventoryItem> {
    const nowIso = new Date().toISOString();
    const created: InventoryItem = {
      id: this.store.nextId('demo-inv'),
      householdId: input.householdId,
      productId: null,
      name: input.name,
      quantity: input.quantity,
      unit: input.unit,
      location: input.location,
      purchasedAt: input.purchasedAt,
      expirationDate: input.expirationDate,
      notes: input.notes,
      status: 'active',
      idempotencyKey: input.idempotencyKey,
      createdBy: input.createdBy,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.store.inventory = [created, ...this.store.inventory];
    return created;
  }

  async createMany(inputs: readonly CreateInventoryItemInput[]): Promise<readonly InventoryItem[]> {
    const result: InventoryItem[] = [];
    for (const input of inputs) {
      result.push(await this.create(input));
    }
    return result;
  }

  async save(item: InventoryItem): Promise<InventoryItem> {
    this.store.inventory = this.store.inventory.map((existing) =>
      existing.id === item.id ? item : existing,
    );
    return item;
  }

  async delete(itemId: string, householdId: string): Promise<void> {
    this.store.inventory = this.store.inventory.filter(
      (existing) => !(existing.id === itemId && existing.householdId === householdId),
    );
  }
}

export class DemoShoppingRepository implements ShoppingRepository {
  constructor(private readonly store: DemoStore) {}

  async getOrCreateDefaultList(householdId: string): Promise<ShoppingList> {
    const existing = this.store.shoppingLists.find((l) => l.householdId === householdId);
    if (existing) return existing;
    const nowIso = new Date().toISOString();
    const created: ShoppingList = {
      id: this.store.nextId('demo-sl'),
      householdId,
      name: 'Lista principal',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.store.shoppingLists.push(created);
    return created;
  }

  async findListById(listId: string, householdId: string): Promise<ShoppingList | null> {
    return (
      this.store.shoppingLists.find((l) => l.id === listId && l.householdId === householdId) ?? null
    );
  }

  async listItems(shoppingListId: string): Promise<readonly ShoppingItem[]> {
    return this.store.shoppingItems.filter((i) => i.shoppingListId === shoppingListId);
  }

  async findItemById(itemId: string, shoppingListId: string): Promise<ShoppingItem | null> {
    return (
      this.store.shoppingItems.find(
        (i) => i.id === itemId && i.shoppingListId === shoppingListId,
      ) ?? null
    );
  }

  async createItem(input: CreateShoppingItemInput): Promise<ShoppingItem> {
    const nowIso = new Date().toISOString();
    const created: ShoppingItem = {
      id: this.store.nextId('demo-si'),
      shoppingListId: input.shoppingListId,
      name: input.name,
      quantity: input.quantity,
      unit: input.unit,
      isCompleted: false,
      addedToInventory: false,
      createdBy: input.createdBy,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.store.shoppingItems = [created, ...this.store.shoppingItems];
    return created;
  }

  async saveItem(item: ShoppingItem): Promise<ShoppingItem> {
    this.store.shoppingItems = this.store.shoppingItems.map((existing) =>
      existing.id === item.id ? item : existing,
    );
    return item;
  }

  async deleteItem(itemId: string, shoppingListId: string): Promise<void> {
    this.store.shoppingItems = this.store.shoppingItems.filter(
      (i) => !(i.id === itemId && i.shoppingListId === shoppingListId),
    );
  }
}

export class DemoReceiptRepository implements ReceiptRepository {
  constructor(private readonly store: DemoStore) {}

  async listByHousehold(householdId: string): Promise<readonly Receipt[]> {
    return this.store.receipts.filter((r) => r.householdId === householdId);
  }

  async findById(receiptId: string, householdId: string): Promise<Receipt | null> {
    return this.store.receipts.find((r) => r.id === receiptId && r.householdId === householdId) ?? null;
  }

  async findByIdempotencyKey(householdId: string, idempotencyKey: string): Promise<Receipt | null> {
    return (
      this.store.receipts.find(
        (r) => r.householdId === householdId && r.idempotencyKey === idempotencyKey,
      ) ?? null
    );
  }

  async create(input: CreateReceiptInput): Promise<Receipt> {
    const nowIso = new Date().toISOString();
    const created: Receipt = {
      id: this.store.nextId('demo-rcpt'),
      householdId: input.householdId,
      uploadedBy: input.uploadedBy,
      storagePath: input.storagePath,
      status: 'uploaded',
      merchant: null,
      purchaseDate: null,
      rawText: null,
      errorMessage: null,
      idempotencyKey: input.idempotencyKey,
      expiresAt: isoDaysFromToday(30),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.store.receipts = [created, ...this.store.receipts];
    return created;
  }

  async updateStatus(
    receiptId: string,
    householdId: string,
    status: ReceiptStatus,
    errorMessage: string | null = null,
  ): Promise<Receipt> {
    let updated: Receipt | undefined;
    this.store.receipts = this.store.receipts.map((r) => {
      if (r.id === receiptId && r.householdId === householdId) {
        updated = { ...r, status, errorMessage, updatedAt: new Date().toISOString() };
        return updated;
      }
      return r;
    });
    if (!updated) throw new Error('Receipt not found');
    return updated;
  }

  async listItems(receiptId: string): Promise<readonly ReceiptItem[]> {
    return this.store.receiptItems.filter((i) => i.receiptId === receiptId);
  }

  async updateItemsSelectionAndEdits(
    receiptId: string,
    items: readonly ReceiptItem[],
  ): Promise<void> {
    const byId = new Map(items.map((item) => [item.id, item]));
    this.store.receiptItems = this.store.receiptItems.map((existing) =>
      existing.receiptId === receiptId ? (byId.get(existing.id) ?? existing) : existing,
    );
  }

  async delete(receiptId: string, householdId: string): Promise<void> {
    this.store.receipts = this.store.receipts.filter(
      (r) => !(r.id === receiptId && r.householdId === householdId),
    );
    this.store.receiptItems = this.store.receiptItems.filter((i) => i.receiptId !== receiptId);
  }
}

export class DemoReceiptStorageAdapter implements ReceiptStoragePort {
  async uploadPrivateImage(input: UploadReceiptImageInput): Promise<string> {
    return `${input.householdId}/${input.receiptKey}.png`;
  }

  async createSignedViewUrl(storagePath: string, _expiresInSeconds: number): Promise<string> {
    const firstPath = storagePath.split(/\r?\n/)[0]?.trim() || storagePath;
    return `demo-storage://${firstPath}`;
  }

  async deleteImage(_storagePath: string): Promise<void> {
    return;
  }
}

export class DemoReceiptParserAdapter implements ReceiptParserPort {
  constructor(private readonly store: DemoStore) {}

  async processUploadedReceipt(
    receiptId: string,
    householdId: string,
    options?: { readonly images?: readonly unknown[] },
  ): Promise<ProcessReceiptResult> {
    const nowIso = new Date().toISOString();
    const todayIso = isoDaysFromToday(0);
    const existingReceipt = this.store.receipts.find(
      (r) => r.id === receiptId && r.householdId === householdId,
    );
    const photoCount = Math.max(
      options?.images?.length ?? 0,
      existingReceipt ? existingReceipt.storagePath.split(/\r?\n/).filter(Boolean).length : 1,
    );
    const isMultiPhoto = photoCount > 1;

    this.store.receipts = this.store.receipts.map((r) =>
      r.id === receiptId && r.householdId === householdId
        ? {
            ...r,
            status: 'needs_review',
            merchant: 'Supermercado Demo AR',
            purchaseDate: todayIso,
            rawText: isMultiPhoto
              ? 'LECHE DESC 1L\nPAN LACTAL INT 500G\nTOMATE PERITA 1.25KG\nMEDALLON POLLO CONG\nBOLSA CAMISETA X1\nYOGUR BEBIBLE 1L\nARROZ LARGO FINO 1KG'
              : 'LECHE DESC 1L\nPAN LACTAL INT 500G\nTOMATE PERITA 1.25KG\nMEDALLON POLLO CONG\nBOLSA CAMISETA X1',
            updatedAt: nowIso,
          }
        : r,
    );

    this.store.receiptItems = this.store.receiptItems.filter((i) => i.receiptId !== receiptId);

    const sampleRows = [
      {
        rawLine: 'LECHE DESC 1L',
        name: 'Leche descremada',
        quantity: 1,
        unit: 'L' as const,
        price: 1550,
        confidence: 0.94,
        location: 'fridge' as const,
        isSelected: true,
      },
      {
        rawLine: 'PAN LACTAL INT 500G',
        name: 'Pan lactal integral',
        quantity: 1,
        unit: 'paquete' as const,
        price: 2350,
        confidence: 0.91,
        location: 'pantry' as const,
        isSelected: true,
      },
      {
        rawLine: 'TOMATE PERITA 1.25KG',
        name: 'Tomate perita',
        quantity: 1.25,
        unit: 'kg' as const,
        price: 2100,
        confidence: 0.66,
        location: 'fridge' as const,
        isSelected: true,
      },
      {
        rawLine: 'MEDALLON POLLO CONG',
        name: 'Medallones de pollo congelados',
        quantity: 1,
        unit: 'paquete' as const,
        price: 3890,
        confidence: 0.89,
        location: 'freezer' as const,
        isSelected: true,
      },
      {
        rawLine: 'BOLSA CAMISETA X1',
        name: 'Bolsa camiseta',
        quantity: 1,
        unit: 'unidad' as const,
        price: 120,
        confidence: 0.55,
        location: 'other' as const,
        isSelected: false,
      },
      ...(isMultiPhoto
        ? [
            {
              rawLine: 'YOGUR BEBIBLE 1L',
              name: 'Yogur bebible 1L',
              quantity: 1,
              unit: 'L' as const,
              price: 1980,
              confidence: 0.93,
              location: 'fridge' as const,
              isSelected: true,
            },
            {
              rawLine: 'ARROZ LARGO FINO 1KG',
              name: 'Arroz largo fino 1kg',
              quantity: 1,
              unit: 'paquete' as const,
              price: 2290,
              confidence: 0.9,
              location: 'pantry' as const,
              isSelected: true,
            },
          ]
        : []),
    ];

    for (const row of sampleRows) {
      this.store.receiptItems.push({
        id: this.store.nextId('demo-ri'),
        receiptId,
        rawLine: row.rawLine,
        detectedName: row.name,
        quantity: row.quantity,
        unit: row.unit,
        price: row.price,
        confidence: row.confidence,
        needsReview: doesReceiptItemNeedReview(row.name, row.quantity, row.confidence),
        isSelected: row.isSelected,
        confirmedName: row.name,
        confirmedQuantity: row.quantity,
        confirmedUnit: row.unit,
        confirmedLocation: row.location,
        createdAt: nowIso,
      });
    }

    return { receiptId, status: 'needs_review', itemCount: sampleRows.length };
  }
}

export class DemoAccountDataAdapter implements AccountDataPort {
  constructor(private readonly store: DemoStore) {}

  async deleteOwnedHouseholdData(_userId: string, householdId: string): Promise<void> {
    this.store.inventory = this.store.inventory.filter((i) => i.householdId !== householdId);
    this.store.receipts = this.store.receipts.filter((r) => r.householdId !== householdId);
    const listIds = new Set(
      this.store.shoppingLists.filter((l) => l.householdId === householdId).map((l) => l.id),
    );
    this.store.shoppingItems = this.store.shoppingItems.filter(
      (i) => !listIds.has(i.shoppingListId),
    );
    this.store.shoppingLists = this.store.shoppingLists.filter((l) => l.householdId !== householdId);
    this.store.households = this.store.households.filter((h) => h.id !== householdId);
    this.store.members = this.store.members.filter((m) => m.householdId !== householdId);
    this.store.reminderPreferences.delete(householdId);
    this.store.scheduledDigests.delete(householdId);
    this.store.essentials = this.store.essentials.filter((e) => e.householdId !== householdId);
    for (const key of Array.from(this.store.productCatalog.keys())) {
      if (key.startsWith(`${householdId}:`)) {
        this.store.productCatalog.delete(key);
      }
    }
  }
}

export class DemoEssentialItemsRepository implements EssentialItemsRepository {
  constructor(private readonly store: DemoStore) {}

  async listByHousehold(householdId: string): Promise<readonly EssentialProductRule[]> {
    return this.store.essentials.filter((e) => e.householdId === householdId);
  }

  async isEssential(householdId: string, normalizedName: string): Promise<boolean> {
    return this.store.essentials.some(
      (e) => e.householdId === householdId && e.normalizedName === normalizedName,
    );
  }

  async markEssential(
    householdId: string,
    name: string,
    normalizedName: string,
    preferredUnit: MeasurementUnit | null,
  ): Promise<EssentialProductRule> {
    const existing = this.store.essentials.find(
      (e) => e.householdId === householdId && e.normalizedName === normalizedName,
    );
    if (existing) {
      return existing;
    }

    const created: EssentialProductRule = {
      id: this.store.nextId('demo-ess'),
      householdId,
      name,
      normalizedName,
      preferredUnit,
      createdAt: new Date().toISOString(),
    };
    this.store.essentials = [...this.store.essentials, created];
    return created;
  }

  async unmarkEssential(householdId: string, normalizedName: string): Promise<void> {
    this.store.essentials = this.store.essentials.filter(
      (e) => !(e.householdId === householdId && e.normalizedName === normalizedName),
    );
  }
}

export class DemoReminderPreferencesRepository implements ReminderPreferencesRepository {
  constructor(private readonly store: DemoStore) {}

  async getPreferences(householdId: string): Promise<ReminderPreferences> {
    return this.store.reminderPreferences.get(householdId) ?? DEFAULT_REMINDER_PREFERENCES;
  }

  async savePreferences(
    householdId: string,
    preferences: ReminderPreferences,
  ): Promise<ReminderPreferences> {
    const validated = validateReminderPreferences(preferences);
    this.store.reminderPreferences.set(householdId, validated);
    return validated;
  }
}

export class DemoNotificationSchedulerAdapter implements NotificationSchedulerPort {
  constructor(private readonly store: DemoStore) {}

  async getPermissionStatus(): Promise<NotificationPermissionStatus> {
    return 'granted';
  }

  async requestPermission(): Promise<NotificationPermissionStatus> {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (window.Notification.permission === 'default') {
        void window.Notification.requestPermission();
      }
    }
    return 'granted';
  }

  async replaceScheduledDigests(
    householdId: string,
    digests: readonly DailyExpirationDigest[],
  ): Promise<number> {
    this.store.scheduledDigests.set(householdId, digests);
    return digests.length;
  }

  async cancelAllForHousehold(householdId: string): Promise<void> {
    this.store.scheduledDigests.delete(householdId);
  }

  async sendImmediatePreview(householdId: string, digest: DailyExpirationDigest): Promise<void> {
    emitInAppNotification({
      id: this.store.nextId('demo-notif'),
      householdId,
      digest,
    });

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted'
    ) {
      new window.Notification(digest.title, { body: digest.body });
    }
  }
}

export class DemoAppUpdateAdapter implements AppUpdatePort {
  getStatusInfo(): AppUpdateStatusInfo {
    return {
      isSupported: false,
      channel: 'demo',
      runtimeVersion: '1.0.0',
      currentUpdateId: null,
      isEmbeddedLaunch: true,
    };
  }

  async checkAndApplyUpdate(): Promise<AppUpdateActionOutcome> {
    return { status: 'not_supported' };
  }
}

export class DemoProductBarcodeCatalogAdapter implements ProductBarcodeCatalogPort {
  constructor(private readonly store: DemoStore) {}

  async resolveBarcodes(
    householdId: string,
    barcodes: readonly string[],
  ): Promise<ReadonlyMap<string, ProductBarcodeCatalogEntry>> {
    const resolved = new Map<string, ProductBarcodeCatalogEntry>();
    for (const barcode of barcodes) {
      const entry = this.store.productCatalog.get(`${householdId}:${barcode}`);
      if (entry) {
        resolved.set(barcode, entry);
      }
    }
    return resolved;
  }

  async rememberConfirmedProducts(entries: readonly UpsertHouseholdBarcodeInput[]): Promise<void> {
    for (const entry of entries) {
      this.store.productCatalog.set(`${entry.householdId}:${entry.barcode}`, {
        barcode: entry.barcode,
        name: entry.name.trim(),
        location: entry.location,
        unit: entry.unit,
        source: 'household',
      });
    }
  }
}
