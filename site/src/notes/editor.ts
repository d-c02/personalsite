// Making a note: a SIZE × SIZE drawing (pick an ink or the eraser, then draw),
// and a hidden honeypot field. Used on
// the island (dragged onto the board) and in the plain view (with a post button).
import { paint } from "./paint";
import { blankDrawing, INKS, SIZE } from "./shared";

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
    <input class="note-website" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">`;
  const canvas = el.querySelector("canvas")!;
  const website = el.querySelector<HTMLInputElement>(".note-website")!;
  const inks = [...el.querySelectorAll<HTMLButtonElement>(".note-ink")];

  let pixels = [...blankDrawing()]; // one character each, joined into the drawing
  const show = () => paint(canvas, pixels.join(""));
  let ink = 1;
  const pickInk = (i: number) => {
    ink = i;
    inks.forEach((b) => b.classList.toggle("chosen", Number(b.dataset.ink) === i));
  };
  inks.forEach((b) => (b.onclick = () => pickInk(Number(b.dataset.ink))));
  pickInk(1);
  const reset = () => {
    pixels = [...blankDrawing()];
    show();
  };
  el.querySelector<HTMLButtonElement>(".note-clear")!.onclick = reset;

  // Drawing: every canvas pixel the pointer passes over while pressed.
  let last: [number, number] | null = null;
  const dot = (x: number, y: number) => {
    pixels[y * SIZE + x] = String(ink);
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
    show();
  };
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    last = null;
    stroke(e);
  });
  canvas.addEventListener("pointermove", (e) => last && stroke(e));
  canvas.addEventListener("pointerup", () => (last = null));
  canvas.addEventListener("pointercancel", () => (last = null));

  reset();
  return {
    el,
    /** The note as the API takes it. */
    value: () => ({ drawing: pixels.join(""), website: website.value }),
    reset,
  };
}
