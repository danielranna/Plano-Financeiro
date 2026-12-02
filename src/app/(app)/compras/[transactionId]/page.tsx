import Link from "next/link";
import { notFound } from "next/navigation";
import { PurchaseForm } from "@/components/compras/purchase-form";
import { getCategories } from "@/lib/actions/categories";
import { getPurchaseByTransaction, getTransactionForPurchase, listProducts, listPurchases, listStores } from "@/lib/actions/purchases";
import { purchaseFormValueFromPurchase } from "@/lib/purchases/form";
import { Button } from "@/components/ui/button";

export default async function PurchaseDetailPage({
  params,
}: {
  params: Promise<{ transactionId: string }>;
}) {
  const { transactionId } = await params;
  const [transaction, purchase, stores, categories, products, purchases] = await Promise.all([
    getTransactionForPurchase(transactionId),
    getPurchaseByTransaction(transactionId),
    listStores(),
    getCategories(),
    listProducts(),
    listPurchases(),
  ]);

  if (!transaction) notFound();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Detalhe da compra</h1>
          <p className="text-muted-foreground">
            O tipo é a categoria do lançamento. O produto leva nome e marca — deixe a marca vazia quando não tiver, como pão francês. A soma precisa fechar com o valor do extrato.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/cartao/transacoes">Voltar às transações</Link>
        </Button>
      </div>
      <PurchaseForm
        transaction={transaction}
        existing={Boolean(purchase)}
        initial={purchase ? purchaseFormValueFromPurchase(purchase) : null}
        categories={categories.map((category) => ({ id: category.id, name: category.name }))}
        products={products.map((product) => ({
          id: product.id,
          name: product.name,
          brand: product.brand,
          defaultUnit: product.default_unit,
        }))}
        baskets={purchases
          .filter((row) => row.transaction_id !== transactionId && row.store?.name)
          .filter((row, index, list) => {
            const name = row.store?.name ?? "";
            return list.findIndex((candidate) => (candidate.store?.name ?? "").localeCompare(name, "pt-BR", { sensitivity: "accent" }) === 0) === index;
          })
          .map((row) => {
            const value = purchaseFormValueFromPurchase(row);
            return {
              storeName: row.store?.name ?? "",
              purchasedAt: row.purchased_at,
              items: value.items.map((item) => ({
                name: item.name,
                brand: item.brand,
                categorySlug: item.categorySlug,
                quantity: item.quantity,
                unit: item.unit,
                unitPrice: item.unitPrice,
              })),
            };
          })}
        stores={stores.map((store) => ({
          name: store.name,
          city: store.city,
        }))}
      />
    </div>
  );
}
