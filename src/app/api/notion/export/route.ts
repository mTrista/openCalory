import { promises as fs } from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import {
  buildNotionPageProperties,
  type NotionExportPayload,
  type NotionExportRow,
} from '@/lib/notion/export-rows';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NOTION_VERSION = '2022-06-28';
const MAX_ROWS = 100;
const PENDING_RELATIVE = path.join('data', 'notion-pending-export.json');

function pendingPath(): string {
  return path.join(process.cwd(), PENDING_RELATIVE);
}

function getNotionConfig():
  | { token: string; databaseId: string }
  | { token: null; databaseId: string | null } {
  const token = process.env.NOTION_TOKEN?.trim() || process.env.NOTION_API_KEY?.trim() || '';
  const databaseId =
    process.env.NOTION_DATABASE_ID?.trim() ||
    process.env.NOTION_FOOD_LOG_DATABASE_ID?.trim() ||
    '';
  if (token && databaseId) return { token, databaseId };
  return { token: null, databaseId: databaseId || null };
}

function isValidRow(row: unknown): row is NotionExportRow {
  if (!row || typeof row !== 'object') return false;
  const r = row as Record<string, unknown>;
  return (
    typeof r.name === 'string' &&
    typeof r.date === 'string' &&
    (r.kind === '每日汇总' || r.kind === '饮食条目' || r.kind === '称重')
  );
}

async function writePending(payload: NotionExportPayload): Promise<void> {
  const dir = path.dirname(pendingPath());
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    pendingPath(),
    JSON.stringify(
      {
        ...payload,
        databaseId:
          process.env.NOTION_DATABASE_ID?.trim() ||
          '42894d41-b5d9-819f-acc9-e172c2a13cf4',
        dataSourceId: '42894d41-b5d9-81de-a6cb-000b28de464f',
        databaseUrl:
          process.env.NOTION_DATABASE_URL?.trim() ||
          'https://app.notion.com/p/42894d41b5d9819facc9e172c2a13cf4',
      },
      null,
      2
    ),
    'utf8'
  );
}

async function pushToNotion(
  token: string,
  databaseId: string,
  rows: NotionExportRow[]
): Promise<{ created: string[]; errors: string[] }> {
  const created: string[] = [];
  const errors: string[] = [];

  for (const row of rows) {
    try {
      const res = await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Notion-Version': NOTION_VERSION,
        },
        body: JSON.stringify({
          parent: { database_id: databaseId },
          properties: buildNotionPageProperties(row),
        }),
      });
      const data = (await res.json()) as { id?: string; message?: string };
      if (!res.ok) {
        errors.push(data.message || `Notion HTTP ${res.status} for ${row.name}`);
        continue;
      }
      if (data.id) created.push(data.id);
    } catch (err: unknown) {
      errors.push(err instanceof Error ? err.message : 'Unknown Notion error');
    }
  }

  return { created, errors };
}

export async function GET() {
  const config = getNotionConfig();
  let pendingCount = 0;
  try {
    const raw = await fs.readFile(pendingPath(), 'utf8');
    const parsed = JSON.parse(raw) as { rows?: unknown[] };
    pendingCount = Array.isArray(parsed.rows) ? parsed.rows.length : 0;
  } catch {
    pendingCount = 0;
  }

  const databaseUrl =
    process.env.NOTION_DATABASE_URL?.trim() ||
    'https://app.notion.com/p/42894d41b5d9819facc9e172c2a13cf4';

  if (config.token && config.databaseId) {
    return NextResponse.json(
      {
        configured: true,
        mode: 'api',
        databaseId: config.databaseId,
        databaseUrl,
        pendingCount,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      configured: false,
      mode: 'pending',
      databaseId: config.databaseId,
      databaseUrl,
      pendingCount,
      setupHint:
        'Create a Notion Internal Integration, share the openCalory database with it, then set NOTION_TOKEN + NOTION_DATABASE_ID in .env.local. Until then, exports queue to data/notion-pending-export.json for Cursor MCP flush.',
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  let body: NotionExportPayload;
  try {
    body = (await request.json()) as NotionExportPayload;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const rows = Array.isArray(body.rows) ? body.rows.filter(isValidRow) : [];
  if (rows.length === 0) {
    return NextResponse.json(
      { error: 'No valid rows to export.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  if (rows.length > MAX_ROWS) {
    return NextResponse.json(
      { error: `Too many rows (max ${MAX_ROWS}). Narrow the date range.` },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const payload: NotionExportPayload = {
    rows,
    exportedAt: body.exportedAt || new Date().toISOString(),
  };

  const databaseUrl =
    process.env.NOTION_DATABASE_URL?.trim() ||
    'https://app.notion.com/p/42894d41b5d9819facc9e172c2a13cf4';

  const config = getNotionConfig();

  // Always keep a disk queue so Cursor MCP can flush even when API token is set.
  try {
    await writePending(payload);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to write pending export';
    if (!config.token) {
      return NextResponse.json(
        { error: message, configured: false },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }
  }

  if (!config.token || !config.databaseId) {
    return NextResponse.json(
      {
        ok: true,
        mode: 'pending',
        createdCount: 0,
        queuedCount: rows.length,
        databaseUrl,
        message:
          'Export queued. Add NOTION_TOKEN for direct push, or ask Cursor to flush the Notion pending export.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  const { created, errors } = await pushToNotion(config.token, config.databaseId, rows);

  if (errors.length === 0) {
    try {
      await fs.unlink(pendingPath());
    } catch {
      // ignore missing pending file
    }
  }

  return NextResponse.json(
    {
      ok: errors.length === 0,
      mode: 'api',
      createdCount: created.length,
      errorCount: errors.length,
      errors: errors.slice(0, 5),
      databaseUrl,
    },
    {
      status: errors.length && created.length === 0 ? 502 : 200,
      headers: NO_STORE_HEADERS,
    }
  );
}
