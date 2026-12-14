-- Notes left on the bulletin board. New ones wait as 'pending' until approved
-- on the admin page; rejected ones are deleted.
CREATE TABLE notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  drawing TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  created INTEGER NOT NULL,
  ip_hash TEXT NOT NULL -- salted hash of the poster's address, only for the rate limit
);
CREATE INDEX notes_status_created ON notes (status, created);
CREATE INDEX notes_ip_created ON notes (ip_hash, created);
