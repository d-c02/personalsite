// Hand-drawn wave sprites that pop up out of the sea at random spots, drifting
// to the right on screen as they rise and sink back, then reappear somewhere
// else. Clipped at the waterline (y = 0).
import * as THREE from "three";

const COUNT = 160;
const MAX_DISTANCE = 160; // from the island centre
const CLEARANCE = 1.25; // keep out of the island's ellipse, scaled by this
const LIFE = [2.5, 4.5]; // seconds above water, min and max
const GAP = [0, 3]; // seconds hidden before popping up again
const RISE = 0.8; // fraction of the sprite's height that comes out of the water
const DRIFT = 1.5; // units per second, to the right on screen

const between = ([lo, hi]: number[]) => lo + Math.random() * (hi - lo);

export function createWaves(
  sheet: THREE.Texture,
  size: { w: number; h: number },
  island: { halfX: number; halfZ: number },
) {
  const material = new THREE.MeshBasicMaterial({
    map: sheet,
    alphaTest: 0.5,
    clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)],
  });
  const geometry = new THREE.PlaneGeometry(size.w, size.h);
  const group = new THREE.Group();

  /** Move a wave to a random open-sea spot and schedule its next appearance. */
  const respawn = (m: THREE.Object3D, now: number) => {
    let x, z;
    do {
      const r = MAX_DISTANCE * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    } while ((x / island.halfX) ** 2 + (z / island.halfZ) ** 2 < CLEARANCE ** 2);
    m.position.set(x, -size.h, z);
    m.userData.born = now + between(GAP);
    m.userData.life = between(LIFE);
  };

  let last = 0;
  for (let i = 0; i < COUNT; i++) {
    const m = new THREE.Mesh(geometry, material);
    respawn(m, 0);
    m.userData.born -= Math.random() * LIFE[1]; // stagger the first cycle
    group.add(m);
  }

  return {
    group,
    material,
    update(seconds: number, yaw: number) {
      // The camera's right, which the sprites face square-on.
      const step = Math.min(seconds - last, 0.1) * DRIFT; // no jump after a pause
      last = seconds;
      const dx = Math.cos(yaw) * step;
      const dz = -Math.sin(yaw) * step;
      for (const m of group.children) {
        const t = (seconds - m.userData.born) / m.userData.life;
        if (t > 1) respawn(m, seconds);
        // Below the waterline (hidden by clipping) until born, then up and back down.
        m.position.y = -size.h / 2 + (t > 0 && t < 1 ? Math.sin(Math.PI * t) * size.h * RISE : -size.h);
        m.rotation.y = yaw;
        if (t > 0) m.position.x += dx, m.position.z += dz;
      }
    },
  };
}
