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

export default defineConfig({
  plugins: [plainView()],
  build: {
    rollupOptions: {
      // Multi-page: add more HTML entries here as needed.
      // Games are NOT entries; they're prebuilt and live in public/games/.
      input: { main: resolve(root, "index.html"), admin: resolve(root, "admin.html") },
    },
  },
});
