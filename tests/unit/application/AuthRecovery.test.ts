import { HouseholdAccessGuard } from '../../../src/application/services/HouseholdAccessGuard';
import { ManageSessionUseCase } from '../../../src/application/use-cases/auth/ManageSessionUseCase';
import { ResetPasswordUseCase } from '../../../src/application/use-cases/auth/ResetPasswordUseCase';
import { SignInUseCase } from '../../../src/application/use-cases/auth/SignInUseCase';
import { SignUpAndCreateHouseholdUseCase } from '../../../src/application/use-cases/auth/SignUpAndCreateHouseholdUseCase';
import { ValidationError } from '../../../src/domain/errors/AppError';
import {
  FakeAccountDataPort,
  FakeAuthPort,
  FakeLogger,
  InMemoryHouseholdRepository,
} from '../../helpers/inMemoryAdapters';

describe('Signup with email confirmation and password recovery', () => {
  function setup() {
    const authPort = new FakeAuthPort();
    const householdRepo = new InMemoryHouseholdRepository();
    const logger = new FakeLogger();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);

    return {
      authPort,
      householdRepo,
      signUp: new SignUpAndCreateHouseholdUseCase(authPort, householdRepo, logger),
      signIn: new SignInUseCase(authPort, householdRepo, logger),
      manageSession: new ManageSessionUseCase(
        authPort,
        householdRepo,
        new FakeAccountDataPort(),
        guard,
        logger,
      ),
      resetPassword: new ResetPasswordUseCase(authPort, logger),
    };
  }

  it('should_not_create_household_until_first_sign_in_when_email_confirmation_is_required', async () => {
    // Arrange
    const { authPort, householdRepo, signUp, signIn } = setup();
    authPort.requireEmailConfirmation = true;

    // Act
    const signUpResult = await signUp.execute({
      email: 'Nico@Ejemplo.com',
      password: 'PasswordSegura123',
      displayName: 'Nico',
      householdName: 'Casa Palermo',
    });

    // Assert: no session and no household yet
    expect(signUpResult).toEqual({ status: 'confirmation_required', email: 'nico@ejemplo.com' });
    expect(householdRepo.households).toHaveLength(0);
    expect(authPort.currentSession).toBeNull();

    // Act: first sign-in after confirming the email
    const signInResult = await signIn.execute({
      email: 'nico@ejemplo.com',
      password: 'PasswordSegura123',
    });

    // Assert: the household uses the name chosen at signup
    expect(signInResult.household.name).toBe('Casa Palermo');
    expect(householdRepo.households).toHaveLength(1);
  });

  it('should_restore_pending_household_name_when_session_is_resumed_without_household', async () => {
    // Arrange
    const { authPort, manageSession } = setup();
    authPort.currentSession = {
      userId: 'user-9',
      email: 'u9@e.com',
      displayName: null,
      pendingHouseholdName: '  Depto Belgrano ',
    };

    // Act
    const context = await manageSession.getCurrentContext();

    // Assert
    expect(context?.household.name).toBe('Depto Belgrano');
  });

  it('should_reject_missing_or_unrecognized_recovery_link', async () => {
    // Arrange
    const { resetPassword } = setup();

    // Act & Assert
    await expect(resetPassword.beginRecovery(null)).rejects.toThrow(ValidationError);
    await expect(resetPassword.beginRecovery('pantrygo://reset-password')).rejects.toThrow(
      ValidationError,
    );
  });

  it('should_update_password_and_return_session_when_recovery_link_is_valid', async () => {
    // Arrange
    const { authPort, resetPassword } = setup();
    await resetPassword.beginRecovery(authPort.validRecoveryUrl);

    // Act
    const session = await resetPassword.complete({
      newPassword: 'NuevaClave123',
      confirmation: 'NuevaClave123',
    });

    // Assert
    expect(session.userId).toBe('user-recovering');
    expect(authPort.updatedPasswords).toEqual(['NuevaClave123']);
  });

  it('should_not_update_password_when_confirmation_differs_or_password_is_short', async () => {
    // Arrange
    const { authPort, resetPassword } = setup();
    await resetPassword.beginRecovery(authPort.validRecoveryUrl);

    // Act & Assert
    await expect(
      resetPassword.complete({ newPassword: 'NuevaClave123', confirmation: 'OtraClave123' }),
    ).rejects.toMatchObject({ code: 'PASSWORD_CONFIRMATION_MISMATCH' });
    await expect(
      resetPassword.complete({ newPassword: 'corta', confirmation: 'corta' }),
    ).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });
    expect(authPort.updatedPasswords).toHaveLength(0);
  });

  it('should_send_password_reset_email_only_for_plausible_addresses', async () => {
    // Arrange
    const { authPort, manageSession } = setup();

    // Act
    await manageSession.requestPasswordReset('  Nico@Ejemplo.com ');

    // Assert
    expect(authPort.resetRequests).toEqual(['nico@ejemplo.com']);
    await expect(manageSession.requestPasswordReset('sin-arroba')).rejects.toThrow(
      ValidationError,
    );
  });
});
