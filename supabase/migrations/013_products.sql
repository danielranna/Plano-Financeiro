-- O produto é um só (maionese). As marcas ficam em product_brands.
-- Rode no SQL Editor do Supabase depois da 012.
-- Se esta migration antiga (com coluna brand) já rodou, rode também a 014.

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  household_id UUID REFERENCES households(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal', 'household')),
  name TEXT NOT NULL,
  default_unit TEXT NOT NULL DEFAULT 'un',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS products_user_id_idx ON products (user_id);
CREATE INDEX IF NOT EXISTS products_household_id_idx ON products (household_id);

CREATE TABLE IF NOT EXISTS product_brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS product_brands_name_idx
  ON product_brands (product_id, lower(name));

ALTER TABLE purchase_items
  ADD COLUMN IF NOT EXISTS brand TEXT,
  ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES products(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS purchase_items_product_id_idx ON purchase_items (product_id);

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_brands ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'products' AND policyname = 'products_all'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "products_all" ON products FOR ALL
      USING (user_id = auth.uid() OR (household_id IS NOT NULL AND is_household_member(household_id)))
      WITH CHECK (user_id = auth.uid() OR (household_id IS NOT NULL AND is_household_member(household_id)))
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'product_brands' AND policyname = 'product_brands_all'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "product_brands_all" ON product_brands FOR ALL
      USING (EXISTS (
        SELECT 1 FROM products p
        WHERE p.id = product_brands.product_id
          AND (p.user_id = auth.uid() OR (p.household_id IS NOT NULL AND is_household_member(p.household_id)))
      ))
      WITH CHECK (EXISTS (
        SELECT 1 FROM products p
        WHERE p.id = product_brands.product_id
          AND (p.user_id = auth.uid() OR (p.household_id IS NOT NULL AND is_household_member(p.household_id)))
      ))
    $policy$;
  END IF;
END $$;
