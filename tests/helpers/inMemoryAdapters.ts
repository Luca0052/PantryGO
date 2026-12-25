import {
  HouseholdRole,
  InviteAccessDuration,
  MeasurementUnit,
  ReceiptStatus,
} from '../../src/domain/constants/pantryConstants';
import {
  DailyExpirationDigest,
  DEFAULT_REMINDER_PREFERENCES,
  ReminderPreferences,
  validateReminderPreferences,
} from '../../src/domain/entities/ExpirationReminder';
import {
  computeInviteExpirationIso,
  Household,
  HouseholdInvite,
  HouseholdMember,
  HouseholdMemberSummary,
  isInviteActive,
  isMembershipActive,
} from '../../src/domain/entities/Household';
import { InventoryItem } from '../../src/domain/entities/InventoryItem';
import { Receipt, ReceiptItem, splitReceiptStoragePaths } from '../../src/domain/entities/Receipt';
import { ShoppingItem, ShoppingList } from '../../src/domain/entities/ShoppingList';
import { UserSession } from '../../src/domain/entities/User';
import { AccountDataPort } from '../../src/domain/ports/AccountDataPort';
import { AuthCredentials, AuthPort, SignUpInput, SignUpOutcome } from '../../src/domain/ports/AuthPort';
import { UnauthorizedError, ValidationError } from '../../src/domain/errors/AppError';
import {
  EssentialItemsRepository,
  EssentialProductRule,
} from '../../src/domain/ports/EssentialItemsRepository';
import {
  ActiveHouseholdPreferencePort,
  HouseholdRepository,
} from '../../src/domain/ports/HouseholdRepository';
import {
  CreateInventoryItemInput,
  InventoryRepository,
} from '../../src/domain/ports/InventoryRepository';
import { LoggerPort, LogMetadata } from '../../src/domain/ports/LoggerPort';
import {
  NotificationPermissionStatus,
  NotificationSchedulerPort,
  ReminderPreferencesRepository,
} from '../../src/domain/ports/NotificationPort';
import { ProcessReceiptResult, ReceiptParserPort } from '../../src/domain/ports/ReceiptParserPort';
import { CreateReceiptInput, ReceiptRepository } from '../../src/domain/ports/ReceiptRepository';
import {
  ReceiptStoragePort,
  UploadReceiptImageInput,
} from '../../src/domain/ports/ReceiptStoragePort';
import {
  CreateShoppingItemInput,
  ShoppingRepository,
} from '../../src/domain/ports/ShoppingRepository';

let seq = 1;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

export class FakeLogger implements LoggerPort {
  public readonly entries: Array<{ level: string; message: string; metadata?: LogMetadata }> = [];

  debug(message: string, metadata?: LogMetadata): void {
    this.entries.push({ level: 'DEBUG', message, metadata });
  }
  info(message: string, metadata?: LogMetadata): void {
    this.entries.push({ level: 'INFO', message, metadata });
  }
  warn(message: string, metadata?: LogMetadata): void {
    this.entries.push({ level: 'WARN', message, metadata });
  }
  error(message: string, metadata?: LogMetadata): void {
    this.entries.push({ level: 'ERROR', message, metadata });
  }
}

export class FakeAuthPort implements AuthPort {
  public currentSession: UserSession | null = null;
  public requireEmailConfirmation = false;
  public resetRequests: string[] = [];
  public updatedPasswords: string[] = [];
  public readonly validRecoveryUrl =
    'pantrygo://reset-password#access_token=access&refresh_token=refresh&type=recovery';
  private readonly pendingHouseholdNames = new Map<string, string>();
  private readonly pendingInviteCodes = new Map<string, string | null>();

  async getCurrentSession(): Promise<UserSession | null> {
    return this.currentSession;
  }

