import { productCategoryBySlug, type ProductCategory } from "@/lib/purchases/catalog";

export interface PriceItem {
  id: string;
  name: string;
  brand?: string | null;
  compareKey: string;
  productId?: string | null;
  productName?: string | null;
  categorySlug: string;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  totalCents?: number;
}

export interface PricePurchase {
  id: string;
  transactionId: string;
  storeId: string;
  storeName: string;
  purchasedAt: string;
  items: PriceItem[];
}

export interface PricePoint {
  purchaseId: string;
  transactionId: string;
  itemId: string;
  storeName: string;
  date: string;
  unitPriceCents: number;
  quantity: number;
  unit: string;
  name: string;
  brand: string | null;
}

export interface PriceGroup {
  key: string;
  name: string;
  category: ProductCategory;
  unit: string;
  points: PricePoint[];
  cheapestCents: number;
  highestCents: number;
  spentCents: number;
}

export function compareKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b\d+(?:[.,]\d+)?\s?(?:kg|g|ml|l|un|und|pct|pc|pt)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function productDisplayName(name: string, brand?: string | null): string {
  const cleanBrand = brand?.trim();
  const cleanName = name.trim();
  return cleanBrand ? `${cleanName} · ${cleanBrand}` : cleanName;
}

export function lineTotalCents(quantity: number, unitPriceCents: number): number {
  return Math.round(quantity * unitPriceCents);
}

export function itemsTotalCents(items: Array<{ totalPriceCents: number }>): number {
  return items.reduce((sum, item) => sum + item.totalPriceCents, 0);
}

export function settledItemsCents(itemsCents: number, discountCents = 0): number {
  return itemsCents - (discountCents > 0 ? discountCents : 0);
}

/** Positivo: itens acima do extrato. Zero: fechou. Negativo: itens abaixo. */
export function statementDifferenceCents(statementCents: number, itemsCents: number): number {
  return itemsCents - Math.abs(statementCents);
}

/** g e ml passam para kg e l, para o preço por unidade ficar comparável. */
export function canonicalPrice(unit: string, unitPriceCents: number): { unit: string; unitPriceCents: number } {
  if (unit === "g") return { unit: "kg", unitPriceCents: Math.round(unitPriceCents * 1000) };
  if (unit === "ml") return { unit: "l", unitPriceCents: Math.round(unitPriceCents * 1000) };
  return { unit, unitPriceCents };
}

export function formatIsoDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function priceGroups(purchases: PricePurchase[]): PriceGroup[] {
  const groups = new Map<string, PriceGroup>();

  for (const purchase of purchases) {
    for (const item of purchase.items) {
      const productName = item.productName?.trim() || "";
      const key = item.productId ? `product:${item.productId}` : compareKey(item.name);
      const priced = canonicalPrice(item.unit, item.unitPriceCents);
      const brand = item.brand?.trim() || null;
      const lineCents = item.totalCents ?? lineTotalCents(item.quantity, item.unitPriceCents);
      const current = groups.get(key) ?? {
        key,
        name: productName || item.name.trim(),
        category: productCategoryBySlug(item.categorySlug),
        unit: priced.unit,
        points: [],
        cheapestCents: priced.unitPriceCents,
        highestCents: priced.unitPriceCents,
        spentCents: 0,
      };
      current.points.push({
        purchaseId: purchase.id,
        transactionId: purchase.transactionId,
        itemId: item.id,
        storeName: purchase.storeName,
        date: purchase.purchasedAt,
        unitPriceCents: priced.unitPriceCents,
        quantity: item.quantity,
        unit: priced.unit,
        name: item.name.trim(),
        brand,
      });
      current.spentCents += lineCents;
      if (priced.unit === current.unit) {
        current.cheapestCents = Math.min(current.cheapestCents, priced.unitPriceCents);
        current.highestCents = Math.max(current.highestCents, priced.unitPriceCents);
      }
      groups.set(key, current);
    }
  }

  for (const group of groups.values()) {
    group.points.sort((a, b) => b.date.localeCompare(a.date) || a.unitPriceCents - b.unitPriceCents);
    const latest = group.points[0];
    if (latest && !group.key.startsWith("product:")) group.name = latest.name;
  }

  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
