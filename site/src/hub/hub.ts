// Island hub: camera orbits the island from the side, with sky and sun behind;
// drag to rotate, click an area to swing it to the front and zoom in, click
// the sun or moon to switch between day and night. Sprites are upright planes
// that turn on Y to face the camera.
import * as THREE from "three";
import type { Area, SiteContent } from "../content";
import { BOARD_AREA, createBoard } from "./board";
import { createClouds } from "./clouds";
import { createDistant } from "./distant";
import { createFirepit, FIREPIT_AREA, SCROLL } from "./firepit";
import { createFish } from "./fish";
import { createGames, GAMES_AREA } from "./games";
import { groundOf, scatter, sightZones, type Clearing, type SightTarget } from "./scatter";
import { createSea, createSky } from "./horizon";
import { createLighthouse } from "./lighthouse";
import { createMarket, MARKET_AREA } from "./market";
import { TEXELS_PER_UNIT } from "./pixels";
import { sheet, showFrame, type Sheet } from "./sheet";
import { loadNightMap, nightState, nightify, type NightMap } from "./night";
import { ISLAND_FONT, loadFont, textLabel } from "./text";
import { createWaves } from "./waves";
import { createWind } from "./wind";

const ORBIT_RADIUS = 75; // overview distance; pulled back further if the island doesn't fit the width
const ZOOM_FILL = 0.9; // zoomed in, the area's sprite fills this much of the screen
const ORBIT_PITCH = THREE.MathUtils.degToRad(6); // low enough to see the horizon
const FOV = 30;
const OVERVIEW_HEIGHT_FILL = 0.6; // share of the screen height from the ground to the lighthouse top
const DRAG_RAD_PER_PX = 0.008;
const DRAG_THRESHOLD_PX = 5;
// Sun and moon direction: degrees above the horizon, and clockwise from
// straight ahead at the start. Both rise and set in the same spot.
const SUN_ELEVATION_DEG = 4.5;
const MOON_ELEVATION_DEG = 4.5;
const SKY_AZIMUTH_DEG = 10;
const SKY_AROUND = Math.PI - THREE.MathUtils.degToRad(SKY_AZIMUTH_DEG); // as an angle round the island
const SET_DEG = -8; // fully below the horizon
// Day ↔ night runs in three steps of this many seconds each:
// sun sets, scene changes, moon rises (and the reverse).
const STEP_SECONDS = 1.2;
const BOIL_MS = 250; // line-boil frame time, matching the hand-animated sprites
const BOIL_FRAMES = 2; // frames in each animated sprite sheet
const LIGHTHOUSE_CLEAR = 3.8; // nothing scattered inside the lighthouse base
const FIREPIT_CLEAR = 7; // nothing scattered round the firepit and its sand castles
const GAMES_CLEAR = 5.5; // nor round the TV and bookshelf, nor between them and the shore
const BOARD_CLEAR = 7; // nor round the notes board, nor between it and the shore
const SHORE_STEPS = 20; // clearings a unit apart, out past the shore
const LIGHTHOUSE_RING = 9; // extra undergrowth within this of the island centre
const AREA_SHOWN = 0.5; // foliage may hide an area only below this share of its middle height (0.5: its bottom quarter)
const PALM_TRUNK = 0.5; // half width at the base, for keeping palms out of the areas' way
const KINDS = [1, 2, 3, 4]; // palm-<n>, bush-<n> and shell-<n> sprites
const loader = new THREE.TextureLoader();

async function texture(url: string) {
  const t = await loader.loadAsync(url);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Area view when zoomed in: `center` (in the area's own space) and the size to frame, either all
 * of it on screen (`cover` false), or filling the screen width with at least `h` still in view (`cover` true). */
export type AreaView = { center: THREE.Vector3; w: number; h: number; cover: boolean };

/** Plane sized to its texture at TEXELS_PER_UNIT, swapping to night colours with `night`. */
function plane(t: THREE.Texture, night: NightMap) {
  const geometry = new THREE.PlaneGeometry(t.image.width / TEXELS_PER_UNIT, t.image.height / TEXELS_PER_UNIT);
  return new THREE.Mesh(geometry, nightify(new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5 }), night));
}

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => THREE.MathUtils.clamp(t, 0, 1);