  async signUp(input: SignUpInput): Promise<SignUpOutcome> {
    this.pendingHouseholdNames.set(input.email, input.householdName);
    this.pendingInviteCodes.set(input.email, input.inviteCode ?? null);
    if (this.requireEmailConfirmation) {
      return { status: 'confirmation_required', email: input.email };
    }
    this.currentSession = {
      userId: nextId('user'),
      email: input.email,
      displayName: input.displayName,
      pendingHouseholdName: input.householdName,
      pendingInviteCode: input.inviteCode ?? null,
    };
    return { status: 'signed_in', session: this.currentSession };
  }

  async signIn(credentials: AuthCredentials): Promise<UserSession> {
    this.currentSession = {
      userId: `user-for-${credentials.email}`,
      email: credentials.email,
      displayName: null,
      pendingHouseholdName: this.pendingHouseholdNames.get(credentials.email) ?? null,
      pendingInviteCode: this.pendingInviteCodes.get(credentials.email) ?? null,
    };
    return this.currentSession;
  }

  async signOut(): Promise<void> {
    this.currentSession = null;
  }

  async requestPasswordReset(email: string): Promise<void> {
    this.resetRequests.push(email);
  }

  async startPasswordRecovery(recoveryUrl: string): Promise<void> {
    if (recoveryUrl !== this.validRecoveryUrl) {
      throw new ValidationError('Enlace inválido.', 'RECOVERY_LINK_INVALID');
    }
    this.currentSession = { userId: 'user-recovering', email: 'r@e.com', displayName: null };
  }

  async updatePassword(newPassword: string): Promise<void> {
    if (!this.currentSession) {
      throw new UnauthorizedError('Sin sesión de recuperación.', 'RECOVERY_SESSION_EXPIRED');
    }
    this.updatedPasswords.push(newPassword);
  }

  async clearPendingOnboardingMetadata(): Promise<void> {
    if (this.currentSession) {
      this.pendingHouseholdNames.delete(this.currentSession.email);
      this.pendingInviteCodes.delete(this.currentSession.email);
      this.currentSession = {
        ...this.currentSession,
        pendingHouseholdName: null,
        pendingInviteCode: null,
      };
    }
  }
}

export class InMemoryHouseholdRepository implements HouseholdRepository {
  public households: Household[] = [];
  public members: HouseholdMember[] = [];
  public invites: HouseholdInvite[] = [];
  public displayNames = new Map<string, string | null>();

  seedMembership(householdId: string, userId: string, role: HouseholdRole = 'owner'): void {
    const now = '2026-12-10T10:00:00.000Z';
    if (!this.households.some((h) => h.id === householdId)) {
      this.households.push({
        id: householdId,
        name: 'Hogar Seed',
        currency: 'ARS',
        createdBy: userId,
        createdAt: now,
        updatedAt: now,
      });
    }
    this.members.push({
      id: nextId('hm'),
      householdId,
      userId,
      role,
      createdAt: now,
    });
  }

  async getPrimaryHouseholdForUser(userId: string): Promise<Household | null> {
    const list = await this.listHouseholdsForUser(userId);
    return list[0] ?? null;
  }

  async listHouseholdsForUser(userId: string): Promise<readonly Household[]> {
    const nowIso = new Date().toISOString();
    const ids = new Set(
      this.members
        .filter((m) => m.userId === userId && isMembershipActive(m, nowIso))
        .map((m) => m.householdId),
    );
    return this.households.filter((h) => ids.has(h.id));
  }

  async getMembership(householdId: string, userId: string): Promise<HouseholdMember | null> {
    const nowIso = new Date().toISOString();
    const found =
      this.members.find((m) => m.householdId === householdId && m.userId === userId) ?? null;
    if (!found || !isMembershipActive(found, nowIso)) {
      return null;
    }
    return found;
  }

  async createHouseholdWithOwner(name: string, ownerUserId: string): Promise<Household> {
    const now = '2026-12-10T10:00:00.000Z';
    const household: Household = {
      id: nextId('hh'),
      name,
      currency: 'ARS',
      createdBy: ownerUserId,
      createdAt: now,
      updatedAt: now,
    };
    this.households.push(household);
    this.members.push({
      id: nextId('hm'),
      householdId: household.id,
      userId: ownerUserId,
      role: 'owner',
      createdAt: now,
    });
    return household;
  }

