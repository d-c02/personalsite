// Cloud layers: billboards placed far out around the island at set distances.
// Orbiting the camera moves near layers across the sky faster than far ones
// (real parallax). Each layer is scaled with its distance so cloud pixels look
// the same size on screen as the sun's.
import * as THREE from "three";

interface CloudLayer {
  /** Distance from the island centre, in world units. */
  distance: number;
  count: number;
  /** Height range in degrees above the horizon, seen from the island. */
  elevation: [number, number];
}

/** Far to near. */
const LAYERS: CloudLayer[] = [
  { distance: 1600, count: 10, elevation: [5, 9] },
  { distance: 700, count: 8, elevation: [3, 8] },
  { distance: 300, count: 6, elevation: [3.5, 7] }, // low enough and it would dip below the camera's eye level
];

/** Deterministic random so the clouds are in the same places on every visit. */
function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/**
 * @param sheet sprite sheet shared by every cloud
 * @param baseSize the sprite's world size at `referenceDistance` (the sun's distance)
 */
export function createClouds(sheet: THREE.Texture, baseSize: { w: number; h: number }, referenceDistance: number) {
  const material = new THREE.MeshBasicMaterial({ map: sheet, alphaTest: 0.5 });
  const group = new THREE.Group();
  const rnd = seeded(11);

  for (const layer of LAYERS) {
    const scale = layer.distance / referenceDistance;
    const geometry = new THREE.PlaneGeometry(baseSize.w * scale, baseSize.h * scale);
    for (let i = 0; i < layer.count; i++) {
      const around = rnd() * Math.PI * 2;
      const up = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(...layer.elevation, rnd()));
      const m = new THREE.Mesh(geometry, material);
      m.position.set(Math.sin(around) * layer.distance, Math.tan(up) * layer.distance, Math.cos(around) * layer.distance);
      group.add(m);
    }
  }

  return {
    group,
    material,
    /** Turn every cloud on Y to face the camera. */
    update(camera: THREE.Vector3) {
      for (const m of group.children) m.rotation.y = Math.atan2(camera.x - m.position.x, camera.z - m.position.z);
    },
  };
}
