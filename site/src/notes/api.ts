// Talking to the notes API (functions/api/notes.ts).
import { escapeHtml } from "../content";
import { paint } from "./paint";
import type { Note, NotesPage } from "./shared";

/** A page of approved notes, or null if the API can't be reached. */
export async function fetchNotes(page: number): Promise<NotesPage | null> {
  try {
    const r = await fetch(`/api/notes?page=${page}`);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

/** Leave a note. Resolves to an error message, or null once it's in the queue. */
export async function postNote(note: { text: string; drawing: string; website: string }): Promise<string | null> {
  try {
    const r = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(note) });
    if (r.ok) return null;
    return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't post the note. Try again later.";
  } catch {
    return "Couldn't reach the board. Try again later.";
  }
}

/** A posted note as HTML: its drawing, then its message. */
export function noteElement(n: Pick<Note, "text" | "drawing">) {
  const el = document.createElement("div");
  el.className = "note";
  el.innerHTML = `<canvas></canvas><p>${escapeHtml(n.text)}</p>`;
  paint(el.querySelector("canvas")!, n.drawing);
  return el;
}

export const THANKS = "Thanks! Your note will appear once it's approved.";
