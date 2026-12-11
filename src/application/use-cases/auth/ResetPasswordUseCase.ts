import { UserSession, validateNewPassword } from '../../../domain/entities/User';
import { UnauthorizedError, ValidationError } from '../../../domain/errors/AppError';
import { AuthPort } from '../../../domain/ports/AuthPort';
import { LoggerPort } from '../../../domain/ports/LoggerPort';

export interface CompletePasswordResetInput {
  readonly newPassword: string;
  readonly confirmation: string;
}

export class ResetPasswordUseCase {
  constructor(
    private readonly authPort: AuthPort,
    private readonly logger: LoggerPort,
  ) {}

  async beginRecovery(recoveryUrl: string | null): Promise<void> {
    if (recoveryUrl === null || recoveryUrl.trim().length === 0) {
      throw new ValidationError(
        'No encontramos el enlace de recuperación. Abrilo desde el correo que te enviamos.',
        'RECOVERY_LINK_MISSING',
      );
    }
    await this.authPort.startPasswordRecovery(recoveryUrl);
  }

  async complete(input: CompletePasswordResetInput): Promise<UserSession> {
    validateNewPassword(input.newPassword);
    if (input.newPassword !== input.confirmation) {
      throw new ValidationError('Las contraseñas no coinciden.', 'PASSWORD_CONFIRMATION_MISMATCH');
    }

    await this.authPort.updatePassword(input.newPassword);

    const session = await this.authPort.getCurrentSession();
    if (!session) {
      throw new UnauthorizedError(
        'La sesión de recuperación venció. Pedí un nuevo enlace.',
        'RECOVERY_SESSION_EXPIRED',
      );
    }

    this.logger.info('Password updated through recovery link', { action: 'password_reset_completed' });
    return session;
  }
}
