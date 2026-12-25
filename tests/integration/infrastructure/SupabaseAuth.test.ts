import { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  UnauthorizedError,
  ValidationError,
} from '../../../src/domain/errors/AppError';
import {
  isPasswordRecoveryDeepLink,
  parseRecoveryLink,
} from '../../../src/infrastructure/supabase/recoveryLink';
import {
  AuthRedirectUrls,
  SupabaseAuthAdapter,
} from '../../../src/infrastructure/supabase/SupabaseAuthAdapter';

const REDIRECTS: AuthRedirectUrls = {
  passwordReset: 'pantrygo://reset-password',
  emailConfirmation: 'pantrygo://login',
};

function buildAdapter(auth: Record<string, unknown>): SupabaseAuthAdapter {
  return new SupabaseAuthAdapter({ auth } as unknown as SupabaseClient, REDIRECTS);
}

describe('parseRecoveryLink', () => {
  it('should_extract_tokens_from_url_fragment', () => {
    // Arrange
    const url =
      'pantrygo://reset-password#access_token=abc.def&refresh_token=ref123&expires_in=3600&type=recovery';

    // Act
    const result = parseRecoveryLink(url);

    // Assert
    expect(result).toEqual({ kind: 'tokens', accessToken: 'abc.def', refreshToken: 'ref123' });
  });

  it('should_extract_tokens_from_query_string_and_decode_values', () => {
    // Arrange
    const url = 'http://localhost:8081/reset-password?access_token=a%2Bb&refresh_token=r1&type=recovery';

    // Act
    const result = parseRecoveryLink(url);

    // Assert
    expect(result).toEqual({ kind: 'tokens', accessToken: 'a+b', refreshToken: 'r1' });
  });

  it('should_report_expired_link_when_supabase_returns_otp_expired', () => {
    // Arrange
    const url =
      'pantrygo://reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';

    // Act
    const result = parseRecoveryLink(url);

    // Assert
    expect(result).toEqual({ kind: 'invalid', reason: 'expired' });
  });

  it('should_reject_links_without_tokens_or_with_a_different_link_type', () => {
    // Arrange & Act & Assert
    expect(parseRecoveryLink('pantrygo://reset-password')).toEqual({
      kind: 'invalid',
      reason: 'malformed',
    });
    expect(
      parseRecoveryLink('pantrygo://reset-password#access_token=a&refresh_token=b&type=signup'),
    ).toEqual({ kind: 'invalid', reason: 'malformed' });
  });

  it('should_support_pkce_code_token_hash_and_recovery_deep_link_detection', () => {
    // Arrange & Act & Assert
    expect(parseRecoveryLink('pantrygo://reset-password?code=pkce-xyz')).toEqual({
      kind: 'pkce',
      code: 'pkce-xyz',
    });
    expect(
      parseRecoveryLink('pantrygo://reset-password?token_hash=th-123&type=recovery'),
    ).toEqual({
      kind: 'token_hash',
      tokenHash: 'th-123',
    });
    expect(
      isPasswordRecoveryDeepLink('pantrygo://reset-password#access_token=a&refresh_token=b&type=recovery'),
    ).toBe(true);
    expect(
      isPasswordRecoveryDeepLink('pantrygo://reset-password#error=access_denied&error_code=otp_expired'),
    ).toBe(true);
    expect(isPasswordRecoveryDeepLink('pantrygo://login')).toBe(false);
    expect(isPasswordRecoveryDeepLink(null)).toBe(false);
  });
});

