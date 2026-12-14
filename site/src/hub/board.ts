// The notes board: a corkboard where visitors leave notes, small square drawings.
// Approved notes are pinned in a grid, a page at a time; clicking one zooms in on
// it, and clicking anywhere then zooms back out to the board. Clicking the pad of
// blanks beside them brings up a note to draw on, which is posted by dragging it
// onto the board (dropped anywhere else, it goes back on the pad, kept as it was).
// Posted notes go straight up, newest first (functions/api/notes.ts). Clicking off the board
// zooms out (see hub.ts).
import * as THREE from "three";
import { fetchNotes, postNote, THANKS } from "../notes/api";
import { createEditor } from "../notes/editor";
import { paint } from "../notes/paint";
import { PER_PAGE, type NotesPage } from "../notes/shared";
import type { AreaView } from "./hub";
import { nightify, type NightMap } from "./night";
import { TEXELS_PER_UNIT } from "./pixels";
import { sheet, type Sheet } from "./sheet";

export const BOARD_AREA = "area-4";

// Art: sprites/board/<name>.png. Places in art pixels on board.png, from its bottom left.
const BOIL_FRAMES = 2;
const COLUMNS = 7; // PER_PAGE / COLUMNS rows
const SLOT = { x: 20, top: 178, step: 40, rowStep: 40 }; // the top-left note's corner, and the spacing
const PAD = { x: 322, y: 136 };
const CORK = { x: 8, y: 40, w: 296, h: 192 }; // where a note can be dropped
const PAGER = { x: 16, y: 44, w: 280, h: 30 }; // the page controls, under the notes
const MARGIN = 0.5; // round the board when zoomed in
const NOTE_PX = 32; // a note's width in art pixels: its drawing is finer than the art
const NOTE_MARGIN = 4; // art pixels round a note when zoomed in on it
// HTML is laid out at this many CSS pixels per art pixel, then scaled to fit.
const PAGER_CSS_PX = 4;
const STATUS_SECONDS = 5; // a posted note's thanks (or what went wrong) stays this long