  async listMembers(householdId: string): Promise<readonly HouseholdMemberSummary[]> {
    const nowIso = new Date().toISOString();
    return this.members
      .filter((m) => m.householdId === householdId && isMembershipActive(m, nowIso))
      .map((m) => ({
        userId: m.userId,
        displayName: this.displayNames.get(m.userId) ?? null,
        role: m.role,
        joinedAt: m.createdAt,
        accessExpiresAt: m.accessExpiresAt ?? null,
      }));
  }

  async removeMember(householdId: string, targetUserId: string): Promise<void> {
    this.members = this.members.filter(
      (m) => !(m.householdId === householdId && m.userId === targetUserId),
    );
  }

  async getActiveInvite(householdId: string): Promise<HouseholdInvite | null> {
    const nowIso = new Date().toISOString();
    return (
      this.invites.find(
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
      id: nextId('inv-code'),
      householdId,
      code,
      createdBy,
      expiresAt: expiresAtIso,
      accessDuration,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.invites = [created, ...this.invites];
    return created;
  }

  async revokeInvite(householdId: string, inviteId: string): Promise<void> {
    const nowIso = new Date().toISOString();
    this.invites = this.invites.map((inv) =>
      inv.id === inviteId && inv.householdId === householdId
        ? { ...inv, revokedAt: nowIso }
        : inv,
    );
  }

  async redeemInviteCode(normalizedCode: string, userId: string): Promise<Household> {
    const nowIso = new Date().toISOString();
    const invite = this.invites.find(
      (inv) => inv.code === normalizedCode && isInviteActive(inv, nowIso),
    );
    if (!invite) {
      throw new ValidationError(
        'El código de invitación venció, fue revocado o no existe.',
        'INVALID_OR_EXPIRED_INVITE',
      );
    }
    const household = this.households.find((h) => h.id === invite.householdId);
    if (!household) {
      throw new ValidationError('Hogar no encontrado.', 'HOUSEHOLD_NOT_FOUND');
    }
    const memberExpiresAt = computeInviteExpirationIso(invite.accessDuration ?? 'unlimited');
    const existingMember = this.members.find(
      (m) => m.householdId === household.id && m.userId === userId,
    );
    if (!existingMember) {
      this.members.push({
        id: nextId('hm'),
        householdId: household.id,
        userId,
        role: 'member',
        createdAt: nowIso,
        accessExpiresAt: memberExpiresAt,
      });
    } else if (existingMember.role !== 'owner') {
      this.members = this.members.map((m) =>
        m.id === existingMember.id ? { ...m, accessExpiresAt: memberExpiresAt } : m,
      );
    }
    return household;
  }
}

export class InMemoryActiveHouseholdPreferenceAdapter implements ActiveHouseholdPreferencePort {
  public byUser = new Map<string, string>();

  async getPreferredHouseholdId(userId: string): Promise<string | null> {
    return this.byUser.get(userId) ?? null;
  }

  async setPreferredHouseholdId(userId: string, householdId: string): Promise<void> {
    this.byUser.set(userId, householdId);
  }

  async clearPreferredHouseholdId(userId: string): Promise<void> {
    this.byUser.delete(userId);
  }
}

export class InMemoryInventoryRepository implements InventoryRepository {
  public items: InventoryItem[] = [];

  async listByHousehold(householdId: string): Promise<readonly InventoryItem[]> {
    return this.items.filter((i) => i.householdId === householdId);
  }

  async findById(itemId: string, householdId: string): Promise<InventoryItem | null> {
    return this.items.find((i) => i.id === itemId && i.householdId === householdId) ?? null;
  }

  async findByIdempotencyKey(
    householdId: string,
    idempotencyKey: string,
  ): Promise<InventoryItem | null> {
    return (
      this.items.find(
        (i) => i.householdId === householdId && i.idempotencyKey === idempotencyKey,
      ) ?? null
    );
  }

  async create(input: CreateInventoryItemInput): Promise<InventoryItem> {
    const now = '2026-12-10T10:00:00.000Z';
    const created: InventoryItem = {
      id: nextId('inv'),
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
      createdAt: now,
      updatedAt: now,
    };
    this.items.push(created);
    return created;
  }

  async createMany(inputs: readonly CreateInventoryItemInput[]): Promise<readonly InventoryItem[]> {
    const created: InventoryItem[] = [];
    for (const input of inputs) {
      created.push(await this.create(input));
    }
    return created;
  }

  async save(item: InventoryItem): Promise<InventoryItem> {
    this.items = this.items.map((existing) => (existing.id === item.id ? item : existing));
    return item;
  }

  async delete(itemId: string, householdId: string): Promise<void> {
    this.items = this.items.filter(
      (existing) => !(existing.id === itemId && existing.householdId === householdId),
    );
  }
}

export class InMemoryShoppingRepository implements ShoppingRepository {
  public lists: ShoppingList[] = [];
  public items: ShoppingItem[] = [];

  async getOrCreateDefaultList(householdId: string): Promise<ShoppingList> {
    const existing = this.lists.find((l) => l.householdId === householdId);
    if (existing) return existing;
    const now = '2026-12-10T10:00:00.000Z';
    const created: ShoppingList = {
      id: nextId('sl'),
      householdId,
      name: 'Lista principal',
      createdAt: now,
      updatedAt: now,
    };
    this.lists.push(created);
    return created;
  }

  async findListById(listId: string, householdId: string): Promise<ShoppingList | null> {
    return this.lists.find((l) => l.id === listId && l.householdId === householdId) ?? null;
  }

  async listItems(shoppingListId: string): Promise<readonly ShoppingItem[]> {
    return this.items.filter((i) => i.shoppingListId === shoppingListId);
  }

  async findItemById(itemId: string, shoppingListId: string): Promise<ShoppingItem | null> {
    return this.items.find((i) => i.id === itemId && i.shoppingListId === shoppingListId) ?? null;
  }

  async createItem(input: CreateShoppingItemInput): Promise<ShoppingItem> {
    const now = '2026-12-10T10:00:00.000Z';
    const created: ShoppingItem = {
      id: nextId('si'),
      shoppingListId: input.shoppingListId,
      name: input.name,
      quantity: input.quantity,
      unit: input.unit,
      isCompleted: false,
      addedToInventory: false,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
    };
    this.items.push(created);
    return created;
  }

  async saveItem(item: ShoppingItem): Promise<ShoppingItem> {
    this.items = this.items.map((existing) => (existing.id === item.id ? item : existing));
    return item;
  }

  async deleteItem(itemId: string, shoppingListId: string): Promise<void> {
    this.items = this.items.filter(
      (i) => !(i.id === itemId && i.shoppingListId === shoppingListId),
    );
  }
}

export class InMemoryReceiptRepository implements ReceiptRepository {
  public receipts: Receipt[] = [];
  public items: ReceiptItem[] = [];

  async listByHousehold(householdId: string): Promise<readonly Receipt[]> {
    return this.receipts.filter((r) => r.householdId === householdId);
  }

  async findById(receiptId: string, householdId: string): Promise<Receipt | null> {
    return this.receipts.find((r) => r.id === receiptId && r.householdId === householdId) ?? null;
  }

  async findByIdempotencyKey(householdId: string, idempotencyKey: string): Promise<Receipt | null> {
    return (
      this.receipts.find(
        (r) => r.householdId === householdId && r.idempotencyKey === idempotencyKey,
      ) ?? null
    );
  }

  async create(input: CreateReceiptInput): Promise<Receipt> {
    const now = '2026-12-10T10:00:00.000Z';
    const created: Receipt = {
      id: nextId('rcpt'),
      householdId: input.householdId,
      uploadedBy: input.uploadedBy,
      storagePath: input.storagePath,
      status: 'uploaded',
      merchant: null,
      purchaseDate: null,
      rawText: null,
      errorMessage: null,
      idempotencyKey: input.idempotencyKey,
      expiresAt: '2027-01-09T10:00:00.000Z',
      createdAt: now,
      updatedAt: now,
    };
    this.receipts.push(created);
    return created;
  }

  async updateStatus(
    receiptId: string,
    householdId: string,
    status: ReceiptStatus,
    errorMessage: string | null = null,
  ): Promise<Receipt> {
    let updated: Receipt | undefined;
    this.receipts = this.receipts.map((r) => {
      if (r.id === receiptId && r.householdId === householdId) {
        updated = { ...r, status, errorMessage, updatedAt: '2026-12-10T10:05:00.000Z' };
        return updated;
      }
      return r;
    });
    if (!updated) throw new Error('Receipt not found');
    return updated;
  }

  async listItems(receiptId: string): Promise<readonly ReceiptItem[]> {
    return this.items.filter((i) => i.receiptId === receiptId);
  }

  async updateItemsSelectionAndEdits(
    receiptId: string,
    items: readonly ReceiptItem[],
  ): Promise<void> {
    const byId = new Map(items.map((item) => [item.id, item]));
    this.items = this.items.map((existing) =>
      existing.receiptId === receiptId ? (byId.get(existing.id) ?? existing) : existing,
    );
  }

  async delete(receiptId: string, householdId: string): Promise<void> {
    this.receipts = this.receipts.filter(
      (r) => !(r.id === receiptId && r.householdId === householdId),
    );
    this.items = this.items.filter((i) => i.receiptId !== receiptId);
  }
}

export class InMemoryReceiptStorage implements ReceiptStoragePort {
  public storedPaths = new Set<string>();

  async uploadPrivateImage(input: UploadReceiptImageInput): Promise<string> {
    const path = `${input.householdId}/${input.receiptKey}.jpg`;
    this.storedPaths.add(path);
    return path;
  }

  async createSignedViewUrl(storagePath: string, expiresInSeconds: number): Promise<string> {
    const primaryPath = splitReceiptStoragePaths(storagePath)[0] ?? storagePath;
    return `https://signed.example.local/${primaryPath}?ttl=${expiresInSeconds}`;
  }

  async deleteImage(storagePath: string): Promise<void> {
    for (const path of splitReceiptStoragePaths(storagePath)) {
      this.storedPaths.delete(path);
    }
  }
}

export class FakeReceiptParser implements ReceiptParserPort {
  public shouldFail = false;

  constructor(private readonly receiptRepo: InMemoryReceiptRepository) {}

  async processUploadedReceipt(
    receiptId: string,
    householdId: string,
  ): Promise<ProcessReceiptResult> {
    if (this.shouldFail) {
      throw new Error('OCR_UNREADABLE_RECEIPT');
    }

    const receipt = await this.receiptRepo.findById(receiptId, householdId);
    if (!receipt) {
      throw new Error('RECEIPT_NOT_FOUND');
    }

    this.receiptRepo.receipts = this.receiptRepo.receipts.map((r) =>
      r.id === receiptId
        ? {
            ...r,
            status: 'needs_review',
            merchant: 'Supermercado Central',
            purchaseDate: '2026-12-10',
          }
        : r,
    );

    this.receiptRepo.items.push(
      {
        id: nextId('ri'),
        receiptId,
        rawLine: 'LECHE ENTERA 1L',
        detectedName: 'Leche entera',
        quantity: 1,
        unit: 'L',
        price: 1500,
        confidence: 0.92,
        needsReview: false,
        isSelected: true,
        confirmedName: 'Leche entera',
        confirmedQuantity: 1,
        confirmedUnit: 'L',
        confirmedLocation: 'fridge',
        createdAt: '2026-12-10T10:00:00.000Z',
      },
      {
        id: nextId('ri'),
        receiptId,
        rawLine: 'ARROZ LARGO 1KG',
        detectedName: 'Arroz largo fino',
        quantity: 1,
        unit: 'kg',
        price: 2100,
        confidence: 0.55,
        needsReview: true,
        isSelected: true,
        confirmedName: 'Arroz largo fino',
        confirmedQuantity: 1,
        confirmedUnit: 'kg',
        confirmedLocation: 'pantry',
        createdAt: '2026-12-10T10:00:00.000Z',
      },
    );

    return { receiptId, status: 'needs_review', itemCount: 2 };
  }
}

export class FakeAccountDataPort implements AccountDataPort {
  public deletedHouseholds: string[] = [];

  async deleteOwnedHouseholdData(_userId: string, householdId: string): Promise<void> {
    this.deletedHouseholds.push(householdId);
  }
}

export class InMemoryReminderPreferencesRepository implements ReminderPreferencesRepository {
  public byHousehold = new Map<string, ReminderPreferences>();

  async getPreferences(householdId: string): Promise<ReminderPreferences> {
    return this.byHousehold.get(householdId) ?? DEFAULT_REMINDER_PREFERENCES;
  }

  async savePreferences(
    householdId: string,
    preferences: ReminderPreferences,
  ): Promise<ReminderPreferences> {
    const validated = validateReminderPreferences(preferences);
    this.byHousehold.set(householdId, validated);
    return validated;
  }
}

export class FakeNotificationScheduler implements NotificationSchedulerPort {
  public permissionStatus: NotificationPermissionStatus = 'granted';
  public scheduledByHousehold = new Map<string, readonly DailyExpirationDigest[]>();
  public sentPreviews: Array<{ householdId: string; digest: DailyExpirationDigest }> = [];

  async getPermissionStatus(): Promise<NotificationPermissionStatus> {
    return this.permissionStatus;
  }

  async requestPermission(): Promise<NotificationPermissionStatus> {
    if (this.permissionStatus === 'undetermined') {
      this.permissionStatus = 'granted';
    }
    return this.permissionStatus;
  }

  async replaceScheduledDigests(
    householdId: string,
    digests: readonly DailyExpirationDigest[],
  ): Promise<number> {
    this.scheduledByHousehold.set(householdId, digests);
    return digests.length;
  }

  async cancelAllForHousehold(householdId: string): Promise<void> {
    this.scheduledByHousehold.delete(householdId);
  }

  async sendImmediatePreview(householdId: string, digest: DailyExpirationDigest): Promise<void> {
    this.sentPreviews.push({ householdId, digest });
  }
}

export class InMemoryEssentialItemsRepository implements EssentialItemsRepository {
  public rules: EssentialProductRule[] = [];

  async listByHousehold(householdId: string): Promise<readonly EssentialProductRule[]> {
    return this.rules.filter((r) => r.householdId === householdId);
  }

  async isEssential(householdId: string, normalizedName: string): Promise<boolean> {
    return this.rules.some(
      (r) => r.householdId === householdId && r.normalizedName === normalizedName,
    );
  }

  async markEssential(
    householdId: string,
    name: string,
    normalizedName: string,
    preferredUnit: MeasurementUnit | null,
  ): Promise<EssentialProductRule> {
    const existing = this.rules.find(
      (r) => r.householdId === householdId && r.normalizedName === normalizedName,
    );
    if (existing) {
      return existing;
    }
    const created: EssentialProductRule = {
      id: nextId('ess'),
      householdId,
      name,
      normalizedName,
      preferredUnit,
      createdAt: '2026-12-11T10:00:00.000Z',
    };
    this.rules.push(created);
    return created;
  }

  async unmarkEssential(householdId: string, normalizedName: string): Promise<void> {
    this.rules = this.rules.filter(
      (r) => !(r.householdId === householdId && r.normalizedName === normalizedName),
    );
  }
}
