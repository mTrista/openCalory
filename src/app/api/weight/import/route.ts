import { NextResponse } from 'next/server';
import { requireShortcutAuth } from '@/lib/auth/shortcut-auth';
import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import {
  applyTableMutation,
  getLatestWeightLog,
  recordShortcutSyncTimestamp,
} from '@/lib/db/server-db';
import type { WeightLogEntry } from '@/types/nutrition';

export const dynamic = 'force-dynamic';

const KG_TO_LB = 2.20462;
const LB_TO_KG = 1 / KG_TO_LB;
const DEFAULT_TIMEZONE = 'America/New_York';

function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() + 1 === month &&
    check.getUTCDate() === day
  );
}

function getTodayDateInTimezone(timeZone: string, now: Date = new Date()): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (!year || !month || !day) return null;
    return `${year}-${month}-${day}`;
  } catch {
    return null;
  }
}

function parsePositiveNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value.trim());
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

/**
 * POST /api/weight/import
 * Body JSON: { weight_kg?: number, weight_lb?: number, date?: YYYY-MM-DD, tz?: IANA, recorded_at?: ISO }
 * Auth: Authorization: Bearer <SHORTCUT_API_KEY>
 *
 * Upserts one Apple Health weigh-in per calendar day (stable id w_apple_health_<date>).
 * After import, open the app and tap Sync Now to pull into the local diary.
 */
export async function POST(request: Request) {
  const auth = requireShortcutAuth(request);
  if ('response' in auth) return auth.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const weightKgDirect = parsePositiveNumber(body.weight_kg ?? body.weightKg);
  const weightLb = parsePositiveNumber(body.weight_lb ?? body.weightLb);
  const weightKg =
    weightKgDirect ?? (weightLb !== null ? weightLb * LB_TO_KG : null);

  if (weightKg === null || weightKg < 20 || weightKg > 400) {
    return NextResponse.json(
      {
        error:
          'Provide a valid weight_kg (or weight_lb) between 20–400 kg equivalent.',
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const dateParam =
    typeof body.date === 'string' ? body.date.trim() : '';
  const tzParam =
    typeof body.tz === 'string'
      ? body.tz.trim()
      : typeof body.timezone === 'string'
        ? body.timezone.trim()
        : '';

  let targetDate: string;
  if (dateParam) {
    if (!isValidIsoDate(dateParam)) {
      return NextResponse.json(
        { error: 'Invalid date. Expected YYYY-MM-DD.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    targetDate = dateParam;
  } else {
    const timeZone = tzParam || DEFAULT_TIMEZONE;
    const resolved = getTodayDateInTimezone(timeZone);
    if (!resolved) {
      return NextResponse.json(
        { error: 'Invalid tz. Expected a valid IANA timezone.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    targetDate = resolved;
  }

  const recordedAtRaw =
    typeof body.recorded_at === 'string'
      ? body.recorded_at.trim()
      : typeof body.recordedAt === 'string'
        ? body.recordedAt.trim()
        : '';
  const recordedAt =
    recordedAtRaw && !Number.isNaN(Date.parse(recordedAtRaw))
      ? new Date(recordedAtRaw).toISOString()
      : new Date().toISOString();

  const nowMs = Date.now();
  const id = `w_apple_health_${targetDate}`;
  const existing = await getLatestWeightLog(targetDate);
  const reuseCreatedAt =
    existing?.id === id && typeof existing.createdAt === 'number'
      ? existing.createdAt
      : nowMs;

  const entry: WeightLogEntry = {
    id,
    date: targetDate,
    weightKg: Number(weightKg.toFixed(2)),
    source: 'apple_health',
    recordedAt,
    createdAt: reuseCreatedAt,
    updatedAt: nowMs,
    note: 'Imported from Apple Health',
  };

  try {
    await applyTableMutation({
      table: 'weightLogs',
      op: 'put',
      values: [entry],
    });
    await recordShortcutSyncTimestamp();

    return NextResponse.json(
      {
        ok: true,
        id: entry.id,
        date: entry.date,
        weight_kg: entry.weightKg,
        weight_lb: Number((entry.weightKg * KG_TO_LB).toFixed(2)),
        recorded_at: entry.recordedAt,
        source: entry.source,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    console.error('Failed to import Apple Health weigh-in:', err);
    return NextResponse.json(
      { error: 'Failed to import weigh-in.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