describe('SupabaseAuthAdapter', () => {
  const signedUpUser = {
    id: 'user-1',
    email: 'nico@ejemplo.com',
    identities: [{ id: 'identity-1' }],
    user_metadata: { display_name: 'Nico', household_name: 'Casa Palermo' },
  };

  it('should_return_confirmation_required_and_send_household_name_in_metadata', async () => {
    // Arrange
    const signUp = jest.fn(async () => ({
      data: { user: signedUpUser, session: null },
      error: null,
    }));
    const adapter = buildAdapter({ signUp });

    // Act
    const outcome = await adapter.signUp({
      email: 'nico@ejemplo.com',
      password: 'PasswordSegura123',
      displayName: 'Nico',
      householdName: 'Casa Palermo',
    });

    // Assert
    expect(outcome).toEqual({ status: 'confirmation_required', email: 'nico@ejemplo.com' });
    expect(signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: {
          emailRedirectTo: REDIRECTS.emailConfirmation,
          data: { display_name: 'Nico', household_name: 'Casa Palermo' },
        },
      }),
    );
  });

  it('should_return_signed_in_session_with_pending_household_name_when_confirmation_is_off', async () => {
    // Arrange
    const signUp = jest.fn(async () => ({
      data: { user: signedUpUser, session: { user: signedUpUser } },
      error: null,
    }));
    const adapter = buildAdapter({ signUp });

    // Act
    const outcome = await adapter.signUp({
      email: 'nico@ejemplo.com',
      password: 'PasswordSegura123',
      displayName: 'Nico',
      householdName: 'Casa Palermo',
    });

    // Assert
    expect(outcome.status).toBe('signed_in');
    if (outcome.status === 'signed_in') {
      expect(outcome.session.pendingHouseholdName).toBe('Casa Palermo');
    }
  });

  it('should_throw_conflict_when_supabase_hides_existing_account_with_empty_identities', async () => {
    // Arrange
    const signUp = jest.fn(async () => ({
      data: { user: { ...signedUpUser, identities: [] }, session: null },
      error: null,
    }));
    const adapter = buildAdapter({ signUp });

    // Act & Assert
    await expect(
      adapter.signUp({
        email: 'nico@ejemplo.com',
        password: 'PasswordSegura123',
        displayName: null,
        householdName: 'Mi hogar',
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('should_explain_that_email_is_not_confirmed_instead_of_wrong_credentials', async () => {
    // Arrange
    const signInWithPassword = jest.fn(async () => ({
      data: { user: null },
      error: { message: 'Email not confirmed', code: 'email_not_confirmed', status: 400 },
    }));
    const adapter = buildAdapter({ signInWithPassword });

    // Act & Assert
    await expect(
      adapter.signIn({ email: 'nico@ejemplo.com', password: 'PasswordSegura123' }),
    ).rejects.toMatchObject({ code: 'EMAIL_NOT_CONFIRMED' });
    await expect(
      adapter.signIn({ email: 'nico@ejemplo.com', password: 'PasswordSegura123' }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('should_request_password_reset_with_app_redirect_url', async () => {
    // Arrange
    const resetPasswordForEmail = jest.fn(async () => ({ data: {}, error: null }));
    const adapter = buildAdapter({ resetPasswordForEmail });

    // Act
    await adapter.requestPasswordReset('nico@ejemplo.com');

    // Assert
    expect(resetPasswordForEmail).toHaveBeenCalledWith('nico@ejemplo.com', {
      redirectTo: REDIRECTS.passwordReset,
    });
  });

  it('should_establish_recovery_session_from_link_tokens_and_reject_broken_links', async () => {
    // Arrange
    const setSession = jest.fn(async () => ({ data: {}, error: null }));
    const adapter = buildAdapter({ setSession });

    // Act
    await adapter.startPasswordRecovery(
      'pantrygo://reset-password#access_token=acc&refresh_token=ref&type=recovery',
    );

    // Assert
    expect(setSession).toHaveBeenCalledWith({ access_token: 'acc', refresh_token: 'ref' });
    await expect(adapter.startPasswordRecovery('pantrygo://reset-password')).rejects.toThrow(
      ValidationError,
    );
    expect(setSession).toHaveBeenCalledTimes(1);
  });

  it('should_map_same_password_error_to_a_clear_validation_message', async () => {
    // Arrange
    const updateUser = jest.fn(async () => ({
      data: {},
      error: { message: 'same password', code: 'same_password', status: 422 },
    }));
    const adapter = buildAdapter({ updateUser });

    // Act & Assert
    await expect(adapter.updatePassword('NuevaClave123')).rejects.toMatchObject({
      code: 'SAME_PASSWORD',
    });
  });

  it('should_support_pkce_and_token_hash_recovery_and_explain_expired_links_clearly', async () => {
    // Arrange
    const exchangeCodeForSession = jest.fn(async () => ({ data: {}, error: null }));
    const verifyOtp = jest.fn(async () => ({ data: {}, error: null }));
    const adapter = buildAdapter({ exchangeCodeForSession, verifyOtp });

    // Act
    await adapter.startPasswordRecovery('pantrygo://reset-password?code=pkce-code-1');
    await adapter.startPasswordRecovery('pantrygo://reset-password?token_hash=hash-9&type=recovery');

    // Assert
    expect(exchangeCodeForSession).toHaveBeenCalledWith('pkce-code-1');
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'hash-9', type: 'recovery' });
    await expect(
      adapter.startPasswordRecovery(
        'pantrygo://reset-password#error=access_denied&error_code=otp_expired',
      ),
    ).rejects.toThrow('Este enlace de recuperación ya fue usado o venció.');
  });
});
