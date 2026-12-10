"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveScope } from "@/lib/scope";
import { getProfile } from "@/lib/actions/profile";
import { classifyTransactions } from "@/lib/actions/transactions";
import { suggestStoreName, ITEM_UNITS } from "@/lib/purchases/catalog";
import { purchaseFormValueFromPurchase } from "@/lib/purchases/form";
import { matchProduct } from "@/lib/purchases/identity";
import { compareKey, lineTotalCents } from "@/lib/purchases/prices";
import {
  establishmentKey,
  productsForCategory,
  wizardStores,
  type DetailWizardData,
  type EstablishmentPurchase,
} from "@/lib/purchases/store-products";
import type { CatalogProduct, Purchase, PurchaseDraftItem, Store } from "@/types/database";

const PURCHASE_SELECT =
  "*, store:stores(*), items:purchase_items(*), transaction:transactions(id, description, merchant_key, amount_cents, transaction_date, category:categories(name))";

function missingDiscountColumn(error: { code?: string; message: string }) {
  return error.code === "42703" || /discount_cents/i.test(error.message);
}

function missingAliasTable(error: { code?: string; message: string }) {
  return missingPurchaseTable(error) || /product_aliases/i.test(error.message);
}

function missingPurchaseTable(error: { code?: string; message: string }) {
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /could not find the table/i.test(error.message) ||
    /schema cache/i.test(error.message) ||
    /relation .* does not exist/i.test(error.message)
  );
}

function revalidatePurchasePaths() {
  revalidatePath("/compras");
  revalidatePath("/precos");
  revalidatePath("/produtos");
  revalidatePath("/cartao/transacoes");
  revalidatePath("/");
}

function asNumber(value: number | string): number {
  return typeof value === "number" ? value : Number(value);
}

function categoryLabel(
  category: { name?: string } | { name?: string }[] | null | undefined
): string | null {
  if (!category) return null;
  const row = Array.isArray(category) ? category[0] : category;
  return row?.name ?? null;
}

function normalizePurchase(row: Purchase): Purchase {
  const items = Array.isArray(row.items) ? row.items : [];
  return {
    ...row,
    items: [...items]
      .map((item) => ({
        ...item,
        quantity: asNumber(item.quantity),
        unit_price_cents: asNumber(item.unit_price_cents),
        total_price_cents: asNumber(item.total_price_cents),
      }))
      .sort((a, b) => a.position - b.position),
    discount_cents: asNumber(row.discount_cents ?? 0),
  };
}

async function requireProfile() {
  const profile = await getProfile();
  if (!profile) throw new Error("Não autenticado");
  return profile;
}

