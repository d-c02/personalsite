// The firepit (the work history area), with benches and a sand castle round it.
// Zoomed in, the camera looks up the column of smoke above the fire. Each job is
// a smoke cloud, as tall as its text needs, the text real HTML laid over the art.
// Scrolling moves through the column: clouds puff out of the fire and rise off
// the top, or sink back into it. A small cloud to the side says "Go back".
import * as THREE from "three";
import { escapeHtml, markdown, type WorkEntry } from "../content";
import { nightify, type NightMap } from "./night";
import { TEXELS_PER_UNIT } from "./pixels";
import { sheet, showFrame, type Sheet } from "./sheet";

export const FIREPIT_AREA = "area-2";

// Art: sprites/firepit/<name>.png (sources in art/firepit/). Placement in world
// units from the middle of the pit, on the ground; +z is towards the viewer.
const BOIL_FRAMES = 2;
const FIRE_FRAMES = 4;
const FIRE_FRAME_MS = 120; // the fire's own animation, looping
const FIRE_Y = 0.6; // the fire's foot, down among the logs
// Round the pit, standing on their own: [art, across, out], `out` being away from the
// island centre (towards the camera when zoomed in), `across` to its right.
const PROPS: [string, number, number][] = [
  ["bench", -3.1, 1.3],
  ["bench", 2.8, 2.1],
  ["bench", -2.2, -2.7],
  ["bench", 3.5, -1.1],
  ["castle", -5.2, -3.6],
];
// Clouds: a top, as many middles as the text needs, and a bottom (cloud-<piece>.png).
const COLUMN = {
  from: 0.75, // clouds come out of the fire at this share of its height
  gap: 1, // between one cloud and the next
  grown: 0.3, // a cloud is full size once its bottom is this far above where it came out
};
const READ = 0.85; // a cloud's text shows from this share of full size
/** Text inside a cloud: side margins as a share of its width, top and bottom in pixels of the top and bottom pieces. */
const TEXT_INSET = { side: 0.1, top: 26, bottom: 26 };
const CLOUD_CSS_PX = 1.25; // a cloud's HTML is laid out at this many CSS pixels per art pixel, then scaled
/** Zoomed in, this much (w × h) fits the screen, centred at this height, the pit at the bottom. */
const VIEW = { y: 8, w: 11, h: 17 };
const BACK = { x: -4.2, y: 1.6, bob: 0.15, bobSeconds: 3 }; // the "go back" cloud
export const SCROLL = {
  wheelPx: 100, // wheel scrolling per unit of height
  dragPx: 60, // vertical drag per unit (touch)
  ease: 8, // per second, toward where it's scrolled to
};

