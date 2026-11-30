import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';

export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : null;
}

export function verifyShortcutApiKey(candidate: string, secret: string): boolean {
  if (!secret || !candidate) return false;
  const digestA = crypto.createHmac('sha256', secret).update(candidate, 'utf8').digest();
  const digestB = crypto.createHmac('sha256', secret).update(secret, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function getConfiguredShortcutApiKey(): string {
  return process.env.SHORTCUT_API_KEY?.trim() ?? '';
}

/** Returns the configured secret, or an error Response if missing/unauthorized. */
export function requireShortcutAuth(
  request: Request
): { secret: string } | { response: NextResponse } {
  const secret = getConfiguredShortcutApiKey();
  if (!secret) {
    return {
      response: NextResponse.json(
        { error: 'SHORTCUT_API_KEY is not configured on the server.' },
        { status: 503, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const token = extractBearerToken(request.headers.get('authorization'));
  if (!token || !verifyShortcutApiKey(token, secret)) {
    return {
      response: NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  return { secret };
}