export async function listStores(): Promise<Store[]> {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) return [];

  const { scope, householdId } = getActiveScope(profile);
  let query = supabase.from("stores").select("*").order("name");
  if (scope === "household" && householdId) {
    query = query.eq("scope", "household").eq("household_id", householdId);
  } else {
    query = query.eq("scope", "personal").eq("user_id", profile.id);
  }
  const { data, error } = await query;
  if (error) {
    if (missingPurchaseTable(error)) return [];
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function listProducts(): Promise<CatalogProduct[]> {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) return [];

  const { scope, householdId } = getActiveScope(profile);
  let query = supabase.from("products").select("*").order("name");
  if (scope === "household" && householdId) {
    query = query.eq("scope", "household").eq("household_id", householdId);
  } else {
    query = query.eq("scope", "personal").eq("user_id", profile.id);
  }
  const { data, error } = await query;
  if (error) {
    if (missingPurchaseTable(error)) return [];
    throw new Error(error.message);
  }
  const products = (data ?? []) as Array<Omit<CatalogProduct, "brands"> & { brand?: string | null }>;
  const ids = products.map((product) => product.id);
  const brandsByProduct = new Map<string, string[]>();
  if (ids.length > 0) {
    const { data: brandRows, error: brandError } = await supabase
      .from("product_brands")
      .select("product_id, name")
      .in("product_id", ids);
    if (brandError) {
      if (!missingPurchaseTable(brandError)) throw new Error(brandError.message);
    } else {
      for (const row of brandRows ?? []) {
        const list = brandsByProduct.get(row.product_id as string) ?? [];
        list.push(row.name as string);
        brandsByProduct.set(row.product_id as string, list);
      }
    }
  }
  const aliasesByProduct = new Map<string, string[]>();
  if (ids.length > 0) {
    const { data: aliasRows, error: aliasError } = await supabase
      .from("product_aliases")
      .select("product_id, alias")
      .in("product_id", ids);
    if (aliasError) {
      if (!missingAliasTable(aliasError)) throw new Error(aliasError.message);
    } else {
      for (const row of aliasRows ?? []) {
        const list = aliasesByProduct.get(row.product_id as string) ?? [];
        list.push(row.alias as string);
        aliasesByProduct.set(row.product_id as string, list);
      }
    }
  }
  return products.map((product) => ({
    id: product.id,
    user_id: product.user_id,
    household_id: product.household_id,
    scope: product.scope,
    name: product.name,
    default_unit: product.default_unit,
    created_at: product.created_at,
    brands: (brandsByProduct.get(product.id) ?? (product.brand ? [product.brand] : [])).sort((a, b) =>
      a.localeCompare(b, "pt-BR")
    ),
    aliases: (aliasesByProduct.get(product.id) ?? []).sort((a, b) => a.localeCompare(b, "pt-BR")),
  }));
}

export async function listPurchases(): Promise<Purchase[]> {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) return [];

  const { scope, householdId } = getActiveScope(profile);
  let query = supabase.from("purchases").select(PURCHASE_SELECT).order("purchased_at", { ascending: false });
  if (scope === "household" && householdId) {
    query = query.eq("scope", "household").eq("household_id", householdId);
  } else {
    query = query.eq("scope", "personal").eq("user_id", profile.id);
  }
  const { data, error } = await query;
  if (error) {
    if (missingPurchaseTable(error)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => normalizePurchase(row as Purchase));
}

export async function listPurchaseMarks(): Promise<{
  detailedIds: string[];
  closedIds: string[];
}> {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) return { detailedIds: [], closedIds: [] };

  const { scope, householdId } = getActiveScope(profile);

  function scoped<T extends string>(columns: T) {
    let query = supabase.from("purchases").select(columns);
    if (scope === "household" && householdId) {
      query = query.eq("scope", "household").eq("household_id", householdId);
    } else {
      query = query.eq("scope", "personal").eq("user_id", profile.id);
    }
    return query;
  }

  const withDiscount = await scoped(
    "transaction_id, discount_cents, items:purchase_items(total_price_cents), transaction:transactions(amount_cents)"
  );
  const loaded =
    withDiscount.error && missingDiscountColumn(withDiscount.error)
      ? await scoped(
          "transaction_id, items:purchase_items(total_price_cents), transaction:transactions(amount_cents)"
        )
      : withDiscount;
  if (loaded.error) {
    if (missingPurchaseTable(loaded.error)) return { detailedIds: [], closedIds: [] };
    throw new Error(loaded.error.message);
  }

  const detailedIds: string[] = [];
  const closedIds: string[] = [];
  for (const row of loaded.data ?? []) {
    const transactionId = row.transaction_id as string;
    const itemRows = (row.items ?? []) as Array<{ total_price_cents: number | string }>;
    if (itemRows.length === 0) continue;
    detailedIds.push(transactionId);
    closedIds.push(transactionId);
  }

  return { detailedIds, closedIds };
}

export async function getPurchaseByTransaction(transactionId: string): Promise<Purchase | null> {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) return null;

  const { scope, householdId } = getActiveScope(profile);
  let query = supabase.from("purchases").select(PURCHASE_SELECT).eq("transaction_id", transactionId);
  if (scope === "household" && householdId) {
    query = query.eq("scope", "household").eq("household_id", householdId);
  } else {
    query = query.eq("scope", "personal").eq("user_id", profile.id);
  }
  const { data, error } = await query.maybeSingle();
  if (error) {
    if (missingPurchaseTable(error)) return null;
    throw new Error(error.message);
  }
  return data ? normalizePurchase(data as Purchase) : null;
}

