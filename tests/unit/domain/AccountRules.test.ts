import {
  resolveInitialHouseholdName,
} from '../../../src/domain/entities/Household';
import { isPlausibleEmail, validateNewPassword } from '../../../src/domain/entities/User';
import { ValidationError } from '../../../src/domain/errors/AppError';
import { MAX_HOUSEHOLD_NAME_LENGTH } from '../../../src/domain/constants/pantryConstants';

describe('Account domain rules', () => {
  it('should_use_default_household_name_when_hint_is_missing_blank_or_too_long', () => {
    // Arrange & Act & Assert
    expect(resolveInitialHouseholdName(null)).toBe('Mi hogar');
    expect(resolveInitialHouseholdName(undefined)).toBe('Mi hogar');
    expect(resolveInitialHouseholdName('   ')).toBe('Mi hogar');
    expect(resolveInitialHouseholdName('x'.repeat(MAX_HOUSEHOLD_NAME_LENGTH + 1))).toBe('Mi hogar');
  });

  it('should_trim_and_keep_valid_household_name_hint', () => {
    // Arrange & Act & Assert
    expect(resolveInitialHouseholdName('  Casa Palermo ')).toBe('Casa Palermo');
  });

  it('should_enforce_minimum_password_length', () => {
    // Arrange & Act & Assert
    expect(validateNewPassword('12345678')).toBe('12345678');
    expect(() => validateNewPassword('1234567')).toThrow(ValidationError);
  });

  it('should_detect_obviously_invalid_emails', () => {
    // Arrange & Act & Assert
    expect(isPlausibleEmail('a@b.com')).toBe(true);
    expect(isPlausibleEmail('sin-arroba')).toBe(false);
    expect(isPlausibleEmail('@')).toBe(false);
  });
});
