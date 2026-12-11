import { resolveInitialHouseholdName } from '../../../domain/entities/Household';
import { ValidationError } from '../../../domain/errors/AppError';
import { AuthPort } from '../../../domain/ports/AuthPort';
import { HouseholdRepository } from '../../../domain/ports/HouseholdRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { AuthHouseholdResult } from './SignUpAndCreateHouseholdUseCase';

export interface SignInInput {
  readonly email: string;
  readonly password: string;
}

export class SignInUseCase {
  constructor(
    private readonly authPort: AuthPort,
    private readonly householdRepository: HouseholdRepository,
    private readonly logger: LoggerPort,
  ) {}

  async execute(input: SignInInput): Promise<AuthHouseholdResult> {
    const email = input.email.trim().toLowerCase();
    if (!email || !input.password) {
      throw new ValidationError('Ingresá tu correo y contraseña.', 'MISSING_CREDENTIALS');
    }

    const session = await this.authPort.signIn({ email, password: input.password });
    let household = await this.householdRepository.getPrimaryHouseholdForUser(session.userId);

    if (!household) {
      household = await this.householdRepository.createHouseholdWithOwner(
        resolveInitialHouseholdName(session.pendingHouseholdName),
        session.userId,
      );
    }

    this.logger.info('User signed in', {
      action: 'sign_in',
      entity: 'household',
      entityId: household.id,
    });

    return { session, household };
  }
}
