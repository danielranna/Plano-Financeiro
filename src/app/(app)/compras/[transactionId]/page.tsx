import Link from "next/link";
import { notFound } from "next/navigation";
import { PurchaseForm } from "@/components/compras/purchase-form";
import { FixedTransactionNote } from "@/components/fixos/fixed-transaction-note";
import { getFixedAssignment } from "@/lib/actions/fixed-costs";
import { getCategories } from "@/lib/actions/categories";
import { getPurchaseByTransaction, getTransactionForPurchase, listProducts, listPurchases, listStores } from "@/lib/actions/purchases";
import { purchaseFormValueFromPurchase } from "@/lib/purchases/form";
import { Button } from "@/components/ui/button";

export default async function PurchaseDetailPage({
  params,
}: {
  params: Promise<{ transactionId: string }>;
}) {
  try {
    return await PurchaseDetailContent({ params });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      String((error as { digest?: string }).digest).startsWith("NEXT_")
    ) {
      throw error;
    }
    const message = error instanceof Error ? error.message : "Não consegui abrir esta compra";
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Não consegui abrir a compra</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
        <Button variant="outline" asChild>
          <Link href="/cartao/transacoes">Voltar às transações</Link>
        </Button>
      </div>
    );
  }
}

async function PurchaseDetailContent({
  params,
}: {
  params: Promise<{ transactionId: string }>;
}) {
  const { transactionId } = await params;
  const [transaction, purchase, fixedAssignment, stores, categories, products, purchases] = await Promise.all([
    getTransactionForPurchase(transactionId),
    getPurchaseByTransaction(transactionId),
    getFixedAssignment(transactionId),
    listStores(),
    getCategories(),
    listProducts(),
    listPurchases(),
  ]);

  if (!transaction) notFound();

  if (fixedAssignment) {
    const [year, month] = transaction.transactionDate.slice(0, 7).split("-").map(Number);
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{transaction.description}</h1>
            <p className="text-muted-foreground">Este pagamento está ligado a um custo fixo.</p>
          </div>
          <Button variant="outline" asChild>
            <Link href="/cartao/transacoes">Voltar às transações</Link>
          </Button>
        </div>
        <FixedTransactionNote
          transactionId={transaction.id}
          amountCents={transaction.amountCents}
          assignment={fixedAssignment}
          year={year}
          month={month}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Detalhe da compra</h1>
          <p className="text-muted-foreground">
            O produto é um só, como maionese ou detergente. A marca é opcional. A quantidade e a data entram na média de uso. A soma precisa fechar com o valor do extrato.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/cartao/transacoes">Voltar às transações</Link>
        </Button>
      </div>
      <PurchaseForm
        transaction={transaction}
        existing={Boolean(purchase)}
        initialDiscountCents={purchase?.discount_cents ?? 0}
        initial={purchase ? purchaseFormValueFromPurchase(purchase) : null}
        categories={categories.map((category) => ({ id: category.id, name: category.name }))}
        products={products.map((product) => ({
          id: product.id,
          name: product.name,
          brands: product.brands,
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
