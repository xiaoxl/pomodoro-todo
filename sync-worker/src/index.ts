export interface Env {
  DB: D1Database;
  SYNC_TOKEN: string;
}

interface TodoRecord {
  id: string;
  provider: string;
  title: string;
  completed: boolean;
  pomodorosDone: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

interface SyncRequest {
  since?: number;
  changes?: TodoRecord[];
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function authorize(request: Request, env: Env): boolean {
  if (!env.SYNC_TOKEN) return false;
  const header = request.headers.get('Authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  return constantTimeEquals(match[1].trim(), env.SYNC_TOKEN.trim());
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (!authorize(request, env)) {
      return jsonResponse({ error: 'Unauthorized: invalid sync token' }, 401);
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      const row = await env.DB.prepare('SELECT COUNT(*) as count FROM todos').first<{ count: number }>();
      return jsonResponse({
        ok: true,
        serverTime: Date.now(),
        totalTodos: row?.count ?? 0,
      });
    }

    if (request.method === 'POST' && url.pathname === '/sync') {
      let payload: SyncRequest;
      try {
        payload = (await request.json()) as SyncRequest;
      } catch {
        return jsonResponse({ error: 'Invalid JSON payload' }, 400);
      }

      const since = typeof payload.since === 'number' && Number.isFinite(payload.since) ? payload.since : 0;
      const changes = Array.isArray(payload.changes) ? payload.changes : [];

      if (changes.length > 0) {
        const stmt = env.DB.prepare(
          `INSERT INTO todos (id, provider, title, completed, pomodoros_done, created_at, updated_at, deleted_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
           ON CONFLICT(id) DO UPDATE SET
             provider = excluded.provider,
             title = excluded.title,
             completed = excluded.completed,
             pomodoros_done = excluded.pomodoros_done,
             updated_at = excluded.updated_at,
             deleted_at = excluded.deleted_at
           WHERE excluded.updated_at >= todos.updated_at`,
        );

        const batch = changes.map((item) =>
          stmt.bind(
            String(item.id),
            String(item.provider || 'local'),
            String(item.title || ''),
            item.completed ? 1 : 0,
            Number(item.pomodorosDone || 0),
            Number(item.createdAt || Date.now()),
            Number(item.updatedAt || Date.now()),
            item.deletedAt ?? null,
          ),
        );

        await env.DB.batch(batch);
      }

      const { results } = await env.DB.prepare(
        `SELECT id, provider, title, completed, pomodoros_done, created_at, updated_at, deleted_at
         FROM todos
         WHERE updated_at > ?1
         ORDER BY updated_at ASC`,
      )
        .bind(since)
        .all<{
          id: string;
          provider: string;
          title: string;
          completed: number;
          pomodoros_done: number;
          created_at: number;
          updated_at: number;
          deleted_at: number | null;
        }>();

      const pulled: TodoRecord[] = (results || []).map((row) => ({
        id: row.id,
        provider: row.provider,
        title: row.title,
        completed: row.completed !== 0,
        pomodorosDone: row.pomodoros_done,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
      }));

      return jsonResponse({
        serverTime: Date.now(),
        pushedCount: changes.length,
        pulled,
      });
    }

    return jsonResponse({ error: 'Not found' }, 404);
  },
};
