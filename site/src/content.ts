// Shape of public/content.json, the single source of truth for site content.
// Both the plain HTML view and (later) the 3D scene read this.

export interface WorkEntry {
  role: string;
  org: string;
  dates: string;
  summary: string;
}

export interface LinkEntry {
  label: string;
  url: string;
  /** Counter item on the island: /sprites/<icon>.png. */
  icon?: string;
}

export interface GameEntry {
  title: string;
  /** Folder name under /games/<slug>/ (Emscripten output). */
  slug: string;
  summary: string;
}

export interface SiteContent {
  name: string;
  /** Markdown-style: blank lines between paragraphs, [text](url) for links. */
  about: string;
  resume: string;
  work: WorkEntry[];
  links: LinkEntry[];
  games: GameEntry[];
  areas: Area[];
}

export const gameUrl = (g: GameEntry) => `/games/${g.slug}/`;

/** A clickable place on the island. Sprite: /sprites/<id>.png */
export interface Area {
  id: string;
  title: string;
  /** Ground position [x, z] in world units (32 pixels each), origin at island centre. */
  pos: [number, number];
}

/** HTML-escape plain text. */
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The `about` text as HTML: paragraphs and [text](url) links, nothing else. */
export const markdown = (md: string) =>
  md
    .trim()
    .split(/\n\s*\n/)
    .map((p) => `<p>${escapeHtml(p).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')}</p>`)
    .join("");
