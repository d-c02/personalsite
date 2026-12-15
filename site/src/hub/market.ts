// The market stall (the About area). Zoomed in, its menu board shows the
// about text as real HTML laid over the art, the wanted poster shows the photo,
// and the counter holds a row of items: links (real <a> tags over their
// sprites, named on hover) and toys that play an animation and a sound.
import * as THREE from "three";
import { escapeHtml, markdown, type LinkEntry } from "../content";
import { nightify, type NightMap } from "./night";
import { DB32, TEXELS_PER_UNIT } from "./pixels";
import { sheet, showFrame, type Sheet } from "./sheet";

export const MARKET_AREA = "area-1";

type Rect = { x: number; y: number; w: number; h: number };

// The stall is built from separate pieces of art (sprites/market/<name>.png,
// sources in art/market/), each sized by its own pixels. Placement is in world
// units (32 pixels each), from the ground at the middle of the front posts;
// +z is towards the viewer.
const WIDTH = 10; // between the front posts' centres
const DEPTH = 2.5; // front posts to back wall
const COUNTER_FRONT = 0.7; // the counter stands this far in front of the posts
const BOARD_BOTTOM = 2.9; // blackboard height on the back wall, leaving a gap above the counter
const POSTER_AT = { x: 2.6, y: 1.05 }; // bottom centre of the wanted poster, on the back wall
const AWNING = { front: 1.3, drop: 2 }; // reaches this far out past the posts, sloping down this much from the top of the back wall
const ITEMS = { z: 0.25, from: -3.8, to: 3.1 }; // the row of things on the counter
const SIGN_X = 4.4; // the way-out sign stands on the counter here
const CHIMNEY = { x: -3, z: -DEPTH + 0.5, sunk: 1 }; // stands behind the awning, its foot this far below the wall top
// Steam: puffs (sprites/market/steam.png, square frames played once over a puff's life)
// leave the chimney top one after another, rising and drifting.
const STEAM = { every: 0.9, life: 2.4, rise: 0.8, drift: 0.3 }; // seconds, seconds, units/s, units/s
/** Where the photo goes on the poster art, in its pixels from the top left. */
const PHOTO_RECT: Rect = { x: 7, y: 11, w: 34, h: 34 };
/** Zoomed in, this width at the front posts fills the screen, centred at this height. */
const VIEW = { y: 3.3, w: 10.4, h: 6.2 }; // h: board top to counter, kept in view on wide screens
// Every piece and item boils on two frames, like the rest of the art (the board's text doesn't).
const BOIL_FRAMES = 2;
const PIECES = ["back-wall", "side-wall", "post", "board", "poster", "counter-front", "counter-top", "counter-side", "awning", "valance", "sign", "chimney"] as const;

/** "real": the photo as it is. "db32": shrunk to the poster's pixels and the palette. */
const PHOTO: "real" | "db32" = "real";
const PHOTO_URL = "/sprites/photo.jpg";
/** Toys: sprites/<name>.png (square frames, top to bottom: the animation, then a boiled copy
 * of its first frame for when it's resting) and sounds/<name>.wav. */
const TOYS = ["toy-1", "toy-2"];
const TOY_FRAME_MS = 100;
const BOARD_CSS_PX = 3; // the board's HTML is laid out at this many CSS pixels per art pixel, then scaled

/** Load the photo cropped to fill `r`: pixel-sized and in DB32, or smooth at full detail. */
async function poster(r: Rect) {
  const img = await new Promise<HTMLImageElement>((ok, fail) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = fail;
    i.src = PHOTO_URL;
  });
  const scale = PHOTO === "db32" ? 1 : 8;
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  ctx.canvas.width = r.w * scale;
  ctx.canvas.height = r.h * scale;
  const fit = Math.max(ctx.canvas.width / img.width, ctx.canvas.height / img.height);
  const sw = ctx.canvas.width / fit, sh = ctx.canvas.height / fit;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, ctx.canvas.width, ctx.canvas.height);

  const t = new THREE.CanvasTexture(ctx.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  if (PHOTO === "db32") {
    const px = ctx.getImageData(0, 0, r.w, r.h);
    for (let i = 0; i < px.data.length; i += 4) {
      const c = px.data.subarray(i, i + 3);
      const near = DB32.reduce((a, b) => (dist(b, c) < dist(a, c) ? b : a));
      c.set(near);
    }
    ctx.putImageData(px, 0, 0);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
  }
  return t;
}
const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

