// The lighthouse in the middle of the island: real round pieces (cylinders and
// a cone) wrapped in pixel art, sprites/lighthouse/<name>.png. It turns with
// the camera like the sprites, so the shading painted into the art (lit from
// the left, the middle column facing the camera) always looks right.
import * as THREE from "three";
import { nightify, type NightMap } from "./night";
import { TEXELS_PER_UNIT } from "./pixels";
import { sheet, type Sheet } from "./sheet";

const PIECES = ["base", "tower", "gallery", "gallery-floor", "lantern", "roof"] as const;
// Radii in world units; heights come from each piece's art.
const BASE_R = 3.8;
const TOWER_R = { bottom: 3, top: 2 };
const GALLERY_R = 3.3;
const LANTERN_R = 1.5;
const ROOF_R = 2.1;
const SIDES = 32;

export async function createLighthouse(texture: (url: string) => Promise<THREE.Texture>, night: NightMap) {
  // Each piece boils on two frames, like the rest of the art.
  const t = Object.fromEntries(
    await Promise.all(PIECES.map(async (n) => [n, sheet(await texture(`/sprites/lighthouse/${n}.png`), 2)] as const)),
  ) as Record<(typeof PIECES)[number], Sheet>;
  const height = (n: keyof typeof t) => t[n].height / TEXELS_PER_UNIT;
  const group = new THREE.Group();
  let y = 0;
  /** Stack a round piece on top of the last. thetaStart π puts the art's middle column at +z, facing the camera. */
  const stack = (geometry: THREE.BufferGeometry, art: Sheet, h: number, open = false) => {
    const material = nightify(new THREE.MeshBasicMaterial({ map: art.texture, alphaTest: 0.5, side: open ? THREE.DoubleSide : THREE.FrontSide }), night);
    const m = new THREE.Mesh(geometry.translate(0, y + h / 2, 0), material);
    group.add(m);
    y += h;
    return m;
  };
  const cylinder = (top: number, bottom: number, h: number, open = false) =>
    new THREE.CylinderGeometry(top, bottom, h, SIDES, 1, open, Math.PI);

  stack(cylinder(BASE_R, BASE_R, height("base")), t.base, height("base"));
  stack(cylinder(TOWER_R.top, TOWER_R.bottom, height("tower")), t.tower, height("tower"));
  // Gallery: a thin floor disc, with the railing band standing on its edge.
  const floorH = height("gallery-floor");
  stack(cylinder(GALLERY_R, GALLERY_R, floorH), t["gallery-floor"], floorH);
  const railY = y;
  stack(cylinder(GALLERY_R, GALLERY_R, height("gallery"), true), t.gallery, 0);
  y = railY;
  stack(cylinder(LANTERN_R, LANTERN_R, height("lantern")), t.lantern, height("lantern"));
  stack(new THREE.ConeGeometry(ROOF_R, height("roof"), SIDES, 1, false, Math.PI), t.roof, height("roof"));
  return { group, sheets: Object.values(t) };
}
