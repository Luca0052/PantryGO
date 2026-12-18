export const ALLOWED_UNITS = ['unidad', 'kg', 'g', 'L', 'ml', 'paquete'] as const;
export type AllowedUnit = (typeof ALLOWED_UNITS)[number];

export const ALLOWED_LOCATIONS = ['fridge', 'freezer', 'pantry', 'other'] as const;
export type StorageLocation = (typeof ALLOWED_LOCATIONS)[number];

const VALID_LOCATIONS = new Set<StorageLocation>(ALLOWED_LOCATIONS);

export const LOW_CONFIDENCE_THRESHOLD = 0.7;

function normalizeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const OTHER_LOCATION_KEYWORDS = [
  'bolsa',
  'detergente',
  'lavandina',
  'jabon',
  'shampoo',
  'desodorante',
  'servilleta',
  'papel higienico',
  'rollo cocina',
  'esponja',
  'limpiador',
  'suavizante',
];

const FREEZER_LOCATION_KEYWORDS = [
  'congelad',
  'helado',
  'freezer',
  'medallon',
  'patitas',
  'nugget',
  'hielo',
  'papas mccain',
];

const FRIDGE_LOCATION_KEYWORDS = [
  'leche',
  'yogur',
  'queso',
  'manteca',
  'crema',
  'dulce de leche',
  'ricota',
  'jamon',
  'salame',
  'mortadela',
  'paleta',
  'panceta',
  'fiambre',
  'salchicha',
  'chorizo',
  'pollo',
  'suprema',
  'carne',
  'bife',
  'asado',
  'milanesa',
  'picada',
  'cerdo',
  'pescado',
  'huevo',
  'tapa',
  'ravioles',
  'noquis',
  'tomate',
  'lechuga',
  'espinaca',
  'rucula',
  'zanahoria',
  'fruta',
  'manzana',
  'banana',
  'naranja',
  'palta',
  'frutilla',
];

export function inferLikelyLocation(nameOrLine: string | null): StorageLocation {
  if (!nameOrLine) return 'pantry';
  const normalized = normalizeText(nameOrLine);

  if (OTHER_LOCATION_KEYWORDS.some((k) => normalized.includes(k))) {
    return 'other';
  }
  if (FREEZER_LOCATION_KEYWORDS.some((k) => normalized.includes(k))) {
    return 'freezer';
  }
  if (FRIDGE_LOCATION_KEYWORDS.some((k) => normalized.includes(k))) {
    return 'fridge';
  }
  return 'pantry';
}

const NON_PRODUCT_SUMMARY_REGEX =
  /^(?:sub\s*total|subtotal|total(?:\s+a\s+pagar|\s+compra|\s+neto)?|iva\b|percep|dto\b|descuento\b|ahorro\b|promo\b|bonif|vuelto\b|efectivo\b|tarjeta\b|mercado\s*pago\b|pago\b|cuit\b|cae\b|cajero\b|nro\.?\s*comp|cambio\b|recargo\b|debito\b|credito\b)/i;

const NON_PRODUCT_EXACT_TOKENS = new Set([
  'subtotal',
  'sub total',
  'total',
  'vuelto',
  'efectivo',
  'tarjeta',
  'mercado pago',
  'descuento',
  'ahorro',
  'iva',
]);

export function isNonProductSummaryLine(rawLine: string, name: string | null): boolean {
  const normalizedRaw = normalizeText(rawLine);
  const normalizedName = name ? normalizeText(name) : '';

  if (NON_PRODUCT_SUMMARY_REGEX.test(normalizedRaw) || NON_PRODUCT_EXACT_TOKENS.has(normalizedRaw)) {
    return true;
  }
  if (
    normalizedName.length > 0 &&
    (NON_PRODUCT_SUMMARY_REGEX.test(normalizedName) || NON_PRODUCT_EXACT_TOKENS.has(normalizedName))
  ) {
    return true;
  }
  return false;
}

const DISPOSABLE_BAG_KEYWORDS = [
  'bolsa camiseta',
  'bolsa plastica',
  'bolsa supermercado',
  'bolsa caja',
  'bolsa de compra',
  'bolsa eco',
];