export async function createMarket(
  about: string,
  links: LinkEntry[],
  night: NightMap,
  texture: (url: string) => Promise<THREE.Texture>,
  onExit: () => void,
) {
  const linked = links.filter((l) => l.icon);
  const [art, photo, icons, toys, steam] = await Promise.all([
    Promise.all(PIECES.map((n) => texture(`/sprites/market/${n}.png`).then((t) => sheet(t, BOIL_FRAMES)))).then(
      (s) => Object.fromEntries(PIECES.map((n, i) => [n, s[i]])) as Record<(typeof PIECES)[number], Sheet>,
    ),
    poster(PHOTO_RECT).catch(() => null), // no photo yet: the poster stays blank
    Promise.all(linked.map((l) => texture(`/sprites/${l.icon}.png`).then((t) => sheet(t, BOIL_FRAMES)))),
    Promise.all(TOYS.map((n) => texture(`/sprites/${n}.png`).then((t) => sheet(t, t.image.height / t.image.width)))),
    texture("/sprites/market/steam.png"),
  ]);
  const size = (s: Sheet) => ({ w: s.width / TEXELS_PER_UNIT, h: s.height / TEXELS_PER_UNIT });
  const material = (t: THREE.Texture, nightly = true) => {
    const m = new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide });
    return nightly ? nightify(m, night) : m;
  };
  const group = new THREE.Group();
  /** A flat piece, its origin at its bottom centre. */
  const flat = (s: Sheet, x: number, y: number, z: number) => {
    const { w, h } = size(s);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), material(s.texture));
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  // Back wall, with the blackboard across its top and the poster below.
  const back = flat(art["back-wall"], 0, 0, -DEPTH);
  const height = size(art["back-wall"]).h;
  const board = flat(art.board, 0, BOARD_BOTTOM, -DEPTH + 0.02);
  const posterMesh = flat(art.poster, POSTER_AT.x, POSTER_AT.y, -DEPTH + 0.02);
  if (photo) {
    const p = size(art.poster);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(PHOTO_RECT.w / TEXELS_PER_UNIT, PHOTO_RECT.h / TEXELS_PER_UNIT), material(photo, false));
    m.position.set((PHOTO_RECT.x + PHOTO_RECT.w / 2) / TEXELS_PER_UNIT - p.w / 2, p.h - (PHOTO_RECT.y + PHOTO_RECT.h / 2) / TEXELS_PER_UNIT, 0.01);
    posterMesh.add(m);
  }
  back.renderOrder = -1; // under what's painted on it

  // Side walls, facing in, from the back wall to the front posts.
  for (const side of [-1, 1]) {
    const wall = flat(art["side-wall"], (side * WIDTH) / 2, 0, -DEPTH / 2);
    wall.rotation.y = (-side * Math.PI) / 2;
  }

  // Posts and counter are boxes, so they show their sides as well as their fronts.
  const box = (w: number, h: number, d: number, faces: Sheet[]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), faces.map((s) => material(s.texture)));
    group.add(m);
    return m;
  };
  const post = size(art.post);
  for (const side of [-1, 1]) box(post.w, post.h, post.w, Array(6).fill(art.post)).position.x = (side * WIDTH) / 2;
  const counter = size(art["counter-front"]);
  const counterDepth = size(art["counter-top"]).h;
  const [front, top, end] = [art["counter-front"], art["counter-top"], art["counter-side"]];
  box(counter.w, counter.h, counterDepth, [end, end, top, top, front, front]).position.z = COUNTER_FRONT - counterDepth / 2;

  // Awning: slopes from the top of the back wall out over the counter, edged with a valance.
  const awning = size(art.awning);
  const run = AWNING.front + DEPTH;
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(awning.w, Math.hypot(run, AWNING.drop)), material(art.awning.texture));
  roof.rotation.x = Math.atan2(-run, AWNING.drop);
  roof.position.set(0, height - AWNING.drop / 2, AWNING.front - run / 2);
  group.add(roof);
  flat(art.valance, 0, height - AWNING.drop - size(art.valance).h, AWNING.front);

  // Chimney, a box like the posts, with puffs of steam from its top.
  const chimney = size(art.chimney);
  const chimneyBase = height - CHIMNEY.sunk;
  box(chimney.w, chimney.h, chimney.w, Array(6).fill(art.chimney)).position.set(CHIMNEY.x, chimneyBase, CHIMNEY.z);
  const puffs = Array.from({ length: Math.ceil(STEAM.life / STEAM.every) }, (_, i) => {
    const s = sheet(steam.clone(), steam.image.height / steam.image.width); // own copy, so each shows its own frame
    const m = flat(s, CHIMNEY.x, 0, CHIMNEY.z);
    return { s, m, born: -i * STEAM.every };
  });
  const chimneyTop = chimneyBase + chimney.h;

  // On the counter: links, then toys, in a row; the way-out sign at the end.
  const items = [...icons, ...toys];
  const itemMeshes = items.map((s, i) =>
    flat(s, items.length > 1 ? ITEMS.from + ((ITEMS.to - ITEMS.from) * i) / (items.length - 1) : 0, counter.h, ITEMS.z),
  );
  const sign = flat(art.sign, SIGN_X, counter.h, ITEMS.z);

  group.userData.view = { center: new THREE.Vector3(0, VIEW.y, 0), w: VIEW.w, h: VIEW.h, cover: true };

  // HTML layer, kept over the art while zoomed in.
  const ui = document.createElement("div");
  ui.className = "market";
  ui.hidden = true;
  const boardText = document.createElement("div");
  boardText.className = "market-board";
  const boardPx = { w: art.board.width, h: art.board.height };
  boardText.style.width = `${boardPx.w * BOARD_CSS_PX}px`;
  boardText.style.height = `${boardPx.h * BOARD_CSS_PX}px`;
  boardText.innerHTML = markdown(about);
  const exit = document.createElement("button");
  exit.className = "market-hit";
  exit.setAttribute("aria-label", "Back");
  exit.onclick = onExit;
  const hits = itemMeshes.map((_, i) => {
    const l = linked[i];
    if (l) {
      const a = document.createElement("a");
      a.className = "market-hit";
      a.href = l.url;
      a.innerHTML = `<span class="market-tip">${escapeHtml(l.label)}</span>`;
      return a;
    }
    const b = document.createElement("button");
    b.className = "market-hit";
    b.tabIndex = -1;
    b.setAttribute("aria-hidden", "true");
    b.onclick = () => play(i - linked.length);
    return b;
  });
  ui.append(boardText, exit, ...hits);
  document.body.append(ui);

  const playing = toys.map(() => -Infinity);
  function play(i: number) {
    playing[i] = performance.now();
    new Audio(`/sounds/${TOYS[i]}.wav`).play();
  }

  const v = new THREE.Vector3();
  /** A flat piece's box on screen, in CSS pixels. */
  const onScreen = (m: THREE.Mesh, camera: THREE.Camera) => {
    const g = m.geometry as THREE.PlaneGeometry;
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of [[min.x, min.y], [max.x, min.y], [min.x, max.y], [max.x, max.y]]) {
      v.set(x, y, 0).applyMatrix4(m.matrixWorld).project(camera);
      const sx = ((v.x + 1) / 2) * innerWidth, sy = ((1 - v.y) / 2) * innerHeight;
      x0 = Math.min(x0, sx), y0 = Math.min(y0, sy), x1 = Math.max(x1, sx), y1 = Math.max(y1, sy);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const cover = (el: HTMLElement, m: THREE.Mesh, camera: THREE.Camera) => {
    const s = onScreen(m, camera);
    Object.assign(el.style, { left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px` });
  };

  return {
    group,
    /** Sheets that boil along with the rest of the art (toys boil themselves, between plays). */
    sheets: [...Object.values(art), ...icons],
    /** Animate the toys; show and place the HTML layer when `open`. */
    update(now: number, tick: number, camera: THREE.Camera, open: boolean) {
      const t = now / 1000;
      for (const p of puffs) {
        while (t - p.born > STEAM.life) p.born += puffs.length * STEAM.every; // next turn out of the chimney
        const age = Math.max(0, t - p.born);
        p.m.visible = t >= p.born;
        p.m.position.set(CHIMNEY.x + age * STEAM.drift, chimneyTop + age * STEAM.rise, CHIMNEY.z);
        showFrame(p.s, Math.min(p.s.frames - 1, Math.floor((age / STEAM.life) * p.s.frames)));
      }
      toys.forEach((s, i) => {
        const f = Math.floor((now - playing[i]) / TOY_FRAME_MS);
        const resting = s.frames - 1; // the last frame is the first one boiled
        showFrame(s, f < resting ? f : tick % 2 ? resting : 0);
      });
      ui.hidden = !open;
      if (!open) return;
      group.updateMatrixWorld();
      const b = onScreen(board, camera);
      Object.assign(boardText.style, { left: `${b.x}px`, top: `${b.y}px`, transform: `scale(${b.w / (boardPx.w * BOARD_CSS_PX)})` });
      cover(exit, sign, camera);
      hits.forEach((h, i) => cover(h, itemMeshes[i], camera));
    },
  };
}
