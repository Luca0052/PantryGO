import {
  Household,
  validateHouseholdName,
} from '../../../domain/entities/Household';
import {
  isPlausibleEmail,
  UserSession,
  validateNewPassword,
} from '../../../domain/entities/User';
import { ValidationError } from '../../../domain/errors/AppError';
import { AuthPort } from '../../../domain/ports/AuthPort';
import { HouseholdRepository } from '../../../domain/ports/HouseholdRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';

export interface SignUpAndCreateHouseholdInput {
  readonly email: string;
  readonly password: string;
  readonly displayName: string | null;
  readonly householdName: string;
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
  ) {}

  async execute(input: SignUpAndCreateHouseholdInput): Promise<SignUpAndCreateHouseholdResult> {
    const trimmedEmail = input.email.trim().toLowerCase();
    if (!isPlausibleEmail(trimmedEmail)) {
      throw new ValidationError('Ingresá un correo electrónico válido.', 'INVALID_EMAIL');
    }
    validateNewPassword(input.password);

    const validatedHouseholdName = validateHouseholdName(input.householdName);
    const trimmedDisplayName = input.displayName?.trim() ?? null;

    const outcome = await this.authPort.signUp({
      email: trimmedEmail,
      password: input.password,
      displayName: trimmedDisplayName && trimmedDisplayName.length > 0 ? trimmedDisplayName : null,
      householdName: validatedHouseholdName,
    });

    if (outcome.status === 'confirmation_required') {
      // No session yet: the household is created on the first sign-in, using the name stored
      // in the account metadata (see resolveInitialHouseholdName).
      this.logger.info('User registered, email confirmation pending', {
        action: 'sign_up_confirmation_required',
      });
      return { status: 'confirmation_required', email: outcome.email };
    }

    const household = await this.householdRepository.createHouseholdWithOwner(
      validatedHouseholdName,
      outcome.session.userId,
    );

    this.logger.info('User registered and initial household created', {
      action: 'sign_up_and_create_household',
      entity: 'household',
      entityId: household.id,
    });

    return { status: 'signed_in', session: outcome.session, household };
  }
}