export async function getTransactionForPurchase(transactionId: string) {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) return null;

  const { scope, householdId } = getActiveScope(profile);
  let query = supabase
    .from("transactions")
    .select("id, description, merchant_key, transaction_date, amount_cents, category_id, account:accounts(name), card:cards(name), category:categories(name)")
    .eq("id", transactionId);
  if (scope === "household" && householdId) {
    query = query.eq("scope", "household").eq("household_id", householdId);
  } else {
    query = query.eq("scope", "personal").eq("user_id", profile.id);
  }
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const account = data.account as { name?: string } | { name?: string }[] | null;
  const card = data.card as { name?: string } | { name?: string }[] | null;
  const category = data.category as { name?: string } | { name?: string }[] | null;
  const accountName = Array.isArray(account) ? account[0]?.name : account?.name;
  const cardName = Array.isArray(card) ? card[0]?.name : card?.name;
  const categoryName = Array.isArray(category) ? category[0]?.name : category?.name;

  return {
    id: data.id as string,
    description: data.description as string,
    transactionDate: data.transaction_date as string,
    amountCents: data.amount_cents as number,
    accountName: accountName ?? null,
    cardName: cardName ?? null,
    categoryId: (data.category_id as string | null) ?? null,
    categoryName: categoryName ?? null,
    merchantKey: (data.merchant_key as string) ?? "",
  };
}

export async function getDetailWizardData(transactionId: string): Promise<DetailWizardData | null> {
  const transaction = await getTransactionForPurchase(transactionId);
  if (!transaction) return null;

  const [purchase, purchases] = await Promise.all([
    getPurchaseByTransaction(transactionId),
    listPurchases(),
  ]);
  const form = purchase ? purchaseFormValueFromPurchase(purchase) : null;
  const suggested = suggestStoreName(transaction.description);
  const displayName = form?.storeName.trim() || suggested;
  const rows: EstablishmentPurchase[] = purchases.map((row) => ({
    transactionId: row.transaction_id,
    storeName: row.store?.name ?? "",
    city: row.store?.city ?? null,
    merchantKey: row.transaction?.merchant_key ?? null,
    description: row.transaction?.description ?? "",
    transactionCategoryName: categoryLabel(row.transaction?.category),
    items: (row.items ?? []).map((item) => ({
      productId: item.product_id,
      name: item.name,
      brand: item.brand,
      unit: item.unit,
      categorySlug: item.category_slug,
    })),
  }));
  const stores = wizardStores(rows, {
    storeName: displayName,
    merchantKey: transaction.merchantKey,
  });
  const known = stores.find((store) => establishmentKey(store.name) === establishmentKey(displayName));
  const storeName = form?.storeName.trim() || known?.name || suggested;

  return {
    storeName,
    city: form?.city || known?.city || "",
    purchasedAt: form?.purchasedAt || transaction.transactionDate.slice(0, 10),
    notes: form?.notes ?? "",
    discountCents: purchase?.discount_cents ?? 0,
    hasExisting: (form?.items.length ?? 0) > 0,
    categoryName: transaction.categoryName,
    categoryProducts: productsForCategory(rows, {
      id: transaction.categoryId,
      name: transaction.categoryName,
    }),
    items: (form?.items ?? []).map((item) => ({
      name: item.name,
      brand: item.brand,
      categorySlug: item.categorySlug,
      quantity: item.quantity,
      unit: item.unit,
      unitPrice: item.unitPrice,
    })),
    stores,
  };
}

function cleanItems(items: PurchaseDraftItem[]) {
  const allowedUnits = new Set<string>(ITEM_UNITS);

  return items
    .map((item) => ({
      name: item.name.trim().replace(/\s{2,}/g, " "),
      brand: item.brand?.trim().replace(/\s{2,}/g, " ") || null,
      categorySlug: item.categorySlug.trim() || "outros",
      quantity: item.quantity,
      unit: allowedUnits.has(item.unit) ? item.unit : "un",
      unitPriceCents: Math.round(item.unitPriceCents),
    }))
    .filter((item) => item.name.length > 0);
}

