import { HouseholdMember } from '../../domain/entities/Household';
import { UserSession } from '../../domain/entities/User';
import { ForbiddenError, UnauthorizedError } from '../../domain/errors/AppError';
import { AuthPort } from '../../domain/ports/AuthPort';
import { HouseholdRepository } from '../../domain/ports/HouseholdRepository';

export interface AuthorizedHouseholdContext {
  readonly session: UserSession;
  readonly membership: HouseholdMember;
}

export class HouseholdAccessGuard {
  constructor(
    private readonly authPort: AuthPort,
    private readonly householdRepository: HouseholdRepository,
  ) {}

  async requireSession(): Promise<UserSession> {
    const session = await this.authPort.getCurrentSession();
    if (!session) {
      throw new UnauthorizedError('Debés iniciar sesión para continuar.');
    }
    return session;
  }

  async requireMembership(householdId: string): Promise<AuthorizedHouseholdContext> {
    const session = await this.requireSession();
    const membership = await this.householdRepository.getMembership(householdId, session.userId);
    if (!membership) {
      throw new ForbiddenError(
        'No tenés permiso para acceder a este hogar.',
        'HOUSEHOLD_ACCESS_DENIED',
      );
    }
    return { session, membership };
  }
}
