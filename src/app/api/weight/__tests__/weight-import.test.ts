import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyTableMutation,
  getLatestWeightLog,
  resetServerDbForTests,
} from '@/lib/db/server-db';
import { POST } from '../import/route';

describe('POST /api/weight/import', () => {
  const originalShortcutKey = process.env.SHORTCUT_API_KEY;

  beforeEach(async () => {
    resetServerDbForTests();
    await applyTableMutation({ table: 'weightLogs', op: 'clear' });
    process.env.SHORTCUT_API_KEY = 'shortcut-secret';
  });

  afterEach(() => {
    if (originalShortcutKey === undefined) {
      delete process.env.SHORTCUT_API_KEY;
    } else {
      process.env.SHORTCUT_API_KEY = originalShortcutKey;
    }
    resetServerDbForTests();
  });

  it('rejects missing auth and invalid body, then upserts apple_health weigh-in', async () => {
    const unauthorized = await POST(
      new Request('http://localhost/api/weight/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weight_kg: 76.5 }),
      })
    );
    expect(unauthorized.status).toBe(401);

    const badBody = await POST(
      new Request('http://localhost/api/weight/import', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer shortcut-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ weight_kg: -1 }),
      })
    );
    expect(badBody.status).toBe(400);

    const ok = await POST(
      new Request('http://localhost/api/weight/import', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer shortcut-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          weight_kg: 76.5,
          date: '2026-11-30',
          tz: 'America/New_York',
        }),
      })
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as {
      ok: boolean;
      id: string;
      weight_kg: number;
      source: string;
    };
    expect(body.ok).toBe(true);
    expect(body.id).toBe('w_apple_health_2026-11-30');
    expect(body.weight_kg).toBe(76.5);
    expect(body.source).toBe('apple_health');

    const stored = await getLatestWeightLog('2026-11-30');
    expect(stored?.weightKg).toBe(76.5);
    expect(stored?.source).toBe('apple_health');

    const update = await POST(
      new Request('http://localhost/api/weight/import', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer shortcut-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          weight_lb: 170,
          date: '2026-11-30',
        }),
      })
    );
    expect(update.status).toBe(200);
    const updatedBody = (await update.json()) as { weight_kg: number; id: string };
    expect(updatedBody.id).toBe('w_apple_health_2026-11-30');
    expect(updatedBody.weight_kg).toBeCloseTo(77.11, 1);

    const after = await getLatestWeightLog('2026-11-30');
    expect(after?.id).toBe('w_apple_health_2026-11-30');
  });
});
