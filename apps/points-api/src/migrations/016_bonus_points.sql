-- Flat credits outside the daily run. They go with the wallet when it
-- leaves, so rejoining with the same code can't add a second one.
CREATE TABLE bonus_points (
  id bigserial PRIMARY KEY,
  address text NOT NULL REFERENCES wallets (address) ON DELETE CASCADE,
  amount_atomic numeric(40, 0) NOT NULL CHECK (amount_atomic > 0),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bonus_points_address ON bonus_points (address);

-- Points the code gives an install's first wallet. NULL gives none.
ALTER TABLE drop_codes ADD COLUMN points_atomic numeric(40, 0) CHECK (points_atomic > 0);

-- 1,000 points to every wallet that is a member when this runs.
INSERT INTO bonus_points (address, amount_atomic, reason)
SELECT address, 1000000000000000, 'early member' FROM wallets;
