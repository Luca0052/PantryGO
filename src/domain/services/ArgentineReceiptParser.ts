import { normalizeProductName } from '../constants/commonProducts';
import { MeasurementUnit, StorageLocation } from '../constants/pantryConstants';
import { inferLikelyStorageLocation, isDisposableBagName } from '../entities/Receipt';

export interface OcrDetectedLine {
  readonly text: string;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly hasBox: boolean;
  readonly confidence: number | null;
  readonly blockIndex?: number;
  readonly lineIndex?: number;
}

export interface OcrReceiptObservation {
  readonly fullText: string;
  readonly lines: readonly OcrDetectedLine[];
}

export interface StitchedReceiptRow {
  readonly text: string;
  readonly confidence: number | null;
}

export interface LocalParsedReceiptItem {
  readonly rawLine: string;
  readonly name: string;
  readonly quantity: number;
  readonly unit: MeasurementUnit;
  readonly price: number | null;
  readonly confidence: number;
  readonly location: StorageLocation;
  readonly isSelectedByDefault: boolean;
}

export interface LocalParsedReceipt {
  readonly merchant: string | null;
  readonly purchaseDate: string | null;
  readonly rawText: string;
  readonly stitchedRows: readonly string[];
  readonly items: readonly LocalParsedReceiptItem[];
}

interface ActiveBoxRow {
  segments: OcrDetectedLine[];
  meanCenterY: number;
}

interface StandaloneQuantityInfo {
  readonly quantity: number;
  readonly unit: MeasurementUnit;
  readonly totalPrice: number | null;
  readonly unitPrice: number | null;
}

const KNOWN_ARGENTINE_CHAINS: ReadonlyArray<{ readonly pattern: RegExp; readonly label: string }> = [
  { pattern: /\bcoto\b/i, label: 'Coto' },
  { pattern: /\bcarrefour\b/i, label: 'Carrefour' },
  { pattern: /\bdia\s*%|\bdia\s+argentina|\bsupermercados?\s+dia\b/i, label: 'Día' },
  { pattern: /\bjumbo\b/i, label: 'Jumbo' },
  { pattern: /\bdisco\b/i, label: 'Disco' },
  { pattern: /\bvea\b/i, label: 'Vea' },
  { pattern: /\bchango\s*mas\b/i, label: 'Changomás' },
  { pattern: /\bla\s+anonima\b/i, label: 'La Anónima' },
  { pattern: /\bmakro\b/i, label: 'Makro' },
  { pattern: /\bdiarco\b/i, label: 'Diarco' },
  { pattern: /\bvital\b/i, label: 'Vital' },
  { pattern: /\blibertad\b/i, label: 'Libertad' },
  { pattern: /\btoledo\b/i, label: 'Toledo' },
];

const TOTAL_CUTOFF_REGEX =
  /^(?:total(?:\s+a\s+pagar|\s+compra|\s+general|\s+neto)?|importe\s+total)\b/i;

const FISCAL_OR_HEADER_NOISE_REGEX =
  /^(?:c\.?u\.?i\.?t\.?|ing\.?\s*brut|iibb\b|iva\b|a\s+consumidor\s+final|consumidor\s+final|responsable\s+inscripto|orientacion\s+al\s+consumidor|defensa\s+del\s+consumidor|inicio\s+(?:de\s+)?activ|factura\b|tique\b|ticket\b|original\b|duplicado\b|cod\.?\s*\d|comprobante\b|nro\.?\s*(?:comp|ticket|fact|caja)|p\.?v\.?\s*\d|punto\s+de\s+venta|cajero\b|caja\b|sucursal\b|fecha\b|hora\b|c\.?a\.?e\.?\b|vto\.?\s*cae|afip\b|arca\b|gracias\s+por|conserve\s+su|tel\.?:?|0800|www\.|http|av\.?\s|calle\s|c\.?p\.?\s*\d|caba\b|buenos\s+aires\b|argentina\b|reg\.?\s*nacional|cant\.?\s+desc|descripcion\s+importe|articulos?\s+vendidos)/i;