export async function createFirepit(
  work: WorkEntry[],
  night: NightMap,
  texture: (url: string) => Promise<THREE.Texture>,
  onExit: () => void,
) {
  const load = (n: string, frames = BOIL_FRAMES) => texture(`/sprites/firepit/${n}.png`).then((t) => sheet(t, frames));
  const propNames = [...new Set(PROPS.map(([n]) => n))];
  const [pit, fire, top, middle, bottom, back, props] = await Promise.all([
    load("pit"),
    load("fire", FIRE_FRAMES),
    load("cloud-top"),
    load("cloud-middle"),
    load("cloud-bottom"),
    load("back-cloud"),
    Promise.all(propNames.map((n) => load(n))).then((s) => Object.fromEntries(propNames.map((n, i) => [n, s[i]]))),
  ]);
  const size = (s: Sheet) => ({ w: s.width / TEXELS_PER_UNIT, h: s.height / TEXELS_PER_UNIT });
  const materials = new Map<Sheet, THREE.Material>();
  /** A flat piece, its origin at its bottom centre. */
  const flat = (s: Sheet, nightly = true) => {
    const { w, h } = size(s);
    if (!materials.has(s)) {
      const m = new THREE.MeshBasicMaterial({ map: s.texture, alphaTest: 0.5 });
      materials.set(s, nightly ? nightify(m, night) : m);
    }
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), materials.get(s));
  };

  const group = new THREE.Group();
  const fireMesh = flat(fire, false); // the fire keeps its colours at night
  fireMesh.position.set(0, FIRE_Y, -0.01);
  group.add(fireMesh, flat(pit));
  const from = FIRE_Y + size(fire).h * COLUMN.from;

  // HTML: the clouds' text and the way back, shown while zoomed in.
  const ui = document.createElement("div");
  ui.className = "firepit";
  document.body.append(ui);

  // Each cloud's text is laid out at the cloud's width (unseen, to measure it), then
  // the cloud gets enough middles to hold it.
  const cloudW = top.width * CLOUD_CSS_PX;
  const fixedPx = (top.height + bottom.height) * CLOUD_CSS_PX;
  ui.style.visibility = "hidden";
  const clouds = work.map((w) => {
    const el = document.createElement("div");
    el.className = "firepit-cloud";
    el.innerHTML = `<h3>${escapeHtml(w.role)}</h3><p class="meta">${escapeHtml(w.org)} · ${escapeHtml(w.dates)}</p>${markdown(w.short ?? w.description)}`;
    Object.assign(el.style, {
      width: `${cloudW}px`,
      padding: `${TEXT_INSET.top * CLOUD_CSS_PX}px ${cloudW * TEXT_INSET.side}px ${TEXT_INSET.bottom * CLOUD_CSS_PX}px`,
    });
    ui.append(el);
    const middles = Math.max(1, Math.ceil((el.offsetHeight - fixedPx) / (middle.height * CLOUD_CSS_PX)));
    const px = top.height + middles * middle.height + bottom.height; // the whole cloud, in art pixels
    el.style.height = `${px * CLOUD_CSS_PX}px`;

    // Pieces stacked bottom to top, the cloud's origin at its middle. Never clicked: only there zoomed in.
    const m = new THREE.Group();
    let y = -px / 2 / TEXELS_PER_UNIT;
    for (const s of [bottom, ...Array<Sheet>(middles).fill(middle), top]) {
      const piece = flat(s);
      piece.position.y = y;
      piece.raycast = () => {};
      m.add(piece);
      y += size(s).h;
    }
    m.visible = false;
    group.add(m);
    return { m, el, h: px / TEXELS_PER_UNIT, at: 0 };
  });
  ui.hidden = true;
  ui.style.visibility = "";

  // The way back: a small cloud with a button over it.
  const backMesh = flat(back);
  backMesh.raycast = () => {};
  backMesh.visible = false;
  group.add(backMesh);
  const backButton = document.createElement("button");
  backButton.className = "firepit-back";
  backButton.textContent = "Go back";
  backButton.onclick = onExit;
  const hint = document.createElement("div");
  hint.className = "firepit-hint";
  hint.innerHTML = `<span class="firepit-arrow"></span>Scroll for more`;
  const arrow = hint.firstElementChild as HTMLElement;
  ui.append(backButton, hint);

  group.userData.view = { center: new THREE.Vector3(0, VIEW.y, 0), w: VIEW.w, h: VIEW.h, cover: false };
  group.userData.top = size(fire).h + FIRE_Y; // for the title label, over the fire rather than the smoke

  // Each cloud's place in the column (its middle's height when the column is at 0), one after another.
  let below = 0;
  for (const c of clouds) {
    c.at = -below - c.h / 2;
    below += c.h + COLUMN.gap;
  }
  // Scrolled: how far the column has risen. It starts (and stops going back) with the
  // first cloud just full size, and goes on until the last is where the first started.
  const first = (clouds[0]?.h ?? 0) + COLUMN.grown;
  const end = Math.max(first, COLUMN.grown + below - COLUMN.gap);
  let at = first, goal = first;

  /** Props standing round the pit at `pos` (they turn to face the camera themselves). */
  const propMeshes = (pos: [number, number]) => {
    const out = new THREE.Vector2(...pos).normalize(); // away from the island centre
    return PROPS.map(([name, across, away]) => {
      const m = flat(props[name]);
      m.position.set(pos[0] + out.x * away + out.y * across, 0, pos[1] + out.y * away - out.x * across);
      return m;
    });
  };

  const v = new THREE.Vector3();
  /** The box from (x0, y0) to (x1, y1) in `m`'s space, on screen in CSS pixels. */
  const onScreen = (m: THREE.Object3D, x0: number, y0: number, x1: number, y1: number, camera: THREE.Camera) => {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const x of [x0, x1]) for (const y of [y0, y1]) {
      v.set(x, y, 0).applyMatrix4(m.matrixWorld).project(camera);
      const sx = ((v.x + 1) / 2) * innerWidth, sy = ((1 - v.y) / 2) * innerHeight;
      l = Math.min(l, sx), t = Math.min(t, sy), r = Math.max(r, sx), b = Math.max(b, sy);
    }
    return { x: l, y: t, w: r - l, h: b - t };
  };
  const cloudSize = size(top);

  return {
    group,
    propMeshes,
    /** Sheets that boil along with the rest of the art (the fire animates itself). */
    sheets: [pit, top, middle, bottom, back, ...Object.values(props)],
    /** Move the column up (positive) or down, in units of height. */
    scroll(by: number) {
      goal = THREE.MathUtils.clamp(goal + by, first, end);
    },
    update(now: number, tick: number, dt: number, camera: THREE.Camera, focused: boolean, open: boolean) {
      showFrame(fire, Math.floor(now / FIRE_FRAME_MS));
      at += (goal - at) * (1 - Math.exp(-dt * SCROLL.ease));
      ui.hidden = !open;
      backMesh.visible = focused;
      backMesh.position.set(BACK.x, BACK.y + Math.sin((now / 1000 / BACK.bobSeconds) * Math.PI * 2) * BACK.bob, 0.2);
      group.updateMatrixWorld(); // the group has turned since the last render
      for (const c of clouds) {
        const risen = at + c.at; // its middle's height above where it comes out
        const grown = THREE.MathUtils.clamp(risen / (c.h / 2 + COLUMN.grown), 0, 1);
        c.m.visible = focused && grown > 0;
        c.m.scale.setScalar(Math.max(grown, 0.01));
        c.m.position.set(0, from + risen, 0.1);
        c.m.updateMatrixWorld();
        c.el.hidden = !(open && c.m.visible && grown >= READ);
        if (c.el.hidden) continue;
        const s = onScreen(c.m, -cloudSize.w / 2, -c.h / 2, cloudSize.w / 2, c.h / 2, camera);
        Object.assign(c.el.style, {
          left: `${s.x}px`,
          top: `${s.y}px`,
          transform: `scale(${s.w / cloudW})`,
          opacity: `${(grown - READ) / (1 - READ)}`,
        });
      }
      if (open) {
        backMesh.updateMatrixWorld();
        const b = onScreen(backMesh, -size(back).w / 2, 0, size(back).w / 2, size(back).h, camera);
        Object.assign(backButton.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
      }
      hint.hidden = goal >= end - 0.01;
      arrow.style.backgroundPositionY = tick % 2 ? "100%" : "0";
    },
  };
}
