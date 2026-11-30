'use client';

import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, BarChart3, Plus, Scale } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { aggregateDailySummary } from '@/lib/nutrition/daily-summary';
import {
  buildWeeklyCheckInProposal,
  computeAdaptiveTdee,
  toLocalIsoDate,
  type AdaptiveTdeeResult,
} from '@/lib/nutrition/adaptive-tdee';
import { computeRangeAnalytics, type RangeDays } from '@/lib/nutrition/analytics';
import { AppShell } from '@/components/shell/app-shell';
import { SettingsHeaderLink } from '@/components/shell/settings-header-link';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { InfoPopover } from '@/components/ui/info-popover';
import { WeightTrendChart } from '@/components/trends/weight-trend-chart';
import { TdeeChart } from '@/components/trends/tdee-chart';
import { IntakeTrendChart } from '@/components/trends/intake-trend-chart';
import { WeeklyCheckInCard } from '@/components/trends/weekly-checkin-card';
import { WeightHistoryList } from '@/components/trends/weight-history-list';
import { formatInt, formatWeight } from '@/components/trends/chart-utils';
import { MicronutrientPanel } from '@/components/dashboard/micronutrient-panel';
import {
  AnimatedNumber,
  PageStagger,
  ScrollReveal,
  StaggerItem,
} from '@/components/motion/motion-primitives';
import { useLoggerStore } from '@/stores/logger-store';
import { triggerHaptic } from '@/lib/motion';
import { useT } from '@/i18n/provider';
import type { FoodLogEntry, UserGoals, WeightLogEntry } from '@/types/nutrition';

const RANGE_VALUES = ['7', '14', '30', '90'] as const;
const RANGE_LABEL_KEYS = {
  '7': 'trends.range7d',
  '14': 'trends.range14d',
  '30': 'trends.range30d',
  '90': 'trends.range90d',
} as const;

function offsetIsoDate(iso: string, dayOffset: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + dayOffset);
  const nextY = date.getFullYear();
  const nextM = String(date.getMonth() + 1).padStart(2, '0');
  const nextD = String(date.getDate()).padStart(2, '0');
  return `${nextY}-${nextM}-${nextD}`;
}

function computeRollingWeeklySummary(logs: FoodLogEntry[], goals: UserGoals) {
  const loggedDays = new Set(logs.map((l) => l.date)).size;
  if (loggedDays <= 1) {
    return aggregateDailySummary(logs, goals);
  }
  const factor = 1 / loggedDays;
  const scaled: FoodLogEntry[] = logs.map((l) => {
    const snap = l.nutritionSnapshot;
    const scaledMicros: Record<string, number> = {};
    if (snap?.micros) {
      for (const [k, v] of Object.entries(snap.micros)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          scaledMicros[k] = v * factor;
        }
      }
    }
    return {
      ...l,
      nutritionSnapshot: {
        calories: (snap?.calories ?? 0) * factor,
        protein: (snap?.protein ?? 0) * factor,
        carbs: (snap?.carbs ?? 0) * factor,
        fat: (snap?.fat ?? 0) * factor,
        fiber: (snap?.fiber ?? 0) * factor,
        micros: scaledMicros,
      },
    };
  });
  return aggregateDailySummary(scaled, goals);
}

function formatSignedKcal(val: number): string {
  const rounded = Math.round(val);
  if (rounded > 0) return `+${formatInt(rounded)}`;
  if (rounded < 0) return `-${formatInt(Math.abs(rounded))}`;
  return '0';
}

