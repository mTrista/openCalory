import { describe, it, expect } from 'vitest';
import { buildNotionExportPayload } from '../build-export';
import type { FoodLogEntry, WeightLogEntry } from '@/types/nutrition';

function makeLog(overrides: Partial<FoodLogEntry> & Pick<FoodLogEntry, 'id' | 'date' | 'name'>): FoodLogEntry {
  return {
    foodId: 'food-1',
    source: 'custom_food',
    amount: 1,
    unit: 'serving',
    nutritionSnapshot: {
      calories: 100,
      protein: 10,
      carbs: 20,
      fat: 5,
      fiber: 2,
      micros: {},
    },
    createdAt: 1,
    ...overrides,
  };
}

describe('buildNotionExportPayload', () => {
  it('builds daily summary, food, and weigh-in rows for the lookback window', () => {
    const foodLogs: FoodLogEntry[] = [
      makeLog({ id: 'a', date: '2026-11-29', name: 'Oats', createdAt: 1 }),
      makeLog({
        id: 'b',
        date: '2026-11-29',
        name: 'Eggs',
        createdAt: 2,
        nutritionSnapshot: {
          calories: 140,
          protein: 12,
          carbs: 1,
          fat: 10,
          fiber: 0,
          micros: {},
        },
      }),
    ];
    const weightLogs: WeightLogEntry[] = [
      {
        id: 'w1',
        date: '2026-11-29',
        weightKg: 62.4,
        source: 'manual',
        recordedAt: '2026-11-29T08:00:00.000Z',
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const payload = buildNotionExportPayload(foodLogs, weightLogs, {
      days: 7,
      timeZone: 'America/New_York',
      // Fix "today" indirectly by using dates within a wide window relative to real today —
      // tests run on 2026-11-30 in this environment.
    });

    expect(payload.rows.some((r) => r.kind === '每日汇总')).toBe(true);
    expect(payload.rows.some((r) => r.kind === '饮食条目' && r.name === 'Oats')).toBe(true);
    expect(payload.rows.some((r) => r.kind === '称重' && r.weightKg === 62.4)).toBe(true);
  });

  it('returns empty rows when nothing is in range', () => {
    const payload = buildNotionExportPayload(
      [makeLog({ id: 'old', date: '2020-01-01', name: 'Ancient' })],
      [],
      { days: 7, timeZone: 'America/New_York' }
    );
    expect(payload.rows).toEqual([]);
  });
});
