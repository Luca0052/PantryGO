import { SupabaseClient, User } from '@supabase/supabase-js';
import { UserSession } from '../../domain/entities/User';
import { ConflictError, InfrastructureError, UnauthorizedError } from '../../domain/errors/AppError';
import { AuthCredentials, AuthPort, SignUpInput } from '../../domain/ports/AuthPort';

function mapUserToSession(user: User): UserSession {
  const displayName =
    typeof user.user_metadata?.display_name === 'string'
      ? user.user_metadata.display_name
      : null;

  return {
    userId: user.id,
    email: user.email ?? '',
    displayName,
  };
}

export class SupabaseAuthAdapter implements AuthPort {
  constructor(private readonly supabase: SupabaseClient) {}

  async getCurrentSession(): Promise<UserSession | null> {
    const { data, error } = await this.supabase.auth.getSession();
    if (error) {
      throw new InfrastructureError('Error al verificar la sesión actual.', 'AUTH_SESSION_ERROR', error);
    }
    return data.session?.user ? mapUserToSession(data.session.user) : null;
  }

  async signUp(input: SignUpInput): Promise<UserSession> {
    const { data, error } = await this.supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          display_name: input.displayName,
        },
      },
    });

    if (error) {
      if (error.message.toLowerCase().includes('already registered')) {
        throw new ConflictError('Ya existe una cuenta registrada con este correo.', 'EMAIL_ALREADY_EXISTS');
      }
      throw new InfrastructureError('No pudimos crear tu cuenta.', 'AUTH_SIGNUP_ERROR', error);
    }

    if (!data.user) {
      throw new InfrastructureError('No se recibió el usuario creado.', 'AUTH_MISSING_USER');
    }

    return mapUserToSession(data.user);
  }

  async signIn(credentials: AuthCredentials): Promise<UserSession> {
    const { data, error } = await this.supabase.auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    });

    if (error) {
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
    const { error } = await this.supabase.auth.resetPasswordForEmail(email);
    if (error) {
      throw new InfrastructureError(
        'No pudimos enviar el correo de recuperación.',
        'AUTH_PASSWORD_RESET_ERROR',
        error,
      );
    }
  }
}