/** Shortest signed angle from a to b. */
const angleTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export async function startHub(canvas: HTMLCanvasElement, content: SiteContent, onSelect: (a: Area | null) => void) {
  const areas = content.areas;
  const renderer = new THREE.WebGLRenderer({ canvas });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.localClippingEnabled = true; // waves sink below the waterline
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 30000);

  const animated = (name: string) => texture(`/sprites/${name}.png`).then((t) => sheet(t, BOIL_FRAMES));
  // Night maps, by the name of the art they belong to.
  const nightNames = ["horizon", "water", "wave", "island", "cloud", "ship", "grass", "shell", "palm", "bush", "lighthouse", "fish", "wind", "text", ...areas.map((a) => a.id)];
  const nightMaps = Promise.all(nightNames.map(loadNightMap)).then((m) => Object.fromEntries(nightNames.map((n, i) => [n, m[i]])));
  const [font, horizonTex, stars, islandTex, water, sunSheet, moonSheet, wave, cloud, ship, birds, grassSheet, fishSheet, puffSheet, shells, palms, bushes, ...areaTex] = await Promise.all([
    loadFont(ISLAND_FONT),
    texture("/sprites/horizon.png"),
    animated("stars"),
    texture("/sprites/island.png"),
    animated("water"),
    animated("sun"),
    animated("moon"),
    animated("wave"),
    animated("cloud"),
    animated("ship"),
    animated("birds"),
    animated("grass"),
    animated("fish"),
    texture("/sprites/puff.png").then((t) => sheet(t, t.image.height / t.image.width)), // square frames, played once
    Promise.all(KINDS.map((i) => animated(`shell-${i}`))),
    Promise.all(KINDS.map((i) => animated(`palm-${i}`))),
    Promise.all(KINDS.map((i) => animated(`bush-${i}`))),
    ...areas.map((a) => ([MARKET_AREA, FIREPIT_AREA, GAMES_AREA, BOARD_AREA].includes(a.id) ? null : texture(`/sprites/${a.id}.png`))),
  ]);
  const night = await nightMaps;

  // Flat layers are painted back to front instead of depth-tested, so they
  // can't z-fight: sky, sun and moon, sea, island. Sprites draw after.
  const backdrop = createSky(camera, horizonTex, stars, night.horizon);
  water.texture.wrapS = water.texture.wrapT = THREE.RepeatWrapping;
  water.texture.generateMipmaps = true; // averaged far off; see createSea
  water.texture.minFilter = THREE.NearestMipmapLinearFilter; // crisp within a level; see createSea
  const sea = createSea(camera, water, TEXELS_PER_UNIT, night.water);
  const island = plane(islandTex, night.island);
  const islandMat = island.material as THREE.MeshBasicMaterial;
  islandMat.depthTest = islandMat.depthWrite = false;
  island.rotation.x = -Math.PI / 2;

  // Sun and moon: fixed in a world direction, like the sky, kept SUN_DISTANCE
  // from the camera so they never get nearer or further. Cut off at the
  // horizon (camera eye level) as they set. Their own colours, never swapped.
  const SUN_DISTANCE = 75; // sets the sun and moon pixel size (and the night dither cells)
  const horizonClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const body = (s: Sheet) =>
    new THREE.Mesh(
      new THREE.PlaneGeometry(s.width / TEXELS_PER_UNIT, s.height / TEXELS_PER_UNIT),
      new THREE.MeshBasicMaterial({ map: s.texture, alphaTest: 0.5, depthTest: false, depthWrite: false, clippingPlanes: [horizonClip] }),
    );
  const sun = body(sunSheet);
  const moon = body(moonSheet);
  const skyDir = new THREE.Vector3();
  const placeBody = (m: THREE.Mesh, elevationDeg: number) => {
    skyDir.setFromSphericalCoords(
      1,
      THREE.MathUtils.degToRad(90 - elevationDeg),
      SKY_AROUND,
    );
    m.position.copy(camera.position).addScaledVector(skyDir, SUN_DISTANCE);
    m.lookAt(camera.position);
  };
  // 0 = day … 3 = night: sun sets (0–1), scene changes (1–2), moon rises (2–3).
  let sky = 0;
  let skyGoal = 0;

  [backdrop, sun, moon, sea, island].forEach((m, i) => (m.renderOrder = i - 5));
  scene.add(backdrop, sun, moon, sea, island);

  const waves = createWaves(
    wave.texture,
    { w: wave.width / TEXELS_PER_UNIT, h: wave.height / TEXELS_PER_UNIT },
    { halfX: islandTex.image.width / TEXELS_PER_UNIT / 2, halfZ: islandTex.image.height / TEXELS_PER_UNIT / 2 },
  );
  scene.add(waves.group);

  const clouds = createClouds(
    cloud.texture,
    { w: cloud.width / TEXELS_PER_UNIT, h: cloud.height / TEXELS_PER_UNIT },
    SUN_DISTANCE,
  );
  scene.add(clouds.group);

  const sizeOf = (s: Sheet) => ({ w: s.width / TEXELS_PER_UNIT, h: s.height / TEXELS_PER_UNIT });
  const distant = createDistant(
    { sheet: ship.texture, size: sizeOf(ship) },
    { sheet: birds.texture, size: sizeOf(birds) },
    SKY_AROUND,
    SUN_DISTANCE,
  );
  scene.add(distant.group);
  nightify(distant.shipMaterial, night.ship); // the birds stay dark

  const wind = createWind(night.wind);
  scene.add(wind.group);

  // Caught fish are counted on screen, from the first one on, and kept in localStorage.
  const fishCount = document.createElement("p");
  fishCount.className = "fish-count";
  document.body.append(fishCount);
  let caught = Number(localStorage.getItem("fish-caught") ?? 0);
  const showCaught = () => {
    fishCount.textContent = `Fish caught: ${caught}`;
    fishCount.hidden = caught === 0;
  };
  showCaught();
  const fish = createFish(fishSheet, puffSheet, { halfX: islandTex.image.width / TEXELS_PER_UNIT / 2, halfZ: islandTex.image.height / TEXELS_PER_UNIT / 2 }, () => {
    caught++;
    localStorage.setItem("fish-caught", String(caught));
    showCaught();
  });
  scene.add(fish.group);
  fish.materials.forEach((m) => nightify(m, night.fish));

  nightify(waves.material, night.wave);
  nightify(clouds.material, night.cloud);

  const market = areas.some((a) => a.id === MARKET_AREA)
    ? await createMarket(content.about, content.links, night[MARKET_AREA], texture, unfocus)
    : null;
  const firepit = areas.some((a) => a.id === FIREPIT_AREA)
    ? await createFirepit(content.work, night[FIREPIT_AREA], texture, unfocus)
    : null;
  const games = areas.some((a) => a.id === GAMES_AREA) ? await createGames(content.games, night[GAMES_AREA], texture, (view) => {
        const i = areas.findIndex((a) => a.id === GAMES_AREA);
        frameView(sprites[i], view ?? sprites[i].userData.view);
      }) : null;
  const board = areas.some((a) => a.id === BOARD_AREA) ? await createBoard(night[BOARD_AREA], texture, (view) => {
        const i = areas.findIndex((a) => a.id === BOARD_AREA);
        frameView(sprites[i], view ?? sprites[i].userData.view);
      }) : null;
  // Areas stand on the ground and turn to face the camera: a single sprite, or
  // (the market) a group of pieces.
  const sprites: THREE.Object3D[] = areas.map((a, i) => {
    let m: THREE.Object3D;
    if (a.id === MARKET_AREA) m = market!.group;
    else if (a.id === FIREPIT_AREA) m = firepit!.group;
    else if (a.id === GAMES_AREA) m = games!.group;
    else if (a.id === BOARD_AREA) m = board!.group;
    else {
      const p = plane(areaTex[i]!, night[a.id]);
      const { width, height } = p.geometry.parameters;
      p.geometry.translate(0, height / 2, 0);
      p.userData.view = { center: new THREE.Vector3(0, height / 2, 0), w: width, h: height, cover: false } satisfies AreaView;
      m = p;
    }
    m.position.set(a.pos[0], 0, a.pos[1]);
    m.userData.area = a;
    scene.add(m);
    return m;
  });
  // Title labels float above their areas and turn with them, shown while hovered.
  const labels = sprites.map((m, i) => {
    const label = textLabel(areas[i].title, font, night.text);
    const top: number = m.userData.top ?? new THREE.Box3().setFromObject(m).max.y;
    label.position.y = top + (label.geometry as THREE.PlaneGeometry).parameters.height / 2 + 0.25;
    label.visible = false;
    m.add(label);
    return label;
  });
  let focused: string | null = null;
  // Benches and a sand castle round the firepit.
  const firepitProps = firepit?.propMeshes(areas.find((a) => a.id === FIREPIT_AREA)!.pos) ?? [];
  if (firepitProps.length) scene.add(...firepitProps);

  const lighthouse = await createLighthouse(texture, night.lighthouse);
  scene.add(lighthouse.group);

  // Sprite sheets that cycle through hand-drawn frames for a line boil.
  const boiling = [sunSheet, moonSheet, wave, fishSheet, cloud, ship, birds, grassSheet, ...shells, ...palms, ...bushes, water, stars]
    .concat(market?.sheets ?? [], firepit?.sheets ?? [], games?.sheets ?? [], board?.sheets ?? [], lighthouse.sheets);

  // Scattered over the island, clear of the areas (the market is bigger) and the lighthouse.
  const ground = groundOf(islandTex);
  /** Clearings from an area straight out to the shore, so nothing stands in front of it. */
  const shoreward = (id: string, r: number): Clearing[] => {
    const a = areas.find((a) => a.id === id);
    if (!a) return [];
    const out = new THREE.Vector2(...a.pos).normalize();
    return Array.from({ length: SHORE_STEPS }, (_, k) => ({ pos: [a.pos[0] + out.x * (k + 1), a.pos[1] + out.y * (k + 1)], r }));
  };
  const clearOf = (area: number, market: number): Clearing[] => [
    ...areas.map((a) => ({ pos: a.pos, r: a.id === MARKET_AREA ? market : a.id === FIREPIT_AREA ? FIREPIT_CLEAR : a.id === GAMES_AREA ? GAMES_CLEAR : a.id === BOARD_AREA ? BOARD_CLEAR : area })),
    { pos: [0, 0], r: LIGHTHOUSE_CLEAR },
    ...shoreward(GAMES_AREA, GAMES_CLEAR),
    ...shoreward(BOARD_AREA, BOARD_CLEAR),
  ];
  const scattered = [
    scatter([grassSheet], ground, night.grass, { count: 90, on: "#6abe30", seed: 5, keepClear: clearOf(2.5, 7) }),
    scatter(shells, ground, night.shell, { count: 40, on: "#eec39a", seed: 8, spacing: 1.2 }),
    scatter(palms, ground, night.palm, { count: 50, on: "#6abe30", seed: 3, keepClear: clearOf(3.5, 7.5), spacing: 2.2 }),
    scatter(bushes, ground, night.bush, { count: 260, on: "#6abe30", seed: 12, keepClear: clearOf(2.5, 7), spacing: 1 }),
    // A thick ring round the lighthouse base, so its foot is hidden in the undergrowth.
    scatter(bushes, ground, night.bush, {
      count: 45, on: "#6abe30", seed: 21, keepClear: clearOf(2.5, 7), spacing: 1, within: { pos: [0, 0], r: LIGHTHOUSE_RING },
    }),
  ];
  scene.add(...scattered);
  /** Everything that turns on Y to face the camera. */
  const facing = [lighthouse.group, ...firepitProps, ...scattered.flatMap((g) => g.children)];
  // Trees and bushes get out of the way of the areas.
  const [, , palmGroup, bushGroup, ringGroup] = scattered;
  const sightTargets: SightTarget[] = sprites.map((m) => ({ pos: m.position, halfWidth: (m.userData.view as AreaView).w / 2, middle: (m.userData.view as AreaView).center.y * AREA_SHOWN }));
  const sight = sightZones([{ meshes: palmGroup.children, halfWidth: PALM_TRUNK }, { meshes: [...bushGroup.children, ...ringGroup.children] }], sightTargets);

  // Orbit state, each eased toward its goal: angle around the island, distance,
  // and the point looked at (island centre, or the focused area when zoomed).
  const cur = { yaw: 0, radius: ORBIT_RADIUS, center: new THREE.Vector3() };
  const goal = { yaw: 0, radius: ORBIT_RADIUS, center: new THREE.Vector3() };
  const place = () => {
    const { yaw, radius, center } = cur;
    const flat = radius * Math.cos(ORBIT_PITCH);
    camera.position.set(Math.sin(yaw) * flat, radius * Math.sin(ORBIT_PITCH), Math.cos(yaw) * flat).add(center);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    for (const s of sprites) s.rotation.y = yaw;
    for (const m of facing) m.rotation.y = yaw;
    horizonClip.constant = -camera.position.y;
    placeBody(sun, THREE.MathUtils.lerp(SUN_ELEVATION_DEG, SET_DEG, ease(clamp01(sky))));
    placeBody(moon, THREE.MathUtils.lerp(SET_DEG, MOON_ELEVATION_DEG, ease(clamp01(sky - 2))));
    nightState.nightProgress.value = clamp01(sky - 1);
    clouds.update(camera.position);
    distant.update(performance.now() / 1000, camera.position);
  };

  // Overview: framed on the island from the ground to the lighthouse top. Close as
  // ORBIT_RADIUS, pulled back until the island's width and that height both fit,
  // looking at the middle of that height (camera and target raised together).
  const islandSize = new THREE.Box3().setFromObject(island).getSize(new THREE.Vector3());
  const lighthouseTop = new THREE.Box3().setFromObject(lighthouse.group).max.y;
  const lift = lighthouseTop * 0.4; // a little below the middle: the island's front edge is lower on screen than its centre
  let overview = ORBIT_RADIUS;
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    const tanV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const fitW = (islandSize.x * 0.55) / (tanV * camera.aspect) + islandSize.z / 2;
    const fitH = lighthouseTop / (2 * tanV * OVERVIEW_HEIGHT_FILL);
    const atOverview = goal.radius === overview;
    overview = Math.max(ORBIT_RADIUS, fitW, fitH);
    if (atOverview) {
      goal.radius = cur.radius = overview;
      goal.center.y = cur.center.y = lift;
    }
    sight.measure(overview * Math.cos(ORBIT_PITCH), overview * Math.sin(ORBIT_PITCH) + lift);
    // Night dither cells match the sun's pixels on screen.
    const halfH = SUN_DISTANCE * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    nightState.nightCellPx.value = Math.max(1, canvas.height / (2 * halfH * TEXELS_PER_UNIT));
    sea.material.uniforms.pixelRad.value = (nightState.nightCellPx.value * 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / canvas.height;
  };
  addEventListener("resize", resize);
  resize();
  place();

  const ray = new THREE.Raycaster();
  const aim = (e: PointerEvent) =>
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  /** The area under the pointer: the first thing hit, or what it belongs to. */
  const areaAt = (e: PointerEvent) => {
    aim(e);
    for (let o: THREE.Object3D | null = ray.intersectObjects(sprites)[0]?.object ?? null; o; o = o.parent)
      if (o.userData.area) return o.userData.area as Area;
  };
  /** Whether the pointer is on the sun or moon, above the horizon. */
  const bodyAt = (e: PointerEvent) => (
    aim(e), ray.intersectObjects([sun, moon]).some((hit) => hit.point.y > camera.position.y)
  );

  const shipAt = (e: PointerEvent) => (aim(e), distant.shipAt(ray));
  const fishAt = (e: PointerEvent) => (aim(e), fish.fishAt(ray));

  // Drag horizontally to rotate.
  let drag: { x: number; y: number; lastX: number; lastY: number; moved: boolean } | null = null;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) {
      const hovered = areaAt(e);
      labels.forEach((l, i) => (l.visible = areas[i] === hovered && !focused));
      return void (canvas.style.cursor = (hovered && !focused) || fishAt(e) || bodyAt(e) || shipAt(e) ? "pointer" : "grab");
    }
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_THRESHOLD_PX) return;
    drag.moved = true;
    canvas.style.cursor = "grabbing";
    if (!focused) cur.yaw = goal.yaw = cur.yaw - (e.clientX - drag.lastX) * DRAG_RAD_PER_PX; // no turning while zoomed in
    if (focused === FIREPIT_AREA) firepit!.scroll((drag.lastY - e.clientY) / SCROLL.dragPx); // drag up to go on, like a touch scroll
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    place();
  });
  canvas.addEventListener("pointerup", (e) => {
    if (drag && !drag.moved && !games?.playing) {
      const a = areaAt(e);
      if (board?.zoomed) board.unzoom(); // anywhere, back to the whole board
      else if (fishAt(e)) fish.catchFish(); // in the sea in front, so nothing is in front of it
      else if (a && !focused) focus(a.id);
      else if ((focused === GAMES_AREA || focused === BOARD_AREA) && a?.id !== focused) unfocus(); // off the TV and shelf, or the board (other places count as off)
      else if (bodyAt(e)) skyGoal = skyGoal ? 0 : 3; // clicking mid-change turns it back
      else if (shipAt(e)) distant.turnShip();
    }
    drag = null;
  });
  canvas.addEventListener("pointercancel", () => (drag = null));
  canvas.addEventListener("pointerleave", () => labels.forEach((l) => (l.visible = false)));
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (games?.playing) games.stop();
    else if (board?.zoomed) board.unzoom();
    else if (focused) unfocus();
  });
  // Scrolling at the firepit moves through the smoke.
  addEventListener("wheel", (e) => {
    if (focused === FIREPIT_AREA) firepit!.scroll((e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1)) / SCROLL.wheelPx);
  });

  /** Swing round so the area is at the front, and zoom in on it. */
  function focus(id: string) {
    const i = areas.findIndex((a) => a.id === id);
    if (i < 0) return;
    const a = areas[i];
    goal.yaw = cur.yaw + angleTo(cur.yaw, Math.atan2(a.pos[0], a.pos[1]));
    focused = id;
    labels.forEach((l) => (l.visible = false));
    onSelect(a);
    frameView(sprites[i], sprites[i].userData.view);
  }

  /** Zoom to fit `view`, in `m`'s own space (as it will be once turned to face the camera). */
  function frameView(m: THREE.Object3D, view: AreaView) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const fitH = view.h / 2 / tanV, fitW = view.w / 2 / (tanV * camera.aspect);
    goal.radius = view.cover ? Math.max(fitW, fitH) : Math.max(fitW, fitH) / ZOOM_FILL;
    goal.center.copy(view.center).applyAxisAngle(THREE.Object3D.DEFAULT_UP, goal.yaw).add(m.position);
  }

  /** Zoom back out to the whole island. */
  function unfocus() {
    goal.radius = overview;
    goal.center.set(0, lift, 0);
    focused = null;
    onSelect(null);
  }

  const clock = new THREE.Clock();
  const frame = () => {
    const dt = clock.getDelta();
    const k = 1 - Math.exp(-dt * 6);
    if (!drag) cur.yaw += (goal.yaw - cur.yaw) * k;
    cur.radius += (goal.radius - cur.radius) * k;
    cur.center.lerp(goal.center, k);
    sky += THREE.MathUtils.clamp(skyGoal - sky, -dt / STEP_SECONDS, dt / STEP_SECONDS);
    place();
    const f = focused ? areas.findIndex((a) => a.id === focused) : -1;
    sight.update(cur.yaw, camera.position, f >= 0 ? sightTargets[f] : null, dt);
    waves.update(performance.now() / 1000, cur.yaw);
    fish.update(performance.now() / 1000, cur.yaw, camera, focused !== null);
    wind.update(performance.now() / 1000, camera.position);
    const tick = Math.floor(performance.now() / BOIL_MS);
    for (const s of boiling) showFrame(s, tick);
    // The stall's HTML shows once the camera has (nearly) arrived.
    const arrived = Math.abs(cur.radius - goal.radius) < 0.5;
    market?.update(performance.now(), tick, camera, focused === MARKET_AREA && arrived);
    firepit?.update(performance.now(), tick, dt, camera, focused === FIREPIT_AREA, focused === FIREPIT_AREA && arrived);
    games?.update(performance.now(), camera, focused === GAMES_AREA, focused === GAMES_AREA && arrived);
    board?.update(camera, focused === BOARD_AREA, focused === BOARD_AREA && arrived);
    renderer.render(scene, camera);
  };

  return {
    focus,
    setActive: (on: boolean) => {
      clock.getDelta();
      renderer.setAnimationLoop(on ? frame : null);
    },
  };
}
