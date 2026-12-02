import Link from "next/link";
import { PriceBoard } from "@/components/compras/price-board";
import { getCategories } from "@/lib/actions/categories";
import { listPurchases } from "@/lib/actions/purchases";
import type { PricePurchase } from "@/lib/purchases/prices";
import { Button } from "@/components/ui/button";

export default async function PrecosPage() {
  const [purchases, categories] = await Promise.all([listPurchases(), getCategories()]);
  const rows: PricePurchase[] = purchases.map((purchase) => ({
    id: purchase.id,
    transactionId: purchase.transaction_id,
    storeId: purchase.store_id,
    storeName: purchase.store?.name ?? "Loja",
    purchasedAt: purchase.purchased_at,
    items: (purchase.items ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      brand: item.brand,
      compareKey: item.compare_key,
      categorySlug: item.category_slug,
      quantity: item.quantity,
      unit: item.unit,
      unitPriceCents: item.unit_price_cents,
    })),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Preços</h1>
            <p className="text-muted-foreground">
            O mesmo produto e a mesma marca, nas lojas em que você já detalhou a compra. Sem marca, como pão francês, compara só pelo nome.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/compras">Ver compras</Link>
        </Button>
      </div>
      <PriceBoard
        purchases={rows}
        categories={categories.map((category) => ({ id: category.id, name: category.name }))}
      />
    </div>
  );
}
