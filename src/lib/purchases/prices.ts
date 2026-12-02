import { productCategoryBySlug, type ProductCategory } from "@/lib/purchases/catalog";

export interface PriceItem {
  id: string;
  name: string;
  compareKey: string;
  categorySlug: string;
  quantity: number;
  unit: string;
  unitPriceCents: number;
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
  name: string;
}

export interface PriceGroup {
  key: string;
  name: string;
  category: ProductCategory;
  unit: string;
  points: PricePoint[];
  cheapestCents: number;
  highestCents: number;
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

export function lineTotalCents(quantity: number, unitPriceCents: number): number {
  return Math.round(quantity * unitPriceCents);
}

export function itemsTotalCents(items: Array<{ totalPriceCents: number }>): number {
  return items.reduce((sum, item) => sum + item.totalPriceCents, 0);
}

/** Positivo: itens acima do extrato. Zero: fechou. Negativo: itens abaixo. */
export function statementDifferenceCents(statementCents: number, itemsCents: number): number {
  return itemsCents - Math.abs(statementCents);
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
      const key = `${item.compareKey || compareKey(item.name)}|${item.unit}`;
      const current = groups.get(key) ?? {
        key,
        name: item.name,
        category: productCategoryBySlug(item.categorySlug),
        unit: item.unit,
        points: [],
        cheapestCents: item.unitPriceCents,
        highestCents: item.unitPriceCents,
      };
      current.points.push({
        purchaseId: purchase.id,
        transactionId: purchase.transactionId,
        itemId: item.id,
        storeName: purchase.storeName,
        date: purchase.purchasedAt,
        unitPriceCents: item.unitPriceCents,
        quantity: item.quantity,
        name: item.name,
      });
      current.cheapestCents = Math.min(current.cheapestCents, item.unitPriceCents);
      current.highestCents = Math.max(current.highestCents, item.unitPriceCents);
      groups.set(key, current);
    }
  }

  for (const group of groups.values()) {
    group.points.sort((a, b) => b.date.localeCompare(a.date) || a.unitPriceCents - b.unitPriceCents);
    const latest = group.points[0];
    if (latest) group.name = latest.name;
  }

  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
