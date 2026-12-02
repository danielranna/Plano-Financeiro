import Link from "next/link";
import { notFound } from "next/navigation";
import { PurchaseForm } from "@/components/compras/purchase-form";
import { getPurchaseByTransaction, getTransactionForPurchase, listStores } from "@/lib/actions/purchases";
import { purchaseFormValueFromPurchase } from "@/lib/purchases/form";
import { Button } from "@/components/ui/button";

export default async function PurchaseDetailPage({
  params,
}: {
  params: Promise<{ transactionId: string }>;
}) {
  const { transactionId } = await params;
  const [transaction, purchase, stores] = await Promise.all([
    getTransactionForPurchase(transactionId),
    getPurchaseByTransaction(transactionId),
    listStores(),
  ]);

  if (!transaction) notFound();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Detalhe da compra</h1>
          <p className="text-muted-foreground">
            Informe a loja e cada item. A soma precisa fechar com o valor do extrato.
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
        stores={stores.map((store) => ({
          name: store.name,
          storeType: store.store_type,
          city: store.city,
        }))}
      />
    </div>
  );
}
