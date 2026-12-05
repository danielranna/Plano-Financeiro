-- Nomes diferentes da nota para o mesmo produto.
-- Rode no SQL Editor do Supabase.

CREATE TABLE IF NOT EXISTS product_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  alias_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS product_aliases_key_idx
  ON product_aliases (product_id, alias_key);

ALTER TABLE product_aliases ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'product_aliases' AND policyname = 'product_aliases_all'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "product_aliases_all" ON product_aliases FOR ALL
      USING (EXISTS (
        SELECT 1 FROM products p
        WHERE p.id = product_aliases.product_id
          AND (p.user_id = auth.uid() OR (p.household_id IS NOT NULL AND is_household_member(p.household_id)))
      ))
      WITH CHECK (EXISTS (
        SELECT 1 FROM products p
        WHERE p.id = product_aliases.product_id
          AND (p.user_id = auth.uid() OR (p.household_id IS NOT NULL AND is_household_member(p.household_id)))
      ))
    $policy$;
  END IF;
END $$;
