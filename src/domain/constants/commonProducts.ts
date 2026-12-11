import { MeasurementUnit, StorageLocation } from './pantryConstants';

export interface CommonProductSuggestion {
  readonly name: string;
  readonly normalizedName: string;
  readonly defaultQuantity: number;
  readonly defaultUnit: MeasurementUnit;
  readonly defaultLocation: StorageLocation;
}

export function normalizeProductName(rawName: string): string {
  return rawName
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const RAW_COMMON_PRODUCTS: ReadonlyArray<
  Omit<CommonProductSuggestion, 'normalizedName'>
> = [
  { name: 'Leche entera', defaultQuantity: 1, defaultUnit: 'L', defaultLocation: 'fridge' },
  { name: 'Leche descremada', defaultQuantity: 1, defaultUnit: 'L', defaultLocation: 'fridge' },
  { name: 'Yogur firme', defaultQuantity: 1, defaultUnit: 'unidad', defaultLocation: 'fridge' },
  { name: 'Huevos', defaultQuantity: 6, defaultUnit: 'unidad', defaultLocation: 'fridge' },
  { name: 'Manteca', defaultQuantity: 200, defaultUnit: 'g', defaultLocation: 'fridge' },
  { name: 'Queso cremoso', defaultQuantity: 500, defaultUnit: 'g', defaultLocation: 'fridge' },
  { name: 'Queso rallado', defaultQuantity: 1, defaultUnit: 'paquete', defaultLocation: 'fridge' },
  { name: 'Jamón cocido', defaultQuantity: 200, defaultUnit: 'g', defaultLocation: 'fridge' },
  { name: 'Crema de leche', defaultQuantity: 200, defaultUnit: 'ml', defaultLocation: 'fridge' },
  { name: 'Dulce de leche', defaultQuantity: 400, defaultUnit: 'g', defaultLocation: 'fridge' },
  { name: 'Tapas de empanada', defaultQuantity: 1, defaultUnit: 'paquete', defaultLocation: 'fridge' },
  { name: 'Tapas de tarta', defaultQuantity: 1, defaultUnit: 'paquete', defaultLocation: 'fridge' },
  { name: 'Tomate', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'fridge' },
  { name: 'Lechuga', defaultQuantity: 1, defaultUnit: 'unidad', defaultLocation: 'fridge' },
  { name: 'Zanahoria', defaultQuantity: 500, defaultUnit: 'g', defaultLocation: 'fridge' },
  { name: 'Pollo', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'fridge' },
  { name: 'Carne picada', defaultQuantity: 500, defaultUnit: 'g', defaultLocation: 'fridge' },
  { name: 'Milanesas', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'freezer' },
  { name: 'Hamburguesas congeladas', defaultQuantity: 1, defaultUnit: 'paquete', defaultLocation: 'freezer' },
  { name: 'Verduras congeladas', defaultQuantity: 1, defaultUnit: 'paquete', defaultLocation: 'freezer' },
  { name: 'Helado', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'freezer' },
  { name: 'Pan lactal', defaultQuantity: 1, defaultUnit: 'paquete', defaultLocation: 'pantry' },
  { name: 'Yerba mate', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'pantry' },
  { name: 'Café molido', defaultQuantity: 500, defaultUnit: 'g', defaultLocation: 'pantry' },
  { name: 'Arroz largo fino', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'pantry' },
  { name: 'Fideos tallarín', defaultQuantity: 500, defaultUnit: 'g', defaultLocation: 'pantry' },
  { name: 'Harina 0000', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'pantry' },
  { name: 'Aceite de girasol', defaultQuantity: 1.5, defaultUnit: 'L', defaultLocation: 'pantry' },
  { name: 'Aceite de oliva', defaultQuantity: 500, defaultUnit: 'ml', defaultLocation: 'pantry' },
  { name: 'Puré de tomate', defaultQuantity: 520, defaultUnit: 'g', defaultLocation: 'pantry' },
  { name: 'Azúcar', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'pantry' },
  { name: 'Sal fina', defaultQuantity: 500, defaultUnit: 'g', defaultLocation: 'pantry' },
  { name: 'Lentejas', defaultQuantity: 400, defaultUnit: 'g', defaultLocation: 'pantry' },
  { name: 'Atún en lata', defaultQuantity: 1, defaultUnit: 'unidad', defaultLocation: 'pantry' },
  { name: 'Galletitas de agua', defaultQuantity: 1, defaultUnit: 'paquete', defaultLocation: 'pantry' },
  { name: 'Papa', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'pantry' },
  { name: 'Cebolla', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'pantry' },
  { name: 'Banana', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'pantry' },
  { name: 'Manzana', defaultQuantity: 1, defaultUnit: 'kg', defaultLocation: 'pantry' },
];

export const COMMON_ARGENTINE_PRODUCTS: readonly CommonProductSuggestion[] =
  RAW_COMMON_PRODUCTS.map((item) => ({
    ...item,
    normalizedName: normalizeProductName(item.name),
  }));

export function suggestCommonProducts(
  query: string,
  maxResults = 5,
): readonly CommonProductSuggestion[] {
  const normalizedQuery = normalizeProductName(query);
  if (normalizedQuery.length < 2) {
    return [];
  }

  return COMMON_ARGENTINE_PRODUCTS.filter(
    (product) =>
      product.normalizedName.includes(normalizedQuery) &&
      product.normalizedName !== normalizedQuery,
  ).slice(0, maxResults);
}
