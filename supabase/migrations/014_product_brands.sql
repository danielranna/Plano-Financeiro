-- Se a 013 antiga gravou a marca dentro de products, separa: um produto, várias marcas.
-- Pode rodar mesmo que a 013 nova já tenha criado product_brands.

CREATE TABLE IF NOT EXISTS product_brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS product_brands_name_idx
  ON product_brands (product_id, lower(name));

ALTER TABLE product_brands ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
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

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'brand'
  ) THEN
    INSERT INTO product_brands (product_id, name)
    SELECT p.id, btrim(p.brand)
    FROM products p
    WHERE p.brand IS NOT NULL
      AND btrim(p.brand) <> ''
      AND NOT EXISTS (
        SELECT 1 FROM product_brands b
        WHERE b.product_id = p.id AND lower(b.name) = lower(btrim(p.brand))
      );

    CREATE TEMP TABLE product_merge ON COMMIT DROP AS
    WITH ranked AS (
      SELECT
        id,
        scope,
        user_id,
        household_id,
        lower(name) AS name_key,
        row_number() OVER (
          PARTITION BY scope, user_id, COALESCE(household_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name)
          ORDER BY created_at, id
        ) AS rn
      FROM products
    )
    SELECT dup.id AS old_id, keeper.id AS keep_id
    FROM ranked dup
    JOIN ranked keeper
      ON keeper.rn = 1
     AND keeper.scope = dup.scope
     AND keeper.user_id = dup.user_id
     AND keeper.household_id IS NOT DISTINCT FROM dup.household_id
     AND keeper.name_key = dup.name_key
    WHERE dup.rn > 1;

    UPDATE purchase_items AS item
    SET product_id = merge.keep_id
    FROM product_merge AS merge
    WHERE item.product_id = merge.old_id;

    INSERT INTO product_brands (product_id, name)
    SELECT merge.keep_id, brand.name
    FROM product_brands AS brand
    JOIN product_merge AS merge ON merge.old_id = brand.product_id
    WHERE NOT EXISTS (
      SELECT 1 FROM product_brands existing
      WHERE existing.product_id = merge.keep_id AND lower(existing.name) = lower(brand.name)
    );

    DELETE FROM product_brands WHERE product_id IN (SELECT old_id FROM product_merge);
    DELETE FROM products WHERE id IN (SELECT old_id FROM product_merge);

    ALTER TABLE products DROP COLUMN brand;
  END IF;
END $$;

DROP INDEX IF EXISTS products_personal_identity_idx;
DROP INDEX IF EXISTS products_household_identity_idx;

CREATE UNIQUE INDEX IF NOT EXISTS products_personal_name_idx
  ON products (user_id, lower(name))
  WHERE scope = 'personal';

CREATE UNIQUE INDEX IF NOT EXISTS products_household_name_idx
  ON products (household_id, lower(name))
  WHERE scope = 'household' AND household_id IS NOT NULL;
