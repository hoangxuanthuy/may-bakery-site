-- Pre-orders for the Tết 2027 gift boxes. One row per order; status moves
-- new -> confirmed -> done, or to cancelled, and every change records who made it.
CREATE TABLE preorders (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT    NOT NULL UNIQUE,              -- MAY-XXXXXX, random
  name        TEXT    NOT NULL,
  phone       TEXT    NOT NULL,
  box         TEXT    NOT NULL CHECK (box IN ('hop-an-nhien', 'hop-sum-vay', 'hop-phu-quy')),
  quantity    INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  pickup_date TEXT    NOT NULL,                     -- YYYY-MM-DD
  method      TEXT    NOT NULL CHECK (method IN ('pickup', 'delivery')),
  address     TEXT,                                 -- delivery only
  note        TEXT,
  status      TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'done', 'cancelled')),
  created_at  TEXT    NOT NULL,
  updated_by  TEXT,                                 -- admin email from the verified token
  updated_at  TEXT
);

CREATE INDEX preorders_created_at ON preorders (created_at);
