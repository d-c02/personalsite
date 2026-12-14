// Shape of public/content.json, the single source of truth for site content.
// Both the plain HTML view and (later) the 3D scene read this.

export interface WorkEntry {
  role: string;
  org: string;
  dates: string;
  /** Markdown-style, like `about`: blank lines between paragraphs, [text](url) for links. */
  description: string;
  /** On the island, in place of `description`: a line or two. Leave out to use `description`. */
  short?: string;
}

export interface LinkEntry {
  label: string;
  url: string;
  /** Counter item on the island: /sprites/<icon>.png. */
  icon?: string;
}

export interface GameEntry {
  /** Also written on the book's spine. */
  title: string;
  /** Markdown-style, like `about`: what the project is, how far it got, [text](url) links. */
  description: string;
  /** Image URLs, shown as a slideshow on the TV. */
  screenshots: string[];
  /** Playable: folder name under /games/<slug>/ (a web build). Leave out for a write-up only. */
  slug?: string;
}

export interface SiteContent {
  name: string;
  /** Markdown-style: blank lines between paragraphs, [text](url) for links. */
  about: string;
  work: WorkEntry[];
  links: LinkEntry[];
  games: GameEntry[];
  areas: Area[];
}

/** Where a playable game's page is, or null. */
export const gameUrl = (g: GameEntry) => (g.slug ? `/games/${g.slug}/` : null);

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
