// Far-off details: a ship sailing round the island on the horizon, starting
// under the sun, bobbing in the water and turning back when clicked; and a
// flock of birds hanging in the sky on the opposite side.
// Both are billboards scaled with their distance so their pixels look the same
// size on screen as the sun's (like the clouds).
import * as THREE from "three";
import { TEXELS_PER_UNIT } from "./pixels";

const SHIP_DISTANCE = 1200; // from the island centre
const SHIP_LAP_SECONDS = 1800; // one full circle round the island
const BOB_PX = 3; // how far the ship sinks and rises, in sprite pixels
const BOB_SECONDS = 3; // one bob down and back up
const BIRDS_DISTANCE = 500;
const BIRDS_ELEVATION_DEG = 6; // above the horizon, seen from the island

type Size = { w: number; h: number };

/** Billboard of `size` (at `referenceDistance`) scaled for `distance`, base at its origin. */
function billboard(sheet: THREE.Texture, size: Size, distance: number, referenceDistance: number) {
  const s = distance / referenceDistance;
  const geometry = new THREE.PlaneGeometry(size.w * s, size.h * s).translate(0, (size.h * s) / 2, 0);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: sheet, alphaTest: 0.5 }));
}

const face = (m: THREE.Object3D, camera: THREE.Vector3) =>
  (m.rotation.y = Math.atan2(camera.x - m.position.x, camera.z - m.position.z));

/**
 * @param sunAround the sun's direction round the island, in radians (x = sin, z = cos)
 * @param referenceDistance the sun's distance, where the sprites are their drawn size
 */
export function createDistant(
  ship: { sheet: THREE.Texture; size: Size },
  birds: { sheet: THREE.Texture; size: Size },
  sunAround: number,
  referenceDistance: number,
) {
  const shipMesh = billboard(ship.sheet, ship.size, SHIP_DISTANCE, referenceDistance);
  // Clipped at the waterline so the hull sinks into the sea as it bobs.
  shipMesh.material.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
  // Half the bob in world units: sprite pixels times one pixel's height on the scaled plane.
  const bob = (BOB_PX / 2) * (shipMesh.geometry.parameters.height / (ship.size.h * TEXELS_PER_UNIT));
  const birdsMesh = billboard(birds.sheet, birds.size, BIRDS_DISTANCE, referenceDistance);
  const opposite = sunAround + Math.PI;
  birdsMesh.position.set(
    Math.sin(opposite) * BIRDS_DISTANCE,
    Math.tan(THREE.MathUtils.degToRad(BIRDS_ELEVATION_DEG)) * BIRDS_DISTANCE,
    Math.cos(opposite) * BIRDS_DISTANCE,
  );

  const group = new THREE.Group().add(shipMesh, birdsMesh);
  let around = sunAround;
  let heading = -1; // -1 = right on screen (seen from inside the circle), 1 = left
  let last = 0;
  return {
    group,
    shipMaterial: shipMesh.material,
    birdsMaterial: birdsMesh.material,
    /** Whether the ray hits the ship. */
    shipAt: (ray: THREE.Raycaster) => ray.intersectObject(shipMesh).length > 0,
    /** Sail the other way, the sprite flipped to face it. */
    turnShip() {
      heading = -heading;
      shipMesh.scale.x = -heading;
    },
    update(seconds: number, camera: THREE.Vector3) {
      const step = Math.min(seconds - last, 0.1); // no jump after a pause
      last = seconds;
      around += heading * (step / SHIP_LAP_SECONDS) * Math.PI * 2;
      const y = bob * (Math.cos((seconds / BOB_SECONDS) * Math.PI * 2) - 1); // sinks BOB_PX and rises back
      shipMesh.position.set(Math.sin(around) * SHIP_DISTANCE, y, Math.cos(around) * SHIP_DISTANCE);
      face(shipMesh, camera);
      face(birdsMesh, camera);
    },
  };
}