export function isDisposableBagLine(nameOrLine: string | null): boolean {
  if (!nameOrLine) {
    return false;
  }
  const normalized = normalizeText(nameOrLine);
  if (normalized === 'bolsa' || normalized === 'bolsas') {
    return true;
  }
  return DISPOSABLE_BAG_KEYWORDS.some((keyword) => normalized.includes(keyword));
}

export interface ParsedReceiptLine {
  readonly raw_line: string;
  readonly name: string | null;
  readonly quantity: number | null;
  readonly unit: AllowedUnit | null;
  readonly location: StorageLocation | null;
  readonly price: number | null;
  readonly confidence: number | null;
}

export interface ParsedReceiptPayload {
  readonly merchant: string | null;
  readonly purchase_date: string | null;
  readonly raw_text: string;
  readonly items: readonly ParsedReceiptLine[];
}

export interface ReceiptInterpreter {
  interpret(imageBytes: Uint8Array, mimeType: string): Promise<ParsedReceiptPayload>;
}

const UNIT_ALIASES: Record<string, AllowedUnit> = {
  u: 'unidad',
  un: 'unidad',
  ud: 'unidad',
  unidad: 'unidad',
  unidades: 'unidad',
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  g: 'g',
  gr: 'g',
  gramo: 'g',
  gramos: 'g',
  l: 'L',
  lt: 'L',
  lts: 'L',
  litro: 'L',
  litros: 'L',
  ml: 'ml',
  cc: 'ml',
  paq: 'paquete',
  paquete: 'paquete',
  paquetes: 'paquete',
};

export function normalizeUnit(rawUnit: unknown): AllowedUnit | null {
  if (typeof rawUnit !== 'string') {
    return null;
  }
  const normalized = rawUnit.trim().toLowerCase();
  return UNIT_ALIASES[normalized] ?? null;
}

export function normalizeLocation(rawLocation: unknown): StorageLocation | null {
  if (typeof rawLocation !== 'string') {
    return null;
  }
  const normalized = rawLocation.trim().toLowerCase() as StorageLocation;
  return VALID_LOCATIONS.has(normalized) ? normalized : null;
}

export function normalizeDateIso(rawDate: unknown): string | null {
  if (typeof rawDate !== 'string') {
    return null;
  }
  const trimmed = rawDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return null;
  }
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : trimmed;
}

function parseNullableNonNegativeNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(',', '.');
    if (cleaned.length === 0) {
      return null;
    }
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

export function validateParsedPayload(candidate: unknown): ParsedReceiptPayload {
  if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
    throw new Error('INVALID_AI_PAYLOAD_OBJECT');
  }

  const record = candidate as Record<string, unknown>;
  const allowedTopKeys = new Set(['merchant', 'purchase_date', 'raw_text', 'items']);
  for (const key of Object.keys(record)) {
    if (!allowedTopKeys.has(key)) {
      throw new Error(`UNEXPECTED_FIELD:${key}`);
    }
  }

  if (!Array.isArray(record.items)) {
    throw new Error('INVALID_ITEMS_ARRAY');
  }

  const items: ParsedReceiptLine[] = record.items
    .map((item, idx) => validateParsedItem(item, idx))
    .filter((item) => !isNonProductSummaryLine(item.raw_line, item.name));

  return {
    merchant:
      typeof record.merchant === 'string' && record.merchant.trim() ? record.merchant.trim() : null,
    purchase_date: normalizeDateIso(record.purchase_date),
    raw_text: typeof record.raw_text === 'string' ? record.raw_text : '',
    items,
  };
}

