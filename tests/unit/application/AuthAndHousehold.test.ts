import { HouseholdAccessGuard } from '../../../src/application/services/HouseholdAccessGuard';
import { ManageSessionUseCase } from '../../../src/application/use-cases/auth/ManageSessionUseCase';
import { SignInUseCase } from '../../../src/application/use-cases/auth/SignInUseCase';
import { SignUpAndCreateHouseholdUseCase } from '../../../src/application/use-cases/auth/SignUpAndCreateHouseholdUseCase';
import { ForbiddenError, ValidationError } from '../../../src/domain/errors/AppError';
import {
  FakeAccountDataPort,
  FakeAuthPort,
  FakeLogger,
  InMemoryHouseholdRepository,
} from '../../helpers/inMemoryAdapters';

describe('Auth and Household use cases', () => {
  it('should_create_user_and_initial_owner_household_on_signup', async () => {
    // Arrange
    const authPort = new FakeAuthPort();
    const householdRepo = new InMemoryHouseholdRepository();
    const logger = new FakeLogger();
    const useCase = new SignUpAndCreateHouseholdUseCase(authPort, householdRepo, logger);

    // Act
    const result = await useCase.execute({
      email: 'Sofia@Ejemplo.com ',
      password: 'PasswordSegura123',
      displayName: 'Sofía',
      householdName: 'Casa Palermo',
    });

    // Assert
    if (result.status !== 'signed_in') {
      throw new Error('Expected signed_in status');
    }
    expect(result.session.email).toBe('sofia@ejemplo.com');
    expect(result.household.name).toBe('Casa Palermo');
    const membership = await householdRepo.getMembership(result.household.id, result.session.userId);
    expect(membership?.role).toBe('owner');
  });

  it('should_reject_weak_password_on_signup', async () => {
    // Arrange
    const useCase = new SignUpAndCreateHouseholdUseCase(
      new FakeAuthPort(),
      new InMemoryHouseholdRepository(),
      new FakeLogger(),
    );

    // Act & Assert
    await expect(
      useCase.execute({
        email: 'a@b.com',
        password: '123',
        displayName: null,
        householdName: 'Mi hogar',
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('should_create_fallback_household_when_signing_in_without_existing_household', async () => {
    // Arrange
    const authPort = new FakeAuthPort();
    const householdRepo = new InMemoryHouseholdRepository();
    const useCase = new SignInUseCase(authPort, householdRepo, new FakeLogger());

    // Act
    const result = await useCase.execute({
      email: 'juan@ejemplo.com',
      password: 'Password123',
    });

    // Assert
    expect(result.household.name).toBe('Mi hogar');
    expect(result.household.createdBy).toBe(result.session.userId);
  });

  it('should_forbid_non_owner_member_from_deleting_household_data', async () => {
    // Arrange
    const authPort = new FakeAuthPort();
    authPort.currentSession = { userId: 'user-member', email: 'm@e.com', displayName: null };
    const householdRepo = new InMemoryHouseholdRepository();
    householdRepo.seedMembership('hh-1', 'user-member', 'member');
    const accountDataPort = new FakeAccountDataPort();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);
    const manageSession = new ManageSessionUseCase(
      authPort,
      householdRepo,
      accountDataPort,
      guard,
      new FakeLogger(),
    );

    // Act & Assert
    await expect(manageSession.deleteMyHouseholdData('hh-1')).rejects.toThrow(ForbiddenError);
    expect(accountDataPort.deletedHouseholds).toHaveLength(0);
  });

  it('should_delete_household_data_and_sign_out_when_owner_requests_deletion', async () => {
    // Arrange
    const authPort = new FakeAuthPort();
    authPort.currentSession = { userId: 'user-owner', email: 'o@e.com', displayName: null };
    const householdRepo = new InMemoryHouseholdRepository();
    householdRepo.seedMembership('hh-1', 'user-owner', 'owner');
    const accountDataPort = new FakeAccountDataPort();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);
    const manageSession = new ManageSessionUseCase(
      authPort,
      householdRepo,
      accountDataPort,
      guard,
      new FakeLogger(),
    );

    // Act
    await manageSession.deleteMyHouseholdData('hh-1');

    // Assert
    expect(accountDataPort.deletedHouseholds).toEqual(['hh-1']);
    expect(authPort.currentSession).toBeNull();
  });
});
