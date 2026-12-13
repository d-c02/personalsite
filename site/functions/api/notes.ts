// GET /api/notes?page=N: approved notes, newest first, PER_PAGE at a time.
// POST /api/notes {text, drawing, website}: leave a note, to wait for approval.
// `website` is a honeypot: hidden from people, so only bots fill it in.
import { PER_PAGE, problem, type Note, type NotesPage } from "../../src/notes/shared";
import type { Env } from "../env";

const LIMIT = { notes: 3, perMs: 60 * 60 * 1000 }; // per address

const json = (body: unknown, status = 200) => Response.json(body, { status });

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM notes WHERE status = 'approved'").first<number>("n");
  const pages = Math.max(1, Math.ceil((count ?? 0) / PER_PAGE));
  const asked = Number(new URL(request.url).searchParams.get("page"));
  const page = Number.isInteger(asked) ? Math.min(Math.max(asked, 0), pages - 1) : 0;
  const { results } = await env.DB.prepare(
    "SELECT id, text, drawing, created FROM notes WHERE status = 'approved' ORDER BY created DESC, id DESC LIMIT ? OFFSET ?",
  )
    .bind(PER_PAGE, page * PER_PAGE)
    .all<Note>();
  return json({ notes: results, page, pages } satisfies NotesPage);
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await request.json<Record<string, unknown>>().catch(() => null);
  if (!body) return json({ error: "Malformed note." }, 400);
  if (body.website) return json({ ok: true }); // a bot: pretend it worked
  const wrong = problem(body.text, body.drawing);
  if (wrong) return json({ error: wrong }, 400);

  const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.IP_SALT + address));
  const ipHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const now = Date.now();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM notes WHERE ip_hash = ? AND created > ?")
    .bind(ipHash, now - LIMIT.perMs)
    .first<number>("n");
  if ((recent ?? 0) >= LIMIT.notes) return json({ error: "That's a lot of notes! Try again in a while." }, 429);

  await env.DB.prepare("INSERT INTO notes (text, drawing, created, ip_hash) VALUES (?, ?, ?, ?)")
    .bind((body.text as string).trim(), body.drawing, now, ipHash)
    .run();
  return json({ ok: true }, 201);
};
