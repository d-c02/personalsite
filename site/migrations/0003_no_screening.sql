-- Notes go up as soon as they're posted (deleted on the admin page if need be):
-- no more 'pending', so the status column goes, and any notes still waiting go up.
CREATE TABLE notes_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  drawing TEXT NOT NULL,
  created INTEGER NOT NULL
);
INSERT INTO notes_new (id, drawing, created) SELECT id, drawing, created FROM notes;
DROP TABLE notes;
ALTER TABLE notes_new RENAME TO notes;
CREATE INDEX notes_created ON notes (created);