const SUMMARY_OR_PAYMENT_REGEX =
  /^(?:sub\s*total|subtotal|total\b|percep|redondeo\b|neto\s+gravado|efectivo\b|tarjeta\b|visa\b|mastercard\b|cabal\b|amex\b|maestro\b|debito\b|credito\b|mercado\s*pago\b|modo\b|qr\b|vuelto\b|su\s+vuelto|cambio\b|suma\s+de\s+sus\s+pagos|cuotas?\b|plan\s+v|lote\b|cupon\b|autoriz|recargo\b|pago\b)/i;

const DISCOUNT_OR_PROMO_REGEX =
  /^(?:dto\.?\b|descuento\b|bonif|promo\b|ahorro\b|oferta\b|2da\s+unid|3x2\b|2x1\b|4x3\b|reintegro\b|desc\.?\s)/i;

const NEGATIVE_AMOUNT_REGEX = /(?:^|\s)(?:-\s*\$?\s*\d[\d.,]*|\$?\s*\d[\d.,]*-)\s*$/;

const STANDALONE_QUANTITY_ROW_REGEX =
  /^\s*(\d+(?:[.,]\d{1,3})?)\s*(kgm|kgs?|grs?|g|lts?|l|ml|cc|un|und|u|paq)?\s*[xX*]\s*\$?\s*(\d[\d.,]*)(?:\s+(?:\$\s*)?(\d[\d.,]*)(?:\s*(?:\(\d+(?:[.,]\d+)?\)|\[\d+(?:[.,]\d+)?\]|[A-Z*]))?)?\s*$/i;

const TRAILING_PRICE_REGEX =
  /(?:\s+|\$)(\$?\s*\d{1,3}(?:\.\d{3})*,\d{2}|\$?\s*\d+\.\d{2}|\$\s*\d{1,3}(?:\.\d{3})+|\$\s*\d+)(?:\s*(?:\(\d+(?:[.,]\d+)?\)|\[\d+(?:[.,]\d+)?\]|[A-Z*]))?\s*$/;

const PACKAGED_ITEM_KEYWORDS = [
  'fideos',
  'galletitas',
  'pan lactal',
  'medallones',
  'salchichas',
  'tapas',
  'ravioles',
  'noquis',
  'arroz',
  'yerba',
  'harina',
  'azucar',
  'polenta',
];

const DROP_PACKAGING_TOKENS = new Set([
  'sch',
  'sachet',
  'tet',
  'tetra',
  'doy',
  'pet',
  'bot',
  'env',
  'caj',
  'fco',
  'und',
  'un',
  'u',
]);

const ABBREVIATION_MAP: Readonly<Record<string, string>> = {
  lech: 'leche',
  lch: 'leche',
  ent: 'entera',
  desc: 'descremada',
  descr: 'descremada',
  parc: 'parcialmente',
  lact: 'lactosa',
  ls: 'La Serenísima',
  yog: 'yogur',
  beb: 'bebible',
  firm: 'firme',
  vain: 'vainilla',
  frut: 'frutilla',
  ques: 'queso',
  crem: 'cremoso',
  rall: 'rallado',
  port: 'Port',
  salut: 'Salut',
  muzz: 'muzzarella',
  mozz: 'muzzarella',
  mant: 'manteca',
  ddl: 'dulce de leche',
  ric: 'ricota',
  huev: 'huevos',
  bco: 'blanco',
  blco: 'blanco',
  col: 'colorado',
  sup: 'suprema',
  supr: 'suprema',
  mila: 'milanesa',
  milan: 'milanesa',
  poll: 'pollo',
  carn: 'carne',
  pic: 'picada',
  esp: 'especial',
  com: 'común',
  jam: 'jamón',
  coc: 'cocido',
  crud: 'crudo',
  salch: 'salchichas',
  med: 'medallones',
  medall: 'medallones',
  cong: 'congelado',
  hamb: 'hamburguesas',
  hel: 'helado',
  fid: 'fideos',
  tall: 'tallarín',
  spag: 'spaghetti',
  tirab: 'tirabuzón',
  mataraz: 'Matarazzo',
  lucchet: 'Lucchetti',
  paulina: 'Paulina',
  arr: 'arroz',
  lgo: 'largo',
  fin: 'fino',
  aceit: 'aceite',
  gir: 'girasol',
  giras: 'girasol',
  oliv: 'oliva',
  har: 'harina',
  azuc: 'azúcar',
  yerb: 'yerba',
  gall: 'galletitas',
  gal: 'galletitas',
  gallet: 'galletitas',
  dulc: 'dulces',
  salad: 'saladas',
  choc: 'chocolate',
  int: 'integral',
  integ: 'integral',
  salv: 'salvado',
  tom: 'tomate',
  perit: 'perita',
  trit: 'triturado',
  arv: 'arvejas',
  lent: 'lentejas',
  garb: 'garbanzos',
  atun: 'atún',
  nat: 'natural',
  may: 'mayonesa',
  mayon: 'mayonesa',
  most: 'mostaza',
  caf: 'café',
  mol: 'molido',
  inst: 'instantáneo',
  merm: 'mermelada',
  dur: 'durazno',
  duraz: 'durazno',
  ban: 'banana',
  manz: 'manzana',
  nar: 'naranja',
  mand: 'mandarina',
  zan: 'zanahoria',
  zanah: 'zanahoria',
  ceb: 'cebolla',
  pap: 'papa',
  lechug: 'lechuga',
  gas: 'gaseosa',
  gaseos: 'gaseosa',
  ag: 'agua',
  min: 'mineral',
  jug: 'jugo',
  cerv: 'cerveza',
  det: 'detergente',
  deterg: 'detergente',
  lav: 'lavandina',
  lavand: 'lavandina',
  jab: 'jabón',
  liq: 'líquido',
  hig: 'higiénico',
  higien: 'higiénico',
  serv: 'servilletas',
  servil: 'servilletas',
  roll: 'rollo',
  bols: 'bolsa',
  camis: 'camiseta',
  ecol: 'ecológica',
  's/gas': 'sin gas',
  'c/gas': 'con gas',
  'p/mila': 'para milanesa',
};

