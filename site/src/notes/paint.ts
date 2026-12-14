import { INKS, PAPER, SIZE } from "./shared";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const COLOURS = [PAPER, ...INKS].map(rgb); // by drawing character

/** Paint a drawing onto a SIZE × SIZE canvas. Notes drawn before SIZE grew
 *  (e.g. 32 × 32) are scaled up, each of their pixels a block. */
export function paint(canvas: HTMLCanvasElement, drawing: string) {
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(SIZE, SIZE);
  const n = Math.round(Math.sqrt(drawing.length)) || SIZE; // the drawing's own width
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const c = drawing[Math.floor((y * n) / SIZE) * n + Math.floor((x * n) / SIZE)];
      image.data.set(COLOURS[Number(c)] ?? COLOURS[0], i * 4);
      image.data[i * 4 + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
}
