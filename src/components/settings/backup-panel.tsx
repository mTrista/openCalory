"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Download,
  Upload,
  AlertCircle,
  CheckCircle2,
  Database,
  ShieldAlert,
  FileSpreadsheet,
  X,
  BookOpen,
  ExternalLink,
} from "lucide-react";
import { exportBackupJson, importBackupJson } from "@/lib/db/backup";
import {
  buildFoodLogsCsv,
  buildDailySummaryCsv,
  buildWeightLogsCsv,
} from "@/lib/db/csv-export";
import { db } from "@/lib/db/opencalory-db";
import { DEFAULT_RDA_MICROS } from "@/lib/nutrition/goals";
import { buildNotionExportPayload } from "@/lib/notion/build-export";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { triggerHaptic } from "@/lib/motion";
import type { UserGoals } from "@/types/nutrition";
import { useT } from "@/i18n/provider";

const NOTION_DB_FALLBACK_URL =
  "https://app.notion.com/p/42894d41b5d9819facc9e172c2a13cf4";

type CsvExportKind = "food-logs" | "daily-summary" | "weight-logs";

const FALLBACK_USER_GOALS: UserGoals = {
  id: "active",
  dailyCalories: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 65,
  fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS },
  mealSlots: [],
  updatedAt: 0,
};

function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface CsvExportOption {
  kind: CsvExportKind;
  label: string;
  filenamePrefix: string;
  successMessage: string;
  build: () => Promise<string>;
}

interface BackupPanelProps {
  className?: string;
}

