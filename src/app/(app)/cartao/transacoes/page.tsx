import { TransactionTable } from "@/components/cartao/transaction-table";
import { getAccounts } from "@/lib/actions/accounts";
import { getAllCards } from "@/lib/actions/cards";
import { getPeople } from "@/lib/actions/people";
import { getCategories } from "@/lib/actions/categories";
import { listPurchaseMarks } from "@/lib/actions/purchases";
import { applySavedRulesToUncategorized, getTransactions } from "@/lib/actions/transactions";

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; detalhe?: string }>;
}) {
  const params = await searchParams;
  await applySavedRulesToUncategorized();

  const [transactions, categories, accounts, cards, people, purchaseMarks] = await Promise.all([
    getTransactions(),
    getCategories(),
    getAccounts(),
    getAllCards(),
    getPeople(),
    listPurchaseMarks(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Transações</h1>
        <p className="text-muted-foreground">
          Tudo que foi pago aparece aqui. No detalhe, compra variável vai para Compras e custo fixo vai para Custos fixos.
        </p>
      </div>
      <TransactionTable
        transactions={transactions}
        categories={categories}
        accounts={accounts}
        cards={cards}
        people={people}
        detailedTransactionIds={purchaseMarks.detailedIds}
        closedTransactionIds={purchaseMarks.closedIds}
        initialMonth={params.mes}
        initialDetailFilter={
          params.detalhe === "faltando" ? "open" : params.detalhe === "detalhado" ? "closed" : "all"
        }
      />
    </div>
  );
}