async function findOrCreateStore(params: {
  name: string;
  city: string | null;
}) {
  const supabase = await createClient();
  const profile = await requireProfile();
  const { scope, householdId } = getActiveScope(profile);
  const name = params.name.trim().replace(/\s{2,}/g, " ");
  if (!name) throw new Error("Informe a loja");

  let existingQuery = supabase.from("stores").select("*").ilike("name", name);
  if (scope === "household" && householdId) {
    existingQuery = existingQuery.eq("scope", "household").eq("household_id", householdId);
  } else {
    existingQuery = existingQuery.eq("scope", "personal").eq("user_id", profile.id);
  }
  const { data: existing, error: existingError } = await existingQuery.maybeSingle();
  if (existingError) {
    if (missingPurchaseTable(existingError)) {
      throw new Error("Rode a migration 011_purchase_details.sql no Supabase");
    }
    throw new Error(existingError.message);
  }

  if (existing) {
    if (params.city) {
      const { error } = await supabase.from("stores").update({ city: params.city }).eq("id", existing.id);
      if (error) throw new Error(error.message);
    }
    return existing.id as string;
  }

  const { data, error } = await supabase
    .from("stores")
    .insert({
      user_id: profile.id,
      household_id: scope === "household" ? householdId : null,
      scope,
      name,
      store_type: "outro",
      city: params.city,
    })
    .select("id")
    .single();

  if (error?.code === "23505") {
    let again = supabase.from("stores").select("id").ilike("name", name);
    if (scope === "household" && householdId) {
      again = again.eq("scope", "household").eq("household_id", householdId);
    } else {
      again = again.eq("scope", "personal").eq("user_id", profile.id);
    }
    const { data: raced, error: racedError } = await again.maybeSingle();
    if (racedError || !raced) throw new Error(error.message);
    return raced.id as string;
  }

  if (error) throw new Error(error.message);
  return data.id as string;
}

function migrationHint(error: { code?: string; message: string }) {
  if (missingPurchaseTable(error) || /brand/i.test(error.message)) {
    return "Rode as migrations 013_products.sql e 014_product_brands.sql no Supabase";
  }
  return null;
}

async function findOrCreateProduct(params: { name: string; unit: string }) {
  const supabase = await createClient();
  const profile = await requireProfile();
  const { scope, householdId } = getActiveScope(profile);
  const name = params.name.trim().replace(/\s{2,}/g, " ");
  if (!name) throw new Error("Informe o produto");

  let existingQuery = supabase.from("products").select("id").ilike("name", name).limit(1);
  if (scope === "household" && householdId) {
    existingQuery = existingQuery.eq("scope", "household").eq("household_id", householdId);
  } else {
    existingQuery = existingQuery.eq("scope", "personal").eq("user_id", profile.id);
  }
  const { data: existingRows, error: existingError } = await existingQuery;
  if (existingError) {
    throw new Error(migrationHint(existingError) ?? existingError.message);
  }
  if (existingRows && existingRows.length > 0) return existingRows[0].id as string;

  const { data, error } = await supabase
    .from("products")
    .insert({
      user_id: profile.id,
      household_id: scope === "household" ? householdId : null,
      scope,
      name,
      default_unit: params.unit,
    })
    .select("id")
    .single();

  if (error?.code === "23505") {
    let again = supabase.from("products").select("id").ilike("name", name).limit(1);
    if (scope === "household" && householdId) {
      again = again.eq("scope", "household").eq("household_id", householdId);
    } else {
      again = again.eq("scope", "personal").eq("user_id", profile.id);
    }
    const { data: raced, error: racedError } = await again;
    if (racedError || !raced?.[0]) throw new Error(error.message);
    return raced[0].id as string;
  }

  if (error) throw new Error(migrationHint(error) ?? error.message);
  return data.id as string;
}

