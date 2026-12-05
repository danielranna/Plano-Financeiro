import Link from "next/link";
import { PriceBoard } from "@/components/compras/price-board";
import { StockAlerts } from "@/components/compras/stock-alerts";
import { getCategories } from "@/lib/actions/categories";
import { listProducts, listPurchases } from "@/lib/actions/purchases";
import type { PricePurchase } from "@/lib/purchases/prices";
import { usageForecasts, type UsageSample } from "@/lib/purchases/usage";
import { Button } from "@/components/ui/button";

function todayInBrazil() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export default async function PrecosPage() {
  const [purchases, categories, products] = await Promise.all([
    listPurchases(),
    getCategories(),
    listProducts(),
  ]);
  const productNames = new Map(products.map((product) => [product.id, product.name]));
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
      productId: item.product_id,
      productName: item.product_id ? productNames.get(item.product_id) ?? null : null,
      totalCents: item.total_price_cents,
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
            O gasto e o preço de cada produto, somando os nomes diferentes da nota. A média de uso diz quando o estoque está perto de acabar.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/produtos">Produtos</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/compras">Ver compras</Link>
          </Button>
        </div>
      </div>
      <StockAlerts
        forecasts={usageForecasts(
          purchases.flatMap((purchase) =>
            (purchase.items ?? []).map(
              (item): UsageSample => ({
                name: item.name,
                date: purchase.purchased_at,
                quantity: item.quantity,
                unit: item.unit,
              })
            )
          ),
          todayInBrazil()
        )}
      />
      <PriceBoard
        purchases={rows}
        categories={categories.map((category) => ({ id: category.id, name: category.name }))}
      />
    </div>
  );
}
