import {
  normalizeProductName,
  suggestCommonProducts,
} from '../../../src/domain/constants/commonProducts';
import { inferLikelyStorageLocation } from '../../../src/domain/entities/Receipt';

describe('Common Argentine products and receipt location inference', () => {
  it('should_normalize_accents_casing_and_extra_whitespace', () => {
    // Arrange & Act & Assert
    expect(normalizeProductName('  Jamón   Cocido ')).toBe('jamon cocido');
    expect(normalizeProductName('Puré de Tomate')).toBe('pure de tomate');
  });

  it('should_suggest_matching_argentine_staples_with_default_unit_and_location', () => {
    // Arrange & Act
    const matches = suggestCommonProducts('lec');

    // Assert
    expect(matches.length).toBeGreaterThanOrEqual(2);
    const milk = matches.find((m) => m.name === 'Leche entera');
    expect(milk).toBeDefined();
    expect(milk?.defaultUnit).toBe('L');
    expect(milk?.defaultLocation).toBe('fridge');
  });

  it('should_infer_likely_storage_location_from_ticket_line_text', () => {
    // Arrange & Act & Assert
    expect(inferLikelyStorageLocation('LECHE DESC 1L')).toBe('fridge');
    expect(inferLikelyStorageLocation('HAMBURGUESAS CONGELADAS X4')).toBe('freezer');
    expect(inferLikelyStorageLocation('BOLSA ECOLOGICA')).toBe('other');
    expect(inferLikelyStorageLocation('FIDEOS TALLARIN 500G')).toBe('pantry');
  });
});
