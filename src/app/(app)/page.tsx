import Link from "next/link";
import { CategoryPieChart } from "@/components/charts/category-pie";
import { ProjectionLineChart } from "@/components/charts/projection-line";
import { BudgetComparisonChart } from "@/components/charts/budget-comparison";
import { MonthCategoryComparisonSection } from "@/components/charts/month-category-comparison";
import { PersonOwedChart } from "@/components/charts/person-owed";
import { MonthNavigator } from "@/components/planejamento/month-navigator";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBudgetDetails } from "@/lib/actions/budget";
import { getInstallmentProjections } from "@/lib/actions/installments";
import { getPeople } from "@/lib/actions/people";
import { listPurchaseMarks, listPurchases } from "@/lib/actions/purchases";
import { getAmountsOwedByPerson } from "@/lib/actions/splits";
import {
  getAccountTotals,
  getReferenceMonths,
  getSpendingByCategory,
  getTransactions,
} from "@/lib/actions/transactions";
import { StockAlerts } from "@/components/compras/stock-alerts";
import { isStoreDetailCategory } from "@/lib/purchases/catalog";
import { usageForecasts, type UsageSample } from "@/lib/purchases/usage";
import { formatReferenceMonthLabel, ownSpendCents } from "@/lib/transactions/summary";
import { formatCurrency, toReferenceMonth } from "@/lib/utils";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const params = await searchParams;
  const referenceMonths = await getReferenceMonths();
  const now = new Date();
  const fallbackMonth =
    referenceMonths[referenceMonths.length - 1] ?? toReferenceMonth(now.getFullYear(), now.getMonth() + 1);
  const [fallbackYear, fallbackMonthNumber] = fallbackMonth.split("-").map(Number);
  const requestedYear = params.year ? Number(params.year) : fallbackYear;
  const requestedMonth = params.month ? Number(params.month) : fallbackMonthNumber;
  const year =
    Number.isInteger(requestedYear) && requestedYear > 2000 ? requestedYear : fallbackYear;
  const month =
    Number.isInteger(requestedMonth) && requestedMonth >= 1 && requestedMonth <= 12
      ? requestedMonth
      : fallbackMonthNumber;
  const referenceMonth = toReferenceMonth(year, month);

  const [
    spendingByCategory,
    accountTotals,
    projections,
    budget,
    transactions,
    amountsOwed,
    allTransactions,
    people,
    purchaseMarks,
    purchases,
  ] = await Promise.all([
    getSpendingByCategory(referenceMonth),
    getAccountTotals(referenceMonth),
    getInstallmentProjections(12),
    getBudgetDetails(year, month),
    getTransactions({ referenceMonth }),
    getAmountsOwedByPerson(referenceMonth),
    getTransactions(),
    getPeople(),
    listPurchaseMarks(),
    listPurchases(),
  ]);

  const monthComparison =
    referenceMonths.length >= 2
      ? {
          currentMonth: referenceMonths[referenceMonths.length - 1],
          previousMonth: referenceMonths[referenceMonths.length - 2],
        }
      : null;

  const comparison = budget.variableExpenses.map((item) => {
    const actual = transactions
      .filter((tx) => tx.category_id === item.category_id)
      .reduce((sum, tx) => sum + ownSpendCents(tx), 0);

    return {
      category: item.category?.name ?? "Categoria",
      planned: item.amount_cents,
      actual,
    };
  });

  const closed = new Set(purchaseMarks.closedIds);
  const debitTransactions = transactions.filter((tx) => tx.account?.account_type === "checking");
  const creditTransactions = transactions.filter((tx) => tx.account?.account_type !== "checking");
  const debitTotal = debitTransactions.reduce((sum, tx) => sum + tx.amount_cents, 0);
  const creditTotal = creditTransactions.reduce((sum, tx) => sum + tx.amount_cents, 0);
  const detailedTransactions = transactions.filter((tx) => closed.has(tx.id));
  const detailedTotal = detailedTransactions.reduce((sum, tx) => sum + tx.amount_cents, 0);
  const pendingDetail = transactions.filter(
    (tx) => isStoreDetailCategory(tx.category?.name) && !closed.has(tx.id) && !tx.fixed_entry_id
  );
  const totalOwed = amountsOwed.reduce((sum, item) => sum + item.total, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground">
            Débito e crédito de {formatReferenceMonthLabel(referenceMonth)}
          </p>
        </div>
        <MonthNavigator year={year} month={month} basePath="/" />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Débito do mês
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {formatCurrency(debitTotal)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Crédito do mês
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {formatCurrency(creditTotal)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Compras que fecharam
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{formatCurrency(detailedTotal)}</p>
            <p className="text-xs text-muted-foreground">
              {detailedTransactions.length} {detailedTransactions.length === 1 ? "lançamento" : "lançamentos"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Mercado e padaria sem detalhe
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-2xl font-bold">{pendingDetail.length}</p>
            {pendingDetail.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {pendingDetail.slice(0, 4).map((tx) => (
                  <li key={tx.id}>
                    <Link href={`/compras/${tx.id}`} className="hover:underline">
                      {tx.description} · {formatCurrency(tx.amount_cents)}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">Nada pendente neste mês.</p>
            )}
            <Link
              href={`/cartao/transacoes?mes=${referenceMonth}&detalhe=faltando`}
              className="text-sm text-muted-foreground hover:underline"
            >
              Ver o que falta detalhar
            </Link>
          </CardContent>
        </Card>
        </div>
      <StockAlerts
        compact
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
          new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
        )}
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {totalOwed > 0 ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                A receber de terceiros
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold text-emerald-600">
              {formatCurrency(totalOwed)}
            </CardContent>
          </Card>
        ) : null}
        {accountTotals.map((account) => (
          <Card key={account.name}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {account.name}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold">
              {formatCurrency(account.total)}
            </CardContent>
          </Card>
        ))}
      </div>

      <PersonOwedChart data={amountsOwed} />

      {monthComparison ? (
        <MonthCategoryComparisonSection
          allTransactions={allTransactions}
          people={people}
          currentMonth={monthComparison.currentMonth}
          previousMonth={monthComparison.previousMonth}
          defaultScope="self"
        />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <CategoryPieChart data={spendingByCategory} />
        <BudgetComparisonChart data={comparison} />
      </div>

      <ProjectionLineChart data={projections} />
    </div>
  );
}
