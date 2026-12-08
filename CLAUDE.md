# Personal Website Spec

Personal site for job applications: a pseudo-3D/3D space with billboarded sprites, linking to my resume, work history, and a games section hosting some of my old SFML games compiled to WebAssembly.

## Stack

- **3D hub:** Three.js + TypeScript
- **Build:** Vite (multi-page build)
- **Games:** C++ compiled with Emscripten
- **Hosting:** Cloudflare Pages (custom headers via `_headers` file)
- **No UI framework** (no React etc.). The hub is one canvas plus a small HTML layer.

## Directory layout

```
site/
  src/            # Three.js hub (Vite entry)
  public/
    content.json  # single source of truth for site content
    resume.pdf
    games/
      <game>/     # Emscripten output (index.html, .js, .wasm, .data), copied in by a build script
  _headers
```

## Architecture

### 1. Content as data, rendered two ways
- All content (resume link, work history, external links, game list) lives in `content.json`.
- Two renderers read it:
  - **3D scene:** each entry becomes a sprite or interactable.
  - **Plain HTML view:** real `<a>` tags, real resume PDF link, readable text.
- HTML is served first; the 3D scene layers on top.
- Visible toggle to switch to the plain view.
- Fall back to plain view by default if WebGL is unavailable or `prefers-reduced-motion` is set.
- Rationale: recruiters on phones, ATS/crawlers, link previews can't read a canvas.

### 2. Billboarding
- Option A: `THREE.Sprite` (spherical, always fully faces camera).
- Option B: plane mesh with Y-axis-only rotation (Doom/Wolfenstein style): `mesh.rotation.y = Math.atan2(cam.x - mesh.x, cam.z - mesh.z)` per frame, or a vertex shader for many sprites.
- **TBD:** which billboarding mode (decide before implementing).
- Sprites packed into a single texture atlas.
- Pixel art: `NearestFilter`, mipmaps off.
- `Raycaster` for click/hover.
- Every clickable sprite maps to a real URL (resume PDF, `/games/<game>/`, etc.) so middle-click / open-in-new-tab work.

### 3. Games are isolated pages
- Each game builds to its own folder `/games/<game>/`.
- The hub links to the page or loads it in an `<iframe>` only when selected.
- Game binaries never enter the main bundle; crashes are isolated; each game builds independently.

### 4. Performance budget
- Hub interactive in roughly 1–2MB.
- Lazy-load heavy assets.
- Compressed textures (WebP/KTX2).
- `.wasm` served with Brotli (Cloudflare handles this).

## SFML to WebAssembly porting

SFML has no official web backend. **TBD:** choose a route.

1. **Community SFML Emscripten fork.** Least code churn; unofficial and may not match my SFML version.
2. **Replace SFML's window/input/render layer with SDL2 or raylib.** Both have solid Emscripten support (SDL2: link with `-sUSE_SDL=2`). Most dependable if game logic is reasonably decoupled from SFML calls.

Required changes regardless of route:
- **Main loop:** replace blocking `while (window.isOpen())` with `emscripten_set_main_loop(mainloop, 0, 1)` (or `-sASYNCIFY` as a fallback, at a size/speed cost).
- **Assets:** bundle with `--preload-file assets`.
- **Audio:** browsers block sound until user interaction; each game page gets a "click to play" overlay.
- **Threads:** build single-threaded. Threaded builds need COOP/COEP headers and complicate iframe embedding.
- **Shaders:** convert any desktop GLSL to GLSL ES (WebGL = GLES 2/3).

## Build order

1. Plain HTML version + resume PDF, deployed to my domain (usable for applications immediately).
2. Port one game end to end to prove the pipeline.
3. Three.js hub on top of the HTML layer.
4. Port remaining games.

## Rules for implementation

- Don't make design decisions or invent features not listed here. Ask instead.
- Don't name things (areas, sections, palettes, etc.); I'll provide names.
- Resolve TBD items with me before implementing the parts that depend on them.
