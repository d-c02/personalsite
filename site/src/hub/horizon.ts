// Sky and sea: two full-screen layers behind everything, each working out per
// pixel which way the camera is looking, so they turn as the camera orbits.
// - Sky: one hand-drawn panorama strip (sprites/horizon.png) wrapped around the
//   horizon, with hand-drawn stars over it at night (sprites/stars.png, a sprite
//   sheet whose frames each match the panorama's layout).
// - Sea: the water texture on the plane y = 0, all the way out to the horizon.
import * as THREE from "three";
import { MAX_COLOURS, NIGHT_GLSL, type NightMap } from "./night";
import type { Sheet } from "./sheet";

/**
 * Panorama layout. The image's top row is SKY_DEG above the horizon and its
 * bottom row SEA_DEG below (always behind the sea); it repeats REPEATS times
 * around the full circle. Pixels match the sprites' when the image is
 *   width  = 2π × pxPerRadian / REPEATS
 *   height = (SKY_DEG + SEA_DEG) in radians × pxPerRadian
 * where pxPerRadian = texels per unit × sun distance (see horizonImageSize).
 */
export const SKY_DEG = 12;
export const SEA_DEG = 2;
export const REPEATS = 4;
export const horizonImageSize = (pxPerRadian: number) => ({
  width: Math.round((2 * Math.PI * pxPerRadian) / REPEATS),
  height: Math.round(THREE.MathUtils.degToRad(SKY_DEG + SEA_DEG) * pxPerRadian),
  horizonRowFromBottom: Math.round(THREE.MathUtils.degToRad(SEA_DEG) * pxPerRadian),
});

