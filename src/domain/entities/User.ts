export interface UserSession {
  readonly userId: string;
  readonly email: string;
  readonly displayName: string | null;
}

export interface UserProfile {
  readonly id: string;
  readonly displayName: string | null;
  readonly locale: string;
  readonly createdAt: string;
}
