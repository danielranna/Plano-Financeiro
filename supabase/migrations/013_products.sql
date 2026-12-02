-- Produto comparável entre lojas: nome + marca (marca vazia, como pão francês) + unidade.
-- Rode no SQL Editor do Supabase depois da 012.

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  household_id UUID REFERENCES households(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal', 'household')),
  name TEXT NOT NULL,
  brand TEXT,
  default_unit TEXT NOT NULL DEFAULT 'un',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX products_user_id_idx ON products (user_id);
CREATE INDEX products_household_id_idx ON products (household_id);

CREATE UNIQUE INDEX products_personal_identity_idx
  ON products (user_id, lower(name), lower(coalesce(brand, '')), default_unit)
  WHERE scope = 'personal';

CREATE UNIQUE INDEX products_household_identity_idx
  ON products (household_id, lower(name), lower(coalesce(brand, '')), default_unit)
  WHERE scope = 'household' AND household_id IS NOT NULL;

ALTER TABLE purchase_items
  ADD COLUMN brand TEXT,
  ADD COLUMN product_id UUID REFERENCES products(id) ON DELETE SET NULL;

CREATE INDEX purchase_items_product_id_idx ON purchase_items (product_id);

ALTER TABLE products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "products_all" ON products FOR ALL
  USING (user_id = auth.uid() OR (household_id IS NOT NULL AND is_household_member(household_id)))
  WITH CHECK (user_id = auth.uid() OR (household_id IS NOT NULL AND is_household_member(household_id)));
