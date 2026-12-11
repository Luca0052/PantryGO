import {
  DEFAULT_HOUSEHOLD_NAME,
  HouseholdRole,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  MAX_HOUSEHOLD_NAME_LENGTH,
  MAX_INVITE_CODE_LENGTH,
  MIN_INVITE_CODE_LENGTH,
} from '../constants/pantryConstants';
import { ValidationError } from '../errors/AppError';

export interface Household {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface HouseholdMember {
  readonly id: string;
  readonly householdId: string;
  readonly userId: string;
  readonly role: HouseholdRole;
  readonly createdAt: string;
}

export interface HouseholdMemberSummary {
  readonly userId: string;
  readonly displayName: string | null;
  readonly role: HouseholdRole;
  readonly joinedAt: string;
}

export interface HouseholdInvite {
  readonly id: string;
  readonly householdId: string;
  readonly code: string;
  readonly createdBy: string;
  readonly expiresAt: string;
  readonly revokedAt: string | null;
  readonly createdAt: string;
}

export function validateHouseholdName(rawName: string): string {
  const trimmed = rawName.trim();
  if (trimmed.length === 0) {
    throw new ValidationError('El nombre del hogar es obligatorio.', 'INVALID_HOUSEHOLD_NAME');
  }
  if (trimmed.length > MAX_HOUSEHOLD_NAME_LENGTH) {
    throw new ValidationError(
      `El nombre del hogar no puede superar los ${MAX_HOUSEHOLD_NAME_LENGTH} caracteres.`,
      'HOUSEHOLD_NAME_TOO_LONG',
    );
  }
  return trimmed;
}

export function resolveInitialHouseholdName(hint: string | null | undefined): string {
  const trimmed = hint?.trim() ?? '';
  if (trimmed.length === 0 || trimmed.length > MAX_HOUSEHOLD_NAME_LENGTH) {
    return DEFAULT_HOUSEHOLD_NAME;
  }
  return trimmed;
}

export function normalizeInviteCode(rawCode: string): string {
  const cleaned = rawCode.trim().toUpperCase().replace(/[\s-]/g, '');
  if (
    cleaned.length < MIN_INVITE_CODE_LENGTH ||
    cleaned.length > MAX_INVITE_CODE_LENGTH ||
    !/^[A-Z0-9]+$/.test(cleaned)
  ) {
    throw new ValidationError(
      'Ingresá un código de invitación válido (ej. K7M9-P4X2).',
      'INVALID_INVITE_CODE',
    );
  }
  return cleaned;
}

export function formatInviteCodeForDisplay(normalizedCode: string): string {
  const clean = normalizedCode.trim().toUpperCase();
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}

export function isInviteActive(invite: HouseholdInvite, referenceIso: string): boolean {
  if (invite.revokedAt !== null) {
    return false;
  }
  return Date.parse(invite.expiresAt) > Date.parse(referenceIso);
}

export function generateInviteCode(
  randomIndex: (maxExclusive: number) => number = (max) => Math.floor(Math.random() * max),
): string {
  let code = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) {
    const idx = randomIndex(INVITE_CODE_ALPHABET.length);
    code += INVITE_CODE_ALPHABET[idx] ?? 'A';
  }
  return code;
}
