import Link from "next/link";
import { FixedCostBoard } from "@/components/fixos/fixed-cost-board";
import { MonthNavigator } from "@/components/planejamento/month-navigator";
import { listFixedChoices } from "@/lib/actions/fixed-costs";
import { getTransactions } from "@/lib/actions/transactions";
import { getTransactionReferenceMonth } from "@/lib/transactions/summary";
import { toReferenceMonth } from "@/lib/utils";

export default async function FixedCostsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const params = await searchParams;
  const now = new Date();
  const year = params.year ? Number(params.year) : now.getFullYear();
  const month = params.month ? Number(params.month) : now.getMonth() + 1;
  const referenceMonth = toReferenceMonth(year, month);

  const [choices, transactions] = await Promise.all([
    listFixedChoices(referenceMonth),
    getTransactions({ referenceMonth }),
  ]);

  const linked = transactions
    .filter((tx) => getTransactionReferenceMonth(tx) === referenceMonth)
    .map((tx) => ({
      id: tx.id,
      description: tx.description,
      date: tx.transaction_date,
      amountCents: tx.amount_cents,
      fixedEntryId: tx.fixed_entry_id ?? null,
      shares: (tx.splits ?? [])
        .filter((split) => split.person?.name)
        .map((split) => ({
          name: split.person?.name ?? "",
          amountCents: split.amount_cents,
        })),
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Custos fixos</h1>
          <p className="text-muted-foreground">
            O estimado vem do planejamento e compara com o valor pago. Se o lançamento estiver dividido, a parte de cada pessoa aparece junto.
          </p>
        </div>
        <MonthNavigator year={year} month={month} basePath="/fixos" />
      </div>
      <FixedCostBoard choices={choices} transactions={linked} />
      <p className="text-sm text-muted-foreground">
        Para ligar um pagamento, abra o lançamento em{" "}
        <Link href="/cartao/transacoes" className="underline">
          Transações
        </Link>{" "}
        e escolha Custo fixo.
      </p>
    </div>
  );
}