function horizontalOverlapRatio(a: OcrDetectedLine, b: OcrDetectedLine): number {
  const widthA = Math.max(1, a.right - a.left);
  const widthB = Math.max(1, b.right - b.left);
  const overlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  return overlap / Math.min(widthA, widthB);
}

export function stitchHorizontalRows(observation: OcrReceiptObservation): readonly StitchedReceiptRow[] {
  const nonEmptyLines = observation.lines.filter((line) => line.text.trim().length > 0);
  const boxedLines = nonEmptyLines.filter((line) => line.hasBox && line.bottom > line.top);

  if (boxedLines.length === 0) {
    const rawSource =
      nonEmptyLines.length > 0
        ? nonEmptyLines.map((line) => line.text.trim())
        : observation.fullText
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0);
    return rawSource.map((text) => ({ text, confidence: null }));
  }

  const heights = boxedLines
    .map((line) => Math.max(1, line.bottom - line.top))
    .sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] ?? 20;
  const yTolerance = Math.max(8, medianHeight * 0.55);

  const sortedByY = [...boxedLines].sort((a, b) => {
    const centerA = (a.top + a.bottom) / 2;
    const centerB = (b.top + b.bottom) / 2;
    if (centerA !== centerB) {
      return centerA - centerB;
    }
    return a.left - b.left;
  });

  const rows: ActiveBoxRow[] = [];

  for (const line of sortedByY) {
    const centerY = (line.top + line.bottom) / 2;
    let bestRow: ActiveBoxRow | null = null;
    let bestDelta = Number.POSITIVE_INFINITY;

    for (const row of rows) {
      const delta = Math.abs(centerY - row.meanCenterY);
      if (delta > yTolerance || delta >= bestDelta) {
        continue;
      }
      const overlapsExisting = row.segments.some(
        (existing) => horizontalOverlapRatio(line, existing) >= 0.45,
      );
      if (!overlapsExisting) {
        bestRow = row;
        bestDelta = delta;
      }
    }

    if (bestRow) {
      bestRow.segments.push(line);
      const totalY = bestRow.segments.reduce((acc, seg) => acc + (seg.top + seg.bottom) / 2, 0);
      bestRow.meanCenterY = totalY / bestRow.segments.length;
    } else {
      rows.push({
        segments: [line],
        meanCenterY: centerY,
      });
    }
  }

  rows.sort((a, b) => a.meanCenterY - b.meanCenterY);

  return rows.map((row) => {
    const ordered = [...row.segments].sort((a, b) => a.left - b.left);
    const text = ordered.map((seg) => seg.text.trim()).join('  ');
    const confidences = ordered
      .map((seg) => seg.confidence)
      .filter((value): value is number => value !== null && Number.isFinite(value) && value > 0);
    const avgConfidence =
      confidences.length > 0
        ? confidences.reduce((sum, val) => sum + val, 0) / confidences.length
        : null;
    return {
      text,
      confidence: avgConfidence,
    };
  });
}

