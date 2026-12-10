-- Shop expense / capital voucher fields on payment (snake_case; model underscored).
ALTER TABLE payment
  ADD COLUMN IF NOT EXISTS voucher_kind varchar(32) NOT NULL DEFAULT 'PARTY';
ALTER TABLE payment
  ADD COLUMN IF NOT EXISTS expense_category varchar(64);
ALTER TABLE payment
  ADD COLUMN IF NOT EXISTS expense_subcategory varchar(128);

ALTER TABLE payment
  ALTER COLUMN counterparty_id DROP NOT NULL;
