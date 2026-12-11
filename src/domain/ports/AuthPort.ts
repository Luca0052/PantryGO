import { UserSession } from '../entities/User';

export interface AuthCredentials {
  readonly email: string;
  readonly password: string;
}

export interface SignUpInput extends AuthCredentials {
  readonly displayName: string | null;
}

export interface AuthPort {
  getCurrentSession(): Promise<UserSession | null>;
  signUp(input: SignUpInput): Promise<UserSession>;
  signIn(credentials: AuthCredentials): Promise<UserSession>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
}
