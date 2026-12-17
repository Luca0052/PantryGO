import {
  computeInviteExpirationIso,
  formatInviteCodeForDisplay,
  generateInviteCode,
  isInviteActive,
  isMembershipActive,
  normalizeInviteCode,
  validateInviteAccessDuration,
} from '../../../src/domain/entities/Household';
import { ValidationError } from '../../../src/domain/errors/AppError';

describe('Household invite code and sharing duration domain rules', () => {
  it('should_normalize_hyphens_spaces_and_lowercase_in_invite_codes', () => {
    // Arrange & Act & Assert
    expect(normalizeInviteCode('  k7m9 - p4x2 ')).toBe('K7M9P4X2');
    expect(formatInviteCodeForDisplay('k7m9p4x2')).toBe('K7M9-P4X2');
  });

  it('should_reject_short_or_special_character_invite_codes', () => {
    // Arrange & Act & Assert
    expect(() => normalizeInviteCode('ABC')).toThrow(ValidationError);
    expect(() => normalizeInviteCode('K7M9$P4X2')).toThrow(ValidationError);
  });

  it('should_generate_8_char_unambiguous_alphanumeric_codes', () => {
    // Arrange & Act
    const generated = generateInviteCode((idx) => idx - 1);

    // Assert
    expect(generated).toHaveLength(8);
    expect(/^[A-Z2-9]{8}$/.test(generated)).toBe(true);
  });

  it('should_compute_expiration_for_1_day_1_month_and_unlimited_durations', () => {
    // Arrange
    const baseMs = Date.parse('2026-12-01T00:00:00.000Z');

    // Act & Assert
    expect(validateInviteAccessDuration('1_day')).toBe('1_day');
    expect(validateInviteAccessDuration('1_month')).toBe('1_month');
    expect(validateInviteAccessDuration('unlimited')).toBe('unlimited');
    expect(() => validateInviteAccessDuration('forever')).toThrow(ValidationError);

    expect(computeInviteExpirationIso('1_day', baseMs)).toBe('2026-12-02T00:00:00.000Z');
    expect(computeInviteExpirationIso('1_month', baseMs)).toBe('2026-12-31T00:00:00.000Z');
    expect(computeInviteExpirationIso('unlimited', baseMs)).toBeNull();
  });

  it('should_check_invite_and_membership_expiration_including_unlimited_mode', () => {
    // Arrange
    const timedInvite = {
      id: 'inv-1',
      householdId: 'hh-1',
      code: 'CASA2026',
      createdBy: 'user-1',
      expiresAt: '2026-12-15T10:00:00.000Z',
      accessDuration: '1_day' as const,
      revokedAt: null,
      createdAt: '2026-12-13T10:00:00.000Z',
    };
    const unlimitedInvite = {
      ...timedInvite,
      expiresAt: null,
      accessDuration: 'unlimited' as const,
    };

    // Act & Assert
    expect(isInviteActive(timedInvite, '2026-12-14T10:00:00.000Z')).toBe(true);
    expect(isInviteActive(timedInvite, '2026-12-16T10:00:00.000Z')).toBe(false);
    expect(isInviteActive(unlimitedInvite, '2035-01-01T00:00:00.000Z')).toBe(true);
    expect(
      isInviteActive(
        { ...unlimitedInvite, revokedAt: '2026-12-13T12:00:00.000Z' },
        '2026-12-14T10:00:00.000Z',
      ),
    ).toBe(false);

    expect(isMembershipActive({ accessExpiresAt: null }, '2035-01-01T00:00:00.000Z')).toBe(true);
    expect(
      isMembershipActive(
        { accessExpiresAt: '2026-12-15T10:00:00.000Z' },
        '2026-12-14T10:00:00.000Z',
      ),
    ).toBe(true);
    expect(
      isMembershipActive(
        { accessExpiresAt: '2026-12-15T10:00:00.000Z' },
        '2026-12-15T10:00:01.000Z',
      ),
    ).toBe(false);
  });
});