export function BackupPanel({ className }: BackupPanelProps) {
  const t = useT();
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [isExporting, setIsExporting] = useState(false);
  const [exportingCsvKind, setExportingCsvKind] = useState<CsvExportKind | null>(null);
  const [isExportingNotion, setIsExportingNotion] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusType, setStatusType] = useState<"success" | "error" | null>(null);
  const [notionDbUrl, setNotionDbUrl] = useState<string | null>(NOTION_DB_FALLBACK_URL);
  const [pendingReplaceFile, setPendingReplaceFile] = useState<File | null>(null);
  const [localRecordCounts, setLocalRecordCounts] = useState<{
    foodLogs: number;
    customRecipes: number;
    weightLogs: number;
    foodsCache: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/notion/export", { method: "GET" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { databaseUrl?: string | null };
        if (!cancelled && data.databaseUrl) setNotionDbUrl(data.databaseUrl);
      } catch {
        // offline / not configured — keep fallback URL
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const csvExportOptions: CsvExportOption[] = [
    {
      kind: "food-logs",
      label: t("settingsBackup.csvFoodLogs"),
      filenamePrefix: "opencalory-food-logs",
      successMessage: t("settingsBackup.csvFoodLogsSuccess"),
      build: async () => {
        const logs = await db.foodLogs.toArray();
        return buildFoodLogsCsv(logs);
      },
    },
    {
      kind: "daily-summary",
      label: t("settingsBackup.csvDailySummary"),
      filenamePrefix: "opencalory-daily-summary",
      successMessage: t("settingsBackup.csvDailySummarySuccess"),
      build: async () => {
        const [logs, goals] = await Promise.all([
          db.foodLogs.toArray(),
          db.userGoals.get("active"),
        ]);
        return buildDailySummaryCsv(logs, goals ?? FALLBACK_USER_GOALS);
      },
    },
    {
      kind: "weight-logs",
      label: t("settingsBackup.csvWeighIns"),
      filenamePrefix: "opencalory-weigh-ins",
      successMessage: t("settingsBackup.csvWeighInsSuccess"),
      build: async () => {
        const weights = await db.weightLogs.toArray();
        return buildWeightLogsCsv(weights);
      },
    },
  ];

  useEffect(() => {
    if (!pendingReplaceFile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setPendingReplaceFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingReplaceFile]);

  const readFileAsText = (file: File): Promise<string> => {
    if (typeof file.text === "function") {
      return file.text();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
  };

  const handleExport = async () => {
    try {
      setIsExporting(true);
      setStatusMessage(null);
      setStatusType(null);

      const json = await exportBackupJson();
      const timestamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        json,
        `opencalory-backup-${timestamp}.json`,
        "application/json"
      );

      setStatusType("success");
      setStatusMessage(t("settingsBackup.exportSuccess"));
    } catch (err) {
      setStatusType("error");
      setStatusMessage(
        err instanceof Error ? err.message : t("settingsBackup.exportFailed")
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleCsvExport = async (option: CsvExportOption) => {
    try {
      setExportingCsvKind(option.kind);
      setStatusMessage(null);
      setStatusType(null);
      triggerHaptic(8);

      const csv = await option.build();
      const timestamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        csv,
        `${option.filenamePrefix}-${timestamp}.csv`,
        "text/csv;charset=utf-8"
      );

      setStatusType("success");
      setStatusMessage(option.successMessage);
    } catch (err) {
      setStatusType("error");
      setStatusMessage(
        err instanceof Error ? err.message : t("settingsBackup.csvFailed")
      );
    } finally {
      setExportingCsvKind(null);
    }
  };

  const handleNotionExport = async () => {
    try {
      setIsExportingNotion(true);
      setStatusMessage(null);
      setStatusType(null);
      triggerHaptic(8);

      const [logs, weights, goals] = await Promise.all([
        db.foodLogs.toArray(),
        db.weightLogs.toArray(),
        db.userGoals.get("active"),
      ]);

      const timeZone =
        typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : undefined;

      const payload = buildNotionExportPayload(logs, weights, {
        days: 7,
        timeZone,
        goals: goals ?? FALLBACK_USER_GOALS,
      });

      if (payload.rows.length === 0) {
        setStatusType("error");
        setStatusMessage(t("settingsBackup.notionEmpty"));
        return;
      }

      const res = await fetch("/api/notion/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        mode?: string;
        createdCount?: number;
        queuedCount?: number;
        databaseUrl?: string | null;
        error?: string;
        message?: string;
        errors?: string[];
      };

      if (data.databaseUrl) setNotionDbUrl(data.databaseUrl);

      if (!res.ok || data.ok === false) {
        setStatusType("error");
        setStatusMessage(
          data.error ||
            data.errors?.[0] ||
            data.message ||
            t("settingsBackup.notionFailed")
        );
        return;
      }

      setStatusType("success");
      if (data.mode === "api" && (data.createdCount ?? 0) > 0) {
        setStatusMessage(
          t("settingsBackup.notionSuccess", { count: data.createdCount ?? 0 })
        );
      } else {
        setStatusMessage(
          t("settingsBackup.notionQueued", {
            count: data.queuedCount ?? payload.rows.length,
          })
        );
      }
    } catch (err) {
      setStatusType("error");
      setStatusMessage(
        err instanceof Error ? err.message : t("settingsBackup.notionFailed")
      );
    } finally {
      setIsExportingNotion(false);
    }
  };

  const anyExportBusy =
    isExporting || exportingCsvKind !== null || isExportingNotion;

  const executeImportFile = async (file: File, mode: "merge" | "replace") => {
    try {
      setIsImporting(true);
      setStatusMessage(null);
      setStatusType(null);

      const text = await readFileAsText(file);
      const result = await importBackupJson(text, mode);

      const counts = result.importedCounts;
      const parts = [
        counts.foodLogs === 1
          ? t("settingsBackup.unitLog", { count: counts.foodLogs })
          : t("settingsBackup.unitLogs", { count: counts.foodLogs }),
        counts.foodsCache === 1
          ? t("settingsBackup.unitFood", { count: counts.foodsCache })
          : t("settingsBackup.unitFoods", { count: counts.foodsCache }),
        counts.customRecipes === 1
          ? t("settingsBackup.unitRecipe", { count: counts.customRecipes })
          : t("settingsBackup.unitRecipes", { count: counts.customRecipes }),
        counts.userGoals === 1
          ? t("settingsBackup.unitGoal", { count: counts.userGoals })
          : t("settingsBackup.unitGoals", { count: counts.userGoals }),
      ];
      if (typeof counts.weightLogs === "number") {
        parts.push(
          counts.weightLogs === 1
            ? t("settingsBackup.unitWeighIn", { count: counts.weightLogs })
            : t("settingsBackup.unitWeighIns", { count: counts.weightLogs })
        );
      }
      if (typeof counts.pinnedFoods === "number") {
        parts.push(t("settingsBackup.unitPinned", { count: counts.pinnedFoods }));
      }

      setStatusType("success");
      const syncNote = result.syncPending ? t("settingsBackup.syncPendingNote") : "";
      setStatusMessage(
        `${t("settingsBackup.importedPrefix")} ${parts.join(", ")}${syncNote}`
      );
    } catch (err) {
      setStatusType("error");
      setStatusMessage(
        err instanceof Error ? err.message : t("settingsBackup.importFailed")
      );
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (importMode === "replace") {
      try {
        const [foodLogs, customRecipes, weightLogs, foodsCache] = await Promise.all([
          db.foodLogs.count(),
          db.customRecipes.count(),
          db.weightLogs.count(),
          db.foodsCache.count(),
        ]);
        setLocalRecordCounts({ foodLogs, customRecipes, weightLogs, foodsCache });
      } catch {
        setLocalRecordCounts(null);
      }
      setPendingReplaceFile(file);
      return;
    }

    await executeImportFile(file, "merge");
  };

  const handleCancelReplace = () => {
    setPendingReplaceFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleConfirmReplace = async () => {
    const file = pendingReplaceFile;
    setPendingReplaceFile(null);
    if (!file) return;
    await executeImportFile(file, "replace");
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  return (
    <section className={`bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-4 ${className || ""}`}>
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-2xl bg-[var(--macro-calories)]/15 flex items-center justify-center text-[var(--macro-calories)] shrink-0">
          <Database className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-foreground tracking-tight">
            {t("settingsBackup.title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("settingsBackup.subtitle")}</p>
        </div>
      </div>

      {/* Export JSON Section */}
      <div className="bg-surface-sub rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-foreground">
            {t("settingsBackup.exportTitle")}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {t("settingsBackup.exportHint")}
          </div>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={anyExportBusy}
          className="touch-target tactile-press w-full sm:w-auto justify-center bg-foreground text-background hover:opacity-90 font-semibold px-3.5 py-2 rounded-full text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 shadow-xs"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {isExporting
              ? t("settingsBackup.exporting")
              : t("settingsBackup.exportButton")}
          </span>
        </button>
      </div>

      {/* Export to Notion */}
      <div className="bg-surface-sub rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="text-xs font-semibold text-foreground">
            {t("settingsBackup.notionTitle")}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {t("settingsBackup.notionHint")}
          </div>
          {notionDbUrl && (
            <a
              href={notionDbUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground mt-1"
            >
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
              {t("settingsBackup.notionOpenDb")}
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handleNotionExport()}
          disabled={anyExportBusy}
          data-testid="notion-export-button"
          className="touch-target tactile-press w-full sm:w-auto justify-center bg-card hover:bg-surface-elevated border border-border/50 text-foreground font-semibold px-3.5 py-2 rounded-full text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
          <span>
            {isExportingNotion
              ? t("settingsBackup.notionExporting")
              : t("settingsBackup.notionButton")}
          </span>
        </button>
      </div>

      {/* Export CSV Section */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-2.5">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-foreground">
            {t("settingsBackup.csvTitle")}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {t("settingsBackup.csvHint")}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {csvExportOptions.map((option) => {
            const isBusy = exportingCsvKind === option.kind;
            return (
              <button
                key={option.kind}
                type="button"
                onClick={() => void handleCsvExport(option)}
                disabled={anyExportBusy}
                className="touch-target tactile-press w-full bg-card hover:bg-surface-elevated border border-border/50 text-foreground font-semibold px-3 py-2 rounded-full text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {isBusy ? t("settingsBackup.exporting") : option.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Import Section */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-foreground">
              {t("settingsBackup.importTitle")}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {t("settingsBackup.importHint")}
            </div>
          </div>

          {/* Mode Selector */}
          <SegmentedControl<"merge" | "replace">
            role="group"
            ariaLabel={t("settingsBackup.importModeAria")}
            value={importMode}
            onChange={(next) => {
              triggerHaptic(6);
              setImportMode(next);
            }}
            className="bg-card p-0.5 text-xs shrink-0"
            buttonClassName="px-3 py-1.5 text-[11px] cursor-pointer"
            options={[
              { value: "merge", label: t("settingsBackup.merge") },
              {
                value: "replace",
                label: t("settingsBackup.replace"),
                activeThumbClassName: "bg-[var(--neutral-over)]",
              },
            ]}
          />
        </div>

        {importMode === "replace" && (
          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-card text-[var(--neutral-over)] text-[11px]">
            <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <div>{t("settingsBackup.replaceModeWarn")}</div>
          </div>
        )}

        {importMode === "merge" && (
          <div className="text-[11px] text-muted-foreground">
            {t("settingsBackup.mergeModeHint")}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          data-testid="backup-file-input"
          onChange={handleFileSelect}
          className="hidden"
        />

        <button
          type="button"
          onClick={triggerFileInput}
          disabled={isImporting}
          className="macro-spring active:scale-95 w-full bg-card hover:bg-surface-elevated text-foreground font-semibold px-3.5 py-2 rounded-full text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
          <span>
            {isImporting
              ? t("settingsCards.importing")
              : importMode === "replace"
                ? t("settingsBackup.selectToReplace")
                : t("settingsBackup.selectToMerge")}
          </span>
        </button>
      </div>

      {/* Status Messages */}
      {statusMessage && (
        <div
          className={`p-2.5 rounded-xl flex items-center gap-2 text-xs ${
            statusType === "success"
              ? "bg-[var(--macro-carbs)]/15 text-[var(--macro-carbs)] animate-check-pop"
              : "bg-surface-sub text-[var(--neutral-over)]"
          }`}
        >
          {statusType === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span className="leading-snug">{statusMessage}</span>
        </div>
      )}
      {/* Replace Confirmation Modal */}
      {pendingReplaceFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("settingsBackup.confirmAria")}
          data-testid="replace-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/72 animate-backdrop-in"
          onClick={handleCancelReplace}
        >
          <div
            className="w-full max-w-md surface-elevated-sheet rounded-3xl p-5 space-y-4 animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-[var(--neutral-over)]/15 flex items-center justify-center text-[var(--neutral-over)] shrink-0">
                  <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    {t("settingsBackup.confirmTitle")}
                  </h3>
                  <p className="text-[11px] text-muted-foreground truncate max-w-[240px]">
                    {pendingReplaceFile.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelReplace}
                aria-label={t("settingsBackup.cancelReplaceAria")}
                className="touch-target tactile-press p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-sub"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              {t("settingsBackup.confirmBody")}
            </p>

            {localRecordCounts && (
              <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-surface-sub border border-border/50 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">{t("settingsBackup.foodLogs")}</span>
                  <strong className="text-foreground">{localRecordCounts.foodLogs.toLocaleString()}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">{t("settingsBackup.weighIns")}</span>
                  <strong className="text-foreground">{localRecordCounts.weightLogs.toLocaleString()}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">{t("settingsBackup.recipes")}</span>
                  <strong className="text-foreground">{localRecordCounts.customRecipes.toLocaleString()}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">{t("settingsBackup.savedFoods")}</span>
                  <strong className="text-foreground">{localRecordCounts.foodsCache.toLocaleString()}</strong>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleCancelReplace}
                className="touch-target tactile-press px-4 py-2 rounded-full bg-surface-sub border border-border text-xs font-semibold text-foreground hover:bg-surface-elevated"
              >
                {t("settingsBackup.cancel")}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmReplace()}
                className="touch-target tactile-press px-4 py-2 rounded-full bg-foreground text-background text-xs font-semibold hover:opacity-90"
              >
                {t("settingsBackup.replaceAll")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
