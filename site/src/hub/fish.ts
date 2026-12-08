// A fish that now and then pops up out of the sea, somewhere in view, flipping
// back and forth, then sinks again. One at a time, after a random wait. Clicked,
// it spins as it leaps out of the water, falls back a little and vanishes in a
// puff of smoke.
import * as THREE from "three";
import { TEXELS_PER_UNIT } from "./pixels";
import { showFrame, type Sheet } from "./sheet";

const MAX_DISTANCE = 160; // from the island centre, like the waves
const CLEARANCE = 1.25; // keep out of the island's ellipse, scaled by this
const ON_SCREEN = 0.85; // spawn within this much of the screen (NDC)
const GAP = [4, 12]; // seconds hidden before the next fish
const LIFE = [3, 5]; // seconds above water
const RISE = 1.6; // units that come out of the water (about half the fish)
const FLIP_SECONDS = 0.5; // turns round this often
const LEAP = { speed: 12, gravity: 16, fall: 0.4 }; // units/s up, units/s², seconds falling before the puff
const SPIN = Math.PI * 4; // radians per second, from the click
const PUFF_FRAME_SECONDS = 0.1;

const between = ([lo, hi]: number[]) => lo + Math.random() * (hi - lo);

type State =
  | { kind: "hidden"; until: number }
  | { kind: "up"; born: number; life: number }
  | { kind: "leap"; from: number; y0: number }
  | { kind: "puff"; from: number };

export function createFish(
  fish: Sheet,
  puff: Sheet,
  island: { halfX: number; halfZ: number },
  onCatch: () => void,
) {
  const unit = (s: Sheet) => new THREE.PlaneGeometry(s.width / TEXELS_PER_UNIT, s.height / TEXELS_PER_UNIT);
  const material = new THREE.MeshBasicMaterial({
    map: fish.texture,
    alphaTest: 0.5,
    clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)],
  });
  const puffMaterial = new THREE.MeshBasicMaterial({ map: puff.texture, alphaTest: 0.5 });
  const body = new THREE.Mesh(unit(fish), material);
  const smoke = new THREE.Mesh(unit(puff), puffMaterial);
  const h = fish.height / TEXELS_PER_UNIT;
  const group = new THREE.Group();
  group.add(body, smoke);
  body.visible = smoke.visible = false;

  let state: State = { kind: "hidden", until: performance.now() / 1000 + between(GAP) };
  const hide = (now: number) => {
    state = { kind: "hidden", until: now + between(GAP) };
    body.visible = smoke.visible = false;
  };

  /** A random open-sea spot on screen, on the camera's side of the island, or null. */
  const spot = new THREE.Vector3();
  const findSpot = (camera: THREE.Camera) => {
    const toCentre = camera.position.length();
    for (let tries = 0; tries < 50; tries++) {
      const r = MAX_DISTANCE * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      spot.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      if ((spot.x / island.halfX) ** 2 + (spot.z / island.halfZ) ** 2 < CLEARANCE ** 2) continue;
      if (spot.distanceTo(camera.position) > toCentre) continue;
      const ndc = spot.clone().project(camera);
      if (Math.abs(ndc.x) < ON_SCREEN && Math.abs(ndc.y) < ON_SCREEN && ndc.z < 1) return spot;
    }
    return null;
  };

  return {
    group,
    materials: [material, puffMaterial],
    /** Whether the ray hits the fish while it can be caught. */
    fishAt: (ray: THREE.Raycaster) => state.kind === "up" && ray.intersectObject(body).length > 0,
    /** Leap out of the water and go up in smoke. */
    catchFish() {
      if (state.kind !== "up") return;
      state = { kind: "leap", from: performance.now() / 1000, y0: body.position.y };
      onCatch();
    },
    update(seconds: number, yaw: number, camera: THREE.Camera, paused: boolean) {
      body.rotation.y = smoke.rotation.y = yaw;
      if (state.kind === "hidden") {
        if (seconds < state.until || paused) return;
        const at = findSpot(camera);
        if (!at) return void (state.until = seconds + 1); // nowhere in view; try again shortly
        body.position.copy(at);
        body.visible = true;
        body.rotation.z = 0;
        state = { kind: "up", born: seconds, life: between(LIFE) };
      }
      if (state.kind === "up") {
        const t = (seconds - state.born) / state.life;
        if (t > 1) return hide(seconds);
        // Below the waterline (hidden by clipping) to start, then up and back down.
        body.position.y = -h / 2 + Math.sin(Math.PI * t) * RISE;
      }
      if (state.kind === "leap") {
        const t = seconds - state.from;
        const falling = t - LEAP.speed / LEAP.gravity; // seconds past the top
        body.position.y = state.y0 + LEAP.speed * t - (LEAP.gravity * t * t) / 2;
        body.rotation.z = t * SPIN;
        if (falling > LEAP.fall) {
          state = { kind: "puff", from: seconds };
          smoke.position.copy(body.position);
          body.visible = false;
          smoke.visible = true;
        }
      }
      if (state.kind === "puff") {
        const f = Math.floor((seconds - state.from) / PUFF_FRAME_SECONDS);
        if (f >= puff.frames) return hide(seconds);
        showFrame(puff, f);
      }
      if (state.kind !== "puff") body.scale.x = Math.floor(seconds / FLIP_SECONDS) % 2 ? -1 : 1;
    },
  };
}
