-- Conta corrente (débito) além do cartão de crédito.
-- Rode no SQL Editor do Supabase do Plano Financeiro.

ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_account_type_check;

ALTER TABLE accounts
  ADD CONSTRAINT accounts_account_type_check
  CHECK (account_type IN ('credit_card', 'checking'));
