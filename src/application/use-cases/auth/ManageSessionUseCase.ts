import { Household } from '../../../domain/entities/Household';
import { isPlausibleEmail, UserSession } from '../../../domain/entities/User';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../domain/errors/AppError';
import { AccountDataPort } from '../../../domain/ports/AccountDataPort';
import { AuthPort } from '../../../domain/ports/AuthPort';
import {
  ActiveHouseholdPreferencePort,
  HouseholdRepository,
} from '../../../domain/ports/HouseholdRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';
import { resolveActiveHouseholdForSession } from '../../services/HouseholdResolver';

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
    private readonly preferencePort?: ActiveHouseholdPreferencePort,
  ) {}

  async getCurrentContext(): Promise<CurrentSessionContext | null> {
    const session = await this.authPort.getCurrentSession();
    if (!session) {
      return null;
    }

    const household = await resolveActiveHouseholdForSession(
      session,
      this.householdRepository,
      this.logger,
      this.preferencePort,
    );

    return { session, household };
  }

  async listMyHouseholds(): Promise<readonly Household[]> {
    const session = await this.guard.requireSession();
    return this.householdRepository.listHouseholdsForUser(session.userId);
  }

  async switchActiveHousehold(householdId: string): Promise<Household> {
    const { session } = await this.guard.requireMembership(householdId);
    const households = await this.householdRepository.listHouseholdsForUser(session.userId);
    const target = households.find((h) => h.id === householdId);
    if (!target) {
      throw new NotFoundError('No encontramos el hogar seleccionado.', 'HOUSEHOLD_NOT_FOUND');
    }

    await this.preferencePort?.setPreferredHouseholdId(session.userId, target.id);
    this.logger.info('Switched active household', {
      action: 'switch_active_household',
      entity: 'household',
      entityId: target.id,
    });
    return target;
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
