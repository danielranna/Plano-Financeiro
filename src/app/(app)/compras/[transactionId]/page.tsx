import Link from "next/link";
import { notFound } from "next/navigation";
import { PurchaseForm } from "@/components/compras/purchase-form";
import { getCategories } from "@/lib/actions/categories";
import { getPurchaseByTransaction, getTransactionForPurchase, listStores } from "@/lib/actions/purchases";
import { purchaseFormValueFromPurchase } from "@/lib/purchases/form";
import { Button } from "@/components/ui/button";

export default async function PurchaseDetailPage({
  params,
}: {
  params: Promise<{ transactionId: string }>;
}) {
  const { transactionId } = await params;
  const [transaction, purchase, stores, categories] = await Promise.all([
    getTransactionForPurchase(transactionId),
    getPurchaseByTransaction(transactionId),
    listStores(),
    getCategories(),
  ]);

  if (!transaction) notFound();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Detalhe da compra</h1>
          <p className="text-muted-foreground">
            O tipo é a categoria do lançamento. Informe a loja e cada item. A soma precisa fechar com o valor do extrato.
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
        stores={stores.map((store) => ({
          name: store.name,
          city: store.city,
        }))}
      />
    </div>
  );
}
