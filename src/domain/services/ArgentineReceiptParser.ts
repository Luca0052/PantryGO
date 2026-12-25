import { normalizeProductName } from '../constants/commonProducts';
import { MeasurementUnit, StorageLocation } from '../constants/pantryConstants';
import {
  inferLikelyStorageLocation,
  isCustomReceiptCrop,
  isDisposableBagName,
  ReceiptNormalizedCrop,
} from '../entities/Receipt';
import { normalizeReceiptBarcode } from './BarcodeValidator';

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
  readonly barcode?: string | null;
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
  readonly rawLine: string;
  readonly quantity: number;
  readonly unit: MeasurementUnit;
  readonly totalPrice: number;
  readonly unitPrice: number;
  readonly hasExplicitTotal: boolean;
  readonly hasEmbeddedBarcode: boolean;
  readonly hasLeadingSku: boolean;
  readonly rawBarcodeToken: string | null;
  readonly confidence: number | null;
}

interface TrackedParsedItem {
  item: LocalParsedReceiptItem;
  unitPrice: number | null;
  afipMeta?: {
    readonly hadUnitOverlap: boolean;
    readonly hadBareDotOcclusion: boolean;
    readonly bonifPct: number;
    readonly visibleSubtotalDigits: string;
  };
}

interface PendingDescription {
  readonly text: string;
  readonly confidence: number | null;
}

const MAX_REASONABLE_UNIT_PRICE = 50_000_000;
const MAX_REASONABLE_TOTAL_PRICE = 250_000_000;

const KNOWN_ARGENTINE_CHAINS: ReadonlyArray<{ readonly pattern: RegExp; readonly label: string }> = [
  { pattern: /\bcarrefour\b|\binc\s+s\.?a\.?\b|\b30-68731043-4\b/i, label: 'Carrefour' },
  { pattern: /\bcoto\b/i, label: 'Coto' },
  { pattern: /\bdia\s*%|\bdia\s+argentina|\bsupermercados?\s+dia\b/i, label: 'Día' },
  { pattern: /\bjumbo\b/i, label: 'Jumbo' },
  { pattern: /\bdisco\b/i, label: 'Disco' },
  { pattern: /\bvea\b/i, label: 'Vea' },
  { pattern: /\beasy\b/i, label: 'Easy' },
  { pattern: /\bcencosud\b/i, label: 'Jumbo / Disco / Vea' },
  { pattern: /\bchango\s*mas\b|\bdorinka\b/i, label: 'Changomás' },
  { pattern: /\bla\s+anonima\b/i, label: 'La Anónima' },
  { pattern: /\bfarmacity\b/i, label: 'Farmacity' },
  { pattern: /\bmakro\b/i, label: 'Makro' },
  { pattern: /\bdiarco\b/i, label: 'Diarco' },
  { pattern: /\bvital\b/i, label: 'Vital' },
  { pattern: /\bhiper(?:mercado)?\s+libertad\b|\blibertad\s+s\.?a\.?\b/i, label: 'Libertad' },
  { pattern: /\btoledo\b/i, label: 'Toledo' },
];

const FOOTER_CUTOFF_REGEX =
  /^(?:t\s*o\s*t\s*a\s*l(?:\s+a\s+pagar|\s+compra|\s+general|\s+neto)?\b|importe\s+total\b|regimen\s+de\s+transparencia|transparencia\s+fiscal|iva\s+contenido\b|otros\s+tributos\b|imp\.?\s*internos\b|impuestos\s+internos\b|los\s+impuestos\s+informados|pago\s+(?:efectivo|tarjeta|debito|credito|con\b)|suma\s+de\s+sus\s+pagos|forma\s+de\s+pago|medio\s+de\s+pago|c\.?a\.?e\.?\s*:?\s*\d|detalle\s+de\s+ofertas|tot\.?\s*ahorr|productos\s*:\s*\d|art[i1]culos\s*:\s*\d|muchas\s+gracias)/i;