export async function createBoard(
  night: NightMap,
  texture: (url: string) => Promise<THREE.Texture>,
  onView: (view: AreaView | null) => void, // zoom to fit a view, or (null) back to the whole board
) {
  const load = (n: string) => texture(`/sprites/board/${n}.png`).then((t) => sheet(t, BOIL_FRAMES));
  const [boardArt, padArt] = await Promise.all([load("board"), load("pad")]);
  const units = (px: number) => px / TEXELS_PER_UNIT;
  const materials = new Map<Sheet, THREE.Material>();
  /** A flat piece with its bottom left at (x, y) art pixels on the board. */
  const flat = (s: Sheet, x: number, y: number, z: number) => {
    if (!materials.has(s)) materials.set(s, nightify(new THREE.MeshBasicMaterial({ map: s.texture, alphaTest: 0.5 }), night));
    const w = units(s.width), h = units(s.height);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(w / 2, h / 2, 0), materials.get(s));
    m.position.set(left + units(x), units(y), z);
    return m;
  };

  const left = -units(boardArt.width) / 2;
  const group = new THREE.Group();
  const boardMesh = flat(boardArt, 0, 0, 0);
  const padMesh = flat(padArt, PAD.x, PAD.y, 0.01);
  // Each note is its drawing, painted onto its own texture, one texel per drawing pixel.
  const noteSize = units(NOTE_PX);
  const slots = Array.from({ length: PER_PAGE }, (_, i) => {
    const canvas = document.createElement("canvas");
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(noteSize, noteSize).translate(noteSize / 2, noteSize / 2, 0),
      nightify(new THREE.MeshBasicMaterial({ map: t }), night),
    );
    m.position.set(left + units(SLOT.x + (i % COLUMNS) * SLOT.step), units(SLOT.top - Math.floor(i / COLUMNS) * SLOT.rowStep), 0.01);
    m.visible = false;
    return { mesh: m, canvas, texture: t };
  });
  group.add(boardMesh, padMesh, ...slots.map((s) => s.mesh));
  const height = units(boardArt.height);
  group.userData.view = {
    center: new THREE.Vector3(0, height / 2, 0),
    w: units(boardArt.width) + MARGIN * 2,
    h: height + MARGIN * 2,
    cover: false,
  };

  // HTML while zoomed in: a button over each note, the page controls, the pad, the note being drawn.
  const ui = document.createElement("div");
  ui.className = "board";
  ui.hidden = true;
  document.body.append(ui);
  const holders = slots.map((s) => {
    const b = document.createElement("button");
    b.className = "board-note";
    b.setAttribute("aria-label", "Look closer");
    b.onclick = () => zoomTo(s.mesh);
    ui.append(b);
    return b;
  });
  const pager = document.createElement("div");
  pager.className = "board-pager";
  pager.innerHTML = `<button aria-label="Newer notes">&lt;</button><span></span><button aria-label="Older notes">&gt;</button>`;
  const pagerCss = PAGER.w * PAGER_CSS_PX;
  Object.assign(pager.style, { width: `${pagerCss}px`, height: `${PAGER.h * PAGER_CSS_PX}px` });
  const [newer, older] = pager.querySelectorAll("button");
  const pad = document.createElement("button");
  pad.className = "board-pad";
  pad.setAttribute("aria-label", "Write a note");
  const status = document.createElement("p");
  status.className = "board-status";
  status.hidden = true;
  ui.append(pager, pad, status);

  // The note being written: brought up by the pad, dragged by its paper.
  const draft = document.createElement("div");
  draft.className = "board-draft";
  draft.hidden = true;
  const editor = createEditor();
  draft.innerHTML = `<p class="board-draft-hint">Drag onto the board to pin it</p>`;
  draft.append(editor.el);
  document.body.append(draft);
  pad.onclick = () => {
    draft.hidden = false;
    draft.style.left = draft.style.top = ""; // where the stylesheet puts it
  };

  let notes: NotesPage | null = null;
  async function show(page: number) {
    notes = (await fetchNotes(page)) ?? notes;
    slots.forEach((s, i) => {
      const n = notes?.notes[i];
      holders[i].hidden = !n;
      s.mesh.visible = !!n;
      if (n) {
        paint(s.canvas, n.drawing);
        s.texture.needsUpdate = true;
      }
    });
    pager.querySelector("span")!.textContent = notes ? `${notes.page + 1} / ${notes.pages}` : "";
    newer.disabled = !notes || notes.page === 0;
    older.disabled = !notes || notes.page >= notes.pages - 1;
  }
  // Zoomed in on one note: the board's HTML is put away until zoomed back out.
  let zoomed: THREE.Mesh | null = null;
  function zoomTo(m: THREE.Mesh) {
    zoomed = m;
    draft.hidden = true;
    onView({
      center: m.position.clone().add(new THREE.Vector3(noteSize / 2, noteSize / 2, 0)),
      w: noteSize + units(NOTE_MARGIN * 2),
      h: noteSize + units(NOTE_MARGIN * 2),
      cover: false,
    });
  }
  function unzoom() {
    zoomed = null;
    onView(null);
  }

  newer.onclick = () => notes && show(notes.page - 1);
  older.onclick = () => notes && show(notes.page + 1);
  show(0); // so the board has its notes from afar too

  let statusTimer = 0;
  const say = (message: string) => {
    status.textContent = message;
    status.hidden = false;
    clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => (status.hidden = true), STATUS_SECONDS * 1000);
  };

  // Dragging the draft: by its paper, not its drawing or buttons.
  let cork = { x: 0, y: 0, w: 0, h: 0 }; // on screen, kept up to date while open
  let grab: { dx: number; dy: number } | null = null;
  const over = (e: PointerEvent) =>
    e.clientX >= cork.x && e.clientX <= cork.x + cork.w && e.clientY >= cork.y && e.clientY <= cork.y + cork.h;
  draft.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("canvas, button, input")) return;
    const r = draft.getBoundingClientRect();
    grab = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    draft.setPointerCapture(e.pointerId);
    draft.style.transformOrigin = `${grab.dx}px ${grab.dy}px`; // shrinks toward the hand
    draft.classList.add("dragging");
  });
  draft.addEventListener("pointermove", (e) => {
    if (!grab) return;
    Object.assign(draft.style, { left: `${e.clientX - grab.dx}px`, top: `${e.clientY - grab.dy}px` });
    draft.classList.toggle("over-board", over(e));
  });
  draft.addEventListener("pointerup", async (e) => {
    if (!grab) return;
    grab = null;
    draft.classList.remove("dragging", "over-board");
    if (!over(e)) return void (draft.hidden = true); // back on the pad
    draft.hidden = true;
    const error = await postNote(editor.value());
    if (error) {
      draft.hidden = false; // not posted: still in hand, to try again
      say(error);
    } else {
      editor.reset();
      say(THANKS);
      show(0); // there it is, newest first
    }
  });
  draft.addEventListener("pointercancel", () => {
    grab = null;
    draft.classList.remove("dragging", "over-board");
  });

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
  /** A piece of board.png (art pixels from its bottom left) on screen. */
  const part = (x: number, y: number, w: number, h: number, camera: THREE.Camera) =>
    onScreen(boardMesh, units(x), units(y), units(x + w), units(y + h), camera);
  const scaleOver = (el: HTMLElement, b: ReturnType<typeof onScreen>, cssW: number) =>
    Object.assign(el.style, { left: `${b.x}px`, top: `${b.y}px`, transform: `scale(${b.w / cssW})` });

  let wasFocused = false;
  return {
    group,
    sheets: [boardArt, padArt],
    /** Whether zoomed in on one note. */
    get zoomed() {
      return zoomed !== null;
    },
    unzoom,
    update(camera: THREE.Camera, focused: boolean, open: boolean) {
      if (focused && !wasFocused) show(notes?.page ?? 0); // fresh notes each visit
      if (!focused) zoomed = null;
      wasFocused = focused;
      open &&= !zoomed;
      ui.hidden = !open;
      if (!open) {
        draft.hidden = true; // back on the pad, kept as it was
        return;
      }
      group.updateMatrixWorld();
      slots.forEach((s, i) => {
        const b = onScreen(s.mesh, 0, 0, noteSize, noteSize, camera);
        Object.assign(holders[i].style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
      });
      scaleOver(pager, part(PAGER.x, PAGER.y, PAGER.w, PAGER.h, camera), pagerCss);
      const p = part(PAD.x, PAD.y, padArt.width, padArt.height, camera);
      Object.assign(pad.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px` });
      cork = part(CORK.x, CORK.y, CORK.w, CORK.h, camera);
      const b = part(0, CORK.y - 8, boardArt.width, 1, camera); // the board's bottom edge
      Object.assign(status.style, { left: `${cork.x}px`, top: `${b.y + b.h}px`, width: `${cork.w}px` }); // under the board, clear of the notes
    },
  };
}
