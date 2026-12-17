import { DEFAULT_HOUSEHOLD_NAME } from '../../../domain/constants/pantryConstants';
import {
  Household,
  normalizeInviteCode,
  validateHouseholdName,
} from '../../../domain/entities/Household';
import {
  isPlausibleEmail,
  UserSession,
  validateNewPassword,
} from '../../../domain/entities/User';
import { ValidationError } from '../../../domain/errors/AppError';
import { AuthPort } from '../../../domain/ports/AuthPort';
import {
  ActiveHouseholdPreferencePort,
  HouseholdRepository,
} from '../../../domain/ports/HouseholdRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';

export interface SignUpAndCreateHouseholdInput {
  readonly email: string;
  readonly password: string;
  readonly displayName: string | null;
  readonly householdName: string;
  readonly inviteCode?: string | null;
}

export interface AuthHouseholdResult {
  readonly session: UserSession;
  readonly household: Household;
}

export type SignUpAndCreateHouseholdResult =
  | ({ readonly status: 'signed_in' } & AuthHouseholdResult)
  | { readonly status: 'confirmation_required'; readonly email: string };

export class SignUpAndCreateHouseholdUseCase {
  constructor(
    private readonly authPort: AuthPort,
    private readonly householdRepository: HouseholdRepository,
    private readonly logger: LoggerPort,
    private readonly preferencePort?: ActiveHouseholdPreferencePort,
  ) {}

  async execute(input: SignUpAndCreateHouseholdInput): Promise<SignUpAndCreateHouseholdResult> {
    const trimmedEmail = input.email.trim().toLowerCase();
    if (!isPlausibleEmail(trimmedEmail)) {
      throw new ValidationError('Ingresá un correo electrónico válido.', 'INVALID_EMAIL');
    }
    validateNewPassword(input.password);

    const rawInvite = input.inviteCode?.trim() ?? '';
    const normalizedInviteCode = rawInvite.length > 0 ? normalizeInviteCode(rawInvite) : null;
    const validatedHouseholdName =
      normalizedInviteCode !== null
        ? input.householdName.trim() || DEFAULT_HOUSEHOLD_NAME
        : validateHouseholdName(input.householdName);

    const trimmedDisplayName = input.displayName?.trim() ?? null;

    const outcome = await this.authPort.signUp({
      email: trimmedEmail,
      password: input.password,
      displayName: trimmedDisplayName && trimmedDisplayName.length > 0 ? trimmedDisplayName : null,
      householdName: validatedHouseholdName,
      inviteCode: normalizedInviteCode,
    });

    if (outcome.status === 'confirmation_required') {
      this.logger.info('User registered, email confirmation pending', {
        action: 'sign_up_confirmation_required',
      });
      return { status: 'confirmation_required', email: outcome.email };
    }

    const household = normalizedInviteCode
      ? await this.householdRepository.redeemInviteCode(
          normalizedInviteCode,
          outcome.session.userId,
        )
      : await this.householdRepository.createHouseholdWithOwner(
          validatedHouseholdName,
          outcome.session.userId,
        );

    await this.authPort.clearPendingOnboardingMetadata?.();
    await this.preferencePort?.setPreferredHouseholdId(outcome.session.userId, household.id);

    this.logger.info('User registered and household initialized', {
      action: normalizedInviteCode ? 'sign_up_and_join_household' : 'sign_up_and_create_household',
      entity: 'household',
      entityId: household.id,
    });

    return { status: 'signed_in', session: outcome.session, household };
  }
}
