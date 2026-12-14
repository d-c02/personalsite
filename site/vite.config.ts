import { readFileSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { renderPlain } from "./src/render-plain";
import type { SiteContent } from "./src/content";

const root = import.meta.dirname;
const contentPath = resolve(root, "public/content.json");

// Injects the plain HTML view (rendered from content.json) into index.html,
// in dev and build, and copies _headers into the build output for Cloudflare.
function plainView(): Plugin {
  return {
    name: "plain-view",
    configureServer(server) {
      server.watcher.add(contentPath);
      server.watcher.on("change", (f) => {
        if (resolve(f) === contentPath) server.ws.send({ type: "full-reload" });
      });
    },
    transformIndexHtml(html) {
      const content: SiteContent = JSON.parse(readFileSync(contentPath, "utf8"));
      return html.replace("<!--plain-view-->", renderPlain(content));
    },
    closeBundle() {
      copyFileSync(resolve(root, "_headers"), resolve(root, "dist/_headers"));
    },
  };
}

// The dev server answers a folder URL like /games/<slug>/ with the island's index.html
// (Cloudflare Pages and `vite preview` serve the folder's own). Point it at the game's page.
function gamePages(): Plugin {
  return {
    name: "game-pages",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url && /^\/games\/[^/?]+\/(\?|$)/.test(req.url)) req.url = req.url.replace(/\/(\?|$)/, "/index.html$1");
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [plainView(), gamePages()],
  build: {
    rollupOptions: {
      // Multi-page: add more HTML entries here as needed.
      // Games are NOT entries; they're prebuilt and live in public/games/.
      input: { main: resolve(root, "index.html"), admin: resolve(root, "admin.html") },
    },
  },
});
