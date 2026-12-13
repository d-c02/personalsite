// Bindings and secrets the API functions get from Cloudflare (see wrangler.toml).
export interface Env {
  DB: D1Database;
  /** Secret: unlocks the admin page. */
  ADMIN_KEY: string;
}
