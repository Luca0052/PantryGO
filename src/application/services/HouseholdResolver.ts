import {
  Household,
  normalizeInviteCode,
  resolveInitialHouseholdName,
} from '../../domain/entities/Household';
import { UserSession } from '../../domain/entities/User';
import { AuthPort } from '../../domain/ports/AuthPort';
import {
  ActiveHouseholdPreferencePort,
  HouseholdRepository,
} from '../../domain/ports/HouseholdRepository';
import { LoggerPort } from '../../domain/ports/LoggerPort';

export async function resolveActiveHouseholdForSession(
  session: UserSession,
  householdRepository: HouseholdRepository,
  logger: LoggerPort,
  preferencePort?: ActiveHouseholdPreferencePort,
  authPort?: Pick<AuthPort, 'clearPendingOnboardingMetadata'>,
): Promise<Household> {
  const households = await householdRepository.listHouseholdsForUser(session.userId);

  if (households.length > 0) {
    const preferredId = await preferencePort?.getPreferredHouseholdId(session.userId);
    if (preferredId) {
      const matched = households.find((h) => h.id === preferredId);
      if (matched) {
        return matched;
      }
    }
    const fallback = households[0]!;
    await preferencePort?.setPreferredHouseholdId(session.userId, fallback.id);
    return fallback;
  }

  if (session.pendingInviteCode && session.pendingInviteCode.trim().length > 0) {
    try {
      const normalized = normalizeInviteCode(session.pendingInviteCode);
      const joined = await householdRepository.redeemInviteCode(normalized, session.userId);
      await authPort?.clearPendingOnboardingMetadata?.();
      await preferencePort?.setPreferredHouseholdId(session.userId, joined.id);
      return joined;
    } catch (error) {
      await authPort?.clearPendingOnboardingMetadata?.();
      logger.warn(
        'Pending invite code from signup could not be redeemed; falling back to default household',
        {
          action: 'redeem_pending_signup_invite_failed',
          errorMessage: error instanceof Error ? error.message : 'UNKNOWN_ERROR',
        },
      );
    }
  }

  const created = await householdRepository.createHouseholdWithOwner(
    resolveInitialHouseholdName(session.pendingHouseholdName),
    session.userId,
  );
  await authPort?.clearPendingOnboardingMetadata?.();
  await preferencePort?.setPreferredHouseholdId(session.userId, created.id);
  return created;
}
