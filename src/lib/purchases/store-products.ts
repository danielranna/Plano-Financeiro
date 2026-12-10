import { stableMerchantKeyFromNormalized } from "@/lib/merchants/normalize";
import { suggestStoreName } from "@/lib/purchases/catalog";
import { compareKey } from "@/lib/purchases/prices";
import { centsToMoneyInput } from "@/lib/utils";

export interface EstablishmentItem {
  productId: string | null;
  name: string;
  brand: string | null;
  unit: string;
  categorySlug: string;
}

export interface EstablishmentPurchase {
  transactionId: string;
  storeName: string;
  city: string | null;
  merchantKey: string | null;
  description: string;
  transactionCategoryName?: string | null;
  items: EstablishmentItem[];
}

export interface WizardStoreProduct {
  key: string;
  productId: string | null;
  name: string;
  brand: string;
  unit: string;
  categorySlug: string;
}

export interface WizardStore {
  name: string;
  city: string | null;
  products: WizardStoreProduct[];
}

export interface WizardLineDraft {
  name: string;
  brand: string;
  categorySlug: string;
  quantity: string;
  unit: string;
  unitPrice: string;
}

export interface DetailWizardData {
  storeName: string;
  city: string;
  purchasedAt: string;
  notes: string;
  discountCents: number;
  hasExisting: boolean;
  categoryName: string | null;
  categoryProducts: WizardStoreProduct[];
  items: WizardLineDraft[];
  stores: WizardStore[];
}

export function establishmentKey(name: string): string {
  return compareKey(suggestStoreName(name));
}

export function sameMerchantKey(left: string | null | undefined, right: string | null | undefined): boolean {
  if (!left || !right) return false;
  return stableMerchantKeyFromNormalized(left) === stableMerchantKeyFromNormalized(right);
}

function addProduct(list: WizardStoreProduct[], item: EstablishmentItem) {
  const name = item.name.trim().replace(/\s{2,}/g, " ");
  const nameKey = compareKey(name);
  if (!name || !nameKey) return;

  const key = item.productId ? `id:${item.productId}` : `name:${nameKey}`;
  const existing = list.find(
    (product) =>
      product.key === key ||
      (item.productId != null && product.productId === item.productId) ||
      compareKey(product.name) === nameKey
  );
  if (existing) {
    if (!existing.brand && item.brand?.trim()) existing.brand = item.brand.trim();
    return;
  }

  list.push({
    key,
    productId: item.productId,
    name,
    brand: item.brand?.trim() ?? "",
    unit: item.unit || "un",
    categorySlug: item.categorySlug || "outros",
  });
}

/** Compras mais recentes primeiro, para o nome do produto ficar o da última vez. */
export function wizardStores(
  purchases: EstablishmentPurchase[],
  current: { storeName: string; merchantKey: string }
): WizardStore[] {
  const buckets = new Map<string, WizardStore>();

  function bucketFor(name: string, city: string | null): WizardStore | null {
    const key = establishmentKey(name);
    if (!key) return null;
    const found = buckets.get(key);
    if (found) {
      if (!found.city && city) found.city = city;
      return found;
    }
    const created: WizardStore = { name: name.trim(), city, products: [] };
    buckets.set(key, created);
    return created;
  }

  for (const purchase of purchases) {
    const store = bucketFor(purchase.storeName || purchase.description, purchase.city);
    if (!store) continue;
    for (const item of purchase.items) addProduct(store.products, item);
  }

  const currentKey = establishmentKey(current.storeName);
  if (currentKey) {
    let currentStore = buckets.get(currentKey);
    if (!currentStore) {
      currentStore = { name: current.storeName.trim(), city: null, products: [] };
      buckets.set(currentKey, currentStore);
    }
    for (const purchase of purchases) {
      const named =
        establishmentKey(purchase.storeName) === currentKey ||
        establishmentKey(purchase.description) === currentKey;
      const merchant = sameMerchantKey(purchase.merchantKey, current.merchantKey);
      if (!named && !merchant) continue;
      if (!currentStore.city && purchase.city) currentStore.city = purchase.city;
      for (const item of purchase.items) addProduct(currentStore.products, item);
    }
  }

  for (const [key, store] of buckets) {
    if (store.products.length === 0) buckets.delete(key);
    else store.products.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }

  return [...buckets.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export function productsForStore(stores: WizardStore[], storeName: string): WizardStoreProduct[] {
  const key = establishmentKey(storeName);
  if (!key) return [];
  return stores.find((store) => establishmentKey(store.name) === key)?.products ?? [];
}

function sameLabel(left: string | null | undefined, right: string | null | undefined): boolean {
  const a = compareKey(left ?? "");
  const b = compareKey(right ?? "");
  return a.length > 0 && a === b;
}

/** Produtos já lançados nessa categoria, em qualquer loja. */
export function productsForCategory(
  purchases: EstablishmentPurchase[],
  category: { id: string | null; name: string | null }
): WizardStoreProduct[] {
  const list: WizardStoreProduct[] = [];
  for (const purchase of purchases) {
    const purchaseInCategory = sameLabel(purchase.transactionCategoryName, category.name);
    for (const item of purchase.items) {
      const itemInCategory =
        (category.id != null && category.id.length > 0 && item.categorySlug === category.id) ||
        sameLabel(item.categorySlug, category.name);
      if (!purchaseInCategory && !itemInCategory) continue;
      addProduct(list, item);
    }
  }
  return list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export function filterProductsByQuery(products: WizardStoreProduct[], query: string): WizardStoreProduct[] {
  const key = compareKey(query);
  if (!key) return products;
  return products
    .filter((product) => compareKey(product.name).includes(key) || compareKey(product.brand).includes(key))
    .sort((a, b) => {
      const aStart = compareKey(a.name).startsWith(key) ? 0 : 1;
      const bStart = compareKey(b.name).startsWith(key) ? 0 : 1;
      if (aStart !== bStart) return aStart - bStart;
      return a.name.localeCompare(b.name, "pt-BR");
    });
}

export function defaultVariableLines(
  products: WizardStoreProduct[],
  amountCents: number,
  categorySlug: string
): WizardLineDraft[] {
  const category = categorySlug || "outros";
  if (products.length === 1) {
    const product = products[0];
    return [
      {
        name: product.name,
        brand: product.brand,
        categorySlug: product.categorySlug || category,
        quantity: "1",
        unit: product.unit || "un",
        unitPrice: centsToMoneyInput(amountCents),
      },
    ];
  }
  if (products.length === 0) {
    return [
      {
        name: "",
        brand: "",
        categorySlug: category,
        quantity: "1",
        unit: "un",
        unitPrice: centsToMoneyInput(amountCents),
      },
    ];
  }
  return [];
}