export default function TrendsPage() {
  const t = useT();
  const intakeModeOptions = [
    { value: 'calories' as const, label: t('trends.calories') },
    { value: 'macros' as const, label: t('trends.macros') },
  ];
  const [today, setToday] = useState<string>(() => toLocalIsoDate(Date.now()));
  const [nowMs, setNowMs] = useState<number>(0);

  React.useEffect(() => {
    const current = Date.now();
    setNowMs(current);
    setToday(toLocalIsoDate(current));
  }, []);

  const queryStartDate = useMemo(() => offsetIsoDate(today, -89), [today]);

  const [rangeStr, setRangeStr] = useState<'7' | '14' | '30' | '90'>('30');
  const [intakeMode, setIntakeMode] = useState<'calories' | 'macros'>('calories');
  const openSheet = useLoggerStore((s) => s.openSheet);
  const setEditingWeight = useLoggerStore((s) => s.setEditingWeight);

  const rangeDays = Number(rangeStr) as RangeDays;
  const rangeStartDate = useMemo(
    () => offsetIsoDate(today, -(rangeDays - 1)),
    [today, rangeDays],
  );
  const weekStartDate = useMemo(() => offsetIsoDate(today, -6), [today]);

  const foodLogs = useLiveQuery(
    () =>
      db.foodLogs
        .where('date')
        .between(queryStartDate, today, true, true)
        .toArray(),
    [queryStartDate, today],
  );

  const weightLogs = useLiveQuery(() => db.weightLogs.toArray(), []);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);

  const fallbackGoals: UserGoals = useMemo(
    () => ({
      id: 'active',
      dailyCalories: 2000,
      proteinG: 150,
      carbsG: 200,
      fatG: 65,
      fiberG: 30,
      micronutrientTargets: { ...DEFAULT_RDA_MICROS },
      mealSlots: [],
      weightUnit: 'kg',
      updatedAt: 0,
    }),
    [],
  );

  const activeGoals = userGoals ?? fallbackGoals;
  const weightUnit: 'kg' | 'lb' = activeGoals.weightUnit === 'lb' ? 'lb' : 'kg';

  const safeFoodLogs = useMemo(() => foodLogs ?? [], [foodLogs]);
  const safeWeightLogs = useMemo(() => weightLogs ?? [], [weightLogs]);

  const adaptive = useMemo(
    () =>
      computeAdaptiveTdee({
        weights: safeWeightLogs,
        foodLogs: safeFoodLogs,
        goals: activeGoals,
        today,
      }),
    [safeWeightLogs, safeFoodLogs, activeGoals, today],
  );

  const proposal = useMemo(
    () => buildWeeklyCheckInProposal(activeGoals, adaptive, nowMs),
    [activeGoals, adaptive, nowMs],
  );

  const analytics = useMemo(
    () =>
      computeRangeAnalytics(
        safeFoodLogs,
        activeGoals,
        today,
        rangeDays,
        adaptive.latestTrendKg,
      ),
    [safeFoodLogs, activeGoals, today, rangeDays, adaptive.latestTrendKg],
  );

  const visibleWeightPoints = useMemo(
    () =>
      adaptive.weightSeries.filter(
        (p) => p.date >= rangeStartDate && p.date <= today,
      ),
    [adaptive.weightSeries, rangeStartDate, today],
  );

  const rangedAdaptive: AdaptiveTdeeResult = useMemo(() => {
    if (adaptive.status !== 'ready') return adaptive;
    const filtered = adaptive.tdeeSeries.filter(
      (p) => p.date >= rangeStartDate && p.date <= today,
    );
    return {
      ...adaptive,
      tdeeSeries: filtered.length > 0 ? filtered : adaptive.tdeeSeries,
    };
  }, [adaptive, rangeStartDate, today]);

  const todayLogs = useMemo(
    () => safeFoodLogs.filter((l) => l.date === today),
    [safeFoodLogs, today],
  );

  const weeklyLogs = useMemo(
    () => safeFoodLogs.filter((l) => l.date >= weekStartDate && l.date <= today),
    [safeFoodLogs, weekStartDate, today],
  );

  const todaySummary = useMemo(
    () => aggregateDailySummary(todayLogs, resolveGoalsForDate(activeGoals, today)),
    [todayLogs, activeGoals, today],
  );

  const weeklyMicroSummary = useMemo(
    () => computeRollingWeeklySummary(weeklyLogs, activeGoals),
    [weeklyLogs, activeGoals],
  );

  const openNewWeighIn = () => {
    triggerHaptic(8);
    setEditingWeight(null);
    openSheet('weight');
  };

  const openEditWeighIn = (entry: WeightLogEntry) => {
    triggerHaptic(8);
    setEditingWeight(entry);
    openSheet('weight');
  };

  return (
    <AppShell>
      <PageStagger className="flex flex-col gap-5 sm:gap-6 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-8">
        {/* Header */}
        <StaggerItem>
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              {t('trends.title')}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              {t('trends.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              role="group"
              ariaLabel={t('trends.analyticsRangeAria')}
              value={rangeStr}
              onChange={(next) => {
                triggerHaptic(6);
                setRangeStr(next);
              }}
              className="bg-card border border-border/50 p-0.5"
              buttonClassName="px-3 py-2 sm:py-1 text-xs"
              options={RANGE_VALUES.map((value) => ({
                value,
                label: t(RANGE_LABEL_KEYS[value]),
              }))}
            />

            <button
              type="button"
              onClick={openNewWeighIn}
              className="touch-target tactile-press inline-flex items-center gap-1 px-3.5 min-h-[44px] sm:min-h-[36px] py-2 sm:py-1.5 rounded-full bg-foreground text-background text-xs font-semibold hover:opacity-90 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('trends.weighIn')}</span>
            </button>

            <SettingsHeaderLink />
          </div>
        </header>
        </StaggerItem>

        {/* Responsive 12-Column Obsidian Bento Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 lg:gap-6 items-start">
          {/* Weekly Check-In Card (only when eligible) */}
          {proposal?.eligible && (
            <StaggerItem className="md:col-span-12">
              <WeeklyCheckInCard
                goals={activeGoals}
                proposal={proposal}
                unit={weightUnit}
              />
            </StaggerItem>
          )}

          {/* Summary Telemetry Strip */}
          <StaggerItem className="md:col-span-12 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* Weekly Calorie Bank — full-width on mobile so title never wraps */}
            <div className="col-span-2 lg:col-span-1 macro-card-interactive bg-card border border-border/50 rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
                  <span>{t('trends.weeklyBank')}</span>
                  <InfoPopover
                    label={t('trends.weeklyBank')}
                    description={t('trends.weeklyBankDesc')}
                  />
                </div>
                <span className="lg:hidden text-[11px] font-medium text-muted-foreground tabular-nums whitespace-nowrap">
                  {t('trends.last7dLoggedShort', {
                    logged: analytics.rolling7dSummary.loggedDays,
                  })}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-xl font-bold tabular-nums text-foreground">
                  <AnimatedNumber
                    value={analytics.weeklyNetBalance}
                    format={formatSignedKcal}
                  />{' '}
                  <span className="text-xs font-normal text-muted-foreground">{t('common.kcal')}</span>
                </div>
                <span className="lg:hidden text-[11px] text-muted-foreground tabular-nums">
                  {analytics.weeklyNetBalance > 0
                    ? t('trends.netSurplus')
                    : analytics.weeklyNetBalance < 0
                      ? t('trends.netDeficit')
                      : t('trends.onTarget')}
                </span>
              </div>
              <div className="hidden lg:block text-[11px] text-muted-foreground tabular-nums">
                {t('trends.last7dLogged', {
                  logged: analytics.rolling7dSummary.loggedDays,
                })}
              </div>
            </div>

            {/* Daily Avg Intake */}
            <div className="col-span-1 macro-card-interactive bg-card border border-border/50 rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-1.5 min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                {t('trends.dailyAvgIntake')}
              </div>
              <div className="text-lg sm:text-xl font-bold tabular-nums text-foreground whitespace-nowrap">
                <AnimatedNumber
                  value={analytics.avgCalories}
                  format={formatInt}
                />{' '}
                <span className="text-xs font-normal text-muted-foreground">{t('common.kcal')}</span>
              </div>
              <div className="text-[11px] text-muted-foreground tabular-nums truncate">
                {t('trends.targetKcal', {
                  count: formatInt(analytics.avgTargetCalories),
                })}
              </div>
            </div>

            {/* Density & Protein — paired cleanly beside Daily Avg Intake on mobile */}
            <div className="col-span-1 macro-card-interactive bg-card border border-border/50 rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-1.5 min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                {t('trends.densityProtein')}
              </div>
              <div className="text-lg sm:text-xl font-bold tabular-nums text-foreground whitespace-nowrap">
                {analytics.proteinPerKg !== null
                  ? `${analytics.proteinPerKg.toFixed(2)}`
                  : '—'}{' '}
                <span className="text-xs font-normal text-muted-foreground">g/kg</span>
              </div>
              <div className="text-[11px] text-muted-foreground tabular-nums truncate">
                {analytics.fiberPer1000Kcal !== null
                  ? t('trends.fiberPer1k', {
                      count: analytics.fiberPer1000Kcal.toFixed(1),
                    })
                  : `${t('common.fiber')} —`}
              </div>
            </div>

            {/* Macro Split % — full-width on mobile with proportional bar & spacious 3-column breakdown */}
            <div className="col-span-2 lg:col-span-1 macro-card-interactive bg-card border border-border/50 rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('trends.macroSplit')}
                </span>
                <span className="lg:hidden text-[11px] text-muted-foreground tabular-nums">
                  {t('trends.dailyAvgRange', { days: rangeDays })}
                </span>
              </div>

              {/* Proportional 3-segment bar */}
              <div
                aria-hidden="true"
                className="w-full h-2 rounded-full bg-surface-sub overflow-hidden flex gap-0.5"
              >
                {analytics.macroPct.protein > 0 && (
                  <div
                    className="h-full rounded-l-full"
                    style={{
                      width: `${analytics.macroPct.protein}%`,
                      backgroundColor: 'var(--macro-protein)',
                    }}
                  />
                )}
                {analytics.macroPct.carbs > 0 && (
                  <div
                    className="h-full"
                    style={{
                      width: `${analytics.macroPct.carbs}%`,
                      backgroundColor: 'var(--macro-carbs)',
                    }}
                  />
                )}
                {analytics.macroPct.fat > 0 && (
                  <div
                    className="h-full rounded-r-full"
                    style={{
                      width: `${analytics.macroPct.fat}%`,
                      backgroundColor: 'var(--macro-fat)',
                    }}
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 tabular-nums">
                <div className="min-w-0">
                  <div
                    className="text-sm font-bold whitespace-nowrap"
                    style={{ color: 'var(--macro-protein)' }}
                  >
                    <AnimatedNumber value={analytics.macroPct.protein} />%{' '}
                    {t('trends.proteinAbbrev')}
                  </div>
                  <div className="text-[11px] text-muted-foreground whitespace-nowrap">
                    {t('trends.gramsPerDay', {
                      count: Math.round(analytics.avgProtein),
                    })}
                  </div>
                </div>
                <div className="min-w-0">
                  <div
                    className="text-sm font-bold whitespace-nowrap"
                    style={{ color: 'var(--macro-carbs)' }}
                  >
                    <AnimatedNumber value={analytics.macroPct.carbs} />%{' '}
                    {t('trends.carbsAbbrev')}
                  </div>
                  <div className="text-[11px] text-muted-foreground whitespace-nowrap">
                    {t('trends.gramsPerDay', {
                      count: Math.round(analytics.avgCarbs),
                    })}
                  </div>
                </div>
                <div className="min-w-0">
                  <div
                    className="text-sm font-bold whitespace-nowrap"
                    style={{ color: 'var(--macro-fat)' }}
                  >
                    <AnimatedNumber value={analytics.macroPct.fat} />%{' '}
                    {t('trends.fatAbbrev')}
                  </div>
                  <div className="text-[11px] text-muted-foreground whitespace-nowrap">
                    {t('trends.gramsPerDay', {
                      count: Math.round(analytics.avgFat),
                    })}
                  </div>
                </div>
              </div>
            </div>
          </StaggerItem>

          {/* Weight Trend Chart */}
          <ScrollReveal className="md:col-span-7 self-stretch flex">
          <section className="w-full flex flex-col bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[var(--macro-fiber)]/15 flex items-center justify-center text-[var(--macro-fiber)] shrink-0">
                  <Scale className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-base font-bold text-foreground tracking-tight">
                      {t('trends.weightEmaTitle')}
                    </h2>
                    <InfoPopover
                      label={t('trends.emaTrend')}
                      description={t('trends.emaTrendDesc')}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t('trends.weightEmaSubtitle', { days: rangeDays })}
                  </p>
                </div>
              </div>
              {adaptive.latestTrendKg !== null && (
                <div className="text-right tabular-nums shrink-0">
                  <div
                    className="text-sm font-bold"
                    style={{ color: 'var(--macro-calories)' }}
                  >
                    {formatWeight(adaptive.latestTrendKg, weightUnit)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {t('trends.emaTrend')}
                  </div>
                </div>
              )}
            </div>

            <WeightTrendChart
              points={visibleWeightPoints}
              unit={weightUnit}
              onLogFirst={openNewWeighIn}
            />
          </section>
          </ScrollReveal>

          {/* Observed TDEE Chart */}
          <ScrollReveal delay={0.08} className="md:col-span-5 self-stretch flex">
          <section className="w-full flex flex-col bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[var(--macro-calories)]/15 flex items-center justify-center text-[var(--macro-calories)] shrink-0">
                  <Activity className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-base font-bold text-foreground tracking-tight">
                      {t('trends.observedTdee')}
                    </h2>
                    <InfoPopover
                      label={t('trends.observedTdee')}
                      description={t('trends.observedTdeeDesc')}
                      align="right"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t('trends.rolling21d')}
                  </p>
                </div>
              </div>
              {adaptive.status === 'ready' && adaptive.observedTdee !== null && (
                <div className="text-right tabular-nums shrink-0">
                  <div className="text-sm font-bold text-foreground">
                    {formatInt(adaptive.observedTdee)}{' '}
                    <span className="text-[11px] font-normal text-muted-foreground">{t('common.kcal')}</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {t('trends.observed')}
                  </div>
                </div>
              )}
            </div>

            <TdeeChart result={rangedAdaptive} />
          </section>
          </ScrollReveal>

          {/* Multi-Day Intake Trend Chart */}
          <ScrollReveal className="md:col-span-12">
          <section className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[var(--macro-carbs)]/15 flex items-center justify-center text-[var(--macro-carbs)] shrink-0">
                  <BarChart3 className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-foreground tracking-tight">
                    {t('trends.intakeHistory')}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {t('trends.intakeHistorySubtitle', { days: rangeDays })}
                  </p>
                </div>
              </div>

              <SegmentedControl
                role="group"
                ariaLabel={t('trends.intakeModeAria')}
                value={intakeMode}
                onChange={(next) => {
                  triggerHaptic(6);
                  setIntakeMode(next);
                }}
                className="bg-surface-sub p-0.5"
                buttonClassName="px-2.5 py-1 text-[11px]"
                options={intakeModeOptions}
              />
            </div>

            <IntakeTrendChart days={analytics.days} mode={intakeMode} />
          </section>
          </ScrollReveal>

          {/* Micronutrients (Full-Width 2-Column Grid on md+ to eliminate vertical voids) */}
          <ScrollReveal className="md:col-span-12">
            <MicronutrientPanel
              defaultWindow="7d"
              columns={2}
              micros={todaySummary.micros}
              weeklyMicros={weeklyMicroSummary.micros}
              netCarbsG={todaySummary.netCarbsG}
              weeklyNetCarbsG={weeklyMicroSummary.netCarbsG}
              potassiumSodiumRatio={todaySummary.potassiumSodiumRatio}
              weeklyPotassiumSodiumRatio={weeklyMicroSummary.potassiumSodiumRatio}
              todayLogs={todayLogs}
              weeklyLogs={weeklyLogs}
            />
          </ScrollReveal>

          <ScrollReveal className="md:col-span-12">
            <WeightHistoryList
              entries={safeWeightLogs}
              weightSeries={adaptive.weightSeries}
              unit={weightUnit}
              onEdit={openEditWeighIn}
              onLogFirst={openNewWeighIn}
            />
          </ScrollReveal>
        </div>
      </PageStagger>
    </AppShell>
  );
}
