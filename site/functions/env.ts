// Bindings and secrets the API functions get from Cloudflare (see wrangler.toml).
export interface Env {
  DB: D1Database;
  /** Secret: unlocks the admin page. */
  ADMIN_KEY: string;
  /** Secret: mixed into posters' addresses before hashing, so the hashes can't be reversed. */
  IP_SALT: string;
}
