'use client';

import React, { useState, useMemo } from 'react';
import type { MicroMetric } from '@/lib/nutrition/daily-summary';
import type { FoodLogEntry } from '@/types/nutrition';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { NutrientContributorsSheet } from './nutrient-contributors-sheet';
import { triggerHaptic } from '@/lib/motion';
import { useT } from '@/i18n/provider';
import { translateMicroName } from '@/i18n/micro-names';
import { ChevronDown, ChevronRight } from 'lucide-react';

export interface MicronutrientPanelProps {
  micros?: Record<string, MicroMetric>;
  weeklyMicros?: Record<string, MicroMetric>;
  netCarbsG?: number;
  weeklyNetCarbsG?: number;
  potassiumSodiumRatio?: number | null;
  weeklyPotassiumSodiumRatio?: number | null;
  todayLogs?: FoodLogEntry[];
  weeklyLogs?: FoodLogEntry[];
  defaultWindow?: 'today' | '7d';
  columns?: 1 | 2;
  className?: string;
}

type FilterTab = 'all' | 'minerals' | 'vitamins' | 'extended';
type WindowMode = 'today' | '7d';

function MicroRow({
  item,
  displayName,
  onSelect,
  hidden = false,
  rdaProgressLabel,
}: {
  item: MicroMetric;
  displayName: string;
  onSelect: (metric: MicroMetric) => void;
  hidden?: boolean;
  rdaProgressLabel: string;
}) {
  const hasTarget = item.target > 0;
  const isNear = hasTarget && item.status === 'near';
  const isOver = hasTarget && item.overTarget;
  const fillColor = isOver
    ? 'var(--neutral-over)'
    : isNear
      ? 'var(--macro-carbs)'
      : 'var(--macro-calories)';
  const safePercent = hasTarget ? Math.min(100, Math.max(0, item.percent)) : 0;

  return (
    <button
      type="button"
      tabIndex={hidden ? -1 : 0}
      onClick={() => {
        triggerHaptic(6);
        onSelect(item);
      }}
      className="w-full text-left py-2.5 first:pt-1 last:pb-1 space-y-1.5 group rounded-lg hover:bg-surface-sub/45 transition-colors -mx-1.5 px-1.5"
    >
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="font-medium text-foreground truncate flex items-center gap-1">
          <span className="truncate">{displayName}</span>
          <ChevronRight
            className="w-3 h-3 text-muted-foreground/60 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity shrink-0"
            aria-hidden="true"
          />
        </span>

        <div className="flex items-center gap-2 text-xs tabular-nums shrink-0">
          {hasTarget ? (
            <>
              <span className="text-foreground font-semibold">
                {item.consumed}
                <span className="text-muted-foreground font-normal ml-0.5">
                  / {item.target} {item.unit}
                </span>
              </span>
              <span className="text-xs font-medium text-muted-foreground min-w-[38px] text-right">
                {item.rawPercent}%
              </span>
            </>
          ) : (
            <>
              <span className="text-foreground font-semibold">
                {item.consumed}
                <span className="text-muted-foreground font-normal ml-0.5">
                  {item.unit}
                </span>
              </span>
              <span className="text-xs font-medium text-muted-foreground min-w-[38px] text-right">
                —
              </span>
            </>
          )}
        </div>
      </div>

      {hasTarget ? (
        <progress
          className="macro-progress w-full h-1.5 block"
          max={100}
          value={safePercent}
          aria-label={`${displayName} ${rdaProgressLabel}`}
          style={
            {
              '--progress-bar-fill': fillColor,
              '--progress-bar-track': 'var(--surface-sub)',
            } as React.CSSProperties
          }
        />
      ) : (
        <div
          className="w-full h-1.5 rounded-[3px] bg-surface-sub overflow-hidden"
          aria-hidden="true"
        >
          {item.consumed > 0 && (
            <div
              className="h-full rounded-[3px]"
              style={{ width: '100%', backgroundColor: 'var(--neutral-over)', opacity: 0.35 }}
            />
          )}
        </div>
      )}
    </button>
  );
}

