-- Notes left on the bulletin board. New ones wait as 'pending' until approved
-- on the admin page; rejected ones are deleted.
CREATE TABLE notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  drawing TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  created INTEGER NOT NULL
);
CREATE INDEX notes_status_created ON notes (status, created);
