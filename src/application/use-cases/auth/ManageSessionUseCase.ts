import { Household, resolveInitialHouseholdName } from '../../../domain/entities/Household';
import { isPlausibleEmail, UserSession } from '../../../domain/entities/User';
import { ForbiddenError, ValidationError } from '../../../domain/errors/AppError';
import { AccountDataPort } from '../../../domain/ports/AccountDataPort';
import { AuthPort } from '../../../domain/ports/AuthPort';
import { HouseholdRepository } from '../../../domain/ports/HouseholdRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface CurrentSessionContext {
  readonly session: UserSession;
  readonly household: Household;
}

export class ManageSessionUseCase {
  constructor(
    private readonly authPort: AuthPort,
    private readonly householdRepository: HouseholdRepository,
    private readonly accountDataPort: AccountDataPort,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
  ) {}

  async getCurrentContext(): Promise<CurrentSessionContext | null> {
    const session = await this.authPort.getCurrentSession();
    if (!session) {
      return null;
    }

    let household = await this.householdRepository.getPrimaryHouseholdForUser(session.userId);
    if (!household) {
      household = await this.householdRepository.createHouseholdWithOwner(
        resolveInitialHouseholdName(session.pendingHouseholdName),
        session.userId,
      );
    }

    return { session, household };
  }

  async signOut(): Promise<void> {
    await this.authPort.signOut();
    this.logger.info('User signed out', { action: 'sign_out' });
  }

  async requestPasswordReset(email: string): Promise<void> {
    const trimmed = email.trim().toLowerCase();
    if (!isPlausibleEmail(trimmed)) {
      throw new ValidationError('Ingresá un correo electrónico válido.', 'INVALID_EMAIL');
    }
    await this.authPort.requestPasswordReset(trimmed);
    this.logger.info('Password reset requested', { action: 'password_reset' });
  }

  async deleteMyHouseholdData(householdId: string): Promise<void> {
    const { session, membership } = await this.guard.requireMembership(householdId);
    if (membership.role !== 'owner') {
      throw new ForbiddenError('Solo la cuenta propietaria puede eliminar los datos del hogar.');
    }

    await this.accountDataPort.deleteOwnedHouseholdData(session.userId, householdId);
    await this.authPort.signOut();

    this.logger.info('Household data deleted and user signed out', {
      action: 'delete_household_data',
      entity: 'household',
      entityId: householdId,
    });
  }
}