export function MicronutrientPanel({
  micros = {},
  weeklyMicros,
  todayLogs = [],
  weeklyLogs,
  defaultWindow = 'today',
  columns = 1,
  className = '',
}: MicronutrientPanelProps) {
  const t = useT();
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [activeWindow, setActiveWindow] = useState<WindowMode>(defaultWindow);
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedMetric, setSelectedMetric] = useState<MicroMetric | null>(null);

  const hasWeekly = Boolean(weeklyMicros);
  const effectiveWindow: WindowMode = hasWeekly ? activeWindow : 'today';
  const activeMicros = effectiveWindow === '7d' && weeklyMicros ? weeklyMicros : micros;

  const microList = useMemo(() => {
    return Object.values(activeMicros);
  }, [activeMicros]);

  const filteredList = useMemo(() => {
    if (activeTab === 'minerals') {
      return microList.filter((m) => m.category === 'mineral');
    }
    if (activeTab === 'vitamins') {
      return microList.filter((m) => m.category === 'vitamin');
    }
    if (activeTab === 'extended') {
      return microList.filter((m) => m.category === 'extended');
    }
    return microList;
  }, [microList, activeTab]);

  const hasCollapsibleTail = activeTab === 'all' && filteredList.length > 6;
  const primaryItems = hasCollapsibleTail ? filteredList.slice(0, 6) : filteredList;
  const extraItems = hasCollapsibleTail ? filteredList.slice(6) : [];

  const metCount = useMemo(() => {
    return microList.filter((m) => m.target > 0 && m.percent >= 90).length;
  }, [microList]);

  const contributorLogs =
    effectiveWindow === '7d' ? (weeklyLogs ?? todayLogs) : todayLogs;

  const rdaProgressLabel = t('dashboard.rdaProgress');
  const microDisplayName = (item: MicroMetric) =>
    translateMicroName(t, item.key, item.name);

  return (
    <section
      aria-label={t('dashboard.microsAria')}
      className={`bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3.5 ${className}`}
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold tracking-tight text-foreground">
            {t('dashboard.microsAria')}
          </h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {metCount}/{microList.length} {t('dashboard.targetsOnTrack')}
          </p>
        </div>

        {hasWeekly && (
          <SegmentedControl
            role="group"
            ariaLabel={t('dashboard.microsWindowAria')}
            value={effectiveWindow}
            onChange={(next) => {
              triggerHaptic(6);
              setActiveWindow(next);
            }}
            className="bg-surface-sub p-0.5"
            buttonClassName="text-[11px] px-2.5 py-1"
            options={[
              { value: 'today', label: t('common.today') },
              { value: '7d', label: t('dashboard.sevenDayAvg') },
            ]}
          />
        )}
      </div>

      {/* Full-Width Segmented Filter Pills */}
      <SegmentedControl
        role="group"
        ariaLabel={t('dashboard.microsFilterAria')}
        value={activeTab}
        onChange={(next) => {
          triggerHaptic(6);
          setActiveTab(next);
        }}
        className="w-full flex bg-surface-sub p-0.5"
        buttonClassName="flex-1 min-w-0 text-[11px] px-1.5 sm:px-2.5 py-1.5 whitespace-nowrap"
        options={[
          { value: 'all', label: `${t('dashboard.all')} (${microList.length})` },
          { value: 'minerals', label: t('dashboard.minerals') },
          { value: 'vitamins', label: t('dashboard.vitamins') },
          { value: 'extended', label: t('dashboard.extended') },
        ]}
      />

      {/* Clean Divider Rows (zero box-inside-box nesting) */}
      <div key={`${activeTab}-${effectiveWindow}`} className="animate-panel-switch">
        {filteredList.length === 0 ? (
          <div className="text-center py-4 text-xs text-muted-foreground">
            {t('dashboard.noMicrosCategory')}
          </div>
        ) : (
          <>
            <div
              className={
                columns === 2
                  ? 'grid grid-cols-1 md:grid-cols-2 md:gap-x-6 divide-y divide-border/60 md:divide-y-0 [&>*]:border-b [&>*]:border-border/60 [&>*:last-child]:border-b-0'
                  : 'divide-y divide-border/60'
              }
            >
              {primaryItems.map((item) => (
                <MicroRow
                  key={item.key}
                  item={item}
                  displayName={microDisplayName(item)}
                  onSelect={setSelectedMetric}
                  rdaProgressLabel={rdaProgressLabel}
                />
              ))}
            </div>

            {hasCollapsibleTail && (
              <div
                className="accordion-grid"
                data-open={isExpanded ? 'true' : 'false'}
                aria-hidden={!isExpanded}
              >
                <div
                  className={
                    columns === 2
                      ? 'accordion-inner border-t border-border/60 grid grid-cols-1 md:grid-cols-2 md:gap-x-6 divide-y divide-border/60 md:divide-y-0 [&>*]:border-b [&>*]:border-border/60 [&>*:last-child]:border-b-0'
                      : 'accordion-inner border-t border-border/60 divide-y divide-border/60'
                  }
                >
                  {extraItems.map((item) => (
                    <MicroRow
                      key={item.key}
                      item={item}
                      displayName={microDisplayName(item)}
                      onSelect={setSelectedMetric}
                      hidden={!isExpanded}
                      rdaProgressLabel={rdaProgressLabel}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {hasCollapsibleTail && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            setIsExpanded((prev) => !prev);
          }}
          aria-expanded={isExpanded}
          className="touch-target tactile-press w-full py-2 text-xs text-muted-foreground hover:text-foreground font-medium flex items-center justify-center gap-1 rounded-xl hover:bg-surface-sub"
        >
          <span>
            {isExpanded
              ? t('dashboard.showLess')
              : t('dashboard.showAllMicros', { count: filteredList.length })}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              isExpanded ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      )}

      <NutrientContributorsSheet
        open={Boolean(selectedMetric)}
        nutrientKey={selectedMetric?.key ?? ''}
        nutrientLabel={
          selectedMetric
            ? microDisplayName(selectedMetric)
            : ''
        }
        unit={selectedMetric?.unit ?? ''}
        windowLabel={
          effectiveWindow === '7d' ? t('dashboard.last7Days') : t('common.today')
        }
        logs={contributorLogs}
        onClose={() => setSelectedMetric(null)}
      />
    </section>
  );
}
