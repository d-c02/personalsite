// Writing a note: a SIZE × SIZE drawing (pick an ink or the eraser, then draw),
// a message of up to MAX_TEXT characters, and a hidden honeypot field. Used on
// the island (dragged onto the board) and in the plain view (with a post button).
import { paint } from "./paint";
import { blankDrawing, INKS, MAX_TEXT, SIZE } from "./shared";

export function createEditor() {
  const el = document.createElement("div");
  el.className = "note-editor";
  el.innerHTML = `
    <canvas class="note-canvas" aria-label="Drawing"></canvas>
    <div class="note-tools">
      ${INKS.map((c, i) => `<button type="button" class="note-ink" data-ink="${i + 1}" style="--ink:${c}" aria-label="Ink ${i + 1}"></button>`).join("")}
      <button type="button" class="note-ink note-eraser" data-ink="0">Eraser</button>
      <button type="button" class="note-clear">Clear</button>
    </div>
    <textarea class="note-text" maxlength="${MAX_TEXT}" rows="3" placeholder="Write something"></textarea>
    <span class="note-count"></span>
    <input class="note-website" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">`;
  const canvas = el.querySelector("canvas")!;
  const text = el.querySelector("textarea")!;
  const count = el.querySelector<HTMLElement>(".note-count")!;
  const website = el.querySelector<HTMLInputElement>(".note-website")!;
  const inks = [...el.querySelectorAll<HTMLButtonElement>(".note-ink")];

  let drawing = blankDrawing();
  let ink = 1;
  const pickInk = (i: number) => {
    ink = i;
    inks.forEach((b) => b.classList.toggle("chosen", Number(b.dataset.ink) === i));
  };
  inks.forEach((b) => (b.onclick = () => pickInk(Number(b.dataset.ink))));
  pickInk(1);
  el.querySelector<HTMLButtonElement>(".note-clear")!.onclick = () => paint(canvas, (drawing = blankDrawing()));
  const counted = () => (count.textContent = `${[...text.value].length} / ${MAX_TEXT}`);
  text.oninput = counted;

  // Drawing: every canvas pixel the pointer passes over while pressed.
  let last: [number, number] | null = null;
  const dot = (x: number, y: number) => {
    const i = y * SIZE + x;
    drawing = drawing.slice(0, i) + ink + drawing.slice(i + 1);
  };
  const at = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect();
    const clamp = (v: number) => Math.min(SIZE - 1, Math.max(0, Math.floor(v * SIZE)));
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  };
  const stroke = (e: PointerEvent) => {
    const [x, y] = at(e);
    const [x0, y0] = last ?? [x, y];
    const steps = Math.max(Math.abs(x - x0), Math.abs(y - y0), 1); // no gaps when moving fast
    for (let s = 0; s <= steps; s++) dot(Math.round(x0 + ((x - x0) * s) / steps), Math.round(y0 + ((y - y0) * s) / steps));
    last = [x, y];
    paint(canvas, drawing);
  };
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    last = null;
    stroke(e);
  });
  canvas.addEventListener("pointermove", (e) => last && stroke(e));
  canvas.addEventListener("pointerup", () => (last = null));
  canvas.addEventListener("pointercancel", () => (last = null));

  const reset = () => {
    paint(canvas, (drawing = blankDrawing()));
    text.value = "";
    counted();
  };
  reset();
  return {
    el,
    /** The note as the API takes it. */
    value: () => ({ text: text.value, drawing, website: website.value }),
    reset,
  };
}
