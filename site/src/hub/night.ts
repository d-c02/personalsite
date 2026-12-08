// Night: each night-aware piece of art has a night map, sprites/night/<name>.png
// (source in art/night/): the top row lists day colours, and the pixel under
// each is the night colour it turns into. Colours not listed stay as they are.
// The swap spreads pixel by pixel in a sprayed dither as `nightState.nightProgress`
// goes 0 → 1. Hand-drawn night art (the moon) has no map and is never swapped.
import * as THREE from "three";

export const MAX_COLOURS = 16; // per map

/** Shared by every night map; update the values, not the objects. */
export const nightState = {
  nightProgress: { value: 0 },
  nightCellPx: { value: 1 }, // dither cell size in device pixels
};

export type NightMap = Awaited<ReturnType<typeof loadNightMap>>;

/** Load a night map as shader uniforms (shared state included). */
export async function loadNightMap(name: string) {
  const blob = await (await fetch(`/sprites/night/${name}.png`)).blob();
  const img = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const ctx = new OffscreenCanvas(img.width, 2).getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, img.width, 2).data;
  const count = Math.min(img.width, MAX_COLOURS);
  const row = (y: number) =>
    Array.from({ length: MAX_COLOURS }, (_, x) => {
      const i = (y * img.width + x) * 4;
      return x < count ? new THREE.Color().setRGB(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, THREE.SRGBColorSpace) : new THREE.Color();
    });
  return { ...nightState, dayPalette: { value: row(0) }, nightPalette: { value: row(1) }, nightCount: { value: count } };
}

export const NIGHT_GLSL = /* glsl */ `
  uniform float nightProgress, nightCellPx;
  uniform vec3 dayPalette[${MAX_COLOURS}];
  uniform vec3 nightPalette[${MAX_COLOURS}];
  uniform int nightCount;
  // Whether this screen cell has turned to night yet.
  bool isNight(vec2 frag) {
    return fract(sin(dot(floor(frag / nightCellPx), vec2(41.37, 289.13))) * 43758.5453) < nightProgress;
  }
  vec3 toNight(vec3 c, vec2 frag) {
    if (!isNight(frag)) return c;
    for (int i = 0; i < ${MAX_COLOURS}; i++) {
      if (i >= nightCount) break;
      if (distance(c, dayPalette[i]) < 0.01) return nightPalette[i];
    }
    return c;
  }
`;

/** Make a MeshBasicMaterial swap to night colours using `map`. */
export function nightify<M extends THREE.MeshBasicMaterial>(material: M, map: NightMap) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, map);
    shader.fragmentShader =
      NIGHT_GLSL +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        "#include <map_fragment>\ndiffuseColor.rgb = toNight(diffuseColor.rgb, gl_FragCoord.xy);",
      );
  };
  material.customProgramCacheKey = () => "night";
  return material;
}
