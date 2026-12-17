import { UserSession } from '../entities/User';

export interface AuthCredentials {
  readonly email: string;
  readonly password: string;
}

export interface SignUpInput extends AuthCredentials {
  readonly displayName: string | null;
  readonly householdName: string;
  readonly inviteCode?: string | null;
}

export type SignUpOutcome =
  | { readonly status: 'signed_in'; readonly session: UserSession }
  | { readonly status: 'confirmation_required'; readonly email: string };

export interface AuthPort {
  getCurrentSession(): Promise<UserSession | null>;
  signUp(input: SignUpInput): Promise<SignUpOutcome>;
  signIn(credentials: AuthCredentials): Promise<UserSession>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  startPasswordRecovery(recoveryUrl: string): Promise<void>;
  updatePassword(newPassword: string): Promise<void>;
  clearPendingOnboardingMetadata?(): Promise<void>;
}