function validateParsedItem(item: unknown, index: number): ParsedReceiptLine {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    throw new Error(`INVALID_ITEM_AT_${index}`);
  }
  const rec = item as Record<string, unknown>;
  const allowedKeys = new Set([
    'raw_line',
    'name',
    'quantity',
    'unit',
    'location',
    'price',
    'confidence',
  ]);
  for (const key of Object.keys(rec)) {
    if (!allowedKeys.has(key)) {
      throw new Error(`UNEXPECTED_ITEM_FIELD:${key}`);
    }
  }

  const rawLine = typeof rec.raw_line === 'string' ? rec.raw_line.trim() : '';
  if (!rawLine) {
    throw new Error(`MISSING_RAW_LINE_AT_${index}`);
  }

  const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : null;
  const parsedQuantity = parseNullableNonNegativeNumber(rec.quantity);
  const normalizedUnit = normalizeUnit(rec.unit);
  const quantity = parsedQuantity !== null ? parsedQuantity : name ? 1 : null;
  const unit = normalizedUnit ?? (name ? 'unidad' : null);
  const price = parseNullableNonNegativeNumber(rec.price);
  const rawConfidence = parseNullableNonNegativeNumber(rec.confidence);
  const confidence =
    rawConfidence !== null && rawConfidence >= 0 && rawConfidence <= 1 ? rawConfidence : null;
  const location = normalizeLocation(rec.location);

  return {
    raw_line: rawLine,
    name,
    quantity,
    unit,
    location,
    price,
    confidence,
  };
}

export class StubReceiptInterpreter implements ReceiptInterpreter {
  async interpret(_imageBytes: Uint8Array, _mimeType: string): Promise<ParsedReceiptPayload> {
    return {
      merchant: 'Supermercado Demo AR',
      purchase_date: new Date().toISOString().slice(0, 10),
      raw_text: 'LECHE ENTERA 1L 1500.00\nPAN LACTAL X1 2100.00\nTOMATE PERITA 1.2KG 1800.00',
      items: [
        {
          raw_line: 'LECHE ENTERA 1L',
          name: 'Leche entera',
          quantity: 1,
          unit: 'L',
          location: 'fridge',
          price: 1500,
          confidence: 0.94,
        },
        {
          raw_line: 'PAN LACTAL X1',
          name: 'Pan lactal',
          quantity: 1,
          unit: 'paquete',
          location: 'pantry',
          price: 2100,
          confidence: 0.88,
        },
        {
          raw_line: 'TOMATE PERITA 1.2KG',
          name: 'Tomate perita',
          quantity: 1.2,
          unit: 'kg',
          location: 'fridge',
          price: 1800,
          confidence: 0.62,
        },
      ],
    };
  }
}

export const RECEIPT_EXTRACTION_PROMPT = [
  'Sos un especialista en lectura de tickets de supermercados, verdulerías, carnicerías y almacenes de Argentina y Latinoamérica.',
  'Extraé TODOS los productos comprados del ticket completo, de arriba hacia abajo, sin omitir renglones.',
  'Reglas obligatorias:',
  '1) Expandí abreviaturas térmicas a nombres claros en español (ej: "LECH ENT LS SCH 1L" -> "Leche entera 1L", "FID MATARAZ SPAG 500G" -> "Fideos tallarines 500g", "QUESO CREM X KG" -> "Queso cremoso", "YOG BEB FRUT" -> "Yogur bebible frutilla", "SUP POLLO" -> "Suprema de pollo").',
  '2) Uní renglones partidos de multiplicadores ("2 x 1.450,00" + línea del producto -> quantity: 2) y pesables de balanza ("0,435 kg x 8.200,00" + línea del producto -> quantity: 0.435, unit: "kg").',
  '3) Si un producto es unitario y no tiene multiplicador explícito, devolvé quantity: 1 y unit: "unidad" (o "paquete" si corresponde).',
  '4) Excluí por completo descuentos ("DTO", "PROMO", "AHORRO", importes negativos), SUBTOTAL, TOTAL, IVA, percepciones, medios de pago ("EFECTIVO", "TARJETA", "MERCADO PAGO"), vuelto, cajero y pie fiscal AFIP/ARCA/CUIT/CAE.',
  '5) Asigná "location" según dónde se guarda: "fridge" (heladera: lácteos, carnes frescas, fiambres, huevos, verduras/frutas frescas, pastas frescas), "freezer" (congelados, helados, medallones), "pantry" (alacena: secos, fideos, arroz, aceite, galletitas, latas, bebidas), "other" (limpieza, higiene, bolsas).',
  '6) Asigná "confidence" entre 0 y 1 según la claridad de la línea leída. No inventes fechas de vencimiento ni productos que no estén en la foto.',
  'Respondé EXCLUSIVAMENTE con un JSON válido con las claves "merchant", "purchase_date" (YYYY-MM-DD o null), "raw_text" y "items" (cada ítem con "raw_line", "name", "quantity", "unit", "location", "price", "confidence").',
].join(' ');

