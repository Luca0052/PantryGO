import { AuthError, SupabaseClient, User } from '@supabase/supabase-js';
import { UserSession } from '../../domain/entities/User';
import {
  ConflictError,
  InfrastructureError,
  UnauthorizedError,
  ValidationError,
} from '../../domain/errors/AppError';
import {
  AuthCredentials,
  AuthPort,
  SignUpInput,
  SignUpOutcome,
} from '../../domain/ports/AuthPort';
import { parseRecoveryLink } from './recoveryLink';

export interface AuthRedirectUrls {
  readonly passwordReset: string;
  readonly emailConfirmation: string;
}

const RECOVERY_LINK_INVALID_MESSAGE =
  'El enlace venció o no es válido. Pedí uno nuevo desde "Olvidé mi contraseña".';
const RECOVERY_LINK_EXPIRED_MESSAGE =
  'Este enlace de recuperación ya fue usado o venció. Pedí uno nuevo desde "Olvidé mi contraseña".';
const RATE_LIMITED_MESSAGE =
  'Pediste muchos correos seguidos. Esperá unos minutos e intentá de nuevo.';

function readMetadataString(user: User, key: string): string | null {
  const value: unknown = user.user_metadata?.[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function mapUserToSession(user: User): UserSession {
  return {
    userId: user.id,
    email: user.email ?? '',
    displayName: readMetadataString(user, 'display_name'),
    pendingHouseholdName: readMetadataString(user, 'household_name'),
    pendingInviteCode: readMetadataString(user, 'invite_code'),
  };
}

function isRateLimited(error: AuthError): boolean {
  return (
    error.status === 429 ||
    error.code === 'over_email_send_rate_limit' ||
    error.code === 'over_request_rate_limit'
  );
}

export class SupabaseAuthAdapter implements AuthPort {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly redirectUrls: AuthRedirectUrls,
  ) {}

  async getCurrentSession(): Promise<UserSession | null> {
    const { data, error } = await this.supabase.auth.getSession();
    if (error) {
      throw new InfrastructureError('Error al verificar la sesión actual.', 'AUTH_SESSION_ERROR', error);
    }
    return data.session?.user ? mapUserToSession(data.session.user) : null;
  }

  async signUp(input: SignUpInput): Promise<SignUpOutcome> {
    const { data, error } = await this.supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        emailRedirectTo: this.redirectUrls.emailConfirmation,
        data: {
          display_name: input.displayName,
          household_name: input.householdName,
          ...(input.inviteCode ? { invite_code: input.inviteCode } : {}),
        },
      },
    });

    if (error) {
      throw this.mapSignUpError(error);
    }
    if (!data.user) {
      throw new InfrastructureError('No se recibió el usuario creado.', 'AUTH_MISSING_USER');
    }

    // With email confirmation enabled, Supabase hides existing accounts by returning a user
    // without identities instead of an error.
    if (data.user.identities && data.user.identities.length === 0) {
      throw new ConflictError(
        'Ya existe una cuenta registrada con este correo.',
        'EMAIL_ALREADY_EXISTS',
      );
    }

    if (data.session) {
      return { status: 'signed_in', session: mapUserToSession(data.session.user) };
    }
    return { status: 'confirmation_required', email: input.email };
  }

  async signIn(credentials: AuthCredentials): Promise<UserSession> {
    const { data, error } = await this.supabase.auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    });

    if (error) {
      if (error.code === 'email_not_confirmed') {
        throw new UnauthorizedError(
          'Todavía no confirmaste tu correo. Revisá tu bandeja de entrada.',
          'EMAIL_NOT_CONFIRMED',
        );
      }
      if (error.status === 400 || error.message.toLowerCase().includes('invalid')) {
        throw new UnauthorizedError('Correo o contraseña incorrectos.', 'INVALID_CREDENTIALS');
      }
      throw new InfrastructureError('No pudimos iniciar sesión.', 'AUTH_SIGNIN_ERROR', error);
    }

    if (!data.user) {
      throw new UnauthorizedError('Correo o contraseña incorrectos.', 'INVALID_CREDENTIALS');
    }

    return mapUserToSession(data.user);
  }

  async signOut(): Promise<void> {
    const { error } = await this.supabase.auth.signOut();
    if (error) {
      throw new InfrastructureError('No pudimos cerrar la sesión.', 'AUTH_SIGNOUT_ERROR', error);
    }
  }

  async requestPasswordReset(email: string): Promise<void> {
    const { error } = await this.supabase.auth.resetPasswordForEmail(email, {
      redirectTo: this.redirectUrls.passwordReset,
    });
    if (error) {
      if (isRateLimited(error)) {
        throw new InfrastructureError(RATE_LIMITED_MESSAGE, 'AUTH_RATE_LIMITED', error);
      }
      throw new InfrastructureError(
        'No pudimos enviar el correo de recuperación.',
        'AUTH_PASSWORD_RESET_ERROR',
        error,
      );
    }
  }

  async startPasswordRecovery(recoveryUrl: string): Promise<void> {
    const parsed = parseRecoveryLink(recoveryUrl);
    if (parsed.kind === 'invalid') {
      throw new ValidationError(
        parsed.reason === 'expired' ? RECOVERY_LINK_EXPIRED_MESSAGE : RECOVERY_LINK_INVALID_MESSAGE,
        'RECOVERY_LINK_INVALID',
        { reason: parsed.reason },
      );
    }

    if (parsed.kind === 'tokens') {
      const { error } = await this.supabase.auth.setSession({
        access_token: parsed.accessToken,
        refresh_token: parsed.refreshToken,
      });
      if (error) {
        throw new ValidationError(RECOVERY_LINK_INVALID_MESSAGE, 'RECOVERY_LINK_INVALID');
      }
      return;
    }

    if (parsed.kind === 'pkce') {
      const { error } = await this.supabase.auth.exchangeCodeForSession(parsed.code);
      if (error) {
        throw new ValidationError(RECOVERY_LINK_INVALID_MESSAGE, 'RECOVERY_LINK_INVALID');
      }
      return;
    }

    const { error } = await this.supabase.auth.verifyOtp({
      token_hash: parsed.tokenHash,
      type: 'recovery',
    });
    if (error) {
      throw new ValidationError(RECOVERY_LINK_INVALID_MESSAGE, 'RECOVERY_LINK_INVALID');
    }
  }

  async updatePassword(newPassword: string): Promise<void> {
    const { error } = await this.supabase.auth.updateUser({ password: newPassword });
    if (!error) {
      return;
    }

    if (error.code === 'same_password') {
      throw new ValidationError(
        'La nueva contraseña tiene que ser distinta a la anterior.',
        'SAME_PASSWORD',
      );
    }
    if (error.code === 'weak_password') {
      throw new ValidationError(
        'La contraseña es demasiado débil. Probá con una más larga o más variada.',
        'WEAK_PASSWORD',
      );
    }
    if (error.status === 401 || error.code === 'session_not_found') {
      throw new UnauthorizedError(
        'La sesión de recuperación venció. Pedí un nuevo enlace.',
        'RECOVERY_SESSION_EXPIRED',
      );
    }
    throw new InfrastructureError(
      'No pudimos actualizar tu contraseña.',
      'AUTH_UPDATE_PASSWORD_ERROR',
      error,
    );
  }

  async clearPendingOnboardingMetadata(): Promise<void> {
    await this.supabase.auth.updateUser({
      data: {
        invite_code: null,
        household_name: null,
      },
    });
  }

  private mapSignUpError(error: AuthError): Error {
    if (error.code === 'user_already_exists' || error.message.toLowerCase().includes('already registered')) {
      return new ConflictError('Ya existe una cuenta registrada con este correo.', 'EMAIL_ALREADY_EXISTS');
    }
    if (error.code === 'weak_password') {
      return new ValidationError(
        'La contraseña es demasiado débil. Probá con una más larga o más variada.',
        'WEAK_PASSWORD',
      );
    }
    if (isRateLimited(error)) {
      return new InfrastructureError(RATE_LIMITED_MESSAGE, 'AUTH_RATE_LIMITED', error);
    }
    return new InfrastructureError('No pudimos crear tu cuenta.', 'AUTH_SIGNUP_ERROR', error);
  }
}
