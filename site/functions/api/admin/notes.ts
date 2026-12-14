// The admin page's API, for whoever has ADMIN_KEY (sent as "Authorization: Bearer <key>").
// GET /api/admin/notes: every note, newest first.
// POST /api/admin/notes {id, action: "delete"}: delete a note.
import type { Env } from "../../env";

const json = (body: unknown, status = 200) => Response.json(body, { status });

/** Whether the request carries the admin key, compared in constant time. */
async function allowed(request: Request, env: Env) {
  if (!env.ADMIN_KEY) return false;
  const given = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  const hash = async (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return crypto.subtle.timingSafeEqual(await hash(given), await hash(env.ADMIN_KEY)); // equal-length digests
}

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await allowed(request, env))) return json({ error: "Wrong key." }, 401);
  if (request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, drawing, created FROM notes ORDER BY created DESC, id DESC",
    ).all();
    return json({ notes: results });
  }
  if (request.method === "POST") {
    const body = await request.json<{ id?: unknown; action?: unknown }>().catch(() => null);
    if (!body || typeof body.id !== "number") return json({ error: "Which note?" }, 400);
    if (body.action !== "delete") return json({ error: "Delete what?" }, 400);
    await env.DB.prepare("DELETE FROM notes WHERE id = ?").bind(body.id).run();
    return json({ ok: true });
  }
  return json({ error: "Not allowed." }, 405);
};