async function ensureBrand(productId: string, brand: string | null) {
  const name = brand?.trim().replace(/\s{2,}/g, " ") || "";
  if (!name) return;
  const supabase = await createClient();
  const { data: existing, error: existingError } = await supabase
    .from("product_brands")
    .select("id")
    .eq("product_id", productId)
    .ilike("name", name)
    .maybeSingle();
  if (existingError) throw new Error(migrationHint(existingError) ?? existingError.message);
  if (existing) return;

  const { error } = await supabase.from("product_brands").insert({ product_id: productId, name });
  if (error?.code === "23505") return;
  if (error) throw new Error(migrationHint(error) ?? error.message);
}

async function ensureAlias(productId: string, alias: string, optional = false) {
  const name = alias.trim().replace(/\s{2,}/g, " ");
  const aliasKey = compareKey(name);
  if (!name || !aliasKey) return;
  const supabase = await createClient();
  const { data: existing, error: existingError } = await supabase
    .from("product_aliases")
    .select("id")
    .eq("product_id", productId)
    .eq("alias_key", aliasKey)
    .maybeSingle();
  if (existingError) {
    if (optional && missingAliasTable(existingError)) return;
    throw new Error(
      missingAliasTable(existingError) ? "Rode a migration 017_product_aliases.sql no Supabase" : existingError.message
    );
  }
  if (existing) return;
  const { error } = await supabase
    .from("product_aliases")
    .insert({ product_id: productId, alias: name, alias_key: aliasKey });
  if (error?.code === "23505") return;
  if (error && optional && missingAliasTable(error)) return;
  if (error) {
    throw new Error(missingAliasTable(error) ? "Rode a migration 017_product_aliases.sql no Supabase" : error.message);
  }
}

export async function saveCatalogProduct(input: { name: string; unit: string; brands: string }) {
  const unit = ITEM_UNITS.includes(input.unit as (typeof ITEM_UNITS)[number]) ? input.unit : "un";
  const productId = await findOrCreateProduct({ name: input.name, unit });
  const brands = input.brands
    .split(/[,;\n]/)
    .map((brand) => brand.trim())
    .filter(Boolean);
  for (const brand of brands) await ensureBrand(productId, brand);
  revalidatePurchasePaths();
}

export async function updateCatalogProduct(input: { id: string; name: string; unit: string }) {
  const supabase = await createClient();
  await requireProfile();
  const name = input.name.trim().replace(/\s{2,}/g, " ");
  if (!name) throw new Error("Informe o produto");
  const unit = ITEM_UNITS.includes(input.unit as (typeof ITEM_UNITS)[number]) ? input.unit : "un";

  const { data: current, error: currentError } = await supabase
    .from("products")
    .select("name")
    .eq("id", input.id)
    .maybeSingle();
  if (currentError) throw new Error(migrationHint(currentError) ?? currentError.message);
  if (current?.name && compareKey(current.name) !== compareKey(name)) {
    await ensureAlias(input.id, current.name, true);
  }

  const { error } = await supabase.from("products").update({ name, default_unit: unit }).eq("id", input.id);
  if (error) throw new Error(migrationHint(error) ?? error.message);
  revalidatePurchasePaths();
}

export async function deleteCatalogProduct(id: string) {
  const supabase = await createClient();
  await requireProfile();
  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) throw new Error(migrationHint(error) ?? error.message);
  revalidatePurchasePaths();
}

export async function addProductBrand(input: { productId: string; name: string }) {
  await requireProfile();
  await ensureBrand(input.productId, input.name);
  revalidatePurchasePaths();
}

export async function addProductAlias(input: { productId: string; alias: string }) {
  await requireProfile();
  await ensureAlias(input.productId, input.alias);
  revalidatePurchasePaths();
}