/** A full-screen quad whose fragment shader gets `vDir`, the world direction through the pixel. */
function screenLayer(camera: THREE.PerspectiveCamera, uniforms: Record<string, THREE.IUniform>, fragmentShader: string) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, camWorld: { value: camera.matrixWorld }, projInv: { value: camera.projectionMatrixInverse } },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform mat4 camWorld, projInv;
        varying vec3 vDir;
        void main() {
          vec4 v = projInv * vec4(position.xy, 1.0, 1.0);
          vDir = mat3(camWorld) * (v.xyz / v.w);
          gl_Position = vec4(position.xy, 1.0, 1.0);
        }`,
      fragmentShader,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

/** The sky. */
export function createSky(camera: THREE.PerspectiveCamera, panorama: THREE.Texture, stars: Sheet, night: NightMap) {
  panorama.wrapS = stars.texture.wrapS = THREE.RepeatWrapping;
  return screenLayer(
    camera,
    // The stars frame shown is the sheet texture's offset (shared, so it follows showFrame).
    { ...night, panorama: { value: panorama }, stars: { value: stars.texture }, starsOffset: { value: stars.texture.offset }, starsRepeat: { value: stars.texture.repeat } },
    /* glsl */ `
      ${NIGHT_GLSL}
      uniform sampler2D panorama, stars;
      uniform vec2 starsOffset, starsRepeat;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float e = degrees(asin(dir.y));
        vec2 uv = vec2(atan(dir.x, -dir.z) / 6.2831853 * ${REPEATS.toFixed(1)}, (e + ${SEA_DEG.toFixed(1)}) / ${(SKY_DEG + SEA_DEG).toFixed(1)});
        uv.y = clamp(uv.y, 0.001, 0.999);
        gl_FragColor = texture2D(panorama, uv);
        gl_FragColor.rgb = toNight(gl_FragColor.rgb, gl_FragCoord.xy);
        // Stars: in their own colours, appearing as the night spreads.
        vec4 star = texture2D(stars, uv * starsRepeat + starsOffset);
        if (star.a > 0.5 && isNight(gl_FragCoord.xy)) gl_FragColor.rgb = star.rgb;
        #include <colorspace_fragment>
      }`,
  );
}

/** At most this many times sharper along one screen direction than the other; see createSea. */
const MAX_SQUASH = 8;
/** The sea is drawn crisp, like the sprites (dropping texels, never averaging), until it's shrunk this many times. */
const CRISP_UNTIL = 4;
/** Far-sea dashes are this many pixels wide and one tall. */
const DASH_PX = 4;

/**
 * The sea: the water sprite sheet's current frame, tiled on y = 0, all the way
 * out to the horizon. Up close it's crisp like the
 * sprites: whole texels, no averaging, until it's shrunk CRISP_UNTIL times.
 * Further off, the texture is averaged (mipmaps) mostly by how much it's shrunk
 * across the screen, not into the distance, so streaks survive. Averaged colours are then sprayed back into the
 * water's own colours (the night map's day row): short horizontal dashes each
 * pick one of the two nearest at random, in proportion, so it stays pixel art
 * and the far sea becomes tiny streaks rather than a flat band. The dashes are
 * fixed to directions (like the sky), so they turn with the world, not the screen.
 * Set `material.uniforms.pixelRad.value` to the angle one dash pixel covers.
 */
export function createSea(camera: THREE.PerspectiveCamera, water: Sheet, texelsPerUnit: number, night: NightMap) {
  const map = water.texture;
  return screenLayer(
    camera,
    {
      ...night,
      map: { value: map },
      frameOffset: { value: map.offset }, // shared, so it follows showFrame
      frameRepeat: { value: map.repeat },
      texScale: { value: texelsPerUnit / water.width },
      pixelRad: { value: 0.001 },
    },
    /* glsl */ `
      ${NIGHT_GLSL}
      uniform sampler2D map;
      uniform float texScale, pixelRad;
      uniform vec2 frameOffset, frameRepeat;
      varying vec3 vDir;
      void main() {
        // Where this pixel's ray meets the sea.
        vec3 dir = normalize(vDir);
        vec3 world = cameraPosition + dir * (cameraPosition.y / max(-dir.y, 1e-6));
        vec2 uv = world.xz * texScale; // in tiles
        // Mip level (log2 of texels per pixel) mostly from the less-squashed
        // direction, so streaks stay sharp across the screen; but at most
        // MAX_SQUASH times sharper than the more-squashed one, or rows of pixels
        // would skip whole streaks and alias.
        vec2 t = uv * vec2(textureSize(map, 0)) * frameRepeat;
        float dx = length(dFdx(t)), dy = length(dFdy(t));
        float lod = max(0.0, log2(max(min(dx, dy), max(dx, dy) / ${MAX_SQUASH.toFixed(1)}) / ${CRISP_UNTIL.toFixed(1)}));
        if (dir.y >= 0.0) discard; // sky
        // Tile within the current frame of the sheet.
        vec3 c = textureLod(map, vec2(uv.x, fract(uv.y)) * frameRepeat + frameOffset, lod).rgb;
        // The two nearest water colours, a and b.
        vec3 a = dayPalette[0], b = a;
        float da = 1e9, db = 1e9;
        for (int i = 0; i < ${MAX_COLOURS}; i++) {
          if (i >= nightCount) break;
          float d = distance(c, dayPalette[i]);
          if (d < da) { db = da; b = a; da = d; a = dayPalette[i]; }
          else if (d < db) { db = d; b = dayPalette[i]; }
        }
        // How far c is from a toward b, against a random threshold per pixel.
        float along = clamp(dot(c - a, b - a) / max(dot(b - a, b - a), 1e-6), 0.0, 1.0);
        // Which dash this pixel is in: rows of pixels, each split into dashes at its own random offset.
        float row = floor(asin(dir.y) / pixelRad);
        float offset = fract(sin(row * 91.7) * 43758.5453) * ${DASH_PX.toFixed(1)};
        vec2 dash = vec2(floor((atan(dir.x, -dir.z) / pixelRad + offset) / ${DASH_PX.toFixed(1)}), row);
        float r = fract(sin(dot(dash, vec2(12.9898, 78.233))) * 43758.5453);
        gl_FragColor = vec4(toNight(along > r ? b : a, gl_FragCoord.xy), 1.0);
        #include <colorspace_fragment>
      }`,
  );
}
