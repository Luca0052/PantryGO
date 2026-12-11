export const ALLOWED_UNITS = ['unidad', 'kg', 'g', 'L', 'ml', 'paquete'] as const;
export type AllowedUnit = (typeof ALLOWED_UNITS)[number];

export type StorageLocation = 'fridge' | 'freezer' | 'pantry' | 'other';

export function inferLikelyLocation(nameOrLine: string | null): StorageLocation {
  if (!nameOrLine) return 'pantry';
  const normalized = nameOrLine
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (['bolsa', 'detergente', 'lavandina', 'jabon', 'servilleta', 'papel'].some((k) => normalized.includes(k))) {
    return 'other';
  }
  if (['congelad', 'helado', 'freezer', 'medallon', 'hielo'].some((k) => normalized.includes(k))) {
    return 'freezer';
  }
  if (
    ['leche', 'yogur', 'queso', 'manteca', 'crema', 'jamon', 'pollo', 'carne', 'huevo', 'tapa', 'tomate', 'lechuga'].some(
      (k) => normalized.includes(k),
    )
  ) {
    return 'fridge';
  }
  return 'pantry';
}

export const LOW_CONFIDENCE_THRESHOLD = 0.7;

export interface ParsedReceiptLine {
  readonly raw_line: string;
  readonly name: string | null;
  readonly quantity: number | null;
  readonly unit: AllowedUnit | null;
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

  const items: ParsedReceiptLine[] = record.items.map((item, idx) =>
    validateParsedItem(item, idx),
  );

  return {
    merchant: typeof record.merchant === 'string' && record.merchant.trim() ? record.merchant.trim() : null,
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
  const allowedKeys = new Set(['raw_line', 'name', 'quantity', 'unit', 'price', 'confidence']);
  for (const key of Object.keys(rec)) {
    if (!allowedKeys.has(key)) {
      throw new Error(`UNEXPECTED_ITEM_FIELD:${key}`);
    }
  }

  const rawLine = typeof rec.raw_line === 'string' ? rec.raw_line.trim() : '';
  if (!rawLine) {
    throw new Error(`MISSING_RAW_LINE_AT_${index}`);
  }

  const quantity =
    typeof rec.quantity === 'number' && Number.isFinite(rec.quantity) && rec.quantity >= 0
      ? rec.quantity
      : null;
  const price =
    typeof rec.price === 'number' && Number.isFinite(rec.price) && rec.price >= 0
      ? rec.price
      : null;
  const confidence =
    typeof rec.confidence === 'number' &&
    Number.isFinite(rec.confidence) &&
    rec.confidence >= 0 &&
    rec.confidence <= 1
      ? rec.confidence
      : null;

  return {
    raw_line: rawLine,
    name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : null,
    quantity,
    unit: normalizeUnit(rec.unit),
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
          price: 1500,
          confidence: 0.94,
        },
        {
          raw_line: 'PAN LACTAL X1',
          name: 'Pan lactal',
          quantity: 1,
          unit: 'paquete',
          price: 2100,
          confidence: 0.88,
        },
        {
          raw_line: 'TOMATE PERITA 1.2KG',
          name: 'Tomate perita',
          quantity: 1.2,
          unit: 'kg',
          price: 1800,
          confidence: 0.62,
        },
      ],
    };
  }
}

const RECEIPT_EXTRACTION_PROMPT = [
  'Extrae los productos alimentarios y artículos de un ticket de supermercado.',
  'Responde EXCLUSIVAMENTE con un JSON válido que contenga las claves:',
  '"merchant" (string|null), "purchase_date" (YYYY-MM-DD|null), "raw_text" (string),',
  'y "items" (array de objetos con "raw_line", "name", "quantity", "unit", "price", "confidence").',
  'Unidades permitidas para "unit": "unidad", "kg", "g", "L", "ml", "paquete", o null si es ambigua.',
  'No inventes fechas de vencimiento ni productos inexistentes.',
].join(' ');

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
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
      const endpoint = `${this.baseUrl}/models/${this.model}:generateContent`;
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
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`OCR_PROVIDER_HTTP_${response.status}`);
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawJsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawJsonText) {
        throw new Error('OCR_EMPTY_RESPONSE');
      }

      return validateParsedPayload(JSON.parse(rawJsonText));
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
      const endpoint = `${this.baseUrl}/chat/completions`;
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

      return validateParsedPayload(JSON.parse(rawJsonText));
    } finally {
      clearTimeout(timer);
    }
  }
}
