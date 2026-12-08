// Gusts of wind: occasional long tapered lines that streak through the distant
// sky at cloud level along sine waves, then trail away. Each gust is a camera-facing ribbon
// rebuilt every frame along its path, coloured like the hand-drawn sprites:
// sprayed pixels in two colours, ragged at the edges, redrawn for a line boil.
import * as THREE from "three";
import { NIGHT_GLSL, type NightMap } from "./night";
import { TEXELS_PER_UNIT } from "./pixels";

const GUSTS = 3; // at most this many at once
const COLOURS = ["#ffffff", "#cbdbfc"]; // main colour, speckle colour
const SPECKLE = 0.3; // share of pixels in the speckle colour
const BOIL_MS = 250;
// Sizes below are as seen at REFERENCE_DISTANCE (the sun's); a gust further
// away is scaled up by distance / REFERENCE_DISTANCE so it looks the same size.
const REFERENCE_DISTANCE = 75;
const WIDTH = 0.35; // at the thickest point
const SEGMENTS = 48;
const SPEED = 14; // per second
const LENGTH = 18; // trail length
const TRAVEL = [40, 70]; // how far the head goes before the line trails away
const WAVE_HEIGHT = 1.5; // up-and-down amplitude of the sine path
const WAVE_LENGTH = 24; // per full wave
// Where gusts happen: out among the cloud layers, away from the island.
const DISTANCE = [300, 1600]; // from the island centre
const ELEVATION = [3.5, 8]; // degrees above the horizon, seen from the island
const GAP = [2, 7]; // seconds between one gust ending and the next starting
const WIND = new THREE.Vector3(1, 0, 0.35).normalize();

const between = ([lo, hi]: number[]) => lo + Math.random() * (hi - lo);
const UP = new THREE.Vector3(0, 1, 0);

interface Gust {
  start: THREE.Vector3;
  dir: THREE.Vector3;
  scale: number;
  travel: number;
  phase: number;
  born: number;
  geometry: THREE.BufferGeometry;
}

/** Point `s` units along a gust's path: forward on the wind, rising and falling on a sine wave. */
function pathPoint(g: Gust, s: number, out: THREE.Vector3) {
  const up = WAVE_HEIGHT * g.scale * Math.sin((s / (WAVE_LENGTH * g.scale)) * Math.PI * 2 + g.phase);
  return out.copy(g.start).addScaledVector(g.dir, s).addScaledVector(UP, up);
}

export function createWind(night: NightMap) {
  const uniforms = {
    ...night,
    tick: { value: 0 },
    mainColour: { value: new THREE.Color(COLOURS[0]) },
    speckleColour: { value: new THREE.Color(COLOURS[1]) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 ribbon; // distance along the path, distance across, -1..1 across
      varying vec3 vRibbon;
      void main() {
        vRibbon = ribbon;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${NIGHT_GLSL}
      uniform float tick;
      uniform vec3 mainColour, speckleColour;
      varying vec3 vRibbon;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 cell = floor(vRibbon.xy * ${TEXELS_PER_UNIT.toFixed(1)}) + tick * 17.0;
        // Sprayed: some gaps throughout, more towards the edges.
        if (hash(cell) < 0.08 + 0.8 * vRibbon.z * vRibbon.z) discard;
        gl_FragColor = vec4(hash(cell + 31.7) < ${SPECKLE.toFixed(2)} ? speckleColour : mainColour, 1.0);
        gl_FragColor.rgb = toNight(gl_FragColor.rgb, gl_FragCoord.xy);
        #include <colorspace_fragment>
      }`,
  });
  const group = new THREE.Group();

  // Shared index for a strip of quads: two vertices per path sample.
  const index: number[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  const spawn = (g: Partial<Gust>, now: number) => {
    const a = Math.random() * Math.PI * 2;
    const r = between(DISTANCE);
    const y = r * Math.tan(THREE.MathUtils.degToRad(between(ELEVATION)));
    g.scale = r / REFERENCE_DISTANCE;
    g.dir = WIND.clone().applyAxisAngle(UP, between([-0.3, 0.3]));
    g.travel = between(TRAVEL) * g.scale;
    // Start upwind so the gust passes through the chosen spot.
    g.start = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).addScaledVector(g.dir, -g.travel / 2);
    g.phase = Math.random() * Math.PI * 2;
    g.born = now + between(GAP);
    return g as Gust;
  };

  const vertices = (SEGMENTS + 1) * 2;
  const gusts: Gust[] = Array.from({ length: GUSTS }, () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(vertices * 3), 3));
    geometry.setAttribute("ribbon", new THREE.BufferAttribute(new Float32Array(vertices * 3), 3));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; // vertices move every frame
    group.add(mesh);
    return spawn({ geometry }, 0);
  });

  const p = new THREE.Vector3();
  const next = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const offset = new THREE.Vector3();

  return {
    group,
    update(seconds: number, camera: THREE.Vector3) {
      uniforms.tick.value = Math.floor((seconds * 1000) / BOIL_MS) % 1000;
      for (const g of gusts) {
        const end = g.travel;
        const length = LENGTH * g.scale;
        const travelled = (seconds - g.born) * SPEED * g.scale;
        if (travelled > end + length) spawn(g, seconds);
        // Head runs to the end of the path; the tail follows `length` behind.
        const head = THREE.MathUtils.clamp(travelled, 0, end);
        const tail = THREE.MathUtils.clamp(travelled - length, 0, end);
        const pos = g.geometry.getAttribute("position") as THREE.BufferAttribute;
        const rib = g.geometry.getAttribute("ribbon") as THREE.BufferAttribute;

        for (let i = 0; i <= SEGMENTS; i++) {
          const t = i / SEGMENTS;
          const s = THREE.MathUtils.lerp(tail, head, t);
          pathPoint(g, s, p);
          pathPoint(g, s + 0.05, next);
          tangent.subVectors(next, p).normalize();
          toCam.subVectors(camera, p).normalize();
          // Thin at both ends, thickest in the middle.
          const w = (WIDTH / 2) * g.scale * Math.sin(Math.PI * t);
          offset.crossVectors(tangent, toCam).normalize().multiplyScalar(w);
          pos.setXYZ(i * 2, p.x + offset.x, p.y + offset.y, p.z + offset.z);
          pos.setXYZ(i * 2 + 1, p.x - offset.x, p.y - offset.y, p.z - offset.z);
          // Pixel grid in unscaled units, so pixels match the sprites' on screen.
          rib.setXYZ(i * 2, s / g.scale, w / g.scale, 1);
          rib.setXYZ(i * 2 + 1, s / g.scale, -w / g.scale, -1);
        }
        pos.needsUpdate = rib.needsUpdate = true;
      }
    },
  };
}
