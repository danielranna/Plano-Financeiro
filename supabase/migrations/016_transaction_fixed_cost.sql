-- Liga um lançamento a uma despesa fixa do mês, para comparar estimado e gasto.
-- Rode no SQL Editor do Supabase.

ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS fixed_entry_id UUID REFERENCES cash_flow_entries(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS transactions_fixed_entry_idx ON transactions (fixed_entry_id);
