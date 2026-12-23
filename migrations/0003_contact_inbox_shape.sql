-- The platform-standard contact inbox shape: id "msg_" + 16 hex, path,
-- payload (JSON with name, email and message), created_at. The old table
-- used an integer autoincrement id with separate name/email/body columns,
-- so the owner's inbox probe found no row of a message it had just sent.
-- Existing rows keep their created_at and move into the payload as JSON.
CREATE TABLE shipsite_contact_messages_new (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

INSERT INTO shipsite_contact_messages_new (id, path, payload, created_at)
SELECT
  'msg_' || lower(hex(randomblob(8))),
  '/contact/',
  json_object('name', name, 'email', email, 'message', body),
  created_at
FROM shipsite_contact_messages;

DROP TABLE shipsite_contact_messages;
ALTER TABLE shipsite_contact_messages_new RENAME TO shipsite_contact_messages;
