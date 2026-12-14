// The notes admin page (admin.html): unlock with ADMIN_KEY, then delete notes,
// newest first. The key stays in this tab's sessionStorage only.
import "./style.css";
import { noteElement } from "./notes/api";
import type { Note } from "./notes/shared";


const unlock = document.getElementById("unlock") as HTMLFormElement;
const keyInput = unlock.querySelector("input")!;
const status = document.getElementById("admin-status")!;
const list = document.getElementById("admin-notes")!;
const KEY = "notes-admin-key";

async function call(init?: RequestInit) {
  const r = await fetch("/api/admin/notes", {
    ...init,
    headers: { Authorization: `Bearer ${sessionStorage.getItem(KEY)}`, "Content-Type": "application/json" },
  });
  if (r.status === 401) {
    sessionStorage.removeItem(KEY);
    unlock.hidden = false;
    throw new Error("Wrong key.");
  }
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `Error ${r.status}`);
  return r.json();
}

async function load() {
  try {
    const { notes } = (await call()) as { notes: Note[] };
    unlock.hidden = true;
    status.textContent = `${notes.length} note${notes.length === 1 ? "" : "s"} up.`;
    list.replaceChildren(
      ...notes.map((n) => {
        const li = document.createElement("li");
        li.append(noteElement(n));
        const meta = document.createElement("p");
        meta.className = "meta";
        meta.textContent = `${new Date(n.created).toLocaleString()} `;
        const del = document.createElement("button");
        del.textContent = "Delete";
        del.onclick = async () => {
          if (!confirm("Delete this note for good?")) return;
          try {
            await call({ method: "POST", body: JSON.stringify({ id: n.id, action: "delete" }) });
            load();
          } catch (e) {
            status.textContent = (e as Error).message;
          }
        };
        meta.append(del);
        li.append(meta);
        return li;
      }),
    );
  } catch (e) {
    status.textContent = (e as Error).message;
  }
}

unlock.onsubmit = (e) => {
  e.preventDefault();
  sessionStorage.setItem(KEY, keyInput.value);
  keyInput.value = "";
  load();
};
if (sessionStorage.getItem(KEY)) load();
