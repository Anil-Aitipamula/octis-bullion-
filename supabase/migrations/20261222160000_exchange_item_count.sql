-- Piece count beside the exchange item name.
ALTER TABLE "exchange_item"
  ADD COLUMN IF NOT EXISTS "itemCount" integer;
