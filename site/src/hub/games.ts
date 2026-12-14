// The games area: a TV with a bookshelf beside it, a book per game. Zoomed in,
// each spine carries its game's title; clicking one puts that game on the TV: a
// write-up with a screenshot slideshow, and a play button if it has a web build.
// Playing zooms in on the TV, its border round the edge, the game in an iframe
// over the screen. Clicking anywhere off the TV and shelf zooms back out (see hub.ts).
import * as THREE from "three";
import { escapeHtml, gameUrl, markdown, type GameEntry } from "../content";
import type { AreaView } from "./hub";
import { nightify, type NightMap } from "./night";
import { TEXELS_PER_UNIT } from "./pixels";
import { sheet, showFrame, type Sheet } from "./sheet";

export const GAMES_AREA = "area-3";

// Art: sprites/games/<name>.png. Positions in art pixels from the piece's bottom left.
const BOIL_FRAMES = 2;
const BOOKS = 4; // book-1 … book-4, used in turn
const STATIC_FRAMES = 4;
const STATIC_FRAME_MS = 80;
const SCREEN = { x: 12, y: 54, w: 112, h: 84 }; // in tv.png
const CLOSE = { x: 8, y: 32 }; // close.png's place on tv.png, in the frame under the screen, flush with its grey surround
/** In shelf.png: books stand between `left` and `right`, on boards at these heights (top shelf first). */
const SHELF = { left: 6, right: 106, rests: [118, 60, 6] };
const BOOK_GAP = 1; // art pixels between books
const GAP = 0.5; // world units between the TV and the shelf
const MARGIN = 0.5; // round the TV and shelf when zoomed in
// HTML is laid out at this many CSS pixels per art pixel, then scaled to fit.
const SCREEN_CSS_PX = 4;
const SPINE_CSS_PX = 4;
const SPINE_FONT_PX = 24; // the most a title gets; longer ones shrink to fit
const SPINE_INSET = { ends: 9, sides: 2 }; // art pixels kept clear of a title: the bands near the ends, the outline
/** Art pixels of TV round the screen in view while playing, the close button included. */
const PLAY_BORDER = { sides: 14, top: 14, bottom: SCREEN.y - CLOSE.y + 4 };
const CLOSE_CSS_PX = 4;

