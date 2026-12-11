import { Household, validateHouseholdName } from '../../../domain/entities/Household';
import { UserSession } from '../../../domain/entities/User';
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

const DEFAULT_MIN_PASSWORD_LENGTH = 8;

export class SignUpAndCreateHouseholdUseCase {
  constructor(
    private readonly authPort: AuthPort,
    private readonly householdRepository: HouseholdRepository,
    private readonly logger: LoggerPort,
  ) {}

  async execute(input: SignUpAndCreateHouseholdInput): Promise<AuthHouseholdResult> {
    const trimmedEmail = input.email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      throw new ValidationError('Ingresá un correo electrónico válido.', 'INVALID_EMAIL');
    }
    if (input.password.length < DEFAULT_MIN_PASSWORD_LENGTH) {
      throw new ValidationError(
        `La contraseña debe tener al menos ${DEFAULT_MIN_PASSWORD_LENGTH} caracteres.`,
        'WEAK_PASSWORD',
      );
    }

    const validatedHouseholdName = validateHouseholdName(input.householdName);
    const trimmedDisplayName = input.displayName?.trim() ?? null;

    const session = await this.authPort.signUp({
      email: trimmedEmail,
      password: input.password,
      displayName: trimmedDisplayName && trimmedDisplayName.length > 0 ? trimmedDisplayName : null,
    });

    const household = await this.householdRepository.createHouseholdWithOwner(
      validatedHouseholdName,
      session.userId,
    );

    this.logger.info('User registered and initial household created', {
      action: 'sign_up_and_create_household',
      entity: 'household',
      entityId: household.id,
    });

    return { session, household };
  }
}
