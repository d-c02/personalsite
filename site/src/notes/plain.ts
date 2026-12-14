// The plain view's notes section: notes a page at a time, and a form to leave one.
import { fetchNotes, noteElement, postNote, THANKS } from "./api";
import { createEditor } from "./editor";

export async function startPlainNotes(section: HTMLElement) {
  const list = document.createElement("div");
  list.className = "notes-list";
  const pager = document.createElement("p");
  pager.className = "notes-pager";
  pager.innerHTML = `<button type="button">Newer</button> <span class="meta"></span> <button type="button">Older</button>`;
  const [newer, older] = pager.querySelectorAll("button");
  const form = document.createElement("form");
  form.className = "notes-form";
  const editor = createEditor();
  form.append(editor.el);
  form.insertAdjacentHTML("beforeend", `<p><button>Post note</button> <span class="notes-status" role="status"></span></p>`);
  const status = form.querySelector<HTMLElement>(".notes-status")!;
  section.append(list, pager, form);

  let page = 0;
  async function show(p: number) {
    const got = await fetchNotes(p);
    if (!got) return void (list.textContent = "The notes couldn't be loaded.");
    page = got.page;
    list.replaceChildren(...got.notes.map(noteElement));
    if (!got.notes.length) list.textContent = "No notes yet.";
    pager.hidden = got.pages < 2;
    pager.querySelector("span")!.textContent = `${got.page + 1} / ${got.pages}`;
    newer.disabled = got.page === 0;
    older.disabled = got.page >= got.pages - 1;
  }
  newer.onclick = () => show(page - 1);
  older.onclick = () => show(page + 1);
  form.onsubmit = async (e) => {
    e.preventDefault();
    status.textContent = "Posting…";
    const error = await postNote(editor.value());
    status.textContent = error ?? THANKS;
    if (!error) {
      editor.reset();
      show(0); // there it is, newest first
    }
  };
  await show(0);
}
