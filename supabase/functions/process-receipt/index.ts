import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';
import {
  GeminiReceiptInterpreter,
  inferLikelyLocation,
  isDisposableBagLine,
  LOW_CONFIDENCE_THRESHOLD,
  OpenAiCompatibleReceiptInterpreter,
  ReceiptInterpreter,
  StubReceiptInterpreter,
} from './interpreter.ts';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_OCR_TIMEOUT_MS = 30_000;

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function getRequiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value || !value.trim()) {
    throw new Error(`MISSING_ENV:${name}`);
  }
  return value.trim();
}

function buildInterpreter(): ReceiptInterpreter {
  const apiKey = (
    Deno.env.get('GEMINI_API_KEY') ??
    Deno.env.get('OCR_PROVIDER_API_KEY') ??
    ''
  ).trim();
  const rawProvider = (Deno.env.get('OCR_PROVIDER') ?? '').trim().toLowerCase();
  const parsedTimeout = Number(Deno.env.get('OCR_REQUEST_TIMEOUT_MS') ?? String(DEFAULT_OCR_TIMEOUT_MS));
  const timeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : DEFAULT_OCR_TIMEOUT_MS;

  if (rawProvider === 'stub') {
    return new StubReceiptInterpreter();
  }

  if (rawProvider === 'openai_compatible') {
    if (!apiKey) {
      throw new Error('OCR_API_KEY_NOT_CONFIGURED');
    }
    const model = getRequiredEnv('OCR_PROVIDER_MODEL');
    const baseUrl = getRequiredEnv('OCR_PROVIDER_BASE_URL').replace(/\/+$/, '');
    return new OpenAiCompatibleReceiptInterpreter(apiKey, model, baseUrl, timeoutMs);
  }

  if (rawProvider === 'gemini' || rawProvider === '') {
    if (!apiKey) {
      throw new Error('OCR_API_KEY_NOT_CONFIGURED');
    }
    const model = (Deno.env.get('OCR_PROVIDER_MODEL') ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
    const baseUrl = (
      Deno.env.get('OCR_PROVIDER_BASE_URL') ?? DEFAULT_GEMINI_BASE_URL
    )
      .trim()
      .replace(/\/+$/, '') || DEFAULT_GEMINI_BASE_URL;
    return new GeminiReceiptInterpreter(apiKey, model, baseUrl, timeoutMs);
  }

  throw new Error(`UNSUPPORTED_OCR_PROVIDER:${rawProvider}`);
}

function inferMimeType(storagePath: string, blobType: string): string {
  if (ALLOWED_MIME_TYPES.has(blobType)) {
    return blobType;
  }
  const lower = storagePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const correlationId = crypto.randomUUID();
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'UNAUTHORIZED' }, 401);
  }

  let body: { receiptId?: unknown; householdId?: unknown };
  try {
    body = (await req.json()) as { receiptId?: unknown; householdId?: unknown };
  } catch {
    return jsonResponse({ error: 'INVALID_JSON' }, 400);
  }

  const receiptId = typeof body.receiptId === 'string' ? body.receiptId : '';
  const householdId = typeof body.householdId === 'string' ? body.householdId : '';
  if (!UUID_REGEX.test(receiptId) || !UUID_REGEX.test(householdId)) {
    return jsonResponse({ error: 'INVALID_IDENTIFIERS' }, 400);
  }

  const supabaseUrl = getRequiredEnv('SUPABASE_URL');
  const serviceRoleKey = getRequiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const token = authHeader.replace('Bearer ', '').trim();
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData.user) {
    return jsonResponse({ error: 'UNAUTHORIZED' }, 401);
  }

  const { data: membership } = await supabase
    .from('household_members')
    .select('role, access_expires_at')
    .eq('household_id', householdId)
    .eq('user_id', userData.user.id)
    .maybeSingle();

  const isMembershipExpired =
    typeof membership?.access_expires_at === 'string' &&
    Date.parse(membership.access_expires_at) <= Date.now();

  if (!membership || isMembershipExpired) {
    return jsonResponse({ error: 'FORBIDDEN' }, 403);
  }

  const { data: receipt, error: receiptError } = await supabase
    .from('receipts')
    .select('id, household_id, storage_path, status')
    .eq('id', receiptId)
    .eq('household_id', householdId)
    .maybeSingle();

  if (receiptError || !receipt) {
    return jsonResponse({ error: 'RECEIPT_NOT_FOUND' }, 404);
  }

  if (receipt.status === 'needs_review' || receipt.status === 'confirmed') {
    return jsonResponse({ receiptId, status: receipt.status, idempotent: true }, 200);
  }

  if (receipt.status !== 'uploaded' && receipt.status !== 'failed') {
    return jsonResponse({ error: 'INVALID_RECEIPT_STATUS' }, 409);
  }

  await supabase
    .from('receipts')
    .update({ status: 'processing', error_message: null })
    .eq('id', receiptId);

  try {
    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from('receipt-images')
      .download(receipt.storage_path);

    if (downloadError || !fileBlob) {
      throw new Error('STORAGE_DOWNLOAD_FAILED');
    }

    if (fileBlob.size > MAX_FILE_SIZE_BYTES) {
      throw new Error('FILE_TOO_LARGE');
    }

    const mimeType = inferMimeType(receipt.storage_path, fileBlob.type);
    const bytes = new Uint8Array(await fileBlob.arrayBuffer());
    const interpreter = buildInterpreter();
    const parsed = await interpreter.interpret(bytes, mimeType);

    if (parsed.items.length === 0) {
      throw new Error('OCR_NO_ITEMS_DETECTED');
    }

    await supabase.from('receipt_items').delete().eq('receipt_id', receiptId);

    const rows = parsed.items.map((item) => {
      const lowConfidence =
        item.confidence === null || item.confidence < LOW_CONFIDENCE_THRESHOLD;
      const missingCoreField = !item.name || item.quantity === null;
      const resolvedLocation = item.location ?? inferLikelyLocation(item.name ?? item.raw_line);
      const isBag = isDisposableBagLine(item.name ?? item.raw_line);
      return {
        receipt_id: receiptId,
        raw_line: item.raw_line,
        detected_name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        price: item.price,
        confidence: item.confidence,
        needs_review: lowConfidence || missingCoreField,
        is_selected: !missingCoreField && !isBag,
        confirmed_name: item.name,
        confirmed_quantity: item.quantity,
        confirmed_unit: item.unit,
        confirmed_location: resolvedLocation,
      };
    });

    const { error: insertItemsError } = await supabase.from('receipt_items').insert(rows);
    if (insertItemsError) {
      throw new Error('RECEIPT_ITEMS_PERSISTENCE_FAILED');
    }

    await supabase
      .from('receipts')
      .update({
        status: 'needs_review',
        merchant: parsed.merchant,
        purchase_date: parsed.purchase_date,
        raw_text: parsed.raw_text,
        error_message: null,
      })
      .eq('id', receiptId);

    console.info(
      JSON.stringify({
        level: 'INFO',
        correlationId,
        action: 'process_receipt_completed',
        receiptId,
        itemCount: rows.length,
      }),
    );

    return jsonResponse({ receiptId, status: 'needs_review', itemCount: rows.length }, 200);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'PROCESSING_FAILED';
    await supabase
      .from('receipts')
      .update({ status: 'failed', error_message: code })
      .eq('id', receiptId);

    console.error(
      JSON.stringify({
        level: 'ERROR',
        correlationId,
        action: 'process_receipt_failed',
        receiptId,
        errorCode: code,
      }),
    );

    return jsonResponse({ error: code }, 422);
  }
});
