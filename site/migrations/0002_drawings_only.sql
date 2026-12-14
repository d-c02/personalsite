-- Notes became drawings only, with no limit on how many one address can post:
-- the message and the address hash go.
DROP INDEX notes_ip_created;
ALTER TABLE notes DROP COLUMN ip_hash;
ALTER TABLE notes DROP COLUMN text;
