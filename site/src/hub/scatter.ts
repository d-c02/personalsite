// Things scattered over the island (grass, shells, palm trees): sprites, each
// picked from one or more kinds, that
// stand up and turn to face the camera, placed only on one colour of the
// island art (grass or sand), kept clear of given spots and of each other.
// Placement uses a fixed random seed, so it's the same on every visit.
import * as THREE from "three";
import { nightify, type NightMap } from "./night";
import { TEXELS_PER_UNIT } from "./pixels";
import type { Sheet } from "./sheet";

/** A ground spot [x, z] and how far to keep from it. */
export type Clearing = { pos: [number, number]; r: number };

export interface ScatterOptions {
  count: number;
  /** The island art colour to stand on, e.g. "#6abe30". */
  on: string;
  seed: number;
  keepClear?: Clearing[];
  /** Least distance between any two. */
  spacing?: number;
  /** Only within this of a ground spot. */
  within?: Clearing;
}

/** Deterministic random: the same numbers for the same seed. */
function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** The island art's pixels, to check what colour the ground is where. */
export function groundOf(island: THREE.Texture) {
  const img = island.image as HTMLImageElement | ImageBitmap;
  const ctx = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  return { w: img.width, h: img.height, px: ctx.getImageData(0, 0, img.width, img.height).data };
}

/**
 * @param ground the island art (lying flat, centred on the origin, top of the art towards -z)
 */
export function scatter(kinds: Sheet[], ground: ReturnType<typeof groundOf>, night: NightMap, o: ScatterOptions) {
  const want = new THREE.Color(o.on).getHex();
  const isGround = (x: number, y: number) => {
    const i = (y * ground.w + x) * 4;
    return ((ground.px[i] << 16) | (ground.px[i + 1] << 8) | ground.px[i + 2]) === want && ground.px[i + 3] > 0;
  };

  // One geometry and material per kind, shared by everything of that kind.
  const looks = kinds.map((k) => {
    const w = k.width / TEXELS_PER_UNIT, h = k.height / TEXELS_PER_UNIT;
    return {
      geometry: new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0),
      material: nightify(new THREE.MeshBasicMaterial({ map: k.texture, alphaTest: 0.5 }), night),
    };
  });
  const group = new THREE.Group();
  const placed: [number, number][] = [];
  const rnd = seeded(o.seed);
  for (let tries = 0; placed.length < o.count && tries < o.count * 200; tries++) {
    const x = Math.floor(rnd() * ground.w), y = Math.floor(rnd() * ground.h);
    if (!isGround(x, y)) continue;
    const p: [number, number] = [(x - ground.w / 2) / TEXELS_PER_UNIT, (y - ground.h / 2) / TEXELS_PER_UNIT];
    const near = (q: [number, number], r: number) => Math.hypot(p[0] - q[0], p[1] - q[1]) < r;
    if ((o.within && !near(o.within.pos, o.within.r)) || o.keepClear?.some((c) => near(c.pos, c.r)) || placed.some((q) => near(q, o.spacing ?? 0))) continue;
    placed.push(p);
    const { geometry, material } = looks[Math.floor(rnd() * looks.length)];
    const m = new THREE.Mesh(geometry, material);
    m.position.set(p[0], 0, p[1]);
    group.add(m);
  }
  return group;
}

/** Something to keep in view: a ground position, its half width, and the height that must stay visible. */
export type SightTarget = { pos: THREE.Vector3; halfWidth: number; middle: number };

const SINK_RATE = 8; // how fast things sink and grow back (higher is faster)
const SAMPLES = 720; // camera angles tried when working out zones
const SOLID = 0.75; // share of a sprite's width counted as in the way (its edges are mostly gaps between leaves)

/**
 * Whether something at `p`, `half` wide each side and `height` tall, hides the
 * middle of target `t` from a camera at (cx, cy, cz): it stands across the line
 * of sight and reaches up past it.
 */
function blocks(cx: number, cy: number, cz: number, p: THREE.Vector3, half: number, height: number, t: SightTarget) {
  const ax = t.pos.x - cx, az = t.pos.z - cz;
  const px = p.x - cx, pz = p.z - cz;
  const along = (px * ax + pz * az) / (ax * ax + az * az);
  const sightHeight = cy + (t.middle - cy) * along; // the line of sight's height above this spot
  return along > 0 && along < 1 && height > sightHeight && Math.hypot(px - along * ax, pz - along * az) < t.halfWidth + half;
}

/**
 * Keep the areas in view. Each thing gets one zone: a single stretch of camera
 * angles round the island, covering every angle where it would stand in front
 * of an area. It sinks into the ground once when the camera enters its zone
 * and grows back once when the camera leaves. Zoomed in, anything in front of
 * the focused area sinks too.
 */
export function sightZones(things: { meshes: THREE.Object3D[]; halfWidth?: number }[], targets: SightTarget[]) {
  // Each thing's half width in the way: given (a palm's trunk), or the solid middle of its sprite.
  const meshes = things.flatMap((t) => t.meshes as THREE.Mesh[]);
  const half = things.flatMap((t) =>
    (t.meshes as THREE.Mesh[]).map((m) => t.halfWidth ?? ((m.geometry as THREE.PlaneGeometry).parameters.width / 2) * SOLID),
  );
  const tall = meshes.map((m) => (m.geometry as THREE.PlaneGeometry).parameters.height);
  let zones: { start: number; length: number }[] = [];
  const TAU = Math.PI * 2;

  return {
    /** Work out every zone for a camera circling the centre `distance` away along the ground, `height` up. */
    measure(distance: number, height: number) {
      zones = meshes.map((m, i) => {
        const hit = Array.from({ length: SAMPLES }, (_, k) => {
          const yaw = (k / SAMPLES) * TAU;
          return targets.some((t) => blocks(Math.sin(yaw) * distance, height, Math.cos(yaw) * distance, m.position, half[i], tall[i], t));
        });
        if (!hit.includes(true)) return { start: 0, length: 0 };
        // The zone is everything except the longest run of clear angles.
        let best = 0, bestEnd = 0;
        for (let k = 0, run = 0; k < SAMPLES * 2; k++) {
          run = hit[k % SAMPLES] ? 0 : run + 1;
          if (run > best && run <= SAMPLES) (best = run), (bestEnd = k % SAMPLES);
        }
        return { start: ((bestEnd + 1) / SAMPLES) * TAU, length: ((SAMPLES - best) / SAMPLES) * TAU };
      });
    },
    update(yaw: number, camera: THREE.Vector3, focused: SightTarget | null, dt: number) {
      const k = 1 - Math.exp(-dt * SINK_RATE);
      meshes.forEach((m, i) => {
        const z = zones[i];
        const inZone = z.length > 0 && (((yaw - z.start) % TAU) + TAU) % TAU < z.length;
        const sink = inZone || (!!focused && blocks(camera.x, camera.y, camera.z, m.position, half[i], tall[i], focused));
        m.scale.y += ((sink ? 0 : 1) - m.scale.y) * k;
        m.visible = m.scale.y > 0.01;
      });
    },
  };
}
