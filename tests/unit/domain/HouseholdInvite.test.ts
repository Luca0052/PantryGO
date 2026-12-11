import {
  formatInviteCodeForDisplay,
  generateInviteCode,
  isInviteActive,
  normalizeInviteCode,
} from '../../../src/domain/entities/Household';
import { ValidationError } from '../../../src/domain/errors/AppError';

describe('Household invite code domain rules', () => {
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

  it('should_check_invite_expiration_and_revocation_state', () => {
    // Arrange
    const baseInvite = {
      id: 'inv-1',
      householdId: 'hh-1',
      code: 'CASA2026',
      createdBy: 'user-1',
      expiresAt: '2026-12-15T10:00:00.000Z',
      revokedAt: null,
      createdAt: '2026-12-13T10:00:00.000Z',
    };

    // Act & Assert
    expect(isInviteActive(baseInvite, '2026-12-14T10:00:00.000Z')).toBe(true);
    expect(isInviteActive(baseInvite, '2026-12-16T10:00:00.000Z')).toBe(false);
    expect(
      isInviteActive(
        { ...baseInvite, revokedAt: '2026-12-13T12:00:00.000Z' },
        '2026-12-14T10:00:00.000Z',
      ),
    ).toBe(false);
  });
});
