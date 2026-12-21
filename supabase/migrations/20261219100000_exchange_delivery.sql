-- Null preserves the delivery state of vouchers created before the dropdown.
alter table public.exchange_entry add column if not exists "deliveryDone" boolean;
