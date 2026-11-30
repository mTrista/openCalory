'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Database,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import {
  getCatalogSyncState,
  initClientCatalog,
  subscribeCatalogSync,
  type CatalogSyncState,
} from '@/lib/foods/client-catalog';
import { parseFoodCsv, parseFoodJson } from '@/lib/foods/csv-food-parser';
import { useT } from '@/i18n/provider';

interface ImportFeedback {
  importedCount: number;
  errors: string[];
  fatalError?: string;
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

function isJsonFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  const lowerType = (file.type || '').toLowerCase();
  return lowerName.endsWith('.json') || lowerType === 'application/json';
}

interface FoodCatalogCardProps {
  className?: string;
}

export function FoodCatalogCard({ className }: FoodCatalogCardProps) {
  const t = useT();
  const [catalogState, setCatalogState] = useState<CatalogSyncState>(() =>
    getCatalogSyncState()
  );
  const [isImporting, setIsImporting] = useState(false);
  const [feedback, setFeedback] = useState<ImportFeedback | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsubscribe = subscribeCatalogSync((next) => {
      setCatalogState(next);
    });
    initClientCatalog();
    return () => {
      unsubscribe();
    };
  }, []);

  const tierLabel = (() => {
    if (catalogState.tier === 'expanded') return t('settingsCards.tierExpanded');
    if (catalogState.tier === 'core') return t('settingsCards.tierCore');
    return '—';
  })();

  const foodCountLabel =
    typeof catalogState.foodCount === 'number'
      ? catalogState.foodCount.toLocaleString()
      : '—';

  const localizeReason = (reason: string): string => {
    if (
      reason ===
      'Offline worker initialization timed out; using fast server catalog.'
    ) {
      return t('settingsCards.catalogWorkerTimeout');
    }
    if (
      reason ===
      'OPFS (navigator.storage.getDirectory) is unavailable in this browser.'
    ) {
      return t('settingsCards.catalogOpfsUnavailable');
    }
    if (reason === 'Web Workers are unavailable in this environment.') {
      return t('settingsCards.catalogWorkersUnavailable');
    }
    return reason;
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setFeedback(null);

    try {
      const text = await readFileAsText(file);
      const parsed = isJsonFile(file)
        ? parseFoodJson(text, { defaultSource: 'custom_food' })
        : parseFoodCsv(text, { defaultSource: 'custom_food' });

      const itemsToStore = parsed.items.map((item) => ({
        ...item,
        source: 'custom_food' as const,
      }));

      if (itemsToStore.length > 0) {
        await db.foodsCache.bulkPut(itemsToStore);
      }

      setFeedback({
        importedCount: itemsToStore.length,
        errors: parsed.errors,
      });
    } catch (err) {
      setFeedback({
        importedCount: 0,
        errors: [],
        fatalError:
          err instanceof Error ? err.message : t('settingsCards.importFailed'),
      });
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const visibleErrors = feedback?.errors.slice(0, 10) ?? [];
  const remainingErrors =
    (feedback?.errors.length ?? 0) - visibleErrors.length;

  return (
    <section
      className={`bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3.5 ${
        className || ''
      }`}
    >
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-2xl bg-[var(--macro-calories)]/15 flex items-center justify-center text-[var(--macro-calories)] shrink-0">
          <Database className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-foreground tracking-tight">
            {t('settingsCards.catalogTitle')}
          </h2>
          <p className="text-xs text-muted-foreground">
            {t('settingsCards.catalogSubtitle')}
          </p>
        </div>
      </div>

      {/* Catalog Status */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">{t('settingsCards.offlineStatus')}</span>
          {catalogState.status === 'ready' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--macro-carbs)] text-right">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('settingsCards.offlineReady')}</span>
            </span>
          )}
          {catalogState.status === 'syncing' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-foreground text-right">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>
                {t('settingsCards.syncing')}
                {typeof catalogState.progressPct === 'number'
                  ? ` (${Math.round(catalogState.progressPct)}%)`
                  : ''}
              </span>
            </span>
          )}
          {catalogState.status === 'fallback' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--neutral-over)] text-right">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('settingsCards.serverFallback')}</span>
            </span>
          )}
          {catalogState.status === 'idle' && (
            <span className="text-[11px] text-muted-foreground">
              {t('settingsCards.initializing')}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="bg-card rounded-lg px-2.5 py-1.5 text-center">
            <div className="text-[10px] text-muted-foreground">{t('settingsCards.catalogTier')}</div>
            <div className="text-xs font-semibold text-foreground">{tierLabel}</div>
          </div>
          <div className="bg-card rounded-lg px-2.5 py-1.5 text-center">
            <div className="text-[10px] text-muted-foreground">{t('settingsCards.indexedFoods')}</div>
            <div className="text-xs font-semibold tabular-nums text-foreground">
              {foodCountLabel}
            </div>
          </div>
        </div>

        {catalogState.status === 'fallback' && catalogState.reason && (
          <div className="pt-1 text-[11px] text-[var(--neutral-over)] bg-card p-2.5 rounded-xl leading-relaxed">
            {localizeReason(catalogState.reason)}
          </div>
        )}
      </div>

      {/* CSV / JSON Food Importer */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-2.5">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-foreground">
            {t('settingsCards.importCustom')}
          </div>
          <div className="text-[11px] text-muted-foreground leading-relaxed">
            {t('settingsCards.importHelpStart')}{' '}
            <code className="font-mono text-[10px]">.csv</code>{' '}
            {t('settingsCards.importHelpOr')}{' '}
            <code className="font-mono text-[10px]">.json</code>{' '}
            {t('settingsCards.importHelpFields')}{' '}
            <code className="font-mono text-[10px]">name, calories, protein, carbs, fat</code>
            {t('settingsCards.importHelpEnd')}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.json,text/csv,application/json"
          data-testid="food-catalog-file-input"
          aria-label={t('settingsCards.importAria')}
          onChange={(e) => void handleFileSelect(e)}
          className="hidden"
        />

        <button
          type="button"
          onClick={triggerFileInput}
          disabled={isImporting}
          className="touch-target tactile-press w-full bg-card hover:bg-surface-elevated border border-border/50 text-foreground font-semibold px-3.5 py-2 rounded-full text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
          <span>{isImporting ? t('settingsCards.importing') : t('settingsCards.importCsv')}</span>
        </button>

        {feedback && (
          <div className="space-y-2">
            {feedback.importedCount > 0 && (
              <div className="p-2.5 rounded-xl flex items-center gap-2 text-xs bg-[var(--macro-carbs)]/15 text-[var(--macro-carbs)]">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {feedback.importedCount === 1
                    ? t('settingsCards.importedFood', { count: feedback.importedCount })
                    : t('settingsCards.importedFoods', { count: feedback.importedCount })}
                </span>
              </div>
            )}

            {feedback.importedCount === 0 &&
              !feedback.fatalError &&
              visibleErrors.length === 0 && (
                <div className="p-2.5 rounded-xl flex items-center gap-2 text-xs bg-card text-muted-foreground">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t('settingsCards.noFoodsInFile')}</span>
                </div>
              )}

            {feedback.fatalError && (
              <div className="p-2.5 rounded-xl flex items-start gap-2 text-xs bg-card text-[var(--neutral-over)]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{feedback.fatalError}</span>
              </div>
            )}

            {visibleErrors.length > 0 && (
              <div className="p-2.5 rounded-xl bg-card text-[11px] text-[var(--neutral-over)] space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {feedback.errors.length === 1
                      ? t('settingsCards.rowSkipped', { count: feedback.errors.length })
                      : t('settingsCards.rowsSkipped', { count: feedback.errors.length })}
                  </span>
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                  {visibleErrors.map((err, idx) => (
                    <li key={`${idx}-${err}`}>{err}</li>
                  ))}
                  {remainingErrors > 0 && (
                    <li>{t('settingsCards.moreErrors', { count: remainingErrors })}</li>
                  )}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Data Sources & Licenses (ODbL-1.0) */}
      <div className="rounded-xl bg-surface-sub/60 border border-border/50 p-3 space-y-1.5 text-[11px] text-muted-foreground leading-relaxed">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <BookOpen
            className="w-3.5 h-3.5 text-[var(--macro-carbs)] shrink-0"
            aria-hidden="true"
          />
          <span>{t('settingsCards.dataLicenses')}</span>
        </div>
        <p>
          {t('settingsCards.licenseCompiled')}{' '}
          <code className="font-mono text-[10px] text-foreground">food-catalog.db</code>{' '}
          {t('settingsCards.licenseSources')}
        </p>
        <p>
          {t('settingsCards.licenseArtifact')}{' '}
          <code className="font-mono text-[10px] text-foreground">DATA_LICENSES.md</code>{' '}
          {t('settingsCards.licenseSeeFile')}
        </p>
      </div>
    </section>
  );
}
