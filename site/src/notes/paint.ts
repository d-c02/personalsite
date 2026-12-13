import { INKS, PAPER, SIZE } from "./shared";

/** Paint a drawing onto a SIZE × SIZE canvas. */
export function paint(canvas: HTMLCanvasElement, drawing: string) {
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < drawing.length; i++) {
    const c = Number(drawing[i]);
    if (!c) continue;
    ctx.fillStyle = INKS[c - 1];
    ctx.fillRect(i % SIZE, Math.floor(i / SIZE), 1, 1);
  }
}
