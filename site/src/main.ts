// Plain view is already in the HTML. The island hub is lazy-loaded on top
// unless WebGL is missing or reduced motion is preferred.
import "./style.css";
import type { Area, SiteContent } from "./content";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("hub");
const toggle = $<HTMLButtonElement>("view-toggle");
const panel = $("area-panel");

const webgl = !!document.createElement("canvas").getContext("webgl2");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

let hub: Awaited<ReturnType<typeof import("./hub/hub").startHub>> | undefined;

function showPanel(a: Area | null) {
  panel.hidden = !a;
  if (a) $("area-title").textContent = a.title;
  history.replaceState(null, "", a ? `#${a.id}` : location.pathname);
}

async function setIsland(on: boolean) {
  document.body.classList.toggle("island", on);
  toggle.textContent = on ? "Plain view" : "Island view";
  if (on && !hub) {
    const [{ startHub }, content] = await Promise.all([
      import("./hub/hub"),
      fetch("/content.json").then((r) => r.json() as Promise<SiteContent>),
    ]);
    hub = await startHub(canvas, content.areas, showPanel);
    hub.focus(location.hash.slice(1));
  }
  hub?.setActive(on);
}

$("area-close").onclick = () => {
  showPanel(null);
  hub?.unfocus();
};
toggle.onclick = () => setIsland(!document.body.classList.contains("island"));
toggle.hidden = !webgl;
setIsland(webgl && !reducedMotion);