export function parseArgentinePrice(raw: string): number | null {
  const cleaned = raw.replace(/\$/g, '').replace(/\s+/g, '').trim();
  if (!cleaned || cleaned.startsWith('-') || cleaned.endsWith('-')) {
    return null;
  }

  let normalized: string;
  if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(',', '.');
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '');
  } else if (/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(/,/g, '');
  } else if (/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    normalized = cleaned;
  } else {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function parseArgentineQuantity(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,3})?$/.test(cleaned)) {
    return null;
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 1000 ? parsed : null;
}

function mapUnitToken(rawUnit: string | undefined): MeasurementUnit {
  if (!rawUnit) {
    return 'unidad';
  }
  const lower = rawUnit.trim().toLowerCase();
  if (lower.startsWith('kg')) return 'kg';
  if (lower === 'g' || lower.startsWith('gr')) return 'g';
  if (lower === 'l' || lower.startsWith('lt')) return 'L';
  if (lower === 'ml' || lower === 'cc') return 'ml';
  if (lower.startsWith('paq')) return 'paquete';
  return 'unidad';
}

function parseStandaloneQuantityRow(rowText: string): StandaloneQuantityInfo | null {
  const match = STANDALONE_QUANTITY_ROW_REGEX.exec(rowText);
  if (!match) {
    return null;
  }
  const quantity = parseArgentineQuantity(match[1] ?? '');
  const unitPrice = parseArgentinePrice(match[3] ?? '');
  if (quantity === null || unitPrice === null) {
    return null;
  }
  const unit = mapUnitToken(match[2]);
  const totalPrice = match[4] ? parseArgentinePrice(match[4]) : null;
  return {
    quantity,
    unit,
    totalPrice,
    unitPrice,
  };
}

function isSeparatorOrEmpty(text: string): boolean {
  const stripped = text.replace(/[\s\-=_*.:,;+#/|\\()[\]]/g, '');
  return stripped.length === 0;
}

function countLetters(text: string): number {
  const matches = text.match(/[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/g);
  return matches ? matches.length : 0;
}

function extractMerchant(rows: readonly StitchedReceiptRow[]): string | null {
  const topRows = rows.slice(0, 10);
  for (const row of topRows) {
    const normalized = normalizeProductName(row.text);
    for (const chain of KNOWN_ARGENTINE_CHAINS) {
      if (chain.pattern.test(normalized)) {
        return row.text.trim().length <= 42 ? row.text.trim() : chain.label;
      }
    }
  }

  for (const row of topRows.slice(0, 5)) {
    const text = row.text.trim();
    const normalized = normalizeProductName(text);
    if (
      text.length >= 3 &&
      text.length <= 45 &&
      countLetters(text) >= 3 &&
      !FISCAL_OR_HEADER_NOISE_REGEX.test(normalized) &&
      !SUMMARY_OR_PAYMENT_REGEX.test(normalized) &&
      !TRAILING_PRICE_REGEX.test(text) &&
      !/\d{2}[/-]\d{2}[/-]\d{2,4}/.test(text)
    ) {
      return text;
    }
  }
  return null;
}

function extractPurchaseDate(rows: readonly StitchedReceiptRow[]): string | null {
  for (const row of rows.slice(0, 20)) {
    const isoMatch = /\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/.exec(row.text);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }

    const argMatch = /\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-2])[/-](20\d{2}|\d{2})\b/.exec(
      row.text,
    );
    if (argMatch) {
      const day = (argMatch[1] ?? '').padStart(2, '0');
      const month = (argMatch[2] ?? '').padStart(2, '0');
      const rawYear = argMatch[3] ?? '';
      const yearNum = rawYear.length === 2 ? 2000 + Number(rawYear) : Number(rawYear);
      if (yearNum >= 2020 && yearNum <= 2035) {
        const candidate = `${yearNum}-${month}-${day}`;
        const parsed = new Date(`${candidate}T00:00:00Z`);
        if (!Number.isNaN(parsed.getTime())) {
          return candidate;
        }
      }
    }
  }
  return null;
}