export async function removeProductAlias(input: { productId: string; alias: string }) {
  const supabase = await createClient();
  await requireProfile();
  const aliasKey = compareKey(input.alias);
  if (!aliasKey) return;
  const { error } = await supabase
    .from("product_aliases")
    .delete()
    .eq("product_id", input.productId)
    .eq("alias_key", aliasKey);
  if (error) {
    throw new Error(missingAliasTable(error) ? "Rode a migration 017_product_aliases.sql no Supabase" : error.message);
  }
  revalidatePurchasePaths();
}

export async function joinProducts(input: { productIds: string[]; name: string }) {
  await requireProfile();
  const ids = [...new Set(input.productIds)];
  const name = input.name.trim().replace(/\s{2,}/g, " ");
  if (ids.length < 2) throw new Error("Escolha pelo menos dois produtos");
  if (!name) throw new Error("Informe o nome do produto");

  const products = await listProducts();
  const chosen = products.filter((product) => ids.includes(product.id));
  if (chosen.length < 2) throw new Error("Não encontrei esses produtos");
  const keep = chosen.find((product) => compareKey(product.name) === compareKey(name)) ?? chosen[0];
  if (compareKey(keep.name) !== compareKey(name)) {
    await updateCatalogProduct({ id: keep.id, name, unit: keep.default_unit });
  }

  const supabase = await createClient();
  for (const product of chosen) {
    if (compareKey(product.name) !== compareKey(name)) await ensureAlias(keep.id, product.name, true);
    for (const alias of product.aliases) await ensureAlias(keep.id, alias, true);
    for (const brand of product.brands) await ensureBrand(keep.id, brand);
    if (product.id === keep.id) continue;
    const { error } = await supabase.from("purchase_items").update({ product_id: keep.id }).eq("product_id", product.id);
    if (error) throw new Error(error.message);
    const { error: deleteError } = await supabase.from("products").delete().eq("id", product.id);
    if (deleteError) throw new Error(deleteError.message);
  }
  revalidatePurchasePaths();
}

export async function removeProductBrand(input: { productId: string; name: string }) {
  const supabase = await createClient();
  await requireProfile();
  const name = input.name.trim();
  if (!name) return;
  const { error } = await supabase
    .from("product_brands")
    .delete()
    .eq("product_id", input.productId)
    .ilike("name", name);
  if (error) throw new Error(migrationHint(error) ?? error.message);
  revalidatePurchasePaths();
}

