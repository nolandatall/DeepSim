CREATE TABLE multiplayer_rooms (
  code TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX multiplayer_rooms_expiry ON multiplayer_rooms (expires_at);
