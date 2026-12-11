export type RecoveryLinkParseResult =
  | { readonly kind: 'tokens'; readonly accessToken: string; readonly refreshToken: string }
  | { readonly kind: 'invalid'; readonly reason: 'expired' | 'malformed' };

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function parseKeyValuePairs(source: string, into: Map<string, string>): void {
  if (source.length === 0) {
    return;
  }
  for (const pair of source.split('&')) {
    if (pair.length === 0) {
      continue;
    }
    const separatorIndex = pair.indexOf('=');
    const rawKey = separatorIndex >= 0 ? pair.slice(0, separatorIndex) : pair;
    const rawValue = separatorIndex >= 0 ? pair.slice(separatorIndex + 1) : '';
    into.set(safeDecode(rawKey), safeDecode(rawValue));
  }
}

function collectLinkParams(rawUrl: string): Map<string, string> {
  const params = new Map<string, string>();
  const hashIndex = rawUrl.indexOf('#');
  const beforeHash = hashIndex >= 0 ? rawUrl.slice(0, hashIndex) : rawUrl;
  const hash = hashIndex >= 0 ? rawUrl.slice(hashIndex + 1) : '';
  const queryIndex = beforeHash.indexOf('?');
  const query = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : '';

  parseKeyValuePairs(query, params);
  parseKeyValuePairs(hash, params);
  return params;
}

/**
 * Supabase recovery emails redirect back to the app with the session tokens in the URL
 * fragment (`#access_token=...&refresh_token=...&type=recovery`) or with an error
 * (`#error=access_denied&error_code=otp_expired`). Pure function: no network, no SDK.
 */
export function parseRecoveryLink(rawUrl: string): RecoveryLinkParseResult {
  const params = collectLinkParams(rawUrl.trim());

  const errorCode = params.get('error_code');
  if (errorCode || params.has('error')) {
    return { kind: 'invalid', reason: errorCode === 'otp_expired' ? 'expired' : 'malformed' };
  }

  const linkType = params.get('type');
  if (linkType !== undefined && linkType !== 'recovery') {
    return { kind: 'invalid', reason: 'malformed' };
  }

  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (!accessToken || !refreshToken) {
    return { kind: 'invalid', reason: 'malformed' };
  }

  return { kind: 'tokens', accessToken, refreshToken };
}