function formatMeasureToken(token: string): string | null {
  const match = /^(\d+(?:[.,]\d{1,2})?)\s*(kg|g|gr|l|lt|lts|ml|cc)$/i.exec(token);
  if (!match) {
    return null;
  }
  const num = (match[1] ?? '').replace(',', '.');
  const unitRaw = (match[2] ?? '').toLowerCase();
  if (unitRaw === 'l' || unitRaw.startsWith('lt')) return `${num}L`;
  if (unitRaw === 'kg') return `${num}kg`;
  if (unitRaw === 'g' || unitRaw === 'gr') return `${num}g`;
  if (unitRaw === 'ml' || unitRaw === 'cc') return `${num}ml`;
  return null;
}

export function expandArgentineGroceryName(rawDescription: string): string {
  const cleaned = rawDescription
    .replace(/^\s*\d{4,14}\s+/, '') // strip leading EAN/PLU barcode
    .replace(/\b(?:x\s*\d+|\d+\s*x)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return '';
  }

  const rawTokens = cleaned.split(/\s+/);
  const expandedTokens: string[] = [];

  for (const rawToken of rawTokens) {
    const trimmed = rawToken.replace(/^[,;:()[\]-]+|[,;:()[\]-]+$/g, '');
    if (!trimmed) {
      continue;
    }

    const measure = formatMeasureToken(trimmed);
    if (measure) {
      expandedTokens.push(measure);
      continue;
    }

    const lowerFull = trimmed.toLowerCase();
    if (ABBREVIATION_MAP[lowerFull]) {
      expandedTokens.push(ABBREVIATION_MAP[lowerFull]);
      continue;
    }

    const subTokens = trimmed.includes('.') && !/^\d+\.\d+$/.test(trimmed)
      ? trimmed.split('.').filter((part) => part.length > 0)
      : [trimmed];

    for (const part of subTokens) {
      const partMeasure = formatMeasureToken(part);
      if (partMeasure) {
        expandedTokens.push(partMeasure);
        continue;
      }

      const lowerPart = normalizeProductName(part);
      if (!lowerPart || DROP_PACKAGING_TOKENS.has(lowerPart)) {
        continue;
      }

      const mapped = ABBREVIATION_MAP[lowerPart];
      if (mapped) {
        expandedTokens.push(mapped);
      } else {
        expandedTokens.push(part.toLowerCase());
      }
    }
  }

  const joined = expandedTokens.join(' ').replace(/\s+/g, ' ').trim();
  if (!joined) {
    return cleaned;
  }

  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

function inferDefaultUnitForProduct(name: string): MeasurementUnit {
  const normalized = normalizeProductName(name);
  if (PACKAGED_ITEM_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return 'paquete';
  }
  return 'unidad';
}

function computeParseConfidence(
  name: string,
  price: number | null,
  ocrConfidence: number | null,
): number {
  const letterCount = countLetters(name);
  const hasEmbeddedDigitNoise = /[a-zA-Z]\d+[a-zA-Z]/.test(name);
  const noisyCharMatches = name.match(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑüÜ\s.,/-]/g);
  const noiseCount = noisyCharMatches ? noisyCharMatches.length : 0;

  let heuristic = 0.86;
  if (price !== null) {
    heuristic += 0.05;
  }
  if (letterCount < 4 || hasEmbeddedDigitNoise || noiseCount >= 2) {
    heuristic = 0.56;
  } else if (price === null && letterCount < 6) {
    heuristic = 0.62;
  }

  if (ocrConfidence !== null && Number.isFinite(ocrConfidence) && ocrConfidence > 0) {
    const combined = Math.min(heuristic, ocrConfidence);
    return Math.round(Math.max(0.2, Math.min(0.99, combined)) * 100) / 100;
  }
  return Math.round(heuristic * 100) / 100;
}

