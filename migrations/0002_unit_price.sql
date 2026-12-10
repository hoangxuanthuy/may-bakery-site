-- Keep the price the customer saw when ordering: the catalogue price may change before Tết,
-- and an old order's total must not change with it.
ALTER TABLE preorders ADD COLUMN unit_price INTEGER NOT NULL DEFAULT 0 CHECK (unit_price >= 0);

-- Orders placed before this migration were all at the launch prices.
UPDATE preorders
SET unit_price = CASE box
  WHEN 'hop-an-nhien' THEN 350000
  WHEN 'hop-sum-vay' THEN 590000
  WHEN 'hop-phu-quy' THEN 890000
END
WHERE unit_price = 0;