export async function createGames(
  games: GameEntry[],
  night: NightMap,
  texture: (url: string) => Promise<THREE.Texture>,
  /** Zoom in on this (the TV, to play), or back to the whole area with null. */
  onView: (view: AreaView | null) => void,
) {
  const load = (n: string, frames = BOIL_FRAMES) => texture(`/sprites/games/${n}.png`).then((t) => sheet(t, frames));
  const [tv, closeArt, shelf, noise, books] = await Promise.all([
    load("tv"),
    load("close"),
    load("shelf"),
    load("static", STATIC_FRAMES),
    Promise.all(Array.from({ length: BOOKS }, (_, i) => load(`book-${i + 1}`))),
  ]);
  const units = (px: number) => px / TEXELS_PER_UNIT;
  /** A flat piece with its bottom left at (x, y). */
  const flat = (s: Sheet, x: number, y: number, z = 0, nightly = true) => {
    const m = new THREE.MeshBasicMaterial({ map: s.texture, alphaTest: 0.5 });
    const w = units(s.width), h = units(s.height);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(w / 2, h / 2, 0), nightly ? nightify(m, night) : m);
    mesh.position.set(x, y, z);
    return mesh;
  };

  // TV on the left, shelf on the right, centred on the area's spot.
  const width = units(tv.width) + GAP + units(shelf.width);
  const tvX = -width / 2, shelfX = tvX + units(tv.width) + GAP;
  const group = new THREE.Group();
  const tvMesh = flat(tv, tvX, 0);
  const shelfMesh = flat(shelf, shelfX, 0);
  const staticMesh = flat(noise, tvX + units(SCREEN.x), units(SCREEN.y), 0.01, false); // the screen glows at night
  const closeMesh = flat(closeArt, tvX + units(CLOSE.x), units(CLOSE.y), 0.01);
  group.add(tvMesh, shelfMesh, staticMesh, closeMesh);

  // Books stand left to right along each shelf, moving down a shelf when one is full.
  let row = 0, x = SHELF.left;
  const bookMeshes = games.map((_, i) => {
    const s = books[i % BOOKS];
    if (x + s.width > SHELF.right && x > SHELF.left) {
      row++;
      x = SHELF.left;
    }
    const m = flat(s, shelfX + units(x), units(SHELF.rests[Math.min(row, SHELF.rests.length - 1)]), 0.01);
    x += s.width + BOOK_GAP;
    group.add(m);
    return m;
  });

  const height = Math.max(units(tv.height), units(shelf.height));
  group.userData.view = { center: new THREE.Vector3(0, height / 2, 0), w: width + MARGIN * 2, h: height + MARGIN * 2, cover: false };

  // HTML: the screen, the spines' titles, and the game when playing.
  const ui = document.createElement("div");
  ui.className = "games";
  document.body.append(ui);
  const screen = document.createElement("div");
  screen.className = "games-screen";
  const screenCss = { w: SCREEN.w * SCREEN_CSS_PX, h: SCREEN.h * SCREEN_CSS_PX };
  Object.assign(screen.style, { width: `${screenCss.w}px`, height: `${screenCss.h}px` });
  ui.append(screen);

  // Spines: titles laid out at the book's size (unseen, to measure), shrunk until they fit.
  ui.style.visibility = "hidden";
  const spines = games.map((g, i) => {
    const s = books[i % BOOKS];
    const b = document.createElement("button");
    b.className = "games-spine";
    b.innerHTML = `<span>${escapeHtml(g.title)}</span>`;
    Object.assign(b.style, {
      width: `${s.width * SPINE_CSS_PX}px`,
      height: `${s.height * SPINE_CSS_PX}px`,
      padding: `${SPINE_INSET.ends * SPINE_CSS_PX}px ${SPINE_INSET.sides * SPINE_CSS_PX}px`,
    });
    b.onclick = () => choose(i);
    ui.append(b);
    const span = b.firstElementChild as HTMLElement;
    const text = document.createRange();
    text.selectNodeContents(span);
    for (let px = SPINE_FONT_PX; px > 6; px--) {
      span.style.fontSize = `${px}px`;
      const t = text.getBoundingClientRect(); // the text itself, overflow and all
      if (t.width <= (s.width - SPINE_INSET.sides * 2) * SPINE_CSS_PX && t.height <= (s.height - SPINE_INSET.ends * 2) * SPINE_CSS_PX) break;
    }
    return { b, cssW: s.width * SPINE_CSS_PX };
  });
  ui.style.visibility = "";
  ui.hidden = true;

  let chosen: number | null = null;
  let shot = 0;
  function choose(i: number) {
    chosen = i;
    shot = 0;
    spines.forEach((s, j) => s.b.classList.toggle("chosen", j === i));
    const g = games[i];
    const url = gameUrl(g);
    screen.innerHTML = `<h3>${escapeHtml(g.title)}</h3>${
      url ? `<p class="games-play"><button>Play</button> <span class="meta">Won't work on mobile.</span></p>` : ""
    }${
      g.screenshots.length
        ? `<div class="games-shots"><img alt=""><p><button aria-label="Previous screenshot">&lt;</button> <span></span> <button aria-label="Next screenshot">&gt;</button></p></div>`
        : ""
    }${markdown(g.description)}`;
    screen.scrollTop = 0;
    screen.querySelector(".games-play button")?.addEventListener("click", () => play(url!, g.title));
    const shots = screen.querySelector(".games-shots");
    if (shots) {
      const [prev, next] = shots.querySelectorAll("button");
      const show = () => {
        shot = (shot + g.screenshots.length) % g.screenshots.length;
        shots.querySelector("img")!.src = g.screenshots[shot];
        shots.querySelector("span")!.textContent = `${shot + 1} / ${g.screenshots.length}`;
      };
      prev.onclick = () => (shot--, show());
      next.onclick = () => (shot++, show());
      show();
    }
  }

  // Playing: the camera zooms in on the TV; once there, the game's page loads in a frame over the screen.
  const playView: AreaView = {
    center: new THREE.Vector3(tvX + units(SCREEN.x + SCREEN.w / 2), units(SCREEN.y + (SCREEN.h + PLAY_BORDER.top - PLAY_BORDER.bottom) / 2), 0),
    w: units(SCREEN.w + PLAY_BORDER.sides * 2),
    h: units(SCREEN.h + PLAY_BORDER.top + PLAY_BORDER.bottom),
    cover: false,
  };
  // The TV's own button, labelled while a game is on.
  const close = document.createElement("button");
  close.className = "games-close";
  close.textContent = "Close";
  const closeCss = { w: closeArt.width * CLOSE_CSS_PX, h: closeArt.height * CLOSE_CSS_PX };
  Object.assign(close.style, { width: `${closeCss.w}px`, height: `${closeCss.h}px` });
  close.onclick = () => stop();
  close.hidden = true;
  document.body.append(close);
  let game: { frame: HTMLElement; url: string; loaded: boolean } | null = null;
  function play(url: string, title: string) {
    const frame = document.createElement("div");
    frame.className = "games-frame";
    frame.hidden = true;
    frame.innerHTML = `<iframe allow="autoplay; fullscreen; gamepad" title="${escapeHtml(title)}"></iframe>`;
    document.body.append(frame);
    game = { frame, url, loaded: false };
    onView(playView);
  }
  /** End the game, rather than leaving it running unseen. */
  function end() {
    game?.frame.remove();
    game = null;
  }
  function stop() {
    if (!game) return;
    end();
    onView(null); // back to the TV and shelf
  }
  // A game that quits (closes its window) asks to be closed; see games/shell.html.
  addEventListener("message", (e) => {
    if (e.origin === location.origin && e.data === "game-closed" && e.source === game?.frame.querySelector("iframe")?.contentWindow) stop();
  });

  const v = new THREE.Vector3();
  /** A flat piece's box on screen, in CSS pixels; (x0, y0)–(x1, y1) in its own space. */
  const onScreen = (m: THREE.Object3D, x0: number, y0: number, x1: number, y1: number, camera: THREE.Camera) => {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const x of [x0, x1]) for (const y of [y0, y1]) {
      v.set(x, y, 0).applyMatrix4(m.matrixWorld).project(camera);
      const sx = ((v.x + 1) / 2) * innerWidth, sy = ((1 - v.y) / 2) * innerHeight;
      l = Math.min(l, sx), t = Math.min(t, sy), r = Math.max(r, sx), b = Math.max(b, sy);
    }
    return { x: l, y: t, w: r - l, h: b - t };
  };
  type Box = ReturnType<typeof onScreen>;
  const scaleOver = (el: HTMLElement, b: Box, cssW: number) =>
    Object.assign(el.style, { left: `${b.x}px`, top: `${b.y}px`, transform: `scale(${b.w / cssW})` });

  return {
    group,
    /** Sheets that boil along with the rest of the art (the static animates itself). */
    sheets: [tv, closeArt, shelf, ...books],
    /** Whether a game is being played (Escape closes it rather than zooming out). */
    get playing() {
      return game !== null;
    },
    stop,
    update(now: number, camera: THREE.Camera, focused: boolean, open: boolean) {
      showFrame(noise, Math.floor(now / STATIC_FRAME_MS));
      if (!focused && chosen !== null) {
        // Left: the TV goes back to static.
        end();
        chosen = null;
        spines.forEach((s) => s.b.classList.remove("chosen"));
      }
      ui.hidden = !open || game !== null;
      screen.hidden = chosen === null;
      staticMesh.visible = !open || chosen === null || (game !== null && !game.loaded); // static while zooming to play
      if (game) game.frame.hidden = !(open && game.loaded);
      close.hidden = !(game && open && game.loaded);
      if (!open) return;
      group.updateMatrixWorld();
      const screenBox = onScreen(staticMesh, 0, 0, units(SCREEN.w), units(SCREEN.h), camera);
      if (game) {
        if (!game.loaded) {
          // Arrived at the TV: start the game, at its full size.
          game.loaded = true;
          game.frame.hidden = false;
          const iframe = game.frame.querySelector("iframe")!;
          iframe.src = game.url;
          iframe.focus();
        }
        const b = screenBox;
        Object.assign(game.frame.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
        scaleOver(close, onScreen(closeMesh, 0, 0, units(closeArt.width), units(closeArt.height), camera), closeCss.w);
        return;
      }
      scaleOver(screen, screenBox, screenCss.w);
      spines.forEach((s, i) => {
        const m = bookMeshes[i], p = (m.geometry as THREE.PlaneGeometry).parameters;
        scaleOver(s.b, onScreen(m, 0, 0, p.width, p.height, camera), s.cssW);
      });
    },
  };
}