const FISCAL_OR_HEADER_PREFIX_REGEX =
  /^(?:c\.?u\.?i\.?[tl]\.?|ing\.?\s*brut|iibb\b|ibcm\b|iva\b|a\s+consumidor\s+final|consumidor\s+final|a\s+consl?u[i1]?m[ti1]?dor|responsable\s+inscripto|monotributo\b|orient(?:aci[o0]n|\.?)\s*al\s*cons|defensa\s+del?\s+cons|in[it]c[it]o\s+(?:de\s+)?act|factura\b|tique\b|ticket\b|original\b|duplicado\b|cod\.?\s*\d|comprobante\b|emisor\b|receptor\b|razon\s+social\b|apellido\s+y\s+nombre|domicilio\b|condicion\s+(?:iva|venta)|metodo\s+(?:de\s+)?pago|documento\s*:|comp\.?\s*nro|n(?:ro|o)\.?\s*(?:comp|ticket|fact|caja|transac|t\b|\d)|p\.?v\.?\s*(?:nro|\d|:)|punto\s+de\s+venta|cajero|caja\s*(?:nro\.?|n°|#|:)\s*\d*|caja\s+\d+\b|oper\s*:|mesa\s*:|mozo\s*:|cliente\s*:|productos\s*:\s*\d|art[i1]culos\s*:\s*\d|muchas\s+gracias|sucursal\b|fecha\b|hora\b|vencimiento\b|periodo\s*:|moneda\s*:|tipo\s+de\s+cambio|importes?\b|c\.?a\.?e\.?\b|vto\.?\s*cae|afip\b|arca\b|gracias\s+por|conserve\s+su|telef(?:ono)?\.?\s*:?|tel\.?\s*:?|celu\b|celular\b|0-?[8s]00|www\.|http|av\.?\s*[a-z]|avenida\s|calle\s|bvar\.?\s|bv\.?\s|ruta\s|c\.?p\.?\s*\d|caba\b|buenos\s+aires\b|argentina\b|reg\.?\s*nacional|cant\.?\s*(?:\/|\.)?\s*precio|cant\.?\s+desc|descripcion\s*(?:\(|importe)|articulos?\s+vendidos|d\.?n\.?i\.?\b)/i;

const FISCAL_OR_HEADER_ANYWHERE_REGEX =
  /(?:\bc\.?u\.?i\.?[tl]\.?\b|\b(?:20|23|27|30|33)-\d{7,8}-\d\b|\b(?:iibb|ibcm)\b|\bd\.?n\.?i\.?\b|\b(?:celu|celular|whatsapp|telef(?:ono)?\.?:?|tel\.?:)\b|\b0-?[8s]00-\d{3}-\d{4}\b|\b11-\d{4}-\d{4}\b|orient(?:aci[o0]n|\.?)\s*al\s*cons|defensa\s+del?\s+cons|act[ti]v[ti]d[a-z]*\s+comerc|comerctal\s*:|consumidor\s+final|a\s+consl?u[i1]?m[ti1]?dor\s+fin|responsable\s+inscripto|factura\s+[abc]\b|factura\s+electronica|punto\s+de\s+venta|p\.?v\.?\s*nro|cajero\/?a\b|iva\s+contenido|otros\s+tributos|imp\.?\s*internos|transparencia\s+fiscal|suma\s+de\s+sus\s+pagos|\[%bi\]|\(%iva\)|\b[km]b\/s\b|\bvolte\b|\b(?:clarin|infobae|lanacion)\.com\b)/i;

const SUMMARY_OR_PAYMENT_REGEX =
  /^(?:s[uüvsa]?b\s*[ts]o[tl]\.?|subtotal|t\s*o\s*t\s*a\s*l\b|tot\.?\s*ahorr|percep|redondeo\b|neto\s+gravado|efectivo\b|tarjeta\b|visa\b|[mk]aster\s*card\b|cabal\b|amex\b|maestro\b|debito\b|credito\b|mercado\s*pag|modo\b|qr\b|vuelt[o0]\b|su\s+vuelt[o0]|cambio\b|cliente\s*:|suma\s+de\s+sus\s+pagos|cuotas?\b|plan\s+v|lote\b|cupon\b|autoriz|recargo\b|pago\b)/i;

const DISCOUNT_OR_PROMO_REGEX =
  /^(?:dto\.?\b|descuentos?\b|bonif|promo\b|ahorro\b|oferta\b|2da\s+unid|3x2\b|2x1\b|4x3\b|reintegro\b|desc\.?\s|\d+\s*\*\s*(?:\d+|[a-z])|\d+(?:da|do|ra|er|to)\s*\d+\s*%|\(\d+\)\s*(?:\d+\s*%|2x1|3x2))/i;

const DISCOUNT_OR_PROMO_ANYWHERE_REGEX =
  /(?:\b(?:dto\.?|descuentos?|bonif(?:icaci[oó]n)?|promo|ahorro|oferta|reintegro|mercado\s*pag|2da\s+unid|2da\s+oferta|2x1|3x2|4x3|redondeo)\b|\d+\s*\*\s*(?:\d+|[a-z])|\d+(?:da|do|ra|er|to)\s*\d+\s*%|\(\d+\)\s*(?:\d+\s*%|2x1|3x2))/i;

const NEGATIVE_AMOUNT_REGEX =
  /(?:^|\s)(?:-\s*\$?\s*\d[\d.,]*|\$\s*-\s*\d[\d.,]*|\$?\s*\d[\d.,]*-)\s*$/;

const STANDALONE_BARCODE_REGEX = /^\s*\d{6,14}\s*$/;

// Coto dual-code SKU line: "<PLU 4-10 digits> [optional split] <EAN 11-14 digits>"
const PLU_EAN_ONLY_REGEX = /^\s*\d{4,10}(?:\s+\d{2,4})?\s+\d{11,14}\s*$/;

// Coto sub-tray weigh-scale breakdown line: "1.085 x 02517414010856" (tolerates OCR I/l/o)
const SUB_TRAY_SCALE_BARCODE_REGEX =
  /^\s*[0-9IlOo]+(?:\s*[.,]\s*\d{1,3})?\s*[xX*]\s*(?:0\d{5,}|\d{8,14})\b/;

const STANDALONE_QUANTITY_PREFIX_REGEX =
  /^\s*(\d+(?:[.,]\d{1,4})?)\s*(kgm|kgs?|grs?|g|lts?|l|ml|cc|unid(?:ades)?|und|un|u|paq)?\s*([xX*/]\s*[@$]?|@)\s*\$?\s*(\d{1,3}(?:\.\d{3})+,\s*[0-9oO]{1,4}|\d+[.,]\s*[0-9oO]{1,4}|\d{1,3}(?:\.\d{3})+|\d+)\b(.*)$/i;

const AFIP_TABLE_HEADER_REGEX =
  /(?:c\s*[oó0]\s*d\s*i\s*g\s*o.*(?:d\s*e\s*s\s*c\s*r\s*i\s*p|p\s*r\s*o\s*d\s*u\s*c\s*t\s*o)|d\s*e\s*s\s*c\s*r\s*i\s*p\s*c\s*i\s*[oó0]\s*n.*c\s*a\s*n\s*t\s*i\s*d\s*a\s*d.*(?:p\s*r\s*e\s*c\s*i\s*o|s\s*u\s*b\s*t\s*o\s*t\s*a\s*l)|(?:u\.?\s*)?m\s*e\s*d\s*i\s*d\s*a.*(?:p\s*r\s*e\s*c\s*i\s*o|u\s*n\s*i\s*t|b\s*o\s*n\s*i\s*f|s\s*u\s*b\s*t\s*o\s*t\s*a\s*l)|p\s*r\s*e\s*c\s*i\s*o\s+u\s*n\s*i\s*t\.?\s*\((?:ars|usd|eur|\$)\))/i;

const AFIP_TABLE_SUBHEADER_REGEX =
  /^(?:m\s*e\s*d\s*i\s*d\s*a\b|u\s*n\s*i\s*t\.?\s*\(|b\s*o\s*n\s*i\s*f\.?|i\s*m\s*p\.?\s*b\s*o\s*n\s*i\s*f|\(\s*(?:ars|usd|eur)\s*\))/i;

const AFIP_TABLE_FOOTER_REGEX =
  /^(?:i\s*m\s*p\s*o\s*r\s*t\s*e\s*s?\b|importe\s+(?:neto|otros|total)|s\s*u\s*b\s*t\s*o\s*t\s*a\s*l\s*:|moneda\s*:|tipo\s+de\s+cambio|el\s+total\s+de\s+este|iva\s*\(|o\s*t\s*r\s*o\s*s\b|[tr]\s*o\s*t\s*a\s*l\s*\(|c\.?\s*a\.?\s*e\.?\s*(?:n[°ºo.]?\s*)?:?\s*\d{8,}|vencimiento\s+cae|comprobante\s+(?:no\s+)?autorizado|esta\s+agencia)/i;

const AFIP_UNIT_PATTERN =
  '(?:unidades|unidade|unidad|unid\\.?|kilogramos?|kilos?|kgs?|gramos?|grs?|litros?|lts?|mililitros?|ml|cc|paquetes?|paq\\.?|packs?|cajas?|bolsas?|horas?|hs\\.?|meses|mes|d[ií]as?|metros?|mts?\\.?|m2|m3|servicios?|u\\.)';

const AFIP_PRICE_PATTERN =
  '(?:\\d{1,3}(?:\\.\\d{3})+,\\d{2,4}|\\d+,\\d{2,4}|\\d{1,3}(?:,\\d{3})+\\.\\d{2,4}|\\d{1,3}(?:\\.\\d{3})+\\.\\d{2,4}|\\d+\\.\\d{2,4}|\\d{1,3}(?:\\.\\d{3})+)';

const AFIP_TABULAR_ROW_REGEX = new RegExp(
  `^(.+?)(?:\\s+(\\d+(?:[.,]\\d{1,4})?))?\\s+(${AFIP_UNIT_PATTERN})\\s*\\$?\\s*(${AFIP_PRICE_PATTERN})(?:\\s+(.*))?$`,
  'i',
);

const MEASURE_CONTINUATION_LINE_REGEX =
  /^\s*(?:x\s*)?(\d+(?:[.,]\d{1,2})?\s*(?:kgm|kem|kg|grm|grh|gm|grs|gr|g|lts|lt|l|ml|cc))\s*$/i;

const TRAILING_PRICE_REGEX =
  /(?:\s+|\$)(\$?\s*\d{1,3}(?:\.\d{3})*,\s*[0-9oO]{2}|\$?\s*\d+,\s*[0-9oO]{2}|\$?\s*\d+\.\s*[0-9oO]{2}|\$\s*\d{1,3}(?:,\d{3})+\.\s*[0-9oO]{2}|\$\s*\d+[.,]\s*[0-9oO]{1,2}|\$\s*\d{1,3}(?:\.\d{3})+|\$\s*\d+)(?:\s*(?:\(\d+(?:[.,]\d+)?%?\)|\[\d+(?:[.,]\d+)?%?\]|[A-Z*]))?\s*$/;

const STANDALONE_PRICE_ONLY_REGEX =
  /^\s*\$?\s*(\d{1,3}(?:\.\d{3})*,\s*[0-9oO]{2}|\d+,\s*[0-9oO]{2}|\d+\.\s*[0-9oO]{2}|\d{1,3}(?:,\d{3})+\.\s*[0-9oO]{2})(?:\s*(?:\(\d+(?:[.,]\d+)?%?\)|\[\d+(?:[.,]\d+)?%?\]|[A-Z*]))?\s*$/;

const SECTION_CATEGORY_HEADERS = new Set([
  'bebidas',
  'almacen',
  'lacteos',
  'frescos',
  'congelados',
  'limpieza',
  'perfumeria',
  'verduleria',
  'frutas y verduras',
  'carniceria',
  'carnes',
  'panaderia',
  'fiambreria',
  'fiambres',
  'quesos',
  'fiambres y quesos',
  'pastas',
  'desayuno',
  'golosinas',
  'kiosco',
  'mascotas',
  'bazar',
  'hogar',
  'bodega',
  'rotiseria',
]);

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
  'sal fina',
  'sopa',
];

const DROP_PACKAGING_TOKENS = new Set([
  'sch',
  'sachet',
  'tet',
  'tetra',
  'doy',
  'pet',
  'env',
  'caj',
  'fco',
  'paq',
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
  jamon: 'jamón',
  garron: 'garrón',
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
  mecklenburger: 'Mecklenburger',
  celusal: 'Celusal',
  morixe: 'Morixe',
  pureza: 'Pureza',
  mazzei: 'Mazzei',
  nissin: 'Nissin',
  playadito: 'Playadito',
  quilmes: 'Quilmes',
  brahma: 'Brahma',
  patagonia: 'Patagonia',
  pepsi: 'Pepsi',
  sprite: 'Sprite',
  fanta: 'Fanta',
  arcor: 'Arcor',
  bagley: 'Bagley',
  terrabusi: 'Terrabusi',
  marolio: 'Marolio',
  natura: 'Natura',
  paty: 'Paty',
  swift: 'Swift',
  paladini: 'Paladini',
  fargo: 'Fargo',
  bimbo: 'Bimbo',
  casancrem: 'Casancrem',
  finlandia: 'Finlandia',
  ilolay: 'Ilolay',
  tregar: 'Tregar',
  milkaut: 'Milkaut',
  sancor: 'Sancor',
  danone: 'Danone',
  villavicencio: 'Villavicencio',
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
  crma: 'crema',
  frigor: 'Frigor',
  pindapoy: 'Pindapoy',
  bb: 'bebible',
  btd: 'batido',
  des: 'descremado',
  ser: 'Ser',
  pmlo: 'pomelo',
  phlo: 'pomelo',
  selecc: 'selección',
  selec: 'selección',
  carbon: 'carbón',
  lgt: 'light',
  lig: 'light',
  azu: 'azúcar',
  atn: 'atún',
};

function horizontalOverlapRatio(a: OcrDetectedLine, b: OcrDetectedLine): number {
  const widthA = Math.max(1, a.right - a.left);
  const widthB = Math.max(1, b.right - b.left);
  const overlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  return overlap / Math.min(widthA, widthB);
}

function horizontalGap(a: OcrDetectedLine, b: OcrDetectedLine): number {
  return Math.max(0, a.left - b.right, b.left - a.right);
}

const TOP_SCREENSHOT_CHROME_REGEX =
  /^(?:\d{1,2}:\d{2}\b.*|\d+(?:[.,]\d+)?\s*[km]b\/s\b.*)$|\b(?:volte|vowifi|[km]b\/s)\b|\b(?:clarin|infobae|lanacion)\.com\b/i;

const BOTTOM_SCREENSHOT_CHROME_REGEX = /^(?:[<>‹›]?\s*compartir|guardar)\b/i;

function computeMedian(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function filterEdgeScreenshotChromeBoxes(
  boxedLines: readonly OcrDetectedLine[],
): readonly OcrDetectedLine[] {
  if (boxedLines.length < 6) {
    return boxedLines;
  }

  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const line of boxedLines) {
    if (line.top < minY) minY = line.top;
    if (line.bottom > maxY) maxY = line.bottom;
  }
  const spanY = maxY - minY;
  if (spanY < 200) {
    return boxedLines;
  }

  const topCutoff = minY + spanY * 0.05;
  const bottomCutoff = maxY - spanY * 0.07;

  const filtered = boxedLines.filter((line) => {
    const trimmed = line.text.trim();
    if (line.bottom <= topCutoff && TOP_SCREENSHOT_CHROME_REGEX.test(trimmed)) {
      return false;
    }
    if (line.top >= bottomCutoff && BOTTOM_SCREENSHOT_CHROME_REGEX.test(trimmed)) {
      return false;
    }
    return true;
  });

  return filtered.length >= 2 ? filtered : boxedLines;
}

function estimateReceiptTiltSlope(
  boxedLines: readonly OcrDetectedLine[],
  medianHeight: number,
): { readonly slope: number; readonly minX: number } {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  for (const line of boxedLines) {
    if (line.left < minX) minX = line.left;
    if (line.right > maxX) maxX = line.right;
  }

  const spanX = maxX - minX;
  if (!Number.isFinite(spanX) || spanX < 120) {
    return { slope: 0, minX: Number.isFinite(minX) ? minX : 0 };
  }

  const leftCandidates = boxedLines.filter(
    (seg) => seg.left <= minX + spanX * 0.35 && countLetters(seg.text) >= 3,
  );
  const rightPriceCandidates = boxedLines.filter(
    (seg) =>
      seg.left >= minX + spanX * 0.55 && STANDALONE_PRICE_ONLY_REGEX.test(seg.text.trim()),
  );

  const slopes: number[] = [];
  for (const rightSeg of rightPriceCandidates) {
    const cyR = (rightSeg.top + rightSeg.bottom) / 2;
    const cxR = (rightSeg.left + rightSeg.right) / 2;

    const nearLeft = leftCandidates.filter((leftSeg) => {
      const cyL = (leftSeg.top + leftSeg.bottom) / 2;
      return Math.abs(cyR - cyL) <= medianHeight * 1.8;
    });

    let anchor: OcrDetectedLine | null = null;
    if (nearLeft.length === 1) {
      anchor = nearLeft[0]!;
    } else if (nearLeft.length > 1) {
      const totalAnchors = nearLeft.filter((leftSeg) => {
        const cyL = (leftSeg.top + leftSeg.bottom) / 2;
        return (
          Math.abs(cyR - cyL) <= medianHeight * 1.35 &&
          /^\s*(?:total|subtotal)\b/i.test(leftSeg.text.trim())
        );
      });
      if (totalAnchors.length === 1) {
        anchor = totalAnchors[0]!;
      }
    }

    if (!anchor) {
      continue;
    }

    const cyL = (anchor.top + anchor.bottom) / 2;
    const cxL = (anchor.left + anchor.right) / 2;
    const dx = cxR - cxL;
    if (dx >= spanX * 0.35) {
      slopes.push((cyR - cyL) / dx);
    }
  }

  if (slopes.length < 2) {
    return { slope: 0, minX };
  }

  const medianSlope = computeMedian(slopes);
  const deviations = slopes.map((s) => Math.abs(s - medianSlope));
  const mad = computeMedian(deviations);

  if (Math.abs(medianSlope) < 0.012 || Math.abs(medianSlope) > 0.18 || mad > 0.04) {
    return { slope: 0, minX };
  }

  return { slope: medianSlope, minX };
}

export function stitchHorizontalRows(observation: OcrReceiptObservation): readonly StitchedReceiptRow[] {
  const nonEmptyLines = observation.lines.filter((line) => line.text.trim().length > 0);
  const rawBoxedLines = nonEmptyLines.filter((line) => line.hasBox && line.bottom > line.top);

  if (rawBoxedLines.length === 0) {
    const rawSource =
      nonEmptyLines.length > 0
        ? nonEmptyLines.map((line) => line.text.trim())
        : observation.fullText
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0);
    return rawSource.map((text) => ({ text, confidence: null }));
  }

  const boxedLines = filterEdgeScreenshotChromeBoxes(rawBoxedLines);

  const heights = boxedLines
    .map((line) => Math.max(1, line.bottom - line.top))
    .sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] ?? 20;
  const nearTolerance = Math.max(8, medianHeight * 0.5);
  const columnTolerance = Math.max(10, medianHeight * 0.68);
  const { slope, minX } = estimateReceiptTiltSlope(boxedLines, medianHeight);

  const projectedCenterY = (line: OcrDetectedLine): number => {
    const centerY = (line.top + line.bottom) / 2;
    if (slope === 0) {
      return centerY;
    }
    const centerX = (line.left + line.right) / 2;
    return centerY - slope * (centerX - minX);
  };

  const sortedByY = [...boxedLines].sort((a, b) => {
    const centerA = projectedCenterY(a);
    const centerB = projectedCenterY(b);
    if (centerA !== centerB) {
      return centerA - centerB;
    }
    return a.left - b.left;
  });

  const rows: ActiveBoxRow[] = [];

  for (const line of sortedByY) {
    const centerY = projectedCenterY(line);
    let bestRow: ActiveBoxRow | null = null;
    let bestDelta = Number.POSITIVE_INFINITY;

    for (const row of rows) {
      const overlapsExisting = row.segments.some(
        (existing) => horizontalOverlapRatio(line, existing) >= 0.45,
      );
      if (overlapsExisting) {
        continue;
      }

      const minGapX = row.segments.reduce(
        (minGap, existing) => Math.min(minGap, horizontalGap(line, existing)),
        Number.POSITIVE_INFINITY,
      );
      const allowedTolerance = minGapX > medianHeight ? columnTolerance : nearTolerance;
      const delta = Math.abs(centerY - row.meanCenterY);
      if (delta <= allowedTolerance && delta < bestDelta) {
        bestRow = row;
        bestDelta = delta;
      }
    }

    if (bestRow) {
      bestRow.segments.push(line);
      const totalY = bestRow.segments.reduce((acc, seg) => acc + projectedCenterY(seg), 0);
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
  const cleaned = raw
    .replace(/\$/g, '')
    .replace(/\s+/g, '')
    .replace(/([.,])([0-9oO]{1,4})$/, (_, sep: string, dec: string) => {
      return `${sep}${dec.replace(/[oO]/g, '0')}`;
    })
    .replace(/^(\d{1,3}),(\d{3}),(\d{1,4})$/, '$1.$2,$3')
    .trim();

  if (!cleaned || cleaned.startsWith('-') || cleaned.endsWith('-')) {
    return null;
  }

  let normalized: string;
  if (/^\d{1,3}(?:\.\d{3})+,\d{1,4}$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+,\d{1,4}$/.test(cleaned)) {
    normalized = cleaned.replace(',', '.');
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '');
  } else if (/^\d{1,3}(?:,\d{3})+\.\d{1,4}$/.test(cleaned)) {
    normalized = cleaned.replace(/,/g, '');
  } else if (/^\d+(?:\.(?:\d{1,2}|\d{4}))?$/.test(cleaned)) {
    normalized = cleaned;
  } else {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_REASONABLE_TOTAL_PRICE) {
    return null;
  }
  return parsed;
}

export function parseArgentineQuantity(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,4})?$/.test(cleaned)) {
    return null;
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 100_000 ? parsed : null;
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

function countLetters(text: string): number {
  const matches = text.match(/[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/g);
  return matches ? matches.length : 0;
}

function parseStandaloneQuantityRow(
  rowText: string,
  confidence: number | null,
): StandaloneQuantityInfo | null {
  if (SUB_TRAY_SCALE_BARCODE_REGEX.test(rowText) || DATE_OR_TIME_HEADER_REGEX.test(rowText)) {
    return null;
  }

  // OCR on Cencosud tickets occasionally reads "/" before an EAN barcode as "7" (e.g. "4x9.900,007 7791231103174")
  // and occasionally reads a thousands dot as a comma (e.g. "2x6,495,00 / 7790520009494")
  let normalizedRow = rowText
    .replace(/(^|[^0-9])(\d{1,3}),(\d{3}),(\d{2,4})(?![0-9])/g, '$1$2.$3,$4')
    .replace(/(,\s*\d{2})7(\s+\d{8,14}\b)/, '$1 /$2')
    // Collapse single OCR whitespace inside split 12-14 digit EAN barcodes (e.g. "/ 20820042014 14")
    .replace(/(\/\s*)(\d{5,12})\s+(\d{1,7})\b/, (full, slash: string, p1: string, p2: string) =>
      p1.length + p2.length >= 12 && p1.length + p2.length <= 14 ? `${slash}${p1}${p2}` : full,
    )
    // Split glued 12-digit Argentine/Brazilian EAN + 3-decimal quantity (Hasar column overflow)
    .replace(/^\s*(7[78]9\d{9})(\d{1,2}[.,]\d{3}\s*[xX*])/, '$1 $2')
    // Repair leading OCR I/l/O/o on decimal weigh-scale quantities (e.g. "I ,980 x 9199,90")
    .replace(
      /^\s*([IlOo])\s*([.,])\s*(\d{1,4})(\s*(?:kgm|kgs?|grs?|g|lts?|l|ml|cc)?\s*[xX*/@])/,
      (_, ch: string, sep: string, dec: string, tail: string) =>
        `${/[Il]/.test(ch) ? '1' : '0'}${sep}${dec}${tail}`,
    )
    // Repair single OCR glyph glitch inside 3-decimal weights (e.g. "0.6P6 X" -> "0.696 X")
    .replace(
      /\b(\d+[.,])([0-9oOP]{3})(\s*[xX*])/,
      (_, p1: string, dec: string, p3: string) =>
        `${p1}${dec.replace(/[oO]/g, '0').replace(/P/g, '9')}${p3}`,
    );

  // Strip optional leading 4-to-13 char PLU/SKU/barcode prefix on classic POS weighed lines
  // (e.g. "21598300000 0.428 X $ 15.33" or "30182  0.696 X 49.90  34.73")
  let leadingSkuToken: string | null = null;
  const leadingSkuMatch =
    /^\s*([0-9TIOolSBZ]{4,13})\s+(?=\d+(?:[.,]\d{1,4})?\s*(?:kgm|kgs?|grs?|g|lts?|l|ml|cc|unid(?:ades)?|und|un|u|paq)?\s*(?:[xX*/]|@))/i.exec(
      normalizedRow,
    );
  if (leadingSkuMatch?.[1] && /\d{4,}/.test(leadingSkuMatch[1])) {
    leadingSkuToken = leadingSkuMatch[1];
    normalizedRow = normalizedRow.slice(leadingSkuMatch[0].length);
  }

  const match = STANDALONE_QUANTITY_PREFIX_REGEX.exec(normalizedRow);
  if (!match) {
    return null;
  }

  const rawQtyToken = (match[1] ?? '').trim();
  const operator = (match[3] ?? '').trim();
  const rawUnitPriceToken = (match[4] ?? '').replace(/\s+/g, '');
  if (/^0\d+$/.test(rawUnitPriceToken)) {
    return null;
  }

  // Strip any shifted negative discount and inline VAT tag (e.g. "(21.00)") before extracting explicit total
  const rawRest = match[5] ?? '';
  if (operator.startsWith('/')) {
    const hasDecimalPart = /[.,]/.test(rawQtyToken) || /[.,]/.test(rawUnitPriceToken);
    if (!hasDecimalPart || /\/\s*\d{1,4}\b/.test(rawRest)) {
      return null;
    }
  }

  const quantity = parseArgentineQuantity(rawQtyToken);
  const unitPrice = parseArgentinePrice(rawUnitPriceToken);
  if (quantity === null || unitPrice === null || unitPrice > MAX_REASONABLE_UNIT_PRICE) {
    return null;
  }

  const rest = rawRest
    .replace(/\s*(?:-\s*\$?\s*\d[\d.,]*|\$\s*-\s*\d[\d.,]*|\$?\s*\d[\d.,]*-)\s*$/, '')
    .replace(/\(\s*(?:21|10[.,]5|27|0)(?:[.,]00?)?\s*%?\s*\)/gi, ' ');
  let extractedTotal: number | null = null;
  let restWithoutTotal = rest;

  const trailingMatch = TRAILING_PRICE_REGEX.exec(rest);
  if (trailingMatch) {
    extractedTotal = parseArgentinePrice(trailingMatch[1] ?? '');
    restWithoutTotal = rest.slice(0, trailingMatch.index);
  } else {
    const standaloneTotal = STANDALONE_PRICE_ONLY_REGEX.exec(rest);
    if (standaloneTotal) {
      extractedTotal = parseArgentinePrice(standaloneTotal[1] ?? '');
      restWithoutTotal = '';
    }
  }

  const barcodeMatch = /(?:\/\s*)?\b(\d{8,14})\b/.exec(restWithoutTotal);
  const rawBarcodeToken = barcodeMatch?.[1] ?? leadingSkuToken;
  const hasEmbeddedBarcode = barcodeMatch !== null;

  const strippedRest = restWithoutTotal
    .replace(/(?:\/\s*)?\b\d{8,14}\b/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(?:c\/u|kgm?|grs?|lts?|un|iva)\b/gi, ' ')
    .replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/g, '');

  if (strippedRest.length > 2) {
    return null;
  }

  const unit = mapUnitToken(match[2]);
  const computedTotal = Math.round(quantity * unitPrice * 100) / 100;
  const totalPrice = extractedTotal ?? computedTotal;
  if (!Number.isFinite(totalPrice) || totalPrice > MAX_REASONABLE_TOTAL_PRICE) {
    return null;
  }

  return {
    rawLine: rowText,
    quantity,
    unit,
    unitPrice,
    totalPrice,
    hasExplicitTotal: extractedTotal !== null,
    hasEmbeddedBarcode,
    hasLeadingSku: leadingSkuToken !== null,
    rawBarcodeToken,
    confidence,
  };
}

function isSeparatorOrEmpty(text: string): boolean {
  const stripped = text.replace(/[\s\-=_*.:,;+#/|\\()[\]]/g, '');
  return stripped.length === 0;
}

const DATE_OR_TIME_HEADER_REGEX =
  /^\s*(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})\b|\b(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b/;

function isHeaderOrFiscalNoise(rawText: string, normalized: string): boolean {
  return (
    FISCAL_OR_HEADER_PREFIX_REGEX.test(normalized) ||
    FISCAL_OR_HEADER_ANYWHERE_REGEX.test(normalized) ||
    FISCAL_OR_HEADER_ANYWHERE_REGEX.test(rawText) ||
    (DATE_OR_TIME_HEADER_REGEX.test(rawText) && !TRAILING_PRICE_REGEX.test(rawText))
  );
}

function collapseSpacedUppercaseTitle(text: string): string {
  const trimmed = text.trim();
  if (
    /^(?:[A-ZÁÉÍÓÚÑ]\s+){3,}[A-ZÁÉÍÓÚÑ](?:\s{2,}(?:[A-ZÁÉÍÓÚÑ]\s+)+[A-ZÁÉÍÓÚÑ])*$/.test(trimmed)
  ) {
    return trimmed
      .split(/\s{2,}/)
      .map((word) => word.replace(/\s+/g, ''))
      .join(' ');
  }
  return trimmed;
}

function extractMerchant(rows: readonly StitchedReceiptRow[]): string | null {
  // 1) AFIP electronic invoice issuer: "Razon Social: <Issuer Name>" (before Receptor block)
  // Checked first so receptor names or street addresses ("Av. Libertad") never override the issuer.
  for (const row of rows.slice(0, 20)) {
    const raw = row.text.trim();
    const normalized = normalizeProductName(raw);
    if (/^(?:receptor\b|apellido\s+y\s+nombre)/i.test(normalized)) {
      break;
    }
    const razonMatch = /raz[oó]n\s+social\s*:\s*(.+)$/i.exec(raw);
    if (razonMatch?.[1]) {
      const candidate = razonMatch[1]
        .replace(/\s+raz[oó]n\s+social\s*:.*$/i, '')
        .replace(/\s+(?:factura\s+[abcme]\b.*|[abcme]\s*$|punto\s+de\s+venta.*|c[oó]digo\s*:.*|fecha\b.*|domicilio\b.*)/i, '')
        .replace(/\bS\s*\.\s*R\s*\.\s*L\s*\./g, 'S.R.L.')
        .replace(/\bS\s*\.\s*A\s*\./g, 'S.A.')
        .replace(/\bEI\b/g, 'El')
        .replace(/\beI\b/g, 'el')
        .replace(/\s+/g, ' ')
        .trim();
      if (countLetters(candidate) >= 3 && candidate.length <= 90) {
        return candidate;
      }
    }
  }

  // 2) Known Argentine retail chains in top header lines (skipping street address lines)
  const topRows = rows.slice(0, 12);
  for (const row of topRows) {
    const raw = row.text.trim();
    const normalized = normalizeProductName(raw);
    if (/^(?:domicilio|av\.?\s|calle\s|receptor|apellido\s+y\s+nombre)/i.test(normalized)) {
      continue;
    }
    for (const chain of KNOWN_ARGENTINE_CHAINS) {
      if (chain.pattern.test(normalized) || chain.pattern.test(raw)) {
        const hasFiscalId = /\bcuit\b|\b\d{2}-\d{7,8}-\d\b/i.test(raw);
        if (
          !hasFiscalId &&
          raw.length <= 28 &&
          !/\binc\s+s\.?a\.?\b/i.test(raw) &&
          raw !== raw.toLowerCase()
        ) {
          return raw;
        }
        return chain.label;
      }
    }
  }

  const maxFallbackRows = Math.min(5, rows.length);
  for (let i = 0; i < maxFallbackRows; i += 1) {
    const row = rows[i];
    if (!row) {
      continue;
    }
    const text = collapseSpacedUppercaseTitle(row.text);
    const normalized = normalizeProductName(text);
    const meaningfulLetters = countLetters(text.replace(/(?:^|\s)[xX](?=\s|$|[)\]])/g, ' '));
    const nextRowText = rows[i + 1]?.text.trim() ?? '';
    const nextRowIsPricingOrBarcode =
      nextRowText.length > 0 &&
      (parseStandaloneQuantityRow(nextRowText, null) !== null ||
        STANDALONE_PRICE_ONLY_REGEX.test(nextRowText) ||
        PLU_EAN_ONLY_REGEX.test(nextRowText) ||
        /^\s*\d{4,10}\s+\d{11,14}\b/.test(nextRowText));
    const looksLikeProductLine =
      text.startsWith('=') ||
      /\b\d+(?:[.,]\d+)?\s*(?:ml|cc|g|gr|grm|grh|gm|kg|kgm|kem|l|lt|lts)\b|\b(?:lata|paq)\b|\bx\s*(?:\d+|kg)\b/i.test(
        text,
      );

    if (
      !nextRowIsPricingOrBarcode &&
      !looksLikeProductLine &&
      text.length >= 3 &&
      text.length <= 40 &&
      countLetters(text) >= 3 &&
      meaningfulLetters >= 3 &&
      !isHeaderOrFiscalNoise(text, normalized) &&
      !SUMMARY_OR_PAYMENT_REGEX.test(normalized) &&
      !TRAILING_PRICE_REGEX.test(text) &&
      !/\d{2}[/-]\d{2}[/-]\d{2,4}/.test(text)
    ) {
      return text;
    }
  }
  return null;
}

function parseDateFromRowText(rowText: string): string | null {
  const cleanedRow = rowText
    .replace(/(\d)\s*([/-])\s*(\d)/g, '$1$2$3')
    .replace(/\b([0-3])\s+(\d[/-]\d{1,2}[/-]\d{2,4})\b/g, '$1$2');

  const isoMatch = /\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/.exec(cleanedRow);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const argMatch = /\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-2])[/-](20\d{2}|\d{2})\b/.exec(
    cleanedRow,
  );
  if (argMatch) {
    const day = (argMatch[1] ?? '').padStart(2, '0');
    const month = (argMatch[2] ?? '').padStart(2, '0');
    const rawYear = argMatch[3] ?? '';
    const parsedYear = Number(rawYear);
    const yearNum =
      rawYear.length === 2 ? (parsedYear >= 70 ? 1900 + parsedYear : 2000 + parsedYear) : parsedYear;
    if (yearNum >= 1990 && yearNum <= 2035) {
      const candidate = `${yearNum}-${month}-${day}`;
      const parsed = new Date(`${candidate}T00:00:00Z`);
      if (!Number.isNaN(parsed.getTime())) {
        return candidate;
      }
    }
  }
  return null;
}

function extractPurchaseDate(rows: readonly StitchedReceiptRow[]): string | null {
  const ignoredDateLine = /inicio|act[ti]v|comerc|vto|venc|cae|periodo/i;

  for (const row of rows.slice(0, 25)) {
    if (/\bfecha\b/i.test(row.text) && !ignoredDateLine.test(row.text)) {
      const found = parseDateFromRowText(row.text);
      if (found) {
        return found;
      }
    }
  }

  for (const row of rows.slice(0, 25)) {
    if (ignoredDateLine.test(row.text)) {
      continue;
    }
    const found = parseDateFromRowText(row.text);
    if (found) {
      return found;
    }
  }

  return null;
}

function formatMeasureToken(token: string): string | null {
  const match = /^(\d+(?:[.,]\d{1,2})?)\s*(kgm|kem|kg|grm|grh|gm|grs|gr|g|lts|lt|l|ml|cc)$/i.exec(
    token,
  );
  if (!match) {
    return null;
  }
  const num = (match[1] ?? '').replace(',', '.');
  const unitRaw = (match[2] ?? '').toLowerCase();
  if (unitRaw === 'l' || unitRaw.startsWith('lt')) return `${num}L`;
  if (unitRaw === 'kg' || unitRaw === 'kgm' || unitRaw === 'kem') return `${num}kg`;
  if (
    unitRaw === 'g' ||
    unitRaw === 'gr' ||
    unitRaw === 'grs' ||
    unitRaw === 'gm' ||
    unitRaw === 'grm' ||
    unitRaw === 'grh'
  ) {
    return `${num}g`;
  }
  if (unitRaw === 'ml' || unitRaw === 'cc') return `${num}ml`;
  return null;
}

function stripLeadingSkuOrBarcode(raw: string): {
  readonly stripped: string;
  readonly leadingToken: string | null;
} {
  const match = /^\s*([A-Za-z0-9]{4,14})\s+(?=[A-Za-zÁÉÍÓÚáéíóúÑñ])/.exec(raw);
  if (!match?.[1]) {
    return { stripped: raw, leadingToken: null };
  }

  const token = match[1];
  if (/(?:kgm?|kem|grm?|grh|gm|gr|g|lts?|lt|l|ml|cc)$/i.test(token)) {
    return { stripped: raw, leadingToken: null };
  }

  const digitCount = (token.match(/\d/g) ?? []).length;
  if (digitCount >= 4 && digitCount / token.length >= 0.7) {
    return {
      stripped: raw.slice(match[0].length),
      leadingToken: token,
    };
  }

  return { stripped: raw, leadingToken: null };
}

export function expandArgentineGroceryName(
  rawDescription: string,
  preservePackMultiplier = false,
): string {
  const withoutLeadingMarkers = rawDescription.replace(/^\s*[=*+]+\s*/, '');
  const { stripped: withoutLeadingCode } = stripLeadingSkuOrBarcode(withoutLeadingMarkers);

  let cleaned = withoutLeadingCode
    .replace(/\(\s*(?:21|10[.,]5|27|0)(?:[.,]00?)?\s*%?\s*\)/gi, ' ')
    .replace(/\(\s*[12][017so]\s*[.,]?\s*[0o]\d?\s*$/i, ' ')
    .replace(/(?:^|\s)[,(]?\s*(?:21|10[.,]5|27)?[.,]00\s*\)\s*$/gi, ' ')
    .replace(/\bp\.?\s*d\s*[/.]\s*t(?:o)?ros\b/gi, 'Paso de los Toros')
    .replace(/\b(?:l\.?\s*sr[nv]s?|l\.?\s*sr|l\.?\s*ser)\b/gi, 'La Serenísima')
    .replace(/\b(?:cca|c0ca)\s+cola\b/gi, 'Coca Cola')
    .replace(/\bc0ca\b/gi, 'Coca')
    .replace(/\b(?:yoglir|yogjir|yo8ur|ygur|yogue)\b/gi, 'yogur')
    .replace(/\b(yogur)\s+be\b/gi, '$1 bebible')
    .replace(/\b(?:tohatito|tokatito)\b/gi, 'tomatito')
    .replace(/\b(?:careon|careoh|carbc[no])\b/gi, 'carbón')
    .replace(/\bchohp\b/gi, 'chomp')
    .replace(/\bcrha\b/gi, 'crema')
    .replace(/\bterraeusi\b/gi, 'Terrabusi')
    .replace(/\bbihbo\b/gi, 'Bimbo')
    .replace(/\bcilita\b/gi, 'colita')
    .replace(/\bmo\s+squeta\b/gi, 'mosqueta')
    .replace(/\bpolentamorixe\b/gi, 'polenta Morixe')
    .replace(/\bclasicamazzei\b/gi, 'clásica Mazzei')
    .replace(/\bpurezacon\b/gi, 'Pureza con')
    .replace(/\bnissinrame\s*n\b/gi, 'Nissin ramen')
    .replace(/\bketchupd\s*'fiesta\b/gi, "ketchup D'Fiesta")
    .replace(/\b[fp]astilla\s+e[nm]cen[cd]id[a-z]*\b/gi, 'pastilla encendido')
    .replace(/\bfindapoy(?:\s+erick)?\b/gi, (m) => (/erick/i.test(m) ? 'Pindapoy brick' : 'Pindapoy'))
    .replace(/\bex[fp]ortacio\b/gi, 'exportación')
    .replace(/\b(pomelo|pmlo|phlo)\s+li\b/gi, '$1 light')
    .replace(/\b(?:x\s*kgm?|\/\s*kgm?|por\s+kgm?)\s*$/i, '')
    .replace(
      /\b([a-zA-ZáéíóúÁÉÍÓÚñÑ]{4,})[xX]\s+(\d+(?:[.,]\d{1,2})?\s*(?:kgm|kem|kg|grm|grh|gm|grs|gr|g|lts|lt|l|ml|cc))\b/gi,
      '$1 $2',
    )
    .replace(/\b([a-zA-ZáéíóúÁÉÍÓÚñÑ]{4,})paq(\s+\d)/gi, '$1 paq$2')
    .replace(
      /\bx\s*(\d+(?:[.,]\d{1,2})?)\s*(kgm|kem|kg|grm|grh|gm|grs|gr|g|lts|lt|l|ml|cc)\b/gi,
      '$1$2',
    )
    .replace(
      /\b(\d+(?:[.,]\d{1,2})?)\s+(kgm|kem|kg|grm|grh|gm|grs|gr|g|lts|lt|l|ml|cc)\b/gi,
      '$1$2',
    )
    .replace(/\b(lata|bot|botella|pet|sachet|pack|env)\s+x\s*\d{1,2}\s*$/i, '$1');

  if (!preservePackMultiplier) {
    if (withoutLeadingCode.trim().length >= 34) {
      cleaned = cleaned.replace(/\s+x\s*\d{1,2}\s*$/i, '');
    }
    cleaned = cleaned.replace(/\b(?:x\s*\d{1,2}|\d{1,2}\s*x)\b/gi, ' ');
  }

  cleaned = cleaned.replace(/\s+/g, ' ').trim();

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

    const subTokens =
      trimmed.includes('.') && !/^\d+\.\d+$/.test(trimmed)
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

  const joined = expandedTokens
    .join(' ')
    .replace(/\bcoca\s+cola\b/gi, 'Coca Cola')
    .replace(/\bpaso\s+de\s+los\s+toros\b/gi, 'Paso de los Toros')
    .replace(/\bla\s+seren[ií]sima\b/gi, 'La Serenísima')
    .replace(/\b(yogur(?:\s+\S+){0,2})\s+entera\b/gi, '$1 entero')
    .replace(/\s+/g, ' ')
    .trim();
  if (!joined) {
    return cleaned;
  }

  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

function inferDefaultUnitForProduct(name: string, rawDescription: string): MeasurementUnit {
  if (/\bpaq\b/i.test(rawDescription)) {
    return 'paquete';
  }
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
  const noisyCharMatches = name.match(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑüÜ\s.,/'!-]/g);
  const noiseCount = noisyCharMatches ? noisyCharMatches.length : 0;

  let heuristic = 0.86;
  if (price !== null) {
    heuristic += 0.05;
  }
  const hasStructuralDoubt = letterCount < 4 || hasEmbeddedDigitNoise || noiseCount >= 2;
  if (hasStructuralDoubt) {
    heuristic = 0.56;
  } else if (price === null && letterCount < 6) {
    heuristic = 0.62;
  }

  if (ocrConfidence !== null && Number.isFinite(ocrConfidence) && ocrConfidence > 0) {
    const combined =
      hasStructuralDoubt || price === null || ocrConfidence < 0.48
        ? Math.min(heuristic, ocrConfidence)
        : heuristic * 0.62 + ocrConfidence * 0.38;
    return Math.round(Math.max(0.2, Math.min(0.99, combined)) * 100) / 100;
  }
  return Math.round(heuristic * 100) / 100;
}

function extractBarcodeFromPrefixOrSku(
  text: string,
  isWeightItem: boolean,
): string | null {
  const dualSkuMatch = /^\s*\d{4,10}(?:\s+\d{2,4})?\s+(\d{11,14})\b/.exec(text);
  if (dualSkuMatch?.[1]) {
    const normalized = normalizeReceiptBarcode(dualSkuMatch[1], { isWeightItem });
    if (normalized) {
      return normalized;
    }
  }

  const { leadingToken } = stripLeadingSkuOrBarcode(text.replace(/^\s*[=*+]+\s*/, ''));
  if (leadingToken) {
    const normalized = normalizeReceiptBarcode(leadingToken, { isWeightItem });
    if (normalized) {
      return normalized;
    }
  }

  const singleToken = text.trim();
  if (singleToken.length >= 8 && singleToken.length <= 14 && !/\s/.test(singleToken)) {
    return normalizeReceiptBarcode(singleToken, { isWeightItem });
  }

  return null;
}

function buildParsedItem(params: {
  readonly rawLine: string;
  readonly descriptionPart: string;
  readonly price: number | null;
  readonly quantity: number;
  readonly unit: MeasurementUnit;
  readonly appliedExplicitQuantity: boolean;
  readonly ocrConfidence: number | null;
  readonly candidateBarcode?: string | null;
}): LocalParsedReceiptItem | null {
  let workingDescription = params.descriptionPart;
  let quantity = params.quantity;
  let unit = params.unit;

  const hasPerKgSuffix = /\b(?:x\s*kgm?|\/\s*kgm?|por\s+kgm?)\s*$/i.test(workingDescription);

  if (params.appliedExplicitQuantity) {
    if (unit === 'unidad' && (hasPerKgSuffix || !Number.isInteger(quantity))) {
      unit = 'kg';
    }
  } else {
    const inlineMult = /\bx\s*(\d{1,2})(?!\s*(?:kgm?|kem|grm?|grh|gm|grs|g|lts?|l|ml|cc))\b/i.exec(
      workingDescription,
    );
    const isContainerTruncated =
      /\b(?:lata|bot|botella|pet|sachet|pack|env)\s+x\s*\d{1,2}\s*$/i.test(workingDescription) ||
      (workingDescription.trim().length >= 34 && /\bx\s*\d{1,2}\s*$/i.test(workingDescription));
    if (inlineMult && !isContainerTruncated) {
      const parsedMult = Number(inlineMult[1]);
      if (Number.isFinite(parsedMult) && parsedMult >= 1 && parsedMult <= 24) {
        quantity = parsedMult;
        unit = 'unidad';
      }
    } else {
      const inlineKg = /\b(\d+(?:[.,]\d{1,3})?)\s*kgm?\b/i.exec(workingDescription);
      if (inlineKg) {
        const parsedKg = parseArgentineQuantity(inlineKg[1] ?? '');
        if (parsedKg !== null && parsedKg !== 1) {
          quantity = parsedKg;
          unit = 'kg';
          workingDescription = workingDescription.replace(inlineKg[0], ' ').trim();
        }
      }
    }
  }

  const name = expandArgentineGroceryName(workingDescription, params.appliedExplicitQuantity);
  if (countLetters(name) < 3) {
    return null;
  }

  if (!params.appliedExplicitQuantity && unit === 'unidad') {
    unit = inferDefaultUnitForProduct(name, params.descriptionPart);
  }

  const isWeightItem = unit === 'kg' || !Number.isInteger(quantity);
  const barcode =
    normalizeReceiptBarcode(params.candidateBarcode, { isWeightItem }) ??
    extractBarcodeFromPrefixOrSku(params.descriptionPart, isWeightItem);

  const location = inferLikelyStorageLocation(name);
  const isDisposableBag = isDisposableBagName(name);
  const confidence = computeParseConfidence(name, params.price, params.ocrConfidence);

  return {
    rawLine: params.rawLine,
    name,
    barcode,
    quantity,
    unit,
    price: params.price,
    confidence,
    location,
    isSelectedByDefault: !isDisposableBag,
  };
}

export function consolidateIdenticalPricedItems(
  items: readonly LocalParsedReceiptItem[],
): readonly LocalParsedReceiptItem[] {
  const result: LocalParsedReceiptItem[] = [];
  const indexByKey = new Map<string, number>();
  const baseRawLineByKey = new Map<string, string>();

  for (const item of items) {
    if (
      item.price === null ||
      !Number.isFinite(item.price) ||
      item.price <= 0 ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0
    ) {
      result.push(item);
      continue;
    }

    const normalizedName = normalizeProductName(item.name);
    const isDiscreteInteger =
      (item.unit === 'unidad' || item.unit === 'paquete') && Number.isInteger(item.quantity);

    const key = isDiscreteInteger
      ? `${normalizedName}|${item.unit}|unit:${Math.round((item.price / item.quantity) * 100)}`
      : `${normalizedName}|${item.unit}|exact:${Math.round(item.quantity * 1000)}:${Math.round(item.price * 100)}`;

    const existingIdx = indexByKey.get(key);
    if (existingIdx === undefined) {
      indexByKey.set(key, result.length);
      baseRawLineByKey.set(key, item.rawLine);
      result.push(item);
      continue;
    }

    const existing = result[existingIdx]!;
    const mergedQuantity = Math.round((existing.quantity + item.quantity) * 1000) / 1000;
    const mergedPrice = Math.round(((existing.price ?? 0) + item.price) * 100) / 100;
    const mergedConfidence = Math.min(existing.confidence, item.confidence);
    const baseRawLine = baseRawLineByKey.get(key) ?? existing.rawLine;

    result[existingIdx] = {
      ...existing,
      barcode: existing.barcode ?? item.barcode ?? null,
      quantity: mergedQuantity,
      price: mergedPrice,
      confidence: mergedConfidence,
      rawLine: `${baseRawLine} (x${mergedQuantity})`,
    };
  }

  return result;
}

function mapAfipUnitToken(rawUnit: string): MeasurementUnit {
  const lower = rawUnit.trim().toLowerCase();
  if (lower.startsWith('kg') || lower.startsWith('kilo')) return 'kg';
  if (lower === 'g' || lower.startsWith('gr') || lower.startsWith('gramo')) return 'g';
  if (lower === 'l' || lower.startsWith('lt') || lower.startsWith('litro')) return 'L';
  if (lower === 'ml' || lower === 'cc' || lower.startsWith('mililitro')) return 'ml';
  if (lower.startsWith('paq') || lower.startsWith('pack') || lower.startsWith('bolsa')) {
    return 'paquete';
  }
  return 'unidad';
}

function normalizeAfipNumericText(text: string): string {
  return (
    text
      // Repair OCR lowercase/uppercase o inside thousands/decimal groups (e.g. "696.ooo,oo" -> "696.000,00")
      .replace(/([.,])\s*([0-9oO]{2,4})(?=[.,\s]|$)/g, (_, sep: string, grp: string) => {
        return `${sep}${grp.replace(/[oO]/g, '0')}`;
      })
      .replace(/([.,])\s*([0-9oO]{2,4})(?=[.,\s]|$)/g, (_, sep: string, grp: string) => {
        return `${sep}${grp.replace(/[oO]/g, '0')}`;
      })
      // Repair OCR I/l before thousands dot (e.g. "I .331" -> "1.331")
      .replace(/(^|\s)[Il]\s*\.\s*(\d{3})\b/g, '$11.$2')
      // Collapse internal spaces around thousands dots and decimal commas (e.g. "1. 804. 950, 00" -> "1.804.950,00")
      .replace(/(\d)\s*\.\s*(\d{3})\b/g, '$1.$2')
      .replace(/(\d)\s*\.\s*(\d{3})\b/g, '$1.$2')
      .replace(/(\d)\s*,\s*(\d{2,4})\b/g, '$1,$2')
      .replace(/(\d)\s*\.\s*(\d{2})\b/g, '$1.$2')
      // Repair split leading digit in thousands prices (e.g. "1 13.645,00" -> "113.645,00")
      .replace(/(^|\s)(\d)\s+(\d{2}\.\d{3}(?:,\d{2,4})?)\b/g, '$1$2$3')
  );
}

function parseAfipTabularRow(
  rowText: string,
  ocrConfidence: number | null,
): {
  readonly item: LocalParsedReceiptItem;
  readonly effectiveUnitPrice: number;
  readonly afipMeta: {
    readonly hadUnitOverlap: boolean;
    readonly hadBareDotOcclusion: boolean;
    readonly bonifPct: number;
    readonly visibleSubtotalDigits: string;
  };
} | null {
  let workingRow = normalizeAfipNumericText(rowText)
    // Collapse OCR space inside decimal quantities before AFIP unit (e.g. "1.  5  unidad" -> "1.5 unidad")
    .replace(
      new RegExp(`(\\d)\\s*([.,])\\s*(\\d{1,3})\\s+(?=${AFIP_UNIT_PATTERN}\\b)`, 'i'),
      '$1$2$3 ',
    );

  // Detect column overlap where "unidades" touched the right-aligned unit price
  // (e.g. "unidades178.024,89", "unidad s960.300,25", "unidad SI 78.024,89", "unidad s 93.590,00")
  let hadUnitOverlap = false;
  let hadBareDotOcclusion = false;
  if (/\bunidades(?=[$sSIl0-9])/i.test(workingRow)) {
    hadUnitOverlap = true;
    workingRow = workingRow.replace(/\bunidades(?=[$sSIl0-9])/i, 'unidades ');
  }

  const unitOverlapRegex = /\b(unidad(?:es|e)?)\s+[sS]\s*([Il1]?\s*\d[\d.,]*)/;
  if (unitOverlapRegex.test(workingRow)) {
    hadUnitOverlap = true;
    workingRow = workingRow.replace(unitOverlapRegex, (_, unitWord: string, rawPrice: string) => {
      const cleanedPrice = rawPrice.replace(/^[Il]\s*/, '1').replace(/\s+/g, '');
      return `${unitWord} ${cleanedPrice}`;
    });
  }

  // Detect occluded leading millions digit before a bare thousands dot right after an AFIP unit
  // (e.g. "1 mes .294.216,00" where leading "1" was occluded -> "1 mes 294.216,00", reconciled via Importe Neto)
  const bareDotAfterUnitRegex = new RegExp(
    `\\b(${AFIP_UNIT_PATTERN})\\s+\\.\\s*(\\d{3}\\.\\d{3}(?:,\\d{2,4})?)`,
    'i',
  );
  if (bareDotAfterUnitRegex.test(workingRow)) {
    hadUnitOverlap = true;
    hadBareDotOcclusion = true;
    workingRow = workingRow.replace(bareDotAfterUnitRegex, '$1 $2');
  }

  const match = AFIP_TABULAR_ROW_REGEX.exec(workingRow);
  if (!match) {
    return null;
  }

  let leftCodeAndDesc = (match[1] ?? '').trim();
  const rawMatchedQty = match[2];
  let quantity = rawMatchedQty ? parseArgentineQuantity(rawMatchedQty) : null;
  const unit = mapAfipUnitToken(match[3] ?? '');
  const unitPrice = parseArgentinePrice(match[4] ?? '');
  const rest = (match[5] ?? '').trim();

  if (unitPrice === null || unitPrice <= 0 || unitPrice > MAX_REASONABLE_UNIT_PRICE) {
    return null;
  }

  const bonifMatch = /(\d+(?:[.,]\d+)?)\s*%/.exec(rest);
  const parsedBonif = bonifMatch?.[1] ? Number(bonifMatch[1].replace(',', '.')) : 0;
  const bonifPct =
    Number.isFinite(parsedBonif) && parsedBonif >= 0 && parsedBonif <= 100 ? parsedBonif : 0;

  const effectiveUnitPrice = Math.round(unitPrice * (1 - bonifPct / 100) * 100) / 100;

  const trailingMatch = TRAILING_PRICE_REGEX.exec(rest);
  const explicitSubtotal = trailingMatch
    ? parseArgentinePrice(trailingMatch[1] ?? '')
    : STANDALONE_PRICE_ONLY_REGEX.test(rest)
      ? parseArgentinePrice(rest)
      : null;

  // Recover missing or mis-captured quantity (e.g. "acero inoxidable 304  m2  25.479,88  509.597,60")
  // using exact division explicitSubtotal / effectiveUnitPrice
  if (explicitSubtotal !== null && effectiveUnitPrice > 0) {
    const ratio = explicitSubtotal / effectiveUnitPrice;
    const roundedRatio = Math.round(ratio * 100) / 100;
    const isCleanQuantity =
      roundedRatio >= 0.01 &&
      roundedRatio <= 100_000 &&
      (Math.abs(ratio - Math.round(ratio)) <= 0.005 || Math.abs(ratio * 2 - Math.round(ratio * 2)) <= 0.005);

    if (quantity === null) {
      if (!isCleanQuantity) {
        return null;
      }
      quantity = Math.abs(ratio - Math.round(ratio)) <= 0.005 ? Math.round(ratio) : roundedRatio;
    } else if (
      rawMatchedQty &&
      Math.abs(quantity * effectiveUnitPrice - explicitSubtotal) > Math.max(2, explicitSubtotal * 0.02) &&
      isCleanQuantity
    ) {
      // The number captured as quantity was actually the tail of the description (e.g. "304" in "acero inoxidable 304")
      leftCodeAndDesc = `${leftCodeAndDesc} ${rawMatchedQty}`.trim();
      quantity = Math.abs(ratio - Math.round(ratio)) <= 0.005 ? Math.round(ratio) : roundedRatio;
    }
  }

  if (quantity === null) {
    return null;
  }

  let skuToken: string | null = null;
  let description = leftCodeAndDesc;
  const skuMatch =
    /^\s*([A-Za-z]{2,5}\s*[-_—–]\s*[0-9OIlSBZ]{1,6}(?:\s+\d{1,2})?|\d{1,14}|-)\s+(.+)$/.exec(
      leftCodeAndDesc,
    );
  if (skuMatch?.[1] && skuMatch[2] && countLetters(skuMatch[2]) >= 3) {
    skuToken = skuMatch[1];
    description = skuMatch[2].trim();
  }

  const cleanName = description.replace(/\s+/g, ' ').trim();
  if (countLetters(cleanName) < 3) {
    return null;
  }
  const formattedName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);

  const computedSubtotal = Math.round(quantity * unitPrice * (1 - bonifPct / 100) * 100) / 100;

  const finalPrice =
    explicitSubtotal !== null &&
    Math.abs(explicitSubtotal - computedSubtotal) <= Math.max(2, computedSubtotal * 0.02)
      ? explicitSubtotal
      : computedSubtotal;

  if (!Number.isFinite(finalPrice) || finalPrice > MAX_REASONABLE_TOTAL_PRICE) {
    return null;
  }

  const isWeightItem = unit === 'kg' || !Number.isInteger(quantity);
  const barcode = skuToken ? normalizeReceiptBarcode(skuToken, { isWeightItem }) : null;
  const location = inferLikelyStorageLocation(formattedName);
  const isDisposableBag = isDisposableBagName(formattedName);
  const confidence = Math.max(0.9, computeParseConfidence(formattedName, finalPrice, ocrConfidence));

  return {
    item: {
      rawLine: rowText,
      name: formattedName,
      barcode,
      quantity,
      unit,
      price: finalPrice,
      confidence,
      location,
      isSelectedByDefault: !isDisposableBag,
    },
    effectiveUnitPrice,
    afipMeta: {
      hadUnitOverlap,
      hadBareDotOcclusion,
      bonifPct,
      visibleSubtotalDigits: rest.replace(/[^0-9]/g, ''),
    },
  };
}

interface AfipSummaryTotals {
  readonly importeNeto: number | null;
  readonly importeTotal: number | null;
  readonly isFacturaA: boolean;
}

function extractAfipSummaryTotals(rows: readonly StitchedReceiptRow[]): AfipSummaryTotals {
  let importeNeto: number | null = null;
  let importeTotal: number | null = null;
  let isFacturaA = false;

  for (const row of rows) {
    const raw = normalizeAfipNumericText(row.text.trim());
    const normalized = normalizeProductName(raw);

    if (/\bfactura\s+a\b|\bcodigo\s*:\s*001\b/i.test(normalized)) {
      isFacturaA = true;
    }

    if (/importe\s+neto\b/i.test(normalized)) {
      const m = TRAILING_PRICE_REGEX.exec(raw);
      const parsed = m ? parseArgentinePrice(m[1] ?? '') : null;
      if (parsed !== null && parsed > 0) {
        importeNeto = parsed;
      }
    }

    if (/(?:^|\s)(?:[tr]\s*o\s*t\s*a\s*l\s*\(|importe\s+total\b)/i.test(normalized)) {
      const m = TRAILING_PRICE_REGEX.exec(raw);
      const parsed = m ? parseArgentinePrice(m[1] ?? '') : null;
      if (parsed !== null && parsed > 0) {
        importeTotal = parsed;
      }
    }
  }

  return { importeNeto, importeTotal, isFacturaA };
}

function reconcileAfipTableOcclusions(
  trackedItems: TrackedParsedItem[],
  summary: AfipSummaryTotals,
): void {
  const overlappedIndices: number[] = [];
  for (let i = 0; i < trackedItems.length; i += 1) {
    if (trackedItems[i]?.afipMeta?.hadUnitOverlap) {
      overlappedIndices.push(i);
    }
  }
  if (overlappedIndices.length === 0) {
    return;
  }

  const candidateTargets: number[] = [];
  if (summary.isFacturaA) {
    if (summary.importeNeto !== null) candidateTargets.push(summary.importeNeto);
    if (summary.importeTotal !== null) candidateTargets.push(summary.importeTotal);
  } else {
    if (summary.importeTotal !== null) candidateTargets.push(summary.importeTotal);
    if (summary.importeNeto !== null) candidateTargets.push(summary.importeNeto);
  }

  if (candidateTargets.length === 0) {
    return;
  }

  const currentSum = trackedItems.reduce((sum, entry) => sum + (entry.item.price ?? 0), 0);
  if (candidateTargets.some((target) => Math.abs(currentSum - target) <= 2)) {
    return;
  }

  for (const targetSum of candidateTargets) {
    const missing = targetSum - currentSum;
    if (missing <= 500_000) {
      continue;
    }

    // A bare thousands dot (".294.216,00") proves that row lost at least 1,000,000;
    // a subtotal column with >= 8 visible digits also indicates a 7+ digit million-scale subtotal.
    const rowRequiresMillions = (idx: number): boolean =>
      trackedItems[idx]?.afipMeta?.hadBareDotOcclusion === true;

    const rowSubtotalWidthScore = (idx: number): number => {
      const meta = trackedItems[idx]?.afipMeta;
      return (meta?.hadBareDotOcclusion ? 100 : 0) + (meta?.visibleSubtotalDigits.length ?? 0);
    };

    const rowMatchesVisibleTail = (price: number, visibleDigits: string): boolean => {
      // Only check the tail when the subtotal column itself shows a 7+ digit uncorrupted million suffix (e.g. "002750000")
      if (visibleDigits.length < 8 || visibleDigits.startsWith('03')) return true;
      const priceDigits = price.toFixed(2).replace('.', '');
      return priceDigits.endsWith(visibleDigits.slice(-7));
    };

    const orderedCandidates = [...overlappedIndices].sort(
      (a, b) => rowSubtotalWidthScore(b) - rowSubtotalWidthScore(a),
    );

    const anyRequiredMillionsCount = overlappedIndices.filter(rowRequiresMillions).length;

    // 1) Try single-row repair (only if <= 1 row requires millions and no other overlapped row contradicts its visible tail)
    if (anyRequiredMillionsCount <= 1) {
      for (const idx of orderedCandidates) {
        if (anyRequiredMillionsCount === 1 && !rowRequiresMillions(idx)) {
          continue;
        }
        const otherOverlappedConsistent = overlappedIndices.every((otherIdx) => {
          if (otherIdx === idx) return true;
          const other = trackedItems[otherIdx]!;
          return rowMatchesVisibleTail(other.item.price ?? 0, other.afipMeta?.visibleSubtotalDigits ?? '');
        });
        if (!otherOverlappedConsistent) {
          continue;
        }

        const entry = trackedItems[idx]!;
        const factor = entry.item.quantity * (1 - (entry.afipMeta?.bonifPct ?? 0) / 100);
        if (factor <= 0) continue;
        const neededUnitDelta = missing / factor;
        const millionsPrefix = Math.round(neededUnitDelta / 1_000_000);
        if (
          millionsPrefix >= 1 &&
          millionsPrefix <= 99 &&
          Math.abs(neededUnitDelta - millionsPrefix * 1_000_000) <= 2
        ) {
          const repairedUnit = (entry.unitPrice ?? 0) + millionsPrefix * 1_000_000;
          const repairedPrice = Math.round(repairedUnit * factor * 100) / 100;
          if (!rowMatchesVisibleTail(repairedPrice, entry.afipMeta?.visibleSubtotalDigits ?? '')) {
            continue;
          }
          entry.unitPrice = repairedUnit;
          entry.item = { ...entry.item, price: repairedPrice };
          return;
        }
      }
    }

    // 2) Try 2-row repair (e.g. both rows >= 1M: "1.294.216" + "2.426.655" or "10.696.000" + "10.027.500")
    if (overlappedIndices.length >= 2) {
      const candidatesPerRow = overlappedIndices.map((idx) => {
        const entry = trackedItems[idx]!;
        const factor = entry.item.quantity * (1 - (entry.afipMeta?.bonifPct ?? 0) / 100);
        const visibleDigits = entry.afipMeta?.visibleSubtotalDigits ?? '';
        const minK = rowRequiresMillions(idx) ? 1 : 0;
        const matches: number[] = [];
        for (let k = minK; k <= 40; k += 1) {
          const testPrice = Math.round(((entry.unitPrice ?? 0) + k * 1_000_000) * factor * 100) / 100;
          if (rowMatchesVisibleTail(testPrice, visibleDigits)) {
            matches.push(k);
          }
        }
        return { idx, factor, matches: matches.length > 0 ? matches : [minK] };
      });

      const first = candidatesPerRow[0]!;
      const second = candidatesPerRow[1]!;
      let bestPair: readonly [number, number] | null = null;
      let bestScore = -1;
      for (const k1 of first.matches) {
        for (const k2 of second.matches) {
          if (k1 === 0 && k2 === 0) continue;
          const added = k1 * 1_000_000 * first.factor + k2 * 1_000_000 * second.factor;
          if (Math.abs(currentSum + added - targetSum) <= 2) {
            // Prefer solutions where every row with >= 8 visible subtotal digits gets k >= 1 and smaller balanced k
            const score =
              (k1 > 0 ? 10 : 0) +
              (k2 > 0 ? 10 : 0) -
              Math.abs(k1 - k2) * 0.01;
            if (score > bestScore) {
              bestScore = score;
              bestPair = [k1, k2];
            }
          }
        }
      }

      if (bestPair) {
        const [k1, k2] = bestPair;
        for (const [entrySpec, k] of [
          [first, k1],
          [second, k2],
        ] as const) {
          if (k > 0) {
            const entry = trackedItems[entrySpec.idx]!;
            const repairedUnit = (entry.unitPrice ?? 0) + k * 1_000_000;
            const repairedPrice = Math.round(repairedUnit * entrySpec.factor * 100) / 100;
            entry.unitPrice = repairedUnit;
            entry.item = { ...entry.item, price: repairedPrice };
          }
        }
        return;
      }
    }
  }
}

function extractReceiptExpectedSubtotal(rows: readonly StitchedReceiptRow[]): number | null {
  let subtotalWithoutDiscounts: number | null = null;
  let totalAmount: number | null = null;
  let hasDiscountBeforeTotal = false;

  for (const row of rows) {
    const raw = row.text.trim();
    const normalized = normalizeProductName(raw);

    if (
      totalAmount === null &&
      (DISCOUNT_OR_PROMO_REGEX.test(normalized) || NEGATIVE_AMOUNT_REGEX.test(raw))
    ) {
      hasDiscountBeforeTotal = true;
    }

    if (/^subtotal\s*(?:sin\s+descuentos|s\s*\/?\s*desc)\b/i.test(normalized)) {
      const m = TRAILING_PRICE_REGEX.exec(raw);
      const parsed = m ? parseArgentinePrice(m[1] ?? '') : null;
      if (parsed !== null && parsed > 0) {
        subtotalWithoutDiscounts = parsed;
      }
    }

    if (
      totalAmount === null &&
      /^(?:t\s*o\s*t\s*a\s*l(?:\s+a\s+pagar|\s+compra|\s+general|\s+neto)?|importe\s+total)\b/i.test(
        normalized,
      )
    ) {
      const m = TRAILING_PRICE_REGEX.exec(raw);
      const parsed = m ? parseArgentinePrice(m[1] ?? '') : null;
      if (parsed !== null && parsed > 0) {
        totalAmount = parsed;
      }
    }
  }

  if (hasDiscountBeforeTotal && subtotalWithoutDiscounts !== null) {
    return subtotalWithoutDiscounts;
  }
  return totalAmount ?? subtotalWithoutDiscounts;
}

function reconcileTrackedItemsMath(
  trackedItems: TrackedParsedItem[],
  detectedReceiptTotal: number | null,
): readonly LocalParsedReceiptItem[] {
  const allHavePrices = trackedItems.every((entry) => entry.item.price !== null);

  for (let idx = 0; idx < trackedItems.length; idx += 1) {
    const entry = trackedItems[idx]!;
    if (entry.unitPrice === null || entry.unitPrice <= 0) {
      continue;
    }

    let item = entry.item;
    const unitPrice = entry.unitPrice;
    const computedTotal = Math.round(item.quantity * unitPrice * 100) / 100;

    if (item.price === null) {
      item = { ...item, price: computedTotal };
    } else if (Math.abs(item.price / 100 - computedTotal) <= Math.max(1, computedTotal * 0.01)) {
      // Repair 100x OCR glitch where a missing decimal comma inflated the right-hand total
      item = { ...item, price: computedTotal };
    }

    const tolerance = Math.max(2, computedTotal * 0.015);
    if (item.price !== null && Math.abs(item.price - computedTotal) <= tolerance) {
      item = {
        ...item,
        confidence: Math.min(0.98, Math.round((item.confidence + 0.05) * 100) / 100),
      };
      entry.item = item;
      continue;
    }

    if (item.price !== null && detectedReceiptTotal !== null && allHavePrices) {
      const otherSum = trackedItems.reduce(
        (sum, candidate, candidateIdx) =>
          candidateIdx === idx ? sum : sum + (candidate.item.price ?? 0),
        0,
      );
      const totalTol = Math.max(2, detectedReceiptTotal * 0.01);
      const errComputed = Math.abs(otherSum + computedTotal - detectedReceiptTotal);
      const errLine = Math.abs(otherSum + item.price - detectedReceiptTotal);

      if (errComputed <= totalTol && errComputed + 1 < errLine) {
        item = {
          ...item,
          price: computedTotal,
          confidence: Math.min(0.96, Math.round((item.confidence + 0.04) * 100) / 100),
        };
      } else if (
        errLine <= totalTol &&
        (item.unit === 'unidad' || item.unit === 'paquete')
      ) {
        const inferredQty = item.price / unitPrice;
        const roundedQty = Math.round(inferredQty);
        if (
          roundedQty >= 1 &&
          roundedQty <= 24 &&
          Math.abs(inferredQty - roundedQty) <= 0.015
        ) {
          item = {
            ...item,
            quantity: roundedQty,
            confidence: Math.min(0.96, Math.round((item.confidence + 0.04) * 100) / 100),
          };
        }
      }
    }

    const finalExpected = Math.round(item.quantity * unitPrice * 100) / 100;
    if (
      item.price !== null &&
      Math.abs(item.price - finalExpected) > Math.max(2, finalExpected * 0.015)
    ) {
      item = {
        ...item,
        confidence: Math.min(item.confidence, 0.65),
      };
    }

    entry.item = item;
  }

  return trackedItems.map((entry) => entry.item);
}

export function applyCropToOcrObservation(
  observation: OcrReceiptObservation,
  crop: ReceiptNormalizedCrop | null | undefined,
): OcrReceiptObservation {
  if (
    !isCustomReceiptCrop(crop) ||
    observation.lines.length === 0 ||
    !observation.lines.some((line) => line.hasBox)
  ) {
    return observation;
  }

  const minX = crop.left * crop.imageWidth;
  const maxX = crop.right * crop.imageWidth;
  const minY = crop.top * crop.imageHeight;
  const maxY = crop.bottom * crop.imageHeight;

  const keptLines = observation.lines.filter((line) => {
    if (!line.hasBox) {
      return true;
    }
    const cx = (line.left + line.right) / 2;
    const cy = (line.top + line.bottom) / 2;
    if (cy < minY || cy > maxY) {
      return false;
    }
    const lineWidth = Math.max(1, line.right - line.left);
    const overlapW = Math.max(0, Math.min(line.right, maxX) - Math.max(line.left, minX));
    return overlapW >= lineWidth * 0.45 || (cx >= minX && cx <= maxX);
  });

  return {
    fullText: keptLines.map((line) => line.text).join('\n'),
    lines: keptLines,
  };
}

export function parseArgentineReceiptFromOcr(
  observation: OcrReceiptObservation,
): LocalParsedReceipt {
  const stitched = stitchHorizontalRows(observation);
  return parseArgentineReceiptFromStitchedRows(stitched);
}

const MAX_MULTI_PHOTO_SEAM_WINDOW = 80;
const MAX_MULTI_PHOTO_EDGE_DROP = 3;

function normalizeSeamRowText(text: string): string {
  return normalizeProductName(text)
    .replace(/([.,])\s*([0-9oO]{2})/g, (_, sep: string, dec: string) => {
      return `${sep}${dec.replace(/[oO]/g, '0')}`;
    })
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSeamRowPrice(text: string): number | null {
  const trailing = TRAILING_PRICE_REGEX.exec(text);
  if (trailing?.[1]) {
    return parseArgentinePrice(trailing[1]);
  }
  const standalone = STANDALONE_PRICE_ONLY_REGEX.exec(text);
  if (standalone?.[1]) {
    return parseArgentinePrice(standalone[1]);
  }
  return null;
}

function computeBigramDice(a: string, b: string): number {
  const compactA = a.replace(/\s+/g, '');
  const compactB = b.replace(/\s+/g, '');
  if (compactA.length < 2 || compactB.length < 2) {
    return compactA === compactB ? 1 : 0;
  }
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < compactA.length - 1; i += 1) {
    const gram = compactA.slice(i, i + 2);
    bigramsA.set(gram, (bigramsA.get(gram) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < compactB.length - 1; i += 1) {
    const gram = compactB.slice(i, i + 2);
    const remaining = bigramsA.get(gram) ?? 0;
    if (remaining > 0) {
      overlap += 1;
      bigramsA.set(gram, remaining - 1);
    }
  }
  return (2 * overlap) / (compactA.length - 1 + (compactB.length - 1));
}

function areSeamRowsEquivalent(
  rowA: StitchedReceiptRow,
  rowB: StitchedReceiptRow,
  allowEdgeTruncation: boolean,
): boolean {
  const priceA = extractSeamRowPrice(rowA.text);
  const priceB = extractSeamRowPrice(rowB.text);
  if (
    priceA !== null &&
    priceB !== null &&
    Math.abs(priceA - priceB) > Math.max(1, Math.min(priceA, priceB) * 0.02)
  ) {
    return false;
  }

  const normA = normalizeSeamRowText(rowA.text);
  const normB = normalizeSeamRowText(rowB.text);
  if (normA.length < 3 || normB.length < 3) {
    return false;
  }
  if (normA === normB) {
    return true;
  }
  if (computeBigramDice(normA, normB) >= 0.8) {
    return true;
  }

  if (allowEdgeTruncation) {
    const shorter = normA.length <= normB.length ? normA : normB;
    const longer = normA.length <= normB.length ? normB : normA;
    const digitCount = (shorter.match(/\d/g) ?? []).length;
    if (shorter.length >= 8 && (countLetters(shorter) >= 4 || digitCount >= 8) && longer.includes(shorter)) {
      return true;
    }
  }

  return false;
}

function pickBetterSeamRow(a: StitchedReceiptRow, b: StitchedReceiptRow): StitchedReceiptRow {
  const priceA = extractSeamRowPrice(a.text);
  const priceB = extractSeamRowPrice(b.text);
  if (priceA !== null && priceB === null) {
    return a;
  }
  if (priceB !== null && priceA === null) {
    return b;
  }
  const confA = a.confidence ?? 0;
  const confB = b.confidence ?? 0;
  if (confB > confA + 0.05) {
    return b;
  }
  if (confA > confB + 0.05) {
    return a;
  }
  return b.text.trim().length >= a.text.trim().length ? b : a;
}

function trimEdgeSeparatorRows(rows: readonly StitchedReceiptRow[]): readonly StitchedReceiptRow[] {
  let start = 0;
  let end = rows.length;
  while (start < end && isSeparatorOrEmpty(rows[start]!.text)) {
    start += 1;
  }
  while (end > start && isSeparatorOrEmpty(rows[end - 1]!.text)) {
    end -= 1;
  }
  return rows.slice(start, end);
}

interface SeamOverlapMatch {
  readonly dropTail: number;
  readonly dropHead: number;
  readonly overlapLen: number;
  readonly matchedCount: number;
}

function isSubstantiveSeamContentRow(row: StitchedReceiptRow): boolean {
  const raw = row.text.trim();
  if (!raw || isSeparatorOrEmpty(raw)) {
    return false;
  }
  const normalized = normalizeProductName(raw);
  if (!normalized || normalized.length < 3) {
    return false;
  }
  if (
    SECTION_CATEGORY_HEADERS.has(normalized) ||
    isHeaderOrFiscalNoise(raw, normalized) ||
    SUMMARY_OR_PAYMENT_REGEX.test(normalized) ||
    FOOTER_CUTOFF_REGEX.test(normalized)
  ) {
    return false;
  }
  return true;
}

const SEAM_OFFSETS: ReadonlyArray<readonly [number, number]> = (() => {
  const pairs: Array<readonly [number, number]> = [];
  for (let totalDrop = 0; totalDrop <= MAX_MULTI_PHOTO_EDGE_DROP * 2; totalDrop += 1) {
    for (let dropTail = 0; dropTail <= MAX_MULTI_PHOTO_EDGE_DROP; dropTail += 1) {
      const dropHead = totalDrop - dropTail;
      if (dropHead >= 0 && dropHead <= MAX_MULTI_PHOTO_EDGE_DROP) {
        pairs.push([dropTail, dropHead]);
      }
    }
  }
  return pairs;
})();

function findSeamOverlap(
  prevRows: readonly StitchedReceiptRow[],
  nextRows: readonly StitchedReceiptRow[],
): SeamOverlapMatch | null {
  if (prevRows.length === 0 || nextRows.length === 0) {
    return null;
  }

  let bestMatch: SeamOverlapMatch | null = null;

  for (const [dropTail, dropHead] of SEAM_OFFSETS) {
    const maxK = Math.min(
      MAX_MULTI_PHOTO_SEAM_WINDOW,
      prevRows.length - dropTail,
      nextRows.length - dropHead,
    );
    const minK = dropTail === 0 && dropHead === 0 ? 1 : 2;
    for (let k = maxK; k >= minK; k -= 1) {
      let matchedCount = 0;
      let substantiveMatchedCount = 0;
      const flags: boolean[] = [];
      for (let j = 0; j < k; j += 1) {
        const rowA = prevRows[prevRows.length - dropTail - k + j]!;
        const rowB = nextRows[dropHead + j]!;
        const allowEdge = j === 0 || j === k - 1;
        const eq = areSeamRowsEquivalent(rowA, rowB, allowEdge);
        flags.push(eq);
        if (eq) {
          matchedCount += 1;
          if (isSubstantiveSeamContentRow(rowA) || isSubstantiveSeamContentRow(rowB)) {
            substantiveMatchedCount += 1;
          }
        }
      }

      if (substantiveMatchedCount === 0) {
        continue;
      }

      if (k === 1) {
        if (matchedCount !== 1) continue;
        const rowA = prevRows[prevRows.length - 1]!;
        const rowB = nextRows[0]!;
        const normA = normalizeSeamRowText(rowA.text);
        const normB = normalizeSeamRowText(rowB.text);
        if (
          Math.min(normA.length, normB.length) < 6 ||
          SECTION_CATEGORY_HEADERS.has(normA) ||
          SECTION_CATEGORY_HEADERS.has(normB)
        ) {
          continue;
        }
      } else {
        const required = Math.max(2, Math.ceil(k * 0.75));
        const hasStartAnchor = Boolean(flags[0] || flags[1]);
        const hasEndAnchor = Boolean(flags[k - 1] || flags[k - 2]);
        if (matchedCount < required || !hasStartAnchor || !hasEndAnchor) {
          continue;
        }
      }

      if (
        bestMatch === null ||
        matchedCount > bestMatch.matchedCount ||
        (matchedCount === bestMatch.matchedCount &&
          dropTail + dropHead < bestMatch.dropTail + bestMatch.dropHead)
      ) {
        bestMatch = { dropTail, dropHead, overlapLen: k, matchedCount };
      }
      break;
    }
  }

  return bestMatch;
}

function applySeamOverlap(
  prevRows: readonly StitchedReceiptRow[],
  nextRows: readonly StitchedReceiptRow[],
  match: SeamOverlapMatch,
): {
  readonly mergedPrefixAndSeam: readonly StitchedReceiptRow[];
  readonly suffixAfterSeam: readonly StitchedReceiptRow[];
} {
  const { dropTail, dropHead, overlapLen } = match;
  const prefix = prevRows.slice(0, prevRows.length - dropTail - overlapLen);
  const seam: StitchedReceiptRow[] = [];
  for (let j = 0; j < overlapLen; j += 1) {
    const rowA = prevRows[prevRows.length - dropTail - overlapLen + j]!;
    const rowB = nextRows[dropHead + j]!;
    seam.push(pickBetterSeamRow(rowA, rowB));
  }
  const suffixAfterSeam = nextRows.slice(dropHead + overlapLen);
  return {
    mergedPrefixAndSeam: [...prefix, ...seam],
    suffixAfterSeam,
  };
}

function mergeTwoPhotoRowStreams(
  prevRows: readonly StitchedReceiptRow[],
  nextRows: readonly StitchedReceiptRow[],
): readonly StitchedReceiptRow[] {
  if (prevRows.length === 0) return nextRows;
  if (nextRows.length === 0) return prevRows;

  const bestMatch = findSeamOverlap(prevRows, nextRows);
  if (!bestMatch) {
    return [...prevRows, ...nextRows];
  }

  const { mergedPrefixAndSeam, suffixAfterSeam } = applySeamOverlap(prevRows, nextRows, bestMatch);
  return [...mergedPrefixAndSeam, ...suffixAfterSeam];
}

export function mergeMultiPhotoStitchedRows(
  photoRowsList: ReadonlyArray<readonly StitchedReceiptRow[]>,
): readonly StitchedReceiptRow[] {
  const nonEmpty = photoRowsList
    .map(trimEdgeSeparatorRows)
    .filter((rows) => rows.length > 0);
  if (nonEmpty.length === 0) {
    return [];
  }
  let merged: readonly StitchedReceiptRow[] = nonEmpty[0]!;
  for (let idx = 1; idx < nonEmpty.length; idx += 1) {
    merged = mergeTwoPhotoRowStreams(merged, nonEmpty[idx]!);
  }
  return merged;
}

interface InternalSegmentParseResult {
  readonly parsed: LocalParsedReceipt;
  readonly hitTerminalFooter: boolean;
  readonly cutoffRowIndex: number;
  readonly sawAfipTable: boolean;
  readonly hasFinalAfipTotalOrCae: boolean;
}

function combineSegmentMerchants(segments: readonly LocalParsedReceipt[]): string | null {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const seg of segments) {
    const candidate = seg.merchant?.trim();
    if (!candidate) {
      continue;
    }
    const key = normalizeProductName(candidate);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(candidate);
  }
  return unique.length > 0 ? unique.join(' + ') : null;
}

export function parseArgentineReceiptFromMultiOcr(
  observations: readonly OcrReceiptObservation[],
): LocalParsedReceipt {
  if (observations.length === 0) {
    return {
      merchant: null,
      purchaseDate: null,
      rawText: '',
      stitchedRows: [],
      items: [],
    };
  }
  if (observations.length === 1) {
    return parseArgentineReceiptFromOcr(observations[0]!);
  }

  const nonEmptyPhotos = observations
    .map((obs) => trimEdgeSeparatorRows(stitchHorizontalRows(obs)))
    .filter((rows) => rows.length > 0);

  if (nonEmptyPhotos.length === 0) {
    return {
      merchant: null,
      purchaseDate: null,
      rawText: '',
      stitchedRows: [],
      items: [],
    };
  }
  if (nonEmptyPhotos.length === 1) {
    return parseArgentineReceiptFromStitchedRows(nonEmptyPhotos[0]!);
  }

  const completedSegments: LocalParsedReceipt[] = [];
  let currentSegmentRows: readonly StitchedReceiptRow[] = nonEmptyPhotos[0]!;

  for (let idx = 1; idx < nonEmptyPhotos.length; idx += 1) {
    const nextPhotoRows = nonEmptyPhotos[idx]!;
    if (currentSegmentRows.length === 0) {
      currentSegmentRows = nextPhotoRows;
      continue;
    }

    const segInfo = parseStitchedSegmentInternal(currentSegmentRows);
    const nextHasAfipHeader = nextPhotoRows.some((row) =>
      AFIP_TABLE_HEADER_REGEX.test(row.text.trim()),
    );
    const isMultiPageIncompleteAfip =
      segInfo.sawAfipTable && !segInfo.hasFinalAfipTotalOrCae && nextHasAfipHeader;
    const isSegmentComplete = segInfo.hitTerminalFooter && !isMultiPageIncompleteAfip;

    if (!isSegmentComplete) {
      currentSegmentRows = mergeTwoPhotoRowStreams(currentSegmentRows, nextPhotoRows);
      continue;
    }

    // Current segment already reached a terminal receipt footer (e.g. TOTAL).
    // Check if nextPhotoRows is an overlapping re-shot of the bottom of that same receipt.
    const activeWithFooter = currentSegmentRows.slice(
      0,
      Math.min(currentSegmentRows.length, segInfo.cutoffRowIndex + 1),
    );
    const activeBeforeFooter = currentSegmentRows.slice(0, segInfo.cutoffRowIndex);
    const overlapCandidates: ReadonlyArray<readonly StitchedReceiptRow[]> = [
      activeWithFooter,
      activeBeforeFooter,
      currentSegmentRows,
    ];

    let matchedCandidate: {
      readonly baseRows: readonly StitchedReceiptRow[];
      readonly match: SeamOverlapMatch;
    } | null = null;

    for (const baseRows of overlapCandidates) {
      if (baseRows.length === 0) {
        continue;
      }
      const match = findSeamOverlap(baseRows, nextPhotoRows);
      if (match) {
        matchedCandidate = { baseRows, match };
        break;
      }
    }

    if (matchedCandidate) {
      const { mergedPrefixAndSeam, suffixAfterSeam } = applySeamOverlap(
        matchedCandidate.baseRows,
        nextPhotoRows,
        matchedCandidate.match,
      );
      completedSegments.push(parseStitchedSegmentInternal(mergedPrefixAndSeam).parsed);
      currentSegmentRows = suffixAfterSeam;
    } else {
      completedSegments.push(segInfo.parsed);
      currentSegmentRows = nextPhotoRows;
    }
  }

  if (currentSegmentRows.length > 0) {
    completedSegments.push(parseStitchedSegmentInternal(currentSegmentRows).parsed);
  }

  const segmentsWithItems = completedSegments.filter((seg) => seg.items.length > 0);
  const metadataSource = segmentsWithItems.length > 0 ? segmentsWithItems : completedSegments;
  const allStitchedRows = nonEmptyPhotos.flatMap((rows) => rows.map((row) => row.text));

  return {
    merchant: combineSegmentMerchants(metadataSource),
    purchaseDate: metadataSource.find((seg) => seg.purchaseDate !== null)?.purchaseDate ?? null,
    rawText: allStitchedRows.join('\n'),
    stitchedRows: allStitchedRows,
    items: segmentsWithItems.flatMap((seg) => seg.items),
  };
}

function parseArgentineReceiptFromStitchedRows(
  stitched: readonly StitchedReceiptRow[],
): LocalParsedReceipt {
  return parseStitchedSegmentInternal(stitched).parsed;
}

function parseStitchedSegmentInternal(
  stitched: readonly StitchedReceiptRow[],
): InternalSegmentParseResult {
  const merchant = extractMerchant(stitched);
  const purchaseDate = extractPurchaseDate(stitched);
  const detectedReceiptTotal = extractReceiptExpectedSubtotal(stitched);

  let lastAfipHeaderRowIndex = -1;
  for (let i = 0; i < stitched.length; i += 1) {
    if (AFIP_TABLE_HEADER_REGEX.test(stitched[i]!.text.trim())) {
      lastAfipHeaderRowIndex = i;
    }
  }

  const trackedItems: TrackedParsedItem[] = [];
  let pendingQuantity: StandaloneQuantityInfo | null = null;
  let pendingDescription: PendingDescription | null = null;
  let pendingBarcode: string | null = null;
  let pendingPricedCode: {
    readonly rawLine: string;
    readonly price: number;
    readonly barcode: string | null;
  } | null = null;
  let skipNextCancelledDescription = false;
  let inAfipTable = false;
  let lastAfipItemIndex: number | null = null;
  let lastItemFromPrefixQuantity = false;
  let lastItemRawDescription: string | null = null;
  let lastItemHadExplicitQuantity = false;
  let lastItemAcceptsTrailingBarcode = false;
  let lastItemNeedsPriceRecovery = false;
  let sawAfipTable = false;
  let hitTerminalFooter = false;
  let cutoffRowIndex = stitched.length;

  for (let rowIndex = 0; rowIndex < stitched.length; rowIndex += 1) {
    const row = stitched[rowIndex]!;
    const rawText = row.text.trim();
    if (!rawText || isSeparatorOrEmpty(rawText)) {
      pendingDescription = null;
      pendingBarcode = null;
      pendingPricedCode = null;
      skipNextCancelledDescription = false;
      lastItemFromPrefixQuantity = false;
      lastItemRawDescription = null;
      lastItemHadExplicitQuantity = false;
      lastItemAcceptsTrailingBarcode = false;
      lastItemNeedsPriceRecovery = false;
      continue;
    }

    let workingRawText = rawText;
    let normalized = normalizeProductName(workingRawText);

    // AFIP Electronic Invoice (Factura A/B/C) tabular mode
    if (AFIP_TABLE_HEADER_REGEX.test(workingRawText)) {
      inAfipTable = true;
      sawAfipTable = true;
      lastAfipItemIndex = null;
      pendingDescription = null;
      pendingQuantity = null;
      pendingBarcode = null;
      pendingPricedCode = null;
      lastItemFromPrefixQuantity = false;
      lastItemRawDescription = null;
      lastItemHadExplicitQuantity = false;
      lastItemAcceptsTrailingBarcode = false;
      lastItemNeedsPriceRecovery = false;
      continue;
    }

    if (inAfipTable) {
      if (AFIP_TABLE_FOOTER_REGEX.test(normalized) || FOOTER_CUTOFF_REGEX.test(normalized)) {
        inAfipTable = false;
        lastAfipItemIndex = null;
        if (trackedItems.length > 0 && rowIndex >= lastAfipHeaderRowIndex) {
          hitTerminalFooter = true;
          cutoffRowIndex = rowIndex;
          break;
        }
        continue;
      }

      if (AFIP_TABLE_SUBHEADER_REGEX.test(normalized)) {
        continue;
      }

      const afipRow = parseAfipTabularRow(workingRawText, row.confidence);
      if (afipRow) {
        trackedItems.push({
          item: afipRow.item,
          unitPrice: afipRow.effectiveUnitPrice,
          afipMeta: afipRow.afipMeta,
        });
        lastAfipItemIndex = trackedItems.length - 1;
        continue;
      }

      if (
        lastAfipItemIndex !== null &&
        !TRAILING_PRICE_REGEX.test(workingRawText) &&
        countLetters(workingRawText) >= 2 &&
        !isHeaderOrFiscalNoise(workingRawText, normalized)
      ) {
        const prevEntry = trackedItems[lastAfipItemIndex]!;
        const prev = prevEntry.item;
        const mergedName = `${prev.name} ${workingRawText}`.replace(/\s+/g, ' ').trim();
        prevEntry.item = {
          ...prev,
          name: mergedName,
          location: inferLikelyStorageLocation(mergedName),
          rawLine: `${prev.rawLine} ${workingRawText}`,
        };
      }
      continue;
    }

    if (trackedItems.length > 0 && FOOTER_CUTOFF_REGEX.test(normalized) && rowIndex >= lastAfipHeaderRowIndex) {
      hitTerminalFooter = true;
      cutoffRowIndex = rowIndex;
      break;
    }

    // 0) Ignore Coto sub-tray weigh-scale barcode breakdowns (e.g. "1.085 x 02517414010856")
    if (SUB_TRAY_SCALE_BARCODE_REGEX.test(workingRawText)) {
      pendingDescription = null;
      pendingQuantity = null;
      pendingBarcode = null;
      pendingPricedCode = null;
      lastItemFromPrefixQuantity = false;
      lastItemRawDescription = null;
      lastItemHadExplicitQuantity = false;
      lastItemAcceptsTrailingBarcode = false;
      lastItemNeedsPriceRecovery = false;
      continue;
    }

    // 0b) Ignore Hasar negative void/cancellation multiplier rows (e.g. "77939401329 -2.000 X 12.47 -4,98")
    if (
      /(?:^|\s)-\d+(?:[.,]\d{1,3})?\s*[xX*]\s*\d/.test(workingRawText) &&
      NEGATIVE_AMOUNT_REGEX.test(workingRawText)
    ) {
      pendingDescription = null;
      pendingQuantity = null;
      pendingBarcode = null;
      pendingPricedCode = null;
      skipNextCancelledDescription = true;
      lastItemFromPrefixQuantity = false;
      lastItemRawDescription = null;
      lastItemHadExplicitQuantity = false;
      lastItemAcceptsTrailingBarcode = false;
      lastItemNeedsPriceRecovery = false;
      continue;
    }

    // 1) Standalone "qty x unitPrice ... [total]" row (checked before NEGATIVE_AMOUNT_REGEX for tilted discounts)
    const standaloneQty = parseStandaloneQuantityRow(workingRawText, row.confidence);
    if (standaloneQty) {
      pendingPricedCode = null;
      skipNextCancelledDescription = false;
      lastItemFromPrefixQuantity = false;
      lastItemNeedsPriceRecovery = false;
      if (
        !standaloneQty.hasLeadingSku &&
        pendingDescription &&
        (standaloneQty.hasExplicitTotal || standaloneQty.hasEmbeddedBarcode)
      ) {
        // Case A: Post-line multiplier pairs with buffered unpriced description above (e.g. Cencosud/Easy/Carrefour)
        const item = buildParsedItem({
          rawLine: `${pendingDescription.text} | ${workingRawText}`,
          descriptionPart: pendingDescription.text,
          price: standaloneQty.totalPrice,
          quantity: standaloneQty.quantity,
          unit: standaloneQty.unit,
          appliedExplicitQuantity: true,
          ocrConfidence: pendingDescription.confidence ?? standaloneQty.confidence,
          candidateBarcode: standaloneQty.rawBarcodeToken ?? pendingBarcode,
        });
        if (item) {
          trackedItems.push({ item, unitPrice: standaloneQty.unitPrice });
          lastItemRawDescription = pendingDescription.text;
          lastItemHadExplicitQuantity = true;
          lastItemAcceptsTrailingBarcode = item.barcode === null;
        } else {
          lastItemRawDescription = null;
          lastItemHadExplicitQuantity = false;
          lastItemAcceptsTrailingBarcode = false;
        }
        pendingDescription = null;
        pendingQuantity = null;
        pendingBarcode = null;
      } else if (
        !standaloneQty.hasLeadingSku &&
        pendingDescription === null &&
        trackedItems.length > 0 &&
        !lastItemHadExplicitQuantity &&
        lastItemRawDescription !== null
      ) {
        // Case B: Cencosud/Easy post-line "qty x unitPrice / EAN" whose right-hand total stitched onto Line 1 above
        const prevEntry = trackedItems[trackedItems.length - 1]!;
        const prev = prevEntry.item;
        const matchesPrevTotal =
          prev.price !== null &&
          Math.abs(prev.price - standaloneQty.totalPrice) <= Math.max(2, prev.price * 0.01);

        if (standaloneQty.hasEmbeddedBarcode || matchesPrevTotal) {
          const updatedItem = buildParsedItem({
            rawLine: `${prev.rawLine} | ${workingRawText}`,
            descriptionPart: lastItemRawDescription,
            price: matchesPrevTotal ? (prev.price ?? standaloneQty.totalPrice) : standaloneQty.totalPrice,
            quantity: standaloneQty.quantity,
            unit: standaloneQty.unit,
            appliedExplicitQuantity: true,
            ocrConfidence: prev.confidence,
            candidateBarcode: standaloneQty.rawBarcodeToken ?? prev.barcode ?? pendingBarcode,
          });
          if (updatedItem) {
            trackedItems[trackedItems.length - 1] = {
              item: updatedItem,
              unitPrice: standaloneQty.unitPrice,
            };
            lastItemAcceptsTrailingBarcode = updatedItem.barcode === null;
          } else {
            lastItemAcceptsTrailingBarcode = false;
          }
          lastItemHadExplicitQuantity = true;
          pendingQuantity = null;
          pendingBarcode = null;
          continue;
        }
        pendingDescription = null;
        pendingQuantity = standaloneQty;
        lastItemRawDescription = null;
        lastItemHadExplicitQuantity = false;
        lastItemAcceptsTrailingBarcode = false;
      } else {
        // Case C: Prefix multiplier for the upcoming item (e.g. Carrefour/Coto/Chinese grocery "2X @19.00" or POS "PLU 0.428 X $15.33")
        pendingDescription = null;
        pendingQuantity = standaloneQty;
        lastItemRawDescription = null;
        lastItemHadExplicitQuantity = false;
        lastItemAcceptsTrailingBarcode = false;
      }
      continue;
    }

    // 2) Dual-code Coto PLU + EAN line without price (tilted photo where price drifted onto next row)
    if (PLU_EAN_ONLY_REGEX.test(workingRawText)) {
      pendingPricedCode = null;
      lastItemAcceptsTrailingBarcode = false;
      const skuBarcode = extractBarcodeFromPrefixOrSku(
        workingRawText,
        pendingQuantity !== null &&
          (pendingQuantity.unit === 'kg' || !Number.isInteger(pendingQuantity.quantity)),
      );
      if (pendingDescription) {
        const item = buildParsedItem({
          rawLine: `${pendingDescription.text} | ${workingRawText}`,
          descriptionPart: pendingDescription.text,
          price: pendingQuantity?.totalPrice ?? null,
          quantity: pendingQuantity?.quantity ?? 1,
          unit: pendingQuantity?.unit ?? 'unidad',
          appliedExplicitQuantity: pendingQuantity !== null,
          ocrConfidence: pendingDescription.confidence ?? row.confidence,
          candidateBarcode: skuBarcode ?? pendingQuantity?.rawBarcodeToken ?? pendingBarcode,
        });
        if (item) {
          trackedItems.push({ item, unitPrice: pendingQuantity?.unitPrice ?? null });
          lastItemRawDescription = pendingDescription.text;
          lastItemHadExplicitQuantity = pendingQuantity !== null;
          lastItemNeedsPriceRecovery = item.price === null;
        } else {
          lastItemRawDescription = null;
          lastItemHadExplicitQuantity = false;
          lastItemNeedsPriceRecovery = false;
        }
      } else {
        lastItemRawDescription = null;
        lastItemHadExplicitQuantity = false;
        lastItemNeedsPriceRecovery = false;
      }
      pendingDescription = null;
      pendingQuantity = null;
      pendingBarcode = null;
      lastItemFromPrefixQuantity = false;
      continue;
    }

    // 2b) Standalone barcode line: attach to immediately preceding Carrefour Case A item if missing barcode,
    // otherwise buffer for upcoming item
    if (STANDALONE_BARCODE_REGEX.test(workingRawText)) {
      pendingPricedCode = null;
      lastItemNeedsPriceRecovery = false;
      const validStandalone = normalizeReceiptBarcode(workingRawText);
      if (validStandalone !== null) {
        if (
          lastItemAcceptsTrailingBarcode &&
          trackedItems.length > 0 &&
          trackedItems[trackedItems.length - 1]!.item.barcode === null
        ) {
          const prevEntry = trackedItems[trackedItems.length - 1]!;
          prevEntry.item = {
            ...prevEntry.item,
            barcode: validStandalone,
          };
          lastItemAcceptsTrailingBarcode = false;
          continue;
        }
        pendingBarcode = validStandalone;
        lastItemFromPrefixQuantity = false;
        lastItemRawDescription = null;
        lastItemHadExplicitQuantity = false;
        lastItemAcceptsTrailingBarcode = false;
        continue;
      }
      pendingQuantity = null;
      pendingDescription = null;
      pendingBarcode = null;
      lastItemFromPrefixQuantity = false;
      lastItemRawDescription = null;
      lastItemHadExplicitQuantity = false;
      lastItemAcceptsTrailingBarcode = false;
      continue;
    }

    // 2c) Handle negative-amount lines: skip real discounts/promos, but rescue product descriptions
    // whose right end absorbed a shifted "-discount" from the previous tilted Coto item
    if (NEGATIVE_AMOUNT_REGEX.test(workingRawText)) {
      const beforeNeg = workingRawText.replace(NEGATIVE_AMOUNT_REGEX, '').trim();
      const normBeforeNeg = normalizeProductName(beforeNeg);
      const isActualDiscountOrSummary =
        countLetters(beforeNeg) < 3 ||
        SECTION_CATEGORY_HEADERS.has(normBeforeNeg) ||
        isHeaderOrFiscalNoise(beforeNeg, normBeforeNeg) ||
        SUMMARY_OR_PAYMENT_REGEX.test(normBeforeNeg) ||
        DISCOUNT_OR_PROMO_REGEX.test(normBeforeNeg) ||
        DISCOUNT_OR_PROMO_ANYWHERE_REGEX.test(normBeforeNeg);

      if (isActualDiscountOrSummary) {
        pendingQuantity = null;
        pendingDescription = null;
        pendingBarcode = null;
        pendingPricedCode = null;
        skipNextCancelledDescription = false;
        lastItemFromPrefixQuantity = false;
        lastItemRawDescription = null;
        lastItemHadExplicitQuantity = false;
        lastItemAcceptsTrailingBarcode = false;
        lastItemNeedsPriceRecovery = false;
        continue;
      }

      workingRawText = beforeNeg;
      normalized = normBeforeNeg;
    }

    if (
      SECTION_CATEGORY_HEADERS.has(normalized) ||
      isHeaderOrFiscalNoise(workingRawText, normalized) ||
      SUMMARY_OR_PAYMENT_REGEX.test(normalized) ||
      DISCOUNT_OR_PROMO_REGEX.test(normalized)
    ) {
      // Recover positive price that drifted 1 line down onto a Coto promo/Mercado Pago row
      if (
        lastItemNeedsPriceRecovery &&
        trackedItems.length > 0 &&
        trackedItems[trackedItems.length - 1]!.item.price === null &&
        (DISCOUNT_OR_PROMO_REGEX.test(normalized) ||
          DISCOUNT_OR_PROMO_ANYWHERE_REGEX.test(normalized) ||
          /^mercado\s*pag/i.test(normalized))
      ) {
        const recoveredMatch =
          TRAILING_PRICE_REGEX.exec(workingRawText) ?? /(?:\s+)(\d{3,6}),\s*$/.exec(workingRawText);
        if (recoveredMatch?.[1]) {
          const recoveredPrice = parseArgentinePrice(
            recoveredMatch[1].endsWith(',') ? `${recoveredMatch[1]}00` : recoveredMatch[1],
          );
          if (recoveredPrice !== null && recoveredPrice > 0) {
            const prevEntry = trackedItems[trackedItems.length - 1]!;
            prevEntry.item = {
              ...prevEntry.item,
              price: recoveredPrice,
              confidence: Math.max(prevEntry.item.confidence, 0.78),
            };
          }
        }
      }
      pendingQuantity = null;
      pendingDescription = null;
      pendingBarcode = null;
      pendingPricedCode = null;
      skipNextCancelledDescription = false;
      lastItemFromPrefixQuantity = false;
      lastItemRawDescription = null;
      lastItemHadExplicitQuantity = false;
      lastItemAcceptsTrailingBarcode = false;
      lastItemNeedsPriceRecovery = false;
      continue;
    }

    lastItemAcceptsTrailingBarcode = false;
    lastItemNeedsPriceRecovery = false;

    if (merchant && workingRawText === merchant && !TRAILING_PRICE_REGEX.test(workingRawText)) {
      pendingDescription = null;
      pendingBarcode = null;
      pendingPricedCode = null;
      lastItemFromPrefixQuantity = false;
      lastItemRawDescription = null;
      lastItemHadExplicitQuantity = false;
      continue;
    }

    // 3) Standalone price-only row (curved receipt where right-hand price landed on next row)
    const standalonePriceMatch = STANDALONE_PRICE_ONLY_REGEX.exec(workingRawText);
    if (standalonePriceMatch) {
      pendingPricedCode = null;
      const parsedPrice = parseArgentinePrice(standalonePriceMatch[1] ?? '');
      if (pendingDescription && parsedPrice !== null) {
        const item = buildParsedItem({
          rawLine: `${pendingDescription.text}  ${workingRawText}`,
          descriptionPart: pendingDescription.text,
          price: parsedPrice,
          quantity: pendingQuantity?.quantity ?? 1,
          unit: pendingQuantity?.unit ?? 'unidad',
          appliedExplicitQuantity: pendingQuantity !== null,
          ocrConfidence: pendingDescription.confidence ?? row.confidence,
          candidateBarcode: pendingQuantity?.rawBarcodeToken ?? pendingBarcode,
        });
        if (item) {
          trackedItems.push({ item, unitPrice: pendingQuantity?.unitPrice ?? null });
          lastItemRawDescription = pendingDescription.text;
          lastItemHadExplicitQuantity = pendingQuantity !== null;
        } else {
          lastItemRawDescription = null;
          lastItemHadExplicitQuantity = false;
        }
      } else if (lastItemFromPrefixQuantity && parsedPrice !== null && trackedItems.length > 0) {
        const prevEntry = trackedItems[trackedItems.length - 1]!;
        prevEntry.item = { ...prevEntry.item, price: parsedPrice };
      } else {
        lastItemRawDescription = null;
        lastItemHadExplicitQuantity = false;
      }
      pendingDescription = null;
      pendingQuantity = null;
      pendingBarcode = null;
      lastItemFromPrefixQuantity = false;
      continue;
    }

    // 4) Row with inline trailing price (either "PRODUCT  PRICE", Coto "<PLU> <EAN>  PRICE", or Hasar "<EAN> (21,00)  PRICE")
    const priceMatch = TRAILING_PRICE_REGEX.exec(workingRawText);
    if (priceMatch) {
      const price = parseArgentinePrice(priceMatch[1] ?? '');
      const descriptionPart = workingRawText.slice(0, priceMatch.index).trim();
      const isContainerSizeNotPrice =
        !(priceMatch[1] ?? '').includes('$') &&
        price !== null &&
        price < 10 &&
        /\b(?:pet|bot|botella|env|pack|sachet|tetra|tet|lata|bidon)\s*$/i.test(descriptionPart);

      if (!isContainerSizeNotPrice) {
        skipNextCancelledDescription = false;
        const descWithoutVat = descriptionPart
          .replace(/\(\s*[0-9a-zA-Z]{1,2}[.,]\d{1,2}\s*%?\s*\)/g, '')
          .replace(/\b[0-9a-zA-Z]{1,2}[.,]\d{2}\)\s*$/g, '')
          .trim();
        const isCodeOnlyPrefix =
          (descWithoutVat.length > 0 &&
            countLetters(descWithoutVat) === 0 &&
            /^[0-9\s-]+$/.test(descWithoutVat)) ||
          (descWithoutVat.split(/\s+/).length === 1 &&
            normalizeReceiptBarcode(descWithoutVat) !== null);

        if (price !== null && isCodeOnlyPrefix) {
          const skuBarcode = extractBarcodeFromPrefixOrSku(
            descWithoutVat,
            pendingQuantity !== null &&
              (pendingQuantity.unit === 'kg' || !Number.isInteger(pendingQuantity.quantity)),
          );
          if (pendingDescription) {
            const item = buildParsedItem({
              rawLine: `${pendingDescription.text} | ${workingRawText}`,
              descriptionPart: pendingDescription.text,
              price,
              quantity: pendingQuantity?.quantity ?? 1,
              unit: pendingQuantity?.unit ?? 'unidad',
              appliedExplicitQuantity: pendingQuantity !== null,
              ocrConfidence: pendingDescription.confidence ?? row.confidence,
              candidateBarcode: skuBarcode ?? pendingQuantity?.rawBarcodeToken ?? pendingBarcode,
            });
            if (item) {
              trackedItems.push({ item, unitPrice: pendingQuantity?.unitPrice ?? null });
              lastItemRawDescription = pendingDescription.text;
              lastItemHadExplicitQuantity = pendingQuantity !== null;
            } else {
              lastItemRawDescription = null;
              lastItemHadExplicitQuantity = false;
            }
            pendingPricedCode = null;
          } else if (lastItemFromPrefixQuantity && trackedItems.length > 0) {
            const prevEntry = trackedItems[trackedItems.length - 1]!;
            const prev = prevEntry.item;
            const prevIsWeight = prev.unit === 'kg' || !Number.isInteger(prev.quantity);
            const resolvedSku = extractBarcodeFromPrefixOrSku(descWithoutVat, prevIsWeight);
            prevEntry.item = {
              ...prev,
              price,
              barcode: prev.barcode ?? resolvedSku ?? null,
              rawLine: `${prev.rawLine} | ${workingRawText}`,
            };
            pendingPricedCode = null;
          } else {
            // Hasar fiscal printer format: "<BARCODE> [(21,00)]  <PRICE>" appears on the line ABOVE the description
            pendingPricedCode = {
              rawLine: workingRawText,
              price,
              barcode: skuBarcode,
            };
            lastItemRawDescription = null;
            lastItemHadExplicitQuantity = false;
          }
          pendingDescription = null;
          pendingQuantity = null;
          pendingBarcode = null;
          lastItemFromPrefixQuantity = false;
          continue;
        }

        pendingDescription = null;
        pendingPricedCode = null;
        lastItemFromPrefixQuantity = false;

        if (price !== null && countLetters(descriptionPart) >= 3) {
          const item = buildParsedItem({
            rawLine: pendingQuantity ? `${pendingQuantity.rawLine} | ${workingRawText}` : workingRawText,
            descriptionPart,
            price,
            quantity: pendingQuantity?.quantity ?? 1,
            unit: pendingQuantity?.unit ?? 'unidad',
            appliedExplicitQuantity: pendingQuantity !== null,
            ocrConfidence: row.confidence,
            candidateBarcode: pendingQuantity?.rawBarcodeToken ?? pendingBarcode,
          });
          if (item) {
            trackedItems.push({ item, unitPrice: pendingQuantity?.unitPrice ?? null });
            lastItemRawDescription = descriptionPart;
            lastItemHadExplicitQuantity = pendingQuantity !== null;
          } else {
            lastItemRawDescription = null;
            lastItemHadExplicitQuantity = false;
          }
        } else {
          lastItemRawDescription = null;
          lastItemHadExplicitQuantity = false;
        }
        pendingQuantity = null;
        pendingBarcode = null;
        continue;
      }
    }

    // 5) Unpriced text row: consumes preceding cancellation, "qty x unitPrice", priced Hasar barcode, OR buffers as candidate
    if (countLetters(workingRawText) < 3) {
      continue;
    }

    if (skipNextCancelledDescription) {
      skipNextCancelledDescription = false;
      continue;
    }

    if (pendingQuantity) {
      const item = buildParsedItem({
        rawLine: `${pendingQuantity.rawLine} | ${workingRawText}`,
        descriptionPart: workingRawText,
        price: pendingQuantity.totalPrice,
        quantity: pendingQuantity.quantity,
        unit: pendingQuantity.unit,
        appliedExplicitQuantity: true,
        ocrConfidence: row.confidence ?? pendingQuantity.confidence,
        candidateBarcode: pendingQuantity.rawBarcodeToken ?? pendingBarcode,
      });
      if (item) {
        trackedItems.push({ item, unitPrice: pendingQuantity.unitPrice });
        lastItemFromPrefixQuantity = true;
        lastItemRawDescription = workingRawText;
        lastItemHadExplicitQuantity = true;
      } else {
        lastItemRawDescription = null;
        lastItemHadExplicitQuantity = false;
      }
      pendingQuantity = null;
      pendingDescription = null;
      pendingPricedCode = null;
      pendingBarcode = null;
      continue;
    }

    if (pendingPricedCode) {
      const item = buildParsedItem({
        rawLine: `${pendingPricedCode.rawLine} | ${workingRawText}`,
        descriptionPart: workingRawText,
        price: pendingPricedCode.price,
        quantity: 1,
        unit: 'unidad',
        appliedExplicitQuantity: false,
        ocrConfidence: row.confidence,
        candidateBarcode: pendingPricedCode.barcode ?? pendingBarcode,
      });
      if (item) {
        trackedItems.push({ item, unitPrice: null });
        lastItemRawDescription = workingRawText;
        lastItemHadExplicitQuantity = false;
      } else {
        lastItemRawDescription = null;
        lastItemHadExplicitQuantity = false;
      }
      pendingPricedCode = null;
      pendingDescription = null;
      pendingBarcode = null;
      lastItemFromPrefixQuantity = false;
      continue;
    }

    // Measure-only continuation line right below a prefix-quantity item (e.g. Carrefour "PAN ARTESANAL BIMBO" / "X 500 GRS")
    const measureContinuation = MEASURE_CONTINUATION_LINE_REGEX.exec(workingRawText);
    if (measureContinuation?.[1] && lastItemFromPrefixQuantity && trackedItems.length > 0) {
      const formattedMeasure = formatMeasureToken(measureContinuation[1].replace(/\s+/g, ''));
      if (formattedMeasure) {
        const prevEntry = trackedItems[trackedItems.length - 1]!;
        const prev = prevEntry.item;
        prevEntry.item = {
          ...prev,
          name: `${prev.name} ${formattedMeasure}`.trim(),
          rawLine: `${prev.rawLine} ${workingRawText}`,
        };
        continue;
      }
    }

    lastItemFromPrefixQuantity = false;
    if (pendingDescription && pendingDescription.text.length <= 28 && workingRawText.length <= 26) {
      pendingDescription = {
        text: `${pendingDescription.text} ${workingRawText}`,
        confidence: pendingDescription.confidence ?? row.confidence,
      };
    } else {
      pendingDescription = {
        text: workingRawText,
        confidence: row.confidence,
      };
    }
  }

  if (sawAfipTable) {
    const afipSummary = extractAfipSummaryTotals(stitched);
    reconcileAfipTableOcclusions(trackedItems, afipSummary);
  }

  const reconciledItems = reconcileTrackedItemsMath(trackedItems, detectedReceiptTotal);
  const hasFinalAfipTotalOrCae = stitched.some((r) =>
    /(?:[tr]\s*o\s*t\s*a\s*l\s*\(|importe\s+total\b|c\.?\s*a\.?\s*e\.?\s*(?:n[°ºo.]?\s*)?:?\s*\d{8,})/i.test(
      r.text,
    ),
  );

  return {
    parsed: {
      merchant,
      purchaseDate,
      rawText: stitched.map((row) => row.text).join('\n'),
      stitchedRows: stitched.map((row) => row.text),
      items: consolidateIdenticalPricedItems(reconciledItems),
    },
    hitTerminalFooter,
    cutoffRowIndex,
    sawAfipTable,
    hasFinalAfipTotalOrCae,
  };
}
