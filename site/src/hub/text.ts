// Island labels: smooth text, drawn at high resolution and smoothly filtered.
import * as THREE from "three";
import { nightify, type NightMap } from "./night";

export const ISLAND_FONT = "/fonts/friendly-scribbles.ttf";
const PX_PER_UNIT = 192; // sharp up close on high-DPI screens

/** Load a font file; resolves to its CSS family name, or monospace if it's missing. */
export function loadFont(url: string) {
  return new FontFace("label", `url(${url})`).load().then(
    (f) => (document.fonts.add(f), f.family),
    () => "monospace",
  );
}

/**
 * A plane showing `text`, `height` units tall. The canvas holds only the text's
 * shape (as an alpha map); the colour is the material's, so it's exactly
 * `colour` and the night map can swap it.
 */
export function textLabel(text: string, family: string, night: NightMap, { height = 1.25, colour = "#45283c" } = {}) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const css = `${height * PX_PER_UNIT}px ${family}`;
  ctx.font = css;
  const m = ctx.measureText(text);
  const pad = 2;
  const w = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + pad * 2;
  const h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + pad * 2;
  ctx.canvas.width = w;
  ctx.canvas.height = h;
  ctx.font = css; // resizing the canvas resets it
  ctx.fillStyle = "#fff";
  ctx.fillText(text, pad + m.actualBoundingBoxLeft, pad + m.actualBoundingBoxAscent);

  const material = new THREE.MeshBasicMaterial({ color: colour, alphaMap: new THREE.CanvasTexture(ctx.canvas), transparent: true });
  return new THREE.Mesh(new THREE.PlaneGeometry(w / PX_PER_UNIT, h / PX_PER_UNIT), nightify(material, night));
}
