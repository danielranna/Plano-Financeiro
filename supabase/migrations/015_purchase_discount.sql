-- Desconto da NFC-e, para a soma dos itens fechar com o valor pago.
-- Rode no SQL Editor do Supabase.

ALTER TABLE purchases
  ADD COLUMN IF NOT EXISTS discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0);

ALTER TABLE purchase_items
  ALTER COLUMN quantity TYPE NUMERIC(12, 4);
