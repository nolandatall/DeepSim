CREATE TABLE multiplayer_inputs (
  room_code TEXT NOT NULL REFERENCES multiplayer_rooms(code) ON DELETE CASCADE,
  seat_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  packet TEXT NOT NULL,
  PRIMARY KEY (room_code, seat_id)
);
