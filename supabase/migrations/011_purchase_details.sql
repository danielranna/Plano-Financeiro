-- Detalhe de uma compra do extrato: loja e itens, para comparar preço depois.
-- Rode no SQL Editor do Supabase depois das migrations anteriores.

CREATE TABLE stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  household_id UUID REFERENCES households(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal', 'household')),
  name TEXT NOT NULL,
  store_type TEXT NOT NULL DEFAULT 'supermercado',
  city TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX stores_user_id_idx ON stores (user_id);
CREATE INDEX stores_household_id_idx ON stores (household_id);

CREATE UNIQUE INDEX stores_personal_name_idx
  ON stores (user_id, lower(name))
  WHERE scope = 'personal';

CREATE UNIQUE INDEX stores_household_name_idx
  ON stores (household_id, lower(name))
  WHERE scope = 'household' AND household_id IS NOT NULL;

CREATE TABLE purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  household_id UUID REFERENCES households(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal', 'household')),
  transaction_id UUID NOT NULL UNIQUE REFERENCES transactions(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
  purchased_at DATE NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX purchases_user_date_idx ON purchases (user_id, purchased_at DESC);
CREATE INDEX purchases_household_id_idx ON purchases (household_id);
CREATE INDEX purchases_store_id_idx ON purchases (store_id);

CREATE TABLE purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id UUID NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  compare_key TEXT NOT NULL,
  category_slug TEXT NOT NULL,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  total_price_cents INTEGER NOT NULL CHECK (total_price_cents >= 0),
  position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX purchase_items_purchase_id_idx ON purchase_items (purchase_id);
CREATE INDEX purchase_items_compare_idx ON purchase_items (user_id, compare_key);

ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "stores_all" ON stores FOR ALL
  USING (user_id = auth.uid() OR (household_id IS NOT NULL AND is_household_member(household_id)))
  WITH CHECK (user_id = auth.uid() OR (household_id IS NOT NULL AND is_household_member(household_id)));

CREATE POLICY "purchases_all" ON purchases FOR ALL
  USING (user_id = auth.uid() OR (household_id IS NOT NULL AND is_household_member(household_id)))
  WITH CHECK (user_id = auth.uid() OR (household_id IS NOT NULL AND is_household_member(household_id)));

CREATE POLICY "purchase_items_all" ON purchase_items FOR ALL
  USING (EXISTS (
    SELECT 1 FROM purchases p
    WHERE p.id = purchase_items.purchase_id
      AND (p.user_id = auth.uid() OR (p.household_id IS NOT NULL AND is_household_member(p.household_id)))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM purchases p
    WHERE p.id = purchase_items.purchase_id
      AND (p.user_id = auth.uid() OR (p.household_id IS NOT NULL AND is_household_member(p.household_id)))
  ));
