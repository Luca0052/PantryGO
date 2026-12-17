import {
  DEFAULT_HOUSEHOLD_NAME,
  HouseholdRole,
  InviteAccessDuration,
} from '../../../domain/constants/pantryConstants';
import {
  computeInviteExpirationIso,
  generateInviteCode,
  Household,
  HouseholdInvite,
  HouseholdMemberSummary,
  isInviteActive,
  normalizeInviteCode,
  validateInviteAccessDuration,
} from '../../../domain/entities/Household';
import { ForbiddenError, ValidationError } from '../../../domain/errors/AppError';
import {
  ActiveHouseholdPreferencePort,
  HouseholdRepository,
} from '../../../domain/ports/HouseholdRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface HouseholdSharingOverview {
  readonly currentUserId: string;
  readonly currentUserRole: HouseholdRole;
  readonly members: readonly HouseholdMemberSummary[];
  readonly activeInvite: HouseholdInvite | null;
  readonly userHouseholds: readonly Household[];
}

export class ManageHouseholdSharingUseCase {
  constructor(
    private readonly householdRepository: HouseholdRepository,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
    private readonly preferencePort?: ActiveHouseholdPreferencePort,
  ) {}

  async getSharingOverview(householdId: string): Promise<HouseholdSharingOverview> {
    const { session, membership } = await this.guard.requireMembership(householdId);

    const [members, userHouseholds, rawInvite] = await Promise.all([
      this.householdRepository.listMembers(householdId),
      this.householdRepository.listHouseholdsForUser(session.userId),
      membership.role === 'owner'
        ? this.householdRepository.getActiveInvite(householdId)
        : Promise.resolve(null),
    ]);

    const nowIso = new Date().toISOString();
    const activeInvite = rawInvite && isInviteActive(rawInvite, nowIso) ? rawInvite : null;

    return {
      currentUserId: session.userId,
      currentUserRole: membership.role,
      members,
      activeInvite,
      userHouseholds,
    };
  }

  async generateInvite(
    householdId: string,
    duration: InviteAccessDuration = 'unlimited',
  ): Promise<HouseholdInvite> {
    const validatedDuration = validateInviteAccessDuration(duration);
    const { session, membership } = await this.guard.requireMembership(householdId);
    if (membership.role !== 'owner') {
      throw new ForbiddenError(
        'Solo la cuenta propietaria del hogar puede generar códigos de invitación.',
        'INVITE_OWNER_ONLY',
      );
    }

    const existing = await this.householdRepository.getActiveInvite(householdId);
    if (existing && isInviteActive(existing, new Date().toISOString())) {
      await this.householdRepository.revokeInvite(householdId, existing.id);
    }

    const code = generateInviteCode();
    const expiresAtIso = computeInviteExpirationIso(validatedDuration);

    const created = await this.householdRepository.createInvite(
      householdId,
      session.userId,
      code,
      expiresAtIso,
      validatedDuration,
    );

    this.logger.info('Created household invite code', {
      action: 'create_household_invite',
      entity: 'household',
      entityId: householdId,
      duration: validatedDuration,
    });

    return created;
  }

  async revokeInvite(householdId: string, inviteId: string): Promise<void> {
    const { membership } = await this.guard.requireMembership(householdId);
    if (membership.role !== 'owner') {
      throw new ForbiddenError(
        'Solo la cuenta propietaria del hogar puede revocar códigos de invitación.',
        'INVITE_OWNER_ONLY',
      );
    }

    await this.householdRepository.revokeInvite(householdId, inviteId);
    this.logger.info('Revoked household invite code', {
      action: 'revoke_household_invite',
      entity: 'household',
      entityId: householdId,
    });
  }

  async joinByInviteCode(rawCode: string): Promise<Household> {
    const session = await this.guard.requireSession();
    const normalizedCode = normalizeInviteCode(rawCode);

    const joinedHousehold = await this.householdRepository.redeemInviteCode(
      normalizedCode,
      session.userId,
    );

    await this.preferencePort?.setPreferredHouseholdId(session.userId, joinedHousehold.id);

    this.logger.info('User joined shared household via invite code', {
      action: 'join_household_by_invite',
      entity: 'household',
      entityId: joinedHousehold.id,
    });

    return joinedHousehold;
  }

  async removeMember(householdId: string, targetUserId: string): Promise<void> {
    const { session, membership } = await this.guard.requireMembership(householdId);
    if (membership.role !== 'owner') {
      throw new ForbiddenError(
        'Solo la cuenta propietaria puede quitar miembros del hogar.',
        'REMOVE_MEMBER_OWNER_ONLY',
      );
    }
    if (targetUserId === session.userId) {
      throw new ValidationError(
        'No podés quitarte a vos mismo como propietario.',
        'CANNOT_REMOVE_SELF_OWNER',
      );
    }

    await this.householdRepository.removeMember(householdId, targetUserId);
    this.logger.info('Removed member from household', {
      action: 'remove_household_member',
      entity: 'household',
      entityId: householdId,
    });
  }

  async leaveHousehold(householdId: string): Promise<Household> {
    const { session, membership } = await this.guard.requireMembership(householdId);
    if (membership.role === 'owner') {
      throw new ValidationError(
        'Como propietario no podés salir de tu propio hogar; si querés cerrarlo, podés eliminar sus datos.',
        'OWNER_CANNOT_LEAVE_HOUSEHOLD',
      );
    }

    await this.householdRepository.removeMember(householdId, session.userId);

    const remaining = await this.householdRepository.listHouseholdsForUser(session.userId);
    const nextHousehold =
      remaining[0] ??
      (await this.householdRepository.createHouseholdWithOwner(
        DEFAULT_HOUSEHOLD_NAME,
        session.userId,
      ));

    await this.preferencePort?.setPreferredHouseholdId(session.userId, nextHousehold.id);

    this.logger.info('Member left shared household', {
      action: 'leave_household',
      entity: 'household',
      entityId: householdId,
    });

    return nextHousehold;
  }
}