export function parseArgentineReceiptFromOcr(
  observation: OcrReceiptObservation,
): LocalParsedReceipt {
  const stitched = stitchHorizontalRows(observation);
  const merchant = extractMerchant(stitched);
  const purchaseDate = extractPurchaseDate(stitched);

  const items: LocalParsedReceiptItem[] = [];
  let pendingQuantity: StandaloneQuantityInfo | null = null;

  for (const row of stitched) {
    const rawText = row.text.trim();
    if (!rawText || isSeparatorOrEmpty(rawText)) {
      continue;
    }

    const normalized = normalizeProductName(rawText);

    if (items.length > 0 && TOTAL_CUTOFF_REGEX.test(normalized)) {
      break;
    }

    if (
      FISCAL_OR_HEADER_NOISE_REGEX.test(normalized) ||
      SUMMARY_OR_PAYMENT_REGEX.test(normalized) ||
      DISCOUNT_OR_PROMO_REGEX.test(normalized) ||
      NEGATIVE_AMOUNT_REGEX.test(rawText)
    ) {
      pendingQuantity = null;
      continue;
    }

    // Skip merchant header row when it has no price
    if (merchant && rawText === merchant && !TRAILING_PRICE_REGEX.test(rawText)) {
      continue;
    }

    const standaloneQty = parseStandaloneQuantityRow(rawText);
    if (standaloneQty) {
      const previous = items[items.length - 1];
      if (
        previous &&
        previous.price === null &&
        previous.quantity === 1 &&
        previous.unit === 'unidad'
      ) {
        const computedPrice =
          standaloneQty.totalPrice ??
          (standaloneQty.unitPrice !== null
            ? Math.round(standaloneQty.quantity * standaloneQty.unitPrice * 100) / 100
            : null);
        items[items.length - 1] = {
          ...previous,
          rawLine: `${previous.rawLine} | ${rawText}`,
          quantity: standaloneQty.quantity,
          unit: standaloneQty.unit,
          price: computedPrice,
          confidence: computeParseConfidence(previous.name, computedPrice, row.confidence),
        };
      } else {
        pendingQuantity = standaloneQty;
      }
      continue;
    }

    // Extract trailing price if present
    let price: number | null = null;
    let descriptionPart = rawText;
    const priceMatch = TRAILING_PRICE_REGEX.exec(rawText);
    if (priceMatch) {
      price = parseArgentinePrice(priceMatch[1] ?? '');
      descriptionPart = rawText.slice(0, priceMatch.index).trim();
    }

    // Must contain enough alphabetical characters to be a product name
    if (countLetters(descriptionPart) < 3) {
      continue;
    }

    // Avoid treating bare address/header lines without price as products unless followed by post-line weight
    let quantity = 1;
    let unit: MeasurementUnit = 'unidad';
    let appliedPending = false;

    if (pendingQuantity) {
      quantity = pendingQuantity.quantity;
      unit = pendingQuantity.unit;
      if (price === null && pendingQuantity.totalPrice !== null) {
        price = pendingQuantity.totalPrice;
      }
      pendingQuantity = null;
      appliedPending = true;
    } else {
      // Check inline multiplier like "X2", "X 3"
      const inlineMult = /\bx\s*(\d{1,2})\b/i.exec(descriptionPart);
      if (inlineMult) {
        const parsedMult = Number(inlineMult[1]);
        if (Number.isFinite(parsedMult) && parsedMult >= 1 && parsedMult <= 99) {
          quantity = parsedMult;
          unit = 'unidad';
        }
      } else {
        // Check inline weighable kg (e.g. "TOMATE PERITA 1.25KG")
        const inlineKg = /\b(\d+(?:[.,]\d{1,3})?)\s*kg\b/i.exec(descriptionPart);
        if (inlineKg) {
          const parsedKg = parseArgentineQuantity(inlineKg[1] ?? '');
          if (parsedKg !== null && parsedKg !== 1) {
            quantity = parsedKg;
            unit = 'kg';
            descriptionPart = descriptionPart.replace(inlineKg[0], ' ').trim();
          }
        }
      }
    }

    const name = expandArgentineGroceryName(descriptionPart);
    if (countLetters(name) < 3) {
      continue;
    }

    if (!appliedPending && unit === 'unidad' && price !== null) {
      unit = inferDefaultUnitForProduct(name);
    }

    const location = inferLikelyStorageLocation(name);
    const isDisposableBag = isDisposableBagName(name);
    const confidence = computeParseConfidence(name, price, row.confidence);

    items.push({
      rawLine: rawText,
      name,
      quantity,
      unit,
      price,
      confidence,
      location,
      isSelectedByDefault: !isDisposableBag,
    });
  }

  return {
    merchant,
    purchaseDate,
    rawText: stitched.map((row) => row.text).join('\n'),
    stitchedRows: stitched.map((row) => row.text),
    items,
  };
}
