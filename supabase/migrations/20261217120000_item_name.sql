-- Global Item Name master table for shared trade item dropdowns
CREATE TABLE IF NOT EXISTS item_name (
  id varchar(191) PRIMARY KEY,
  name varchar(191) NOT NULL,
  "normalizedName" varchar(191) NOT NULL UNIQUE,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdById" varchar(191),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_item_name_active_name ON item_name ("isActive", name);
