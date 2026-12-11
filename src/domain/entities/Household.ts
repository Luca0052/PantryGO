import {
  DEFAULT_HOUSEHOLD_NAME,
  HouseholdRole,
  MAX_HOUSEHOLD_NAME_LENGTH,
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
