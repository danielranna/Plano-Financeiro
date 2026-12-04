import { centsToMoneyInput } from "@/lib/utils";

export function formatQuantityInput(quantity: number): string {
  const rounded = Math.round((quantity + Number.EPSILON) * 10000) / 10000;
  return String(rounded).replace(".", ",");
}

export interface PurchaseFormItem {
  key: string;
  name: string;
  brand: string;
  categorySlug: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  receiptNote?: string;
  receiptStatus?: "entendeu" | "revisar";
}

export interface PurchaseFormValue {
  storeName: string;
  storeType: string;
  city: string;
  purchasedAt: string;
  notes: string;
  items: PurchaseFormItem[];
}

export function purchaseFormValueFromPurchase(purchase: {
  purchased_at: string;
  notes: string | null;
  store?: { name: string; store_type: string; city: string | null } | null;
  items?: Array<{
    name: string;
    brand?: string | null;
    category_slug: string;
    quantity: number;
    unit: string;
    unit_price_cents: number;
  }>;
}): PurchaseFormValue {
  return {
    storeName: purchase.store?.name ?? "",
    storeType: purchase.store?.store_type ?? "supermercado",
    city: purchase.store?.city ?? "",
    purchasedAt: typeof purchase.purchased_at === "string" ? purchase.purchased_at.slice(0, 10) : "",
    notes: purchase.notes ?? "",
    items: (Array.isArray(purchase.items) ? purchase.items : []).map((item, index) => {
      const quantity = Number(item.quantity);
      const unitPrice = Number(item.unit_price_cents);
      return {
        key: `${index}-${item.name}`,
        name: item.name,
        brand: item.brand ?? "",
        categorySlug: item.category_slug,
        quantity: formatQuantityInput(Number.isFinite(quantity) ? quantity : 0),
        unit: item.unit,
        unitPrice: centsToMoneyInput(Number.isFinite(unitPrice) ? unitPrice : 0),
      };
    }),
  };
}
