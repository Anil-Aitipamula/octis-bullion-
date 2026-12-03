-- Item catalogue fields on purchase; denomination link on purchase + sale_item
ALTER TABLE "purchase" ADD COLUMN IF NOT EXISTS "itemCode" varchar(100);
ALTER TABLE "purchase" ADD COLUMN IF NOT EXISTS "itemName" varchar(191);
ALTER TABLE "purchase" ADD COLUMN IF NOT EXISTS "denominationId" varchar(191);

ALTER TABLE "sale_item" ADD COLUMN IF NOT EXISTS "denominationId" varchar(191);

CREATE INDEX IF NOT EXISTS "purchase_denomination" ON "purchase" ("denominationId");
CREATE INDEX IF NOT EXISTS "sale_item_denomination" ON "sale_item" ("denominationId");
