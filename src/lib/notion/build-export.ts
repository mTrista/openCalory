import { aggregateDailySummary } from '@/lib/nutrition/daily-summary';
import { resolveGoalsForDate, DEFAULT_RDA_MICROS } from '@/lib/nutrition/goals';
import type { FoodLogEntry, UserGoals, WeightLogEntry } from '@/types/nutrition';
import type { NotionExportPayload, NotionExportRow } from './export-rows';

const FALLBACK_GOALS: UserGoals = {
  id: 'active',
  dailyCalories: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 65,
  fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS },
  mealSlots: [],
  updatedAt: 0,
};

const MAX_ROWS = 100;

function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

function todayYmd(timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export interface BuildNotionExportOptions {
  /** Inclusive lookback window in days (default 7). */
  days?: number;
  timeZone?: string;
  goals?: UserGoals | null;
  /** Prefer denser daily summaries; omit individual food rows when over cap. */
  preferSummaries?: boolean;
}

/**
 * Builds Notion export rows from local IndexedDB snapshots.
 * Priority under the 100-row cap: daily summaries → weigh-ins → food entries.
 */
export function buildNotionExportPayload(
  foodLogs: FoodLogEntry[],
  weightLogs: WeightLogEntry[],
  options: BuildNotionExportOptions = {}
): NotionExportPayload {
  const days = Math.max(1, Math.min(90, options.days ?? 7));
  const end = todayYmd(options.timeZone);
  const start = shiftYmd(end, -(days - 1));
  const goals = options.goals ?? FALLBACK_GOALS;
  const preferSummaries = options.preferSummaries !== false;

  const inRange = (date: string) => date >= start && date <= end;

  const logsInRange = (foodLogs ?? []).filter((l) => l?.date && inRange(l.date));
  const weightsInRange = (weightLogs ?? []).filter((w) => w?.date && inRange(w.date));

  const logsByDate = new Map<string, FoodLogEntry[]>();
  for (const entry of logsInRange) {
    const bucket = logsByDate.get(entry.date);
    if (bucket) bucket.push(entry);
    else logsByDate.set(entry.date, [entry]);
  }

  const summaryRows: NotionExportRow[] = [...logsByDate.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((date) => {
      const dayLogs = logsByDate.get(date) ?? [];
      const dayGoals = resolveGoalsForDate(goals, date);
      const summary = aggregateDailySummary(dayLogs, dayGoals);
      return {
        name: `${date} 每日汇总`,
        date,
        kind: '每日汇总' as const,
        calories: round1(summary.calories.consumed),
        proteinG: round1(summary.protein.consumed),
        carbsG: round1(summary.carbs.consumed),
        fatG: round1(summary.fat.consumed),
        note: `${summary.logsCount} 条饮食`,
      };
    });

  const weightRows: NotionExportRow[] = [...weightsInRange]
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.recordedAt.localeCompare(b.recordedAt) ||
        a.id.localeCompare(b.id)
    )
    .map((w) => ({
      name: `${w.date} 称重`,
      date: w.date,
      kind: '称重' as const,
      weightKg: round1(w.weightKg),
      note: w.note || (w.source === 'apple_health' ? 'Apple Health' : null),
    }));

  const foodRows: NotionExportRow[] = [...logsInRange]
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
        a.id.localeCompare(b.id)
    )
    .map((log) => ({
      name: log.name.slice(0, 200),
      date: log.date,
      kind: '饮食条目' as const,
      calories: round1(log.nutritionSnapshot?.calories ?? 0),
      proteinG: round1(log.nutritionSnapshot?.protein ?? 0),
      carbsG: round1(log.nutritionSnapshot?.carbs ?? 0),
      fatG: round1(log.nutritionSnapshot?.fat ?? 0),
      note: [log.mealSlot, log.note].filter(Boolean).join(' · ') || null,
    }));

  let rows: NotionExportRow[];
  if (preferSummaries) {
    rows = [...summaryRows, ...weightRows];
    const remaining = MAX_ROWS - rows.length;
    if (remaining > 0) rows = [...rows, ...foodRows.slice(0, remaining)];
  } else {
    rows = [...foodRows, ...summaryRows, ...weightRows].slice(0, MAX_ROWS);
  }

  if (rows.length > MAX_ROWS) rows = rows.slice(0, MAX_ROWS);

  return {
    rows,
    exportedAt: new Date().toISOString(),
  };
}

export { MAX_ROWS as NOTION_EXPORT_MAX_ROWS };
