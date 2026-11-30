export type NotionExportKind = '每日汇总' | '饮食条目' | '称重';

export interface NotionExportRow {
  name: string;
  date: string; // YYYY-MM-DD
  kind: NotionExportKind;
  calories?: number | null;
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
  weightKg?: number | null;
  note?: string | null;
}

export interface NotionExportPayload {
  rows: NotionExportRow[];
  exportedAt: string;
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

export function buildNotionPageProperties(row: NotionExportRow): Record<string, unknown> {
  const props: Record<string, unknown> = {
    名称: {
      title: [{ type: 'text', text: { content: row.name.slice(0, 2000) } }],
    },
    日期: {
      date: { start: row.date },
    },
    类型: {
      select: { name: row.kind },
    },
  };

  const calories = asNumber(row.calories);
  if (calories !== null) props['千卡'] = { number: calories };

  const protein = asNumber(row.proteinG);
  if (protein !== null) props['蛋白质g'] = { number: protein };

  const carbs = asNumber(row.carbsG);
  if (carbs !== null) props['碳水g'] = { number: carbs };

  const fat = asNumber(row.fatG);
  if (fat !== null) props['脂肪g'] = { number: fat };

  const weight = asNumber(row.weightKg);
  if (weight !== null) props['体重kg'] = { number: weight };

  if (row.note && row.note.trim()) {
    props['备注'] = {
      rich_text: [{ type: 'text', text: { content: row.note.trim().slice(0, 2000) } }],
    };
  }

  return props;
}
