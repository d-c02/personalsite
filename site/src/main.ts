// Plain view is already in the HTML. The island hub is lazy-loaded on top
// unless WebGL is missing or reduced motion is preferred.
import "./style.css";
import type { Area, SiteContent } from "./content";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("hub");
const toggle = $<HTMLButtonElement>("view-toggle");

const webgl = !!document.createElement("canvas").getContext("webgl2");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

let hub: Awaited<ReturnType<typeof import("./hub/hub").startHub>> | undefined;

/** Keep the focused area in the URL, so a link can open straight onto it. */
const select = (a: Area | null) => history.replaceState(null, "", a ? `#${a.id}` : location.pathname);

async function setIsland(on: boolean) {
  document.body.classList.toggle("island", on);
  toggle.textContent = on ? "Plain view" : "Island view";
  if (on && !hub) {
    const [{ startHub }, content] = await Promise.all([
      import("./hub/hub"),
      fetch("/content.json").then((r) => r.json() as Promise<SiteContent>),
    ]);
    hub = await startHub(canvas, content, select);
    hub.focus(location.hash.slice(1));
  }
  hub?.setActive(on);
}

// The plain view's notes come from the API, so they're filled in here.
import("./notes/plain").then((m) => m.startPlainNotes($("notes")));

toggle.onclick = () => setIsland(!document.body.classList.contains("island"));
toggle.hidden = !webgl;
setIsland(webgl && !reducedMotion);
