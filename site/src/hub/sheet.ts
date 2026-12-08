// Animated art: one sprite sheet per piece, sprites/<name>.png, its frames
// stacked top to bottom (Aseprite: Export Sprite Sheet, "Vertical Strip").
// The texture shows one frame at a time through its offset and repeat, so
// anything using it (materials, or shaders given `offset`/`repeat` as uniforms)
// changes frame together.
import * as THREE from "three";

export interface Sheet {
  texture: THREE.Texture;
  frames: number;
  /** One frame's size in pixels. */
  width: number;
  height: number;
}

export function sheet(texture: THREE.Texture, frames: number): Sheet {
  texture.repeat.y = 1 / frames;
  const s = { texture, frames, width: texture.image.width, height: texture.image.height / frames };
  showFrame(s, 0);
  return s;
}

/** Show frame `i` (wrapping round), counted from the top. */
export function showFrame(s: Sheet, i: number) {
  s.texture.offset.y = 1 - ((i % s.frames) + 1) / s.frames; // texture v runs bottom to top
}
