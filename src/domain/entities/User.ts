import { MIN_PASSWORD_LENGTH } from '../constants/pantryConstants';
import { ValidationError } from '../errors/AppError';

export interface UserSession {
  readonly userId: string;
  readonly email: string;
  readonly displayName: string | null;
  /**
   * Household name chosen at signup. It is kept in the account metadata so it can be used
   * when the household is created on the first sign-in (email confirmation flow).
   */
  readonly pendingHouseholdName?: string | null;
  /**
   * Optional invite code entered at signup so it can be redeemed automatically upon first sign-in.
   */
  readonly pendingInviteCode?: string | null;
}

export interface UserProfile {
  readonly id: string;
  readonly displayName: string | null;
  readonly locale: string;
  readonly createdAt: string;
}

export function validateNewPassword(password: string): string {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new ValidationError(
      `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      'WEAK_PASSWORD',
    );
  }
  return password;
}

export function isPlausibleEmail(email: string): boolean {
  return email.includes('@') && email.trim().length > 2;
}
