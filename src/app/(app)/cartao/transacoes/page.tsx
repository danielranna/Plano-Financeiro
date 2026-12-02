import { TransactionTable } from "@/components/cartao/transaction-table";
import { getAccounts } from "@/lib/actions/accounts";
import { getAllCards } from "@/lib/actions/cards";
import { getPeople } from "@/lib/actions/people";
import { getCategories } from "@/lib/actions/categories";
import { listDetailedTransactionIds } from "@/lib/actions/purchases";
import { applySavedRulesToUncategorized, getTransactions } from "@/lib/actions/transactions";

export default async function TransactionsPage() {
  await applySavedRulesToUncategorized();

  const [transactions, categories, accounts, cards, people, detailedTransactionIds] = await Promise.all([
    getTransactions(),
    getCategories(),
    getAccounts(),
    getAllCards(),
    getPeople(),
    listDetailedTransactionIds(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Transações</h1>
        <p className="text-muted-foreground">
          Classifique seus gastos, detalhe os itens de uma compra e crie regras para importações futuras.
        </p>
      </div>
      <TransactionTable
        transactions={transactions}
        categories={categories}
        accounts={accounts}
        cards={cards}
        people={people}
        detailedTransactionIds={detailedTransactionIds}
      />
    </div>
  );
}