export async function savePurchaseDetail(input: {
  transactionId: string;
  storeName: string;
  categoryId?: string;
  city?: string;
  purchasedAt: string;
  notes?: string;
  discountCents?: number;
  items: PurchaseDraftItem[];
}) {
  const supabase = await createClient();
  const profile = await requireProfile();
  const transaction = await getTransactionForPurchase(input.transactionId);
  if (!transaction) throw new Error("Transação não encontrada neste plano");

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchasedAt)) {
    throw new Error("Data inválida");
  }

  const items = cleanItems(input.items);
  if (items.length === 0) throw new Error("Inclua pelo menos um item");
  if (items.length > 200) throw new Error("Limite de 200 itens por compra");
  if (items.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0)) {
    throw new Error("Quantidade inválida");
  }
  if (items.some((item) => !Number.isFinite(item.unitPriceCents) || item.unitPriceCents < 0)) {
    throw new Error("Preço inválido");
  }

  const discountCents = Math.max(0, Math.round(input.discountCents ?? 0));
  const itemsGross = items.reduce((sum, item) => sum + lineTotalCents(item.quantity, item.unitPriceCents), 0);
  if (discountCents > itemsGross) throw new Error("O desconto é maior que a soma dos itens");

  const city = input.city?.trim() || null;
  const storeId = await findOrCreateStore({
    name: input.storeName,
    city,
  });

  const { scope, householdId } = getActiveScope(profile);
  const baseNotes = input.notes?.trim() || null;
  const notesWithoutDiscountColumn =
    discountCents > 0
      ? [baseNotes, `Desconto da nota: R$ ${(discountCents / 100).toFixed(2).replace(".", ",")}. Rode a migration 015_purchase_discount.sql para gravar esse desconto.`]
          .filter(Boolean)
          .join("\n")
      : baseNotes;
  let notes = baseNotes;
  const existing = await getPurchaseByTransaction(input.transactionId);
  const purchaseValues = {
    store_id: storeId,
    purchased_at: input.purchasedAt,
    notes,
    discount_cents: discountCents,
  };

  let purchaseId = existing?.id;
  if (existing) {
    let { error } = await supabase.from("purchases").update(purchaseValues).eq("id", existing.id);
    if (error && missingDiscountColumn(error)) {
      notes = notesWithoutDiscountColumn;
      const retry = await supabase
        .from("purchases")
        .update({ store_id: storeId, purchased_at: input.purchasedAt, notes })
        .eq("id", existing.id);
      error = retry.error;
    }
    if (error) throw new Error(error.message);

    const { error: deleteError } = await supabase
      .from("purchase_items")
      .delete()
      .eq("purchase_id", existing.id);
    if (deleteError) throw new Error(deleteError.message);
  } else {
    let { data, error } = await supabase
      .from("purchases")
      .insert({
        user_id: profile.id,
        household_id: scope === "household" ? householdId : null,
        scope,
        transaction_id: input.transactionId,
        ...purchaseValues,
      })
      .select("id")
      .single();
    if (error && missingDiscountColumn(error)) {
      notes = notesWithoutDiscountColumn;
      const retry = await supabase
        .from("purchases")
        .insert({
          user_id: profile.id,
          household_id: scope === "household" ? householdId : null,
          scope,
          transaction_id: input.transactionId,
          store_id: storeId,
          purchased_at: input.purchasedAt,
          notes,
        })
        .select("id")
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      if (missingPurchaseTable(error)) {
        throw new Error("Rode a migration 011_purchase_details.sql no Supabase");
      }
      throw new Error(error.message);
    }
    if (!data) throw new Error("Não foi possível salvar a compra");
    purchaseId = data.id as string;
  }

  if (!purchaseId) throw new Error("Não foi possível salvar a compra");

  const catalog = (await listProducts()).map((product) => ({
    id: product.id,
    name: product.name,
    key: compareKey(product.name),
    aliasKeys: product.aliases.map((alias) => compareKey(alias)),
  }));
  const productIds = new Map<string, string>();
  for (const item of items) {
    const identity = compareKey(item.name);
    if (!productIds.has(identity)) {
      const matched = matchProduct(item.name, catalog);
      if (matched) {
        productIds.set(identity, matched.id);
        if (compareKey(item.name) !== matched.key) await ensureAlias(matched.id, item.name, true);
      } else {
        const created = await findOrCreateProduct({ name: item.name, unit: item.unit });
        productIds.set(identity, created);
        catalog.push({ id: created, name: item.name, key: identity, aliasKeys: [] });
      }
    }
    await ensureBrand(productIds.get(identity) as string, item.brand);
  }

  const { error: itemsError } = await supabase.from("purchase_items").insert(
    items.map((item, index) => ({
      purchase_id: purchaseId,
      user_id: profile.id,
      name: item.name,
      brand: item.brand,
      product_id: productIds.get(compareKey(item.name)),
      compare_key: compareKey(item.name),
      category_slug: item.categorySlug,
      quantity: item.quantity,
      unit: item.unit,
      unit_price_cents: item.unitPriceCents,
      total_price_cents: lineTotalCents(item.quantity, item.unitPriceCents),
      position: index,
    }))
  );
  if (itemsError) throw new Error(itemsError.message);

  if (input.categoryId) {
    await classifyTransactions({
      transactionIds: [input.transactionId],
      categoryId: input.categoryId,
      remember: true,
    });
  }

  revalidatePurchasePaths();
}

export async function deletePurchaseDetail(transactionId: string) {
  const supabase = await createClient();
  await requireProfile();
  const existing = await getPurchaseByTransaction(transactionId);
  if (!existing) return;

  const { error } = await supabase.from("purchases").delete().eq("id", existing.id);
  if (error) throw new Error(error.message);
  revalidatePurchasePaths();
}
