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
}

export interface GameEntry {
  title: string;
  /** Folder name under /games/<slug>/ (Emscripten output). */
  slug: string;
  summary: string;
}

export interface SiteContent {
  name: string;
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
