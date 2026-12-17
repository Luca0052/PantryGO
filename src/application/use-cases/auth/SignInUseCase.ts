import { ValidationError } from '../../../domain/errors/AppError';
import { AuthPort } from '../../../domain/ports/AuthPort';
import {
  ActiveHouseholdPreferencePort,
  HouseholdRepository,
} from '../../../domain/ports/HouseholdRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { resolveActiveHouseholdForSession } from '../../services/HouseholdResolver';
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
    private readonly preferencePort?: ActiveHouseholdPreferencePort,
  ) {}

  async execute(input: SignInInput): Promise<AuthHouseholdResult> {
    const email = input.email.trim().toLowerCase();
    if (!email || !input.password) {
      throw new ValidationError('Ingresá tu correo y contraseña.', 'MISSING_CREDENTIALS');
    }

    const session = await this.authPort.signIn({ email, password: input.password });
    const household = await resolveActiveHouseholdForSession(
      session,
      this.householdRepository,
      this.logger,
      this.preferencePort,
      this.authPort,
    );

    this.logger.info('User signed in', {
      action: 'sign_in',
      entity: 'household',
      entityId: household.id,
    });

    return { session, household };
  }
}