export const GEMINI_RECEIPT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    merchant: { type: 'STRING', nullable: true },
    purchase_date: { type: 'STRING', nullable: true },
    raw_text: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          raw_line: { type: 'STRING' },
          name: { type: 'STRING', nullable: true },
          quantity: { type: 'NUMBER', nullable: true },
          unit: {
            type: 'STRING',
            nullable: true,
            enum: [...ALLOWED_UNITS],
          },
          location: {
            type: 'STRING',
            nullable: true,
            enum: [...ALLOWED_LOCATIONS],
          },
          price: { type: 'NUMBER', nullable: true },
          confidence: { type: 'NUMBER', nullable: true },
        },
        required: ['raw_line', 'name', 'quantity', 'unit', 'location', 'price', 'confidence'],
      },
    },
  },
  required: ['merchant', 'purchase_date', 'raw_text', 'items'],
} as const;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

interface GeminiResponsePart {
  readonly text?: string;
  readonly thought?: boolean;
}

interface GeminiGenerateContentResponse {
  readonly candidates?: ReadonlyArray<{
    readonly content?: {
      readonly parts?: ReadonlyArray<GeminiResponsePart>;
    };
  }>;
}

function extractGeminiResponseText(data: GeminiGenerateContentResponse): string | null {
  const parts = data.candidates?.[0]?.content?.parts;
  if (!parts || parts.length === 0) {
    return null;
  }

  for (let idx = parts.length - 1; idx >= 0; idx -= 1) {
    const part = parts[idx];
    if (part && !part.thought && typeof part.text === 'string' && part.text.trim().length > 0) {
      return part.text;
    }
  }
  return null;
}

export class GeminiReceiptInterpreter implements ReceiptInterpreter {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl: string,
    private readonly timeoutMs: number,
  ) {}

  async interpret(imageBytes: Uint8Array, mimeType: string): Promise<ParsedReceiptPayload> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const normalizedBaseUrl = this.baseUrl.replace(/\/+$/, '');
      const endpoint = `${normalizedBaseUrl}/models/${this.model}:generateContent`;
      const generationConfig: Record<string, unknown> = {
        responseMimeType: 'application/json',
        responseSchema: GEMINI_RECEIPT_RESPONSE_SCHEMA,
        temperature: 0.1,
      };
      if (this.model.toLowerCase().startsWith('gemini-2.5')) {
        generationConfig.thinkingConfig = { thinkingBudget: 512 };
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: RECEIPT_EXTRACTION_PROMPT },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: bytesToBase64(imageBytes),
                  },
                },
              ],
            },
          ],
          generationConfig,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`OCR_PROVIDER_HTTP_${response.status}`);
      }

      const data = (await response.json()) as GeminiGenerateContentResponse;
      const rawJsonText = extractGeminiResponseText(data);
      if (!rawJsonText) {
        throw new Error('OCR_EMPTY_RESPONSE');
      }

      return validateParsedPayload(JSON.parse(stripJsonCodeFences(rawJsonText)));
    } finally {
      clearTimeout(timer);
    }
  }
}

export class OpenAiCompatibleReceiptInterpreter implements ReceiptInterpreter {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl: string,
    private readonly timeoutMs: number,
  ) {}

  async interpret(imageBytes: Uint8Array, mimeType: string): Promise<ParsedReceiptPayload> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const normalizedBaseUrl = this.baseUrl.replace(/\/+$/, '');
      const endpoint = `${normalizedBaseUrl}/chat/completions`;
      const dataUrl = `data:${mimeType};base64,${bytesToBase64(imageBytes)}`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: RECEIPT_EXTRACTION_PROMPT },
                { type: 'image_url', image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`OCR_PROVIDER_HTTP_${response.status}`);
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawJsonText = data.choices?.[0]?.message?.content;
      if (!rawJsonText) {
        throw new Error('OCR_EMPTY_RESPONSE');
      }

      return validateParsedPayload(JSON.parse(stripJsonCodeFences(rawJsonText)));
    } finally {
      clearTimeout(timer);
    }
  }
}
