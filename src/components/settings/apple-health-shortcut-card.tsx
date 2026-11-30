'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { getTodayIsoDate } from '@/stores/logger-store';
import { KG_TO_LB } from '@/components/weight/weigh-in-drawer';
import { triggerHaptic } from '@/lib/motion';
import { useT } from '@/i18n/provider';

export function AppleHealthShortcutCard() {
  const t = useT();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [connected, setConnected] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [copiedField, setCopiedField] = useState<
    'url' | 'header' | 'steps' | 'importUrl' | 'importSteps' | null
  >(null);
  const [origin, setOrigin] = useState('https://your-opencalory.vercel.app');
  const [timeZone, setTimeZone] = useState('America/New_York');

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setOrigin(window.location.origin);
    }
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) setTimeZone(detected);
    } catch {
      // keep America/New_York fallback
    }
  }, []);

  const endpointUrl = `${origin}/api/weight/latest?tz=${encodeURIComponent(timeZone)}`;
  const importEndpointUrl = `${origin}/api/weight/import`;
  const authHeaderSnippet = 'Authorization: Bearer YOUR_SHORTCUT_API_KEY';

  const latestEntry = useLiveQuery(async () => {
    const all = await db.weightLogs.toArray();
    if (all.length === 0) return null;
    all.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      if (a.recordedAt !== b.recordedAt) {
        return b.recordedAt.localeCompare(a.recordedAt);
      }
      return b.createdAt - a.createdAt;
    });
    return all[0] ?? null;
  }, []);

  const checkShortcutStatus = useCallback(async () => {
    setIsChecking(true);
    try {
      const res = await fetch('/api/weight/status', {
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          configured?: boolean;
          connected?: boolean;
          lastSyncedAt?: string | null;
        };
        setConfigured(Boolean(data.configured));
        setConnected(Boolean(data.connected));
        setLastSyncedAt(data.lastSyncedAt ?? null);
      } else {
        setConfigured(false);
        setConnected(false);
        setLastSyncedAt(null);
      }
    } catch {
      setConfigured(false);
      setConnected(false);
      setLastSyncedAt(null);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void checkShortcutStatus();
    }, 0);
    return () => clearTimeout(timer);
  }, [checkShortcutStatus]);

  const handleCopy = async (
    field: 'url' | 'header' | 'steps' | 'importUrl' | 'importSteps',
    text: string
  ) => {
    triggerHaptic(8);
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Clipboard API may be unavailable in test/insecure contexts
    }
    setCopiedField(field);
    setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 1800);
  };

  const fallbackDate = getTodayIsoDate();
  const previewPayload = latestEntry
    ? {
        id: latestEntry.id,
        date: latestEntry.date,
        weight_kg: Number(latestEntry.weightKg.toFixed(2)),
        weight_lb: Number((latestEntry.weightKg * KG_TO_LB).toFixed(2)),
        recorded_at: latestEntry.recordedAt,
      }
    : {
        id: 'w_example_01',
        date: fallbackDate,
        weight_kg: 76.5,
        weight_lb: 168.65,
        recorded_at: `${fallbackDate}T08:00:00.000Z`,
      };

  const shortcutStepsText = t('settingsApple.stepsClipboard', {
    url: endpointUrl,
    header: authHeaderSnippet,
  });

  const importStepsText = t('settingsApple.importStepsClipboard', {
    url: importEndpointUrl,
    header: authHeaderSnippet,
    tz: timeZone,
  });

  return (
    <section
      aria-label={t('settingsCards.appleTitle')}
      className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3.5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-2xl bg-[var(--macro-fiber)]/15 flex items-center justify-center text-[var(--macro-fiber)] shrink-0">
            <Smartphone className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground tracking-tight">
              {t('settingsCards.appleTitle')}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t('settingsCards.appleSubtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void checkShortcutStatus()}
          disabled={isChecking}
          aria-label={t('settingsCards.refreshShortcutAria')}
          className="touch-target tactile-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-surface-sub text-foreground hover:bg-surface-elevated disabled:opacity-50 shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{isChecking ? t('settingsCards.checking') : t('settingsCards.checkStatus')}</span>
        </button>
      </div>

      {/* Server Key Status & Collapsible Setup Guide */}
      <details className="group rounded-xl bg-surface-sub/60 border border-border/50 p-3 space-y-2.5 text-xs">
        <summary className="cursor-pointer select-none list-none flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-foreground">
              {t('settingsCards.setupGuide')}
            </span>
            {configured === true && connected ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--macro-carbs)]">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('settingsCards.connected')}</span>
              </span>
            ) : configured === true ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t('settingsCards.awaitingSetup')}</span>
              </span>
            ) : configured === false ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--neutral-over)]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t('settingsCards.notConfiguredStatus')}</span>
              </span>
            ) : (
              <span className="text-[11px] text-muted-foreground">{t('settingsCards.checking')}</span>
            )}
          </div>
          <span className="text-[10px] text-muted-foreground group-open:hidden shrink-0">
            {t('settingsCards.show')}
          </span>
          <span className="text-[10px] text-muted-foreground hidden group-open:inline shrink-0">
            {t('settingsCards.hide')}
          </span>
        </summary>

      <div className="bg-surface-sub rounded-xl p-3 space-y-2.5 text-xs mt-2.5">
        {configured === false && (
          <p className="text-[11px] text-[var(--neutral-over)]">
            {t('settingsApple.setApiKeyBefore')}{' '}
            <code className="font-mono text-[10px]">SHORTCUT_API_KEY</code>{' '}
            {t('settingsApple.setApiKeyAfter')}
          </p>
        )}
        {configured === true && !connected && (
          <p className="text-[11px] text-muted-foreground">
            {t('settingsApple.serverKeyReadyBefore')}{' '}
            <strong className="text-foreground font-medium">
              {t('settingsApple.serverKeyReadyConnected')}
            </strong>
            {t('settingsApple.serverKeyReadyAfter')}
          </p>
        )}
        {configured === true && connected && lastSyncedAt && (
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>{t('settingsApple.lastSync')}</span>
            <span className="font-mono text-[10px] text-foreground tabular-nums">
              {new Date(lastSyncedAt).toLocaleString()}
            </span>
          </div>
        )}

        {/* Endpoint URL */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">
              {t('settingsApple.endpointUrl')}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy('url', endpointUrl)}
              className="tactile-press inline-flex items-center gap-1 text-[11px] font-semibold text-foreground hover:opacity-80"
            >
              {copiedField === 'url' ? (
                <>
                  <Check className="w-3 h-3 text-[var(--macro-carbs)]" aria-hidden="true" />
                  <span>{t('settingsApple.copied')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>{t('settingsApple.copyUrl')}</span>
                </>
              )}
            </button>
          </div>
          <div className="font-mono text-[11px] text-foreground bg-card border border-border rounded-lg px-2.5 py-1.5 break-all">
            {endpointUrl}
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {t('settingsApple.endpointHintBefore')}{' '}
            <code className="font-mono text-[10px]">200 OK</code> with{' '}
            <code className="font-mono text-[10px]">&quot;id&quot;: null</code>{' '}
            {t('settingsApple.endpointHintAfter')}
          </p>
        </div>

        {/* Authorization Header */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">
              {t('settingsApple.requestHeader')}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy('header', authHeaderSnippet)}
              className="tactile-press inline-flex items-center gap-1 text-[11px] font-semibold text-foreground hover:opacity-80"
            >
              {copiedField === 'header' ? (
                <>
                  <Check className="w-3 h-3 text-[var(--macro-carbs)]" aria-hidden="true" />
                  <span>{t('settingsApple.copied')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>{t('settingsApple.copyHeader')}</span>
                </>
              )}
            </button>
          </div>
          <div className="font-mono text-[11px] text-foreground bg-card border border-border rounded-lg px-2.5 py-1.5 break-all">
            {authHeaderSnippet}
          </div>
        </div>
      </div>

      {/* Latest Weigh-In JSON Preview */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-foreground">
            {latestEntry
              ? t('settingsApple.latestJson')
              : t('settingsApple.sampleJson')}
          </span>
          <span className="text-muted-foreground tabular-nums">
            {previewPayload.weight_kg} kg · {previewPayload.weight_lb} lb
          </span>
        </div>
        <pre className="font-mono text-[11px] tabular-nums text-foreground bg-card border border-border rounded-lg p-2.5 overflow-x-auto leading-relaxed">
          {JSON.stringify(previewPayload, null, 2)}
        </pre>
      </div>

      {/* 5-Step iOS Personal Automation Guide */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-foreground">
            {t('settingsApple.guideTitle')}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy('steps', shortcutStepsText)}
            className="tactile-press inline-flex items-center gap-1 text-[11px] font-semibold text-foreground hover:opacity-80"
          >
            {copiedField === 'steps' ? (
              <>
                <Check className="w-3 h-3 text-[var(--macro-carbs)]" aria-hidden="true" />
                <span>{t('settingsApple.copiedGuide')}</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>{t('settingsApple.copySteps')}</span>
              </>
            )}
          </button>
        </div>
        <ol className="list-decimal list-inside space-y-2.5 text-[11px] text-muted-foreground leading-relaxed">
          <li>
            <span className="text-foreground font-medium">
              {t('settingsApple.step1Title')}
            </span>{' '}
            {t('settingsApple.step1Body', { url: endpointUrl })}
          </li>
          <li>
            <span className="text-foreground font-medium">
              {t('settingsApple.step2Title')}
            </span>
            <ul className="list-disc list-inside pl-3 mt-1 space-y-1">
              <li>{t('settingsApple.step2GetId')}</li>
              <li>{t('settingsApple.step2GetWeight')}</li>
              <li>{t('settingsApple.step2IfStop')}</li>
              <li>
                <strong className="text-foreground font-medium">
                  {t('settingsApple.step2EndIf')}
                </strong>
              </li>
            </ul>
          </li>
          <li>
            <span className="text-foreground font-medium">
              {t('settingsApple.step3Title')}
            </span>
            <ul className="list-disc list-inside pl-3 mt-1 space-y-1">
              <li>{t('settingsApple.step3GetRecorded')}</li>
              <li>{t('settingsApple.step3GetDates')}</li>
              <li>{t('settingsApple.step3GetFile')}</li>
            </ul>
          </li>
          <li>
            <span className="text-foreground font-medium">
              {t('settingsApple.step4Title')}
            </span>
            <ul className="list-disc list-inside pl-3 mt-1 space-y-1">
              <li>
                {t('settingsApple.step4IfFile')}
                <ul className="list-disc list-inside pl-3.5 mt-1 space-y-1">
                  <li>{t('settingsApple.step4LogSample')}</li>
                  <li>{t('settingsApple.step4Text')}</li>
                  <li>{t('settingsApple.step4Save')}</li>
                </ul>
              </li>
              <li>
                <strong className="text-foreground font-medium">
                  {t('settingsApple.step4EndIf')}
                </strong>
              </li>
            </ul>
          </li>
          <li>
            <span className="text-foreground font-medium">
              {t('settingsApple.step5Title')}
            </span>{' '}
            {t('settingsApple.step5Body')}
          </li>
        </ol>
      </div>

      {/* Import from Apple Health (Keep → Health → openCalory) */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-2.5 text-xs mt-2.5">
        <div className="space-y-0.5">
          <div className="font-semibold text-foreground">
            {t('settingsApple.importTitle')}
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {t('settingsApple.importHint')}
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">
              {t('settingsApple.importEndpoint')}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy('importUrl', importEndpointUrl)}
              className="tactile-press inline-flex items-center gap-1 text-[11px] font-semibold text-foreground hover:opacity-80"
            >
              {copiedField === 'importUrl' ? (
                <>
                  <Check className="w-3 h-3 text-[var(--macro-carbs)]" aria-hidden="true" />
                  <span>{t('settingsApple.copied')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>{t('settingsApple.copyImportUrl')}</span>
                </>
              )}
            </button>
          </div>
          <div className="font-mono text-[11px] text-foreground bg-card border border-border rounded-lg px-2.5 py-1.5 break-all">
            {importEndpointUrl}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="font-semibold text-foreground">
            {t('settingsApple.importGuideTitle')}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy('importSteps', importStepsText)}
            className="tactile-press inline-flex items-center gap-1 text-[11px] font-semibold text-foreground hover:opacity-80"
          >
            {copiedField === 'importSteps' ? (
              <>
                <Check className="w-3 h-3 text-[var(--macro-carbs)]" aria-hidden="true" />
                <span>{t('settingsApple.copiedGuide')}</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>{t('settingsApple.copyImportSteps')}</span>
              </>
            )}
          </button>
        </div>
        <ol className="list-decimal list-inside space-y-2 text-[11px] text-muted-foreground leading-relaxed">
          <li>{t('settingsApple.importStep1')}</li>
          <li>{t('settingsApple.importStep2')}</li>
          <li>{t('settingsApple.importStep3')}</li>
          <li>{t('settingsApple.importStep4')}</li>
        </ol>
      </div>
      </details>
    </section>
  );
}
