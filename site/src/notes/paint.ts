import { INKS, PAPER, SIZE } from "./shared";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const COLOURS = [PAPER, ...INKS].map(rgb); // by drawing character

/** Paint a drawing onto a SIZE × SIZE canvas. */
export function paint(canvas: HTMLCanvasElement, drawing: string) {
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(SIZE, SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    image.data.set(COLOURS[Number(drawing[i])] ?? COLOURS[0], i * 4);
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}
